'use strict';

// Cash-only paper account. No exchange balance, strategy P&L or estimated
// holdback participates in this ledger. Old fills can be upgraded only when
// their retained history covers the lifetime quantities.
const close = (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;
const positive = n => Number.isFinite(n) && n > 0;
const emptyPaperLedger = () => ({ version: 1, valid: true, fillCount: 0, bought: 0, sold: 0,
  buyDebits: 0, sellCredits: 0, minCashDelta: 0, minAsset: 0 });
const invalid = (ledger, reason) => ({ ...ledger, valid: false, reason });

function recordPaperFill(ledger, fill) {
  if (!ledger.valid) return ledger;
  const { side, size, fillPrice, status } = fill;
  if (status !== 'filled' || !positive(size) || !positive(fillPrice)) return invalid(ledger, 'Invalid fill');
  const gross = size * fillPrice;
  if (side === 'buy') {
    if (!positive(fill.costBasis) || fill.costBasis < gross - 1e-8) return invalid(ledger, 'Invalid buy debit');
    ledger = { ...ledger, bought: ledger.bought + size, buyDebits: ledger.buyDebits + fill.costBasis };
  } else if (side === 'sell') {
    const proceeds = fill.netProceeds ?? (fill.pnl + size * fill.avgCostBasis);
    if (!Number.isFinite(proceeds) || proceeds < 0 || proceeds > gross + 1e-8) return invalid(ledger, 'Invalid sell credit');
    ledger = { ...ledger, sold: ledger.sold + size, sellCredits: ledger.sellCredits + proceeds };
  } else return invalid(ledger, 'Unknown fill side');
  return { ...ledger, fillCount: ledger.fillCount + 1,
    minCashDelta: Math.min(ledger.minCashDelta, ledger.sellCredits - ledger.buyDebits),
    minAsset: Math.min(ledger.minAsset, ledger.bought - ledger.sold) };
}

function restorePaperLedger(state) {
  let replay = emptyPaperLedger();
  const ids = new Set();
  for (const fill of state.filledOrders || []) {
    if (!fill.orderId || ids.has(fill.orderId)) return invalid(replay, 'Invalid or duplicate fill ID');
    ids.add(fill.orderId);
    replay = recordPaperFill(replay, fill);
  }
  const bought = state.simulatedTotalBought ?? 0;
  const sold = state.simulatedTotalSold ?? 0;
  if (!replay.valid) return replay;
  const coversLifetime = close(replay.bought, bought) && close(replay.sold, sold);
  const saved = state.paperLedger;
  if (saved && saved.valid !== true) return invalid(replay, 'Prior paper ledger unavailable');
  if (coversLifetime) {
    if (saved && (!close(saved.buyDebits, replay.buyDebits) || !close(saved.sellCredits, replay.sellCredits) ||
        saved.fillCount !== replay.fillCount)) return invalid(replay, 'Persisted totals disagree with complete fill history');
    return replay;
  }
  // After the bounded fill history rolls over, use only a previously verified
  // accumulator that agrees with the independent executor lifetime quantities.
  const keys = ['fillCount', 'bought', 'sold', 'buyDebits', 'sellCredits', 'minCashDelta', 'minAsset'];
  if (saved?.version === 1 && saved.valid === true && keys.every(k => Number.isFinite(saved[k])) &&
      Number.isInteger(saved.fillCount) && saved.fillCount > replay.fillCount &&
      close(saved.bought, bought) && close(saved.sold, sold) &&
      saved.bought >= replay.bought - 1e-6 && saved.sold >= replay.sold - 1e-6 &&
      saved.buyDebits >= replay.buyDebits - 1e-6 && saved.sellCredits >= replay.sellCredits - 1e-6 &&
      saved.minCashDelta <= Math.min(0, saved.sellCredits - saved.buyDebits) + 1e-6 &&
      saved.minAsset <= Math.min(0, bought - sold) + 1e-6) return { ...saved };
  return invalid(replay, 'Retained history does not cover lifetime fills');
}

function paperAccount(ledger, principal, position, mark) {
  if (!ledger.valid) return { status: 'UNAVAILABLE', reason: ledger.reason };
  if (!positive(principal)) return { status: 'UNAVAILABLE', reason: 'Missing paper principal' };
  if (positive(position?.originalCapital) && !close(position.originalCapital, principal, 0.01)) {
    return { status: 'UNAVAILABLE', reason: 'Paper principal changed; transfers are not tracked' };
  }
  const cash = principal + ledger.sellCredits - ledger.buyDebits;
  const held = ledger.bought - ledger.sold;
  const active = position?.totalAsset ?? 0;
  const activeCost = position?.totalCostBasis ?? 0;
  if (!Number.isFinite(active) || active < 0 || !Number.isFinite(activeCost) || activeCost < 0 ||
      active > held + 1e-6 || held < -1e-6 || ledger.minAsset < -1e-6 ||
      principal + ledger.minCashDelta < -0.01 || cash < -0.01 || activeCost > ledger.buyDebits + 0.01) {
    return { status: 'UNAVAILABLE', reason: 'Paper cash, inventory or active basis does not reconcile' };
  }
  const reserves = Math.max(0, held - active);
  // All acquisition cost of closed bodies is allocated to cash realized P&L;
  // retained units are therefore zero-cost in this convention, matching live.
  return { status: 'ACCOUNTED', principal, cash, held, active, activeCost, reserves,
    realizedPnL: cash - principal + activeCost,
    equity: positive(mark) ? cash + held * mark : null,
    netPnl: positive(mark) ? cash + held * mark - principal : null,
    buyDebits: ledger.buyDebits, sellCredits: ledger.sellCredits, fillCount: ledger.fillCount };
}

module.exports = { emptyPaperLedger, recordPaperFill, restorePaperLedger, paperAccount };
