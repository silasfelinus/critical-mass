'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createIsolatedDataDir } = require('./test-data-dir');
const isolated = createIsolatedDataDir('cm-pilot-audit');
const { createPositionSizer } = require('../src/position-sizer');
const { TIERS } = require('../shared/celestial-tiers.mjs');
const hierarchy = require('../src/celestial-hierarchy');
const { createFillLedger, getFillLedgerPath } = require('../src/fill-ledger');
const { createClosedTrades, getClosedTradesPath } = require('../src/closed-trades');
const { createRegimeEngine } = require('../src/regime-engine');
require('node:test').after(() => isolated.cleanup());

describe('pilot audit: zero holdback', () => {
  it('sells the whole position at every existing tier, retaining the original positive holdback behavior', () => {
    for (const tier of TIERS) {
      const zero = createPositionSizer('coinbase', { holdbackRatio: 0 }).calculateTakeProfitSize(100, 0.1, 0.12, tier.holdbackScale);
      assert.equal(zero.sellQty, 100, tier.name);
      assert.equal(zero.holdbackQty, 0, tier.name);
      const positive = createPositionSizer('coinbase', { holdbackRatio: 0.5 }).calculateTakeProfitSize(100, 0.1, 0.12, tier.holdbackScale);
      assert.ok(positive.holdbackQty > 0 && positive.sellQty < 100, tier.name);
    }
  });
  it('places the full eligible quantity at the original tier TP without a holdback-only bump', async t => {
    const engine = createRegimeEngine('coinbase', '__zero_holdback__', { dryRun: true, productId: 'DOGE-USD' }, {});
    t.after(() => engine._test.clearTimers());
    Object.assign(engine._getConfig(), { holdbackRatio: 0, feeRate: 0.009, tpMinPercent: 3, tpMaxPercent: 15, tpMultiplier: 1 });
    engine._test.setProductDetails({ baseMinSize: '1', baseIncrement: '0.00000001' });
    for (const tier of TIERS) {
      let captured;
      engine._test.setOrderExecutor({ placeBodyTpOrder: async (qty, price) => { captured = { qty, price }; return { success: true, orderId: 'mock-' + tier.name }; } });
      const body = { id: tier.name, tier: tier.name, assetQty: 100, costBasis: 100, avgPrice: 1, tpOrderId: null, sourceOrderIds: [], buyOrders: [] };
      engine._getPositionState().celestialBodies = [body];
      assert.equal(await engine._test.placeBodyTp(body), true, tier.name);
      assert.equal(captured.qty, 100, tier.name);
      const { tpPercent } = hierarchy.calculateBodyTpPercent(3, tier.name, 15);
      assert.ok(Math.abs(captured.price - (1 + tpPercent / 100)) <= 0.0051, tier.name + ': ' + captured.price);
    }
  });
});

describe('pilot audit: paper/live ledger isolation', () => {
  it('paper engine never reads or overwrites seeded live ledgers, even with explicit persistence', t => {
    const pair = '__paper_isolation__';
    const live = createFillLedger('coinbase', 'DOGE-USD', pair);
    live.ingestFill({ tradeId: 'real-buy', orderId: 'real-order', side: 'buy', price: '0.1', size: '100', totalCommission: '0.09', rebate: '0', liquidityIndicator: 'TAKER', tradeTime: new Date().toISOString() }, null);
    live.persist({ force: true });
    const trades = createClosedTrades('coinbase', pair);
    trades.record({ sellOrderId: 'real-sell', pnl: 2, holdbackQty: 0, timestamp: Date.now(), buyOrderIds: ['real-order'] });
    const fillPath = getFillLedgerPath('coinbase', pair);
    const closedPath = getClosedTradesPath('coinbase', pair);
    const before = [fs.readFileSync(fillPath, 'utf8'), fs.readFileSync(closedPath, 'utf8')];
    const engine = createRegimeEngine('coinbase', pair, { dryRun: true, productId: 'DOGE-USD' }, {});
    t.after(() => engine._test.clearTimers());
    const paper = engine.getFillLedger();
    assert.equal(paper.getAllFills().length, 0);
    paper.startNewCycle();
    paper.persist({ force: true });
    const paperTrades = createClosedTrades('coinbase', pair, { transient: true });
    assert.equal(paperTrades.getCount(), 0);
    paperTrades.record({ sellOrderId: 'simulated-sell', pnl: 5, timestamp: Date.now(), buyOrderIds: [] });
    assert.deepEqual([fs.readFileSync(fillPath, 'utf8'), fs.readFileSync(closedPath, 'utf8')], before);
    assert.equal(createFillLedger('coinbase', 'DOGE-USD', pair).getAllFills().length, 1);
    const reloaded = createClosedTrades('coinbase', pair);
    assert.equal(reloaded.load(), true);
    assert.equal(reloaded.getCount(), 1);
  });
});
