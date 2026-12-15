// @ts-check
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { DEFAULT_FEE_RATE_PER_SIDE } = require('../shared/fee-defaults.mjs');
const { createDryRunExecutor } = require('../src/dry-run-executor');

const baseConfig = (overrides = {}) => ({
  entryOffsetBps: 0,
  orderStaleMs: 60_000,
  tpUpdateThresholdPct: 0.5,
  holdbackRatio: 0.5,
  maxOpenOrders: 100,
  ...overrides,
});
const marketState = () => ({ lastPrice: 0, regime: 'NEUTRAL' });

// Entry fill + body TP placement; returns the body's stamped cost basis.
const bodyBasisFor = async (config) => {
  const exec = createDryRunExecutor('coinbase', config, marketState(), {}, 'BTC-USD');
  exec.setPriceIncrement(0.01);
  const entryPrice = 100_000;
  const placed = await exec.placeEntryBid(1000, entryPrice, entryPrice * 1.0001);
  assert.ok(placed.success);
  exec.checkEntryFills(placed.price);
  const tpRes = await exec.placeBodyTpOrder(placed.assetQty, 110_000, 'body-1');
  assert.ok(tpRes.success);
  return exec._test.getBodyByTpOrderId(tpRes.orderId).costBasis;
};

describe('fallback fee rate (shared/fee-defaults)', () => {
  it('is 10 bps per side', () => {
    assert.equal(DEFAULT_FEE_RATE_PER_SIDE, 0.001);
  });

  it('dry-run uses the default when feeRate is unset', async () => {
    const unset = await bodyBasisFor(baseConfig());
    const explicit = await bodyBasisFor(baseConfig({ feeRate: DEFAULT_FEE_RATE_PER_SIDE }));
    assert.ok(Math.abs(unset - explicit) < 1e-9, `unset ${unset} should equal explicit default ${explicit}`);
  });

  it('dry-run still honors an explicit feeRate of 0 (zero-fee dry run)', async () => {
    const zero = await bodyBasisFor(baseConfig({ feeRate: 0 }));
    // Entry notional only: no fee folded into the basis.
    assert.ok(Math.abs(zero - 1000) < 1e-6, `zero-fee basis ${zero} should equal entry notional 1000`);
  });
});

describe('exchange-specific regime fee configuration', () => {
  const { resolveRegimeConfig, validateRegimeConfig } = require('../src/config-utils');
  const { getDefaultFeeRatePerSide } = require('../shared/fee-defaults.mjs');

  it('uses a conservative Coinbase estimate without changing other exchanges', () => {
    assert.equal(getDefaultFeeRatePerSide('coinbase'), 0.009);
    assert.equal(resolveRegimeConfig({}, 'coinbase').feeRate, 0.009);
    assert.equal(resolveRegimeConfig({}, 'gemini').feeRate, 0.001);
    assert.equal(resolveRegimeConfig({}, 'cryptocom').feeRate, 0.001);
  });

  it('preserves explicit fee overrides, including zero', () => {
    for (const feeRate of [0, 0.005, 0.0075]) {
      assert.equal(resolveRegimeConfig({ regime: { feeRate } }, 'coinbase').feeRate, feeRate);
      assert.equal(validateRegimeConfig({ feeRate }).valid, true);
    }
    for (const feeRate of [-0.001, 0.9, Infinity, NaN, '0.009']) {
      assert.equal(validateRegimeConfig({ feeRate }).valid, false);
    }
  });

  it('includes the resolved Coinbase fee in simulated entry cost', async () => {
    const config = baseConfig({ feeRate: resolveRegimeConfig({}, 'coinbase').feeRate });
    const basis = await bodyBasisFor(config);
    assert.ok(Math.abs(basis - 1009) < 1e-6, `Coinbase entry basis ${basis} should include 0.9% fee`);
  });
});
