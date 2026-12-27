'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { auditPaperFund } = require('../scripts/audit-paper-fund');

const fixture = () => ({ version: 1, state: {
  isDryRun: true,
  executor: {
    filledOrders: [
      { orderId: 'buy-1', status: 'filled', side: 'buy', size: 100,
        fillPrice: 0.5, costBasis: 50.45, filledAt: 1000 },
      { orderId: 'sell-1', status: 'filled', side: 'sell', size: 95,
        fillPrice: 0.6, avgCostBasis: 0.5045, pnl: 8.5595, filledAt: 2000 },
    ],
    simulatedTotalBought: 100, simulatedTotalSold: 95,
    simulatedBodyRealizedPnL: 8.5595, simulatedBodyRealizedBtcPnL: 5,
  },
  position: { totalAsset: 0, totalCostBasis: 0 },
} });

describe('paper cash-flow audit', () => {
  it('reconstructs economic equity independently of the strategy P&L', () => {
    const result = auditPaperFund(fixture(), 100, 0.6);
    assert.equal(result.status, 'NOT_RECONCILED');
    assert.equal(result.held, 5);
    assert.ok(Math.abs(result.cash - 106.037) < 0.001);
    assert.ok(Math.abs(result.equity - 109.037) < 0.001);
    assert.ok(Math.abs(result.netPnl - 9.037) < 0.001);
    assert.ok(Math.abs(result.modelPnl - 11.5595) < 0.001);
    assert.match(result.discrepancies[0], /P&L differs/);
    assert.ok(Math.abs(result.shocks[2].equity - 107.537) < 0.001);
    assert.ok(result.buyAndHold.equity > result.equity);
  });

  it('does not invent reserve inventory or suggest missing history is complete', () => {
    const data = fixture();
    data.state.executor.simulatedBodyRealizedBtcPnL = 8;
    assert.match(auditPaperFund(data, 100, 0.6).discrepancies[0], /net filled quantity/);
    data.state.executor.simulatedTotalBought = 200;
    assert.deepEqual(auditPaperFund(data, 100, 0.6), {
      status: 'INCOMPLETE', errors: ['Retained fills do not cover lifetime simulated quantities'], equity: null,
    });
  });

  it('can reconcile a full-position exit with no retained reserve and flag historical overdrafts', () => {
    const data = fixture();
    const e = data.state.executor;
    e.filledOrders[1] = { ...e.filledOrders[1], size: 100, pnl: 9.01 };
    e.simulatedTotalSold = 100;
    e.simulatedBodyRealizedPnL = 9.01;
    e.simulatedBodyRealizedBtcPnL = 0;
    assert.equal(auditPaperFund(data, 100, 0.6).status, 'RECONCILED');
    assert.ok(auditPaperFund(data, 40, 0.6).discrepancies.includes('Simulated cash balance went negative'));
  });

  it('rejects duplicate fills, missing net proceeds and live-state inputs', () => {
    const data = fixture();
    data.state.executor.filledOrders.push(data.state.executor.filledOrders[0]);
    assert.equal(auditPaperFund(data, 100, 0.6).status, 'INCOMPLETE');
    data.state.executor.filledOrders.pop();
    delete data.state.executor.filledOrders[1].pnl;
    assert.equal(auditPaperFund(data, 100, 0.6).equity, null);
    data.state.isDryRun = false;
    assert.throws(() => auditPaperFund(data, 100, 0.6), /dry-run snapshot/);
  });
});
