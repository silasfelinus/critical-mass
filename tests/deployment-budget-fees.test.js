const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { feeReservedBuyNotional, getEffectiveDeploymentCap } = require('../src/deployment-budget');

describe('fee-reserved buy notional', () => {
  it('reserves fees against the cap and floors to cents', () => {
    assert.equal(feeReservedBuyNotional(5000, 0.009), 4955.4);
    assert.equal(feeReservedBuyNotional(2500, 0.009), 2477.7);
    assert.equal(feeReservedBuyNotional(100, 0.005), 99.5);
    assert.equal(feeReservedBuyNotional(10.019, 0), 10.01);
    assert.equal(feeReservedBuyNotional(1.15, 0), 1.15);
    for (const gross of [0.01, 1.15, 5.27, 15, 100, 2500, 5000]) {
      for (const fee of [0, 0.001, 0.005, 0.009, 0.1]) {
        const net = feeReservedBuyNotional(gross, fee);
        assert.ok(net * (1 + fee) <= gross + 1e-8);
      }
    }
  });

  it('fails closed for invalid or exhausted budget and invalid fee estimates', () => {
    for (const gross of [null, NaN, Infinity, -1, 0]) assert.equal(feeReservedBuyNotional(gross, 0.009), 0);
    for (const fee of [undefined, NaN, Infinity, -1, 0.9]) assert.equal(feeReservedBuyNotional(5000, fee), 0);
  });
});

describe('independent fixed deployment ceiling', () => {
  const { validateRegimeConfig, resolveRegimeConfig } = require('../src/config-utils');
  it('remains binding after capital growth and respects lower dynamic limits', () => {
    const config = { maxUsdcDeployed: 100, fixedDeploymentLimit: 100 };
    assert.equal(getEffectiveDeploymentCap(config), 100);
    config.maxUsdcDeployed = 5000;
    assert.equal(getEffectiveDeploymentCap(config), 100);
    assert.equal(feeReservedBuyNotional(getEffectiveDeploymentCap(config), 0.009), 99.1);
    config.maxUsdcDeployed = 80;
    assert.equal(getEffectiveDeploymentCap(config), 80);
    config.maxDeploymentPercent = 50;
    assert.equal(getEffectiveDeploymentCap(config), 40);
    config.maxDeploymentPercent = 0;
    assert.equal(getEffectiveDeploymentCap(config), 0);
  });
  it('preserves legacy behavior and rejects malformed or negative ceilings', () => {
    assert.equal(getEffectiveDeploymentCap({ maxUsdcDeployed: 5000 }), 5000);
    assert.equal(getEffectiveDeploymentCap({ maxUsdcDeployed: 5000, fixedDeploymentLimit: 0 }), 5000);
    assert.equal(resolveRegimeConfig({}, 'coinbase').fixedDeploymentLimit, 0);
    assert.equal(validateRegimeConfig({ fixedDeploymentLimit: 100 }).valid, true);
    for (const bad of [-1, Infinity, NaN, '100']) {
      assert.equal(getEffectiveDeploymentCap({ maxUsdcDeployed: 5000, fixedDeploymentLimit: bad }), 0);
      assert.equal(validateRegimeConfig({ fixedDeploymentLimit: bad }).valid, false);
    }
  });
});
