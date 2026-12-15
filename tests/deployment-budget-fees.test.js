const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { feeReservedBuyNotional } = require('../src/deployment-budget');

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
