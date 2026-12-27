'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { emptyPaperLedger, recordPaperFill, restorePaperLedger, paperAccount } = require('../src/paper-cash-ledger');
const { auditPaperFund } = require('../scripts/audit-paper-fund');
const { createDryRunExecutor } = require('../src/dry-run-executor');
const nearly = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const buy = { side: 'buy', size: 100, fillPrice: 0.5, costBasis: 50.5, orderId: 'b', status: 'filled', filledAt: 1 };
const sell = { side: 'sell', size: 95, fillPrice: 0.6, avgCostBasis: 0.505, pnl: 8.455, netProceeds: 56.43, orderId: 's', status: 'filled', filledAt: 2 };
const state = () => ({ filledOrders: [buy, sell], simulatedTotalBought: 100, simulatedTotalSold: 95 });

describe('paper cash ledger', () => {
  it('reconstructs a closed body using actual held quantity and full closed acquisition cost', () => {
    const ledger = restorePaperLedger(state());
    assert.equal(ledger.valid, true);
    const account = paperAccount(ledger, 100, { totalAsset: 0, totalCostBasis: 0, originalCapital: 100 }, 0.6);
    assert.equal(account.status, 'ACCOUNTED');
    nearly(account.cash, 105.93);
    nearly(account.realizedPnL, 5.93);
    assert.equal(account.reserves, 5);
    nearly(account.equity, 108.93);
    const snap = { version: 1, state: { isDryRun: true,
      executor: { ...state(), paperLedger: ledger },
      position: { totalAsset: 0, totalCostBasis: 0, realizedPnL: account.realizedPnL, realizedAssetPnL: account.reserves } } };
    assert.equal(auditPaperFund(snap, 100, 0.6).status, 'RECONCILED');
  });
  it('restores historical implied credits, never using a new fee setting', () => {
    const legacy = state();
    const { netProceeds, ...old } = sell;
    legacy.filledOrders[1] = old;
    const ledger = restorePaperLedger(legacy);
    nearly(ledger.sellCredits, sell.pnl + sell.size * sell.avgCostBasis);
    assert.equal(ledger.valid, true);
  });
  it('retains verified totals through a bounded-history rollover and restart', () => {
    const source = state();
    const paperLedger = restorePaperLedger(source);
    const restored = restorePaperLedger({ ...source, filledOrders: [sell], paperLedger });
    assert.deepEqual(restored, paperLedger);
    assert.equal(restorePaperLedger({ ...source, filledOrders: [sell] }).valid, false);
    assert.equal(restorePaperLedger({ ...source, paperLedger: { ...paperLedger, buyDebits: 51 } }).valid, false);
    assert.equal(restorePaperLedger({ ...source, filledOrders: [buy, buy, sell] }).valid, false);
  });
  it('fails closed on overdraft, negative inventory, missing history, changed principal and active inventory drift', () => {
    const ledger = restorePaperLedger(state());
    for (const account of [paperAccount(ledger, 20, {}, 0.6),
      paperAccount(ledger, 100, { totalAsset: 6 }, 0.6),
      paperAccount(ledger, 100, { originalCapital: 200 }, 0.6),
      paperAccount(recordPaperFill(emptyPaperLedger(), sell), 100, {}, 0.6),
      paperAccount(restorePaperLedger({ ...state(), filledOrders: [sell] }), 100, {}, 0.6)]) {
      assert.equal(account.status, 'UNAVAILABLE');
    }
  });
  it('records actual fee-inclusive proceeds in the executor and preserves them across restart', async () => {
    const config = { depositedCapital: 100, feeRate: 0.009, entryOffsetBps: 0, holdbackRatio: 0.5, orderStaleMs: 60000 };
    const logger = { info() {}, warn() {}, error() {}, debug() {} };
    const exec = createDryRunExecutor('coinbase', config, {}, {}, 'DOGE-USD', { logger });
    exec.setPriceIncrement(0.00001);
    const placed = await exec.placeEntryBid(40, 0.05, 0.051);
    exec.checkEntryFills(placed.price);
    await exec.placeBodyTpOrder(placed.assetQty - 10, 0.06, 'body', placed.price);
    exec.checkTpFills(0.061);
    const saved = exec.exportState();
    const fill = saved.filledOrders[1];
    nearly(fill.netProceeds, fill.size * fill.fillPrice * (1 - config.feeRate));
    const restored = createDryRunExecutor('coinbase', config, {}, {}, 'DOGE-USD', { logger });
    restored.importState(saved);
    const result = restored.getPaperAccounting({ totalAsset: 0, totalCostBasis: 0, originalCapital: 100 }, 0.06);
    assert.equal(result.status, 'ACCOUNTED');
    nearly(result.reserves, 10);
    nearly(result.cash, 100 - saved.filledOrders[0].costBasis + fill.netProceeds);
  });
});
