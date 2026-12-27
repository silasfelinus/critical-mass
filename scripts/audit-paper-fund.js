#!/usr/bin/env node
'use strict';

/**
 * Read-only independent audit of a cash-funded dry-run snapshot. Do not use
 * strategy P&L as a cash balance: retained asset has acquisition cost and
 * the simulator's bounded fill history can omit earlier cash movements.
 */
const fs = require('node:fs');
const close = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const positive = x => Number.isFinite(x) && x > 0;

function auditPaperFund(snapshot, principal, mark) {
  if (snapshot?.version !== 1 || snapshot.state?.isDryRun !== true) {
    throw new Error('Expected a version-1 per-fund dry-run snapshot');
  }
  if (!positive(principal) || !positive(mark)) {
    throw new Error('Principal and mark must be positive finite numbers');
  }
  const { executor: e, position } = snapshot.state;
  if (!Array.isArray(e?.filledOrders) || !position) {
    throw new Error('Missing simulated executor history or position');
  }
  const errors = [];
  const discrepancies = [];
  const ids = new Set();
  let bought = 0;
  let sold = 0;
  let buyDebits = 0;
  let sellCredits = 0;
  let firstBuy = null;
  const movements = [];
  for (const fill of e.filledOrders) {
    const { orderId, side, size, fillPrice, filledAt } = fill;
    if (!orderId || ids.has(orderId) || fill.status !== 'filled' ||
        !positive(size) || !positive(fillPrice) || !positive(filledAt)) {
      errors.push('Invalid or duplicate simulated fill');
      continue;
    }
    ids.add(orderId);
    const gross = size * fillPrice;
    if (side === 'buy') {
      // The executor records fee-inclusive cost on buy fills.
      if (!positive(fill.costBasis) || fill.costBasis < gross - 1e-8) {
        errors.push('Buy fill missing valid fee-inclusive cost');
        continue;
      }
      bought += size;
      buyDebits += fill.costBasis;
      movements.push({ filledAt, cash: -fill.costBasis, asset: size });
      if (!firstBuy || filledAt < firstBuy.filledAt) firstBuy = fill;
    } else if (side === 'sell') {
      // Historical simulated sells retain P&L and sold-unit cost basis,
      // not the net proceeds themselves. Reverse their booking equation;
      // this is an estimate from simulated records, not an exchange fill.
      const proceeds = fill.netProceeds ?? (fill.pnl + size * fill.avgCostBasis);
      if ((fill.netProceeds === undefined && (!Number.isFinite(fill.pnl) || !positive(fill.avgCostBasis))) ||
          !Number.isFinite(proceeds) || proceeds < 0 || proceeds > gross + 1e-8) {
        errors.push('Sell fill missing valid implied net proceeds');
        continue;
      }
      sold += size;
      sellCredits += proceeds;
      movements.push({ filledAt, cash: proceeds, asset: -size });
    } else {
      errors.push('Unknown simulated fill side');
    }
  }
  const qtyTolerance = 1e-6;
  // History is bounded (currently 1000 fills). Lifetime quantities, not just
  // retained row count, must agree before showing a reconstructed equity.
  if (!Number.isFinite(e.simulatedTotalBought) || !Number.isFinite(e.simulatedTotalSold) ||
      !close(bought, e.simulatedTotalBought, qtyTolerance) ||
      !close(sold, e.simulatedTotalSold, qtyTolerance)) {
    errors.push('Retained fills do not cover lifetime simulated quantities');
  }
  if (sold > bought + qtyTolerance) errors.push('Sold more than bought');
  if (errors.length) return { status: 'INCOMPLETE', errors, equity: null };

  const cash = principal - buyDebits + sellCredits;
  const held = bought - sold;
  const equity = cash + held * mark;
  const netPnl = equity - principal;
  const hasCanonicalProjection = e.paperLedger?.version === 1 && e.paperLedger.valid === true;
  if (hasCanonicalProjection && (!close(e.paperLedger.buyDebits, buyDebits, 0.01) ||
      !close(e.paperLedger.sellCredits, sellCredits, 0.01) || e.paperLedger.fillCount !== ids.size)) {
    discrepancies.push('Persisted paper cash ledger differs from complete independent fill history');
  }
  const reserves = hasCanonicalProjection ? position.realizedAssetPnL : (e.simulatedRealizedAssetPnL ?? 0) +
    (e.simulatedBodyRealizedBtcPnL ?? e.simulatedSatelliteRealizedBtcPnL ?? 0);
  const strategyProfit = hasCanonicalProjection ? position.realizedPnL : (e.simulatedRealizedPnL ?? 0) +
    (e.simulatedBodyRealizedPnL ?? e.simulatedSatelliteRealizedPnL ?? 0);
  const modelHeld = position.totalAsset + reserves;
  const modelPnl = strategyProfit + modelHeld * mark - position.totalCostBasis;
  if (!Number.isFinite(modelHeld) || !close(held, modelHeld, qtyTolerance)) {
    discrepancies.push('Model position plus reserves differs from net filled quantity');
  }
  if (!Number.isFinite(modelPnl) || !close(netPnl, modelPnl, 0.01)) {
    discrepancies.push('Model P&L differs from independent marked cash flow');
  }
  let runningCash = principal;
  let runningAsset = 0;
  let minCash = principal;
  let minAsset = 0;
  for (const movement of movements.sort((a, b) => a.filledAt - b.filledAt)) {
    runningCash += movement.cash;
    runningAsset += movement.asset;
    minCash = Math.min(minCash, runningCash);
    minAsset = Math.min(minAsset, runningAsset);
  }
  if (minCash < -0.01) discrepancies.push('Simulated cash balance went negative');
  if (minAsset < -qtyTolerance) discrepancies.push('Simulated inventory went negative');

  // Same cash-only starting point and first executed entry price; charge the
  // first buy's observed simulated fee rate. Mark holdings without an exit.
  const buyAndHold = firstBuy ? {
    startPrice: firstBuy.fillPrice,
    equity: principal / (firstBuy.costBasis / firstBuy.size) * mark,
  } : null;
  return {
    status: discrepancies.length ? 'NOT_RECONCILED' : 'RECONCILED',
    discrepancies,
    assumptions: 'Cash-only initial fund; no deposits, withdrawals or external inventory; historical sell credits inferred from simulated fills; no liquidation costs.',
    principal, mark, fillCount: ids.size, buyDebits, sellCredits,
    cash, held, equity, netPnl, modelHeld, modelPnl, minCash, minAsset,
    buyAndHold,
    // Static inventory shocks, not a strategy replay or liquidation forecast.
    shocks: [10, 25, 50, 75].map(dropPercent => ({
      dropPercent,
      equity: cash + held * mark * (1 - dropPercent / 100),
    })),
  };
}

if (require.main === module) {
  try {
    const [file, principal, mark] = process.argv.slice(2);
    if (!file || !principal || !mark) {
      throw new Error('Usage: node scripts/audit-paper-fund.js <copied-dry-run-state.json> <initial-quote-capital> <mark-price>');
    }
    const result = auditPaperFund(JSON.parse(fs.readFileSync(file, 'utf8')), Number(principal), Number(mark));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === 'RECONCILED' ? 0 : 2;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

module.exports = { auditPaperFund };
