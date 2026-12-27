'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { verifyCoinbaseLivePilot } = require('../src/coinbase-live-pilot');
const { validateRegimeConfig } = require('../src/config-utils');
const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const balance = available => ({ available, hold: 0, total: available });
const setup = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-pilot-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const markerPath = path.join(dir, 'marker.json');
  const calls = [];
  const adapter = {
    getKeyPermissions: async () => (calls.push('permissions'), { canView: true, canTrade: true, canTransfer: false, portfolioId: ID }),
    getAccountBalance: async currency => (calls.push(currency), balance(currency === 'USD' ? 100 : 0)),
    getOpenOrders: async () => (calls.push('orders'), []),
    placeOrder: () => assert.fail('preflight is read-only'),
  };
  const config = { livePilotPortfolioId: ID, depositedCapital: 100, fixedDeploymentLimit: 100, maxUsdcDeployed: 107 };
  const args = { adapter, config, productId: 'DOGE-USD', markerPath, hasPaperState: true, hasLiveActivity: false };
  return { args, calls, adapter, config, markerPath };
};
describe('Coinbase live pilot startup gate', () => {
  it('requires an explicit portfolio for a fresh fixed-cap paper fund; does not call exchange if omitted', async t => {
    const { args, calls, config } = setup(t);
    config.livePilotPortfolioId = '';
    assert.match((await verifyCoinbaseLivePilot(args)).error, /portfolio UUID/);
    assert.deepEqual(calls, []);
    assert.equal((await verifyCoinbaseLivePilot({ ...args, hasPaperState: false })).pilot, false);
    assert.equal(validateRegimeConfig({ livePilotPortfolioId: 'not-a-uuid' }).valid, false);
    assert.equal(validateRegimeConfig({ livePilotPortfolioId: ID }).valid, true);
  });
  it('requires exact pilot key identity and view/trade-only permission', async t => {
    const { args, adapter, markerPath } = setup(t);
    for (const overrides of [{ portfolioId: OTHER }, { canTransfer: true }, { canTrade: false }, { canView: false }]) {
      adapter.getKeyPermissions = async () => ({ portfolioId: ID, canView: true, canTrade: true, canTransfer: false, ...overrides });
      assert.match((await verifyCoinbaseLivePilot(args)).error, /bot key/);
      assert.equal(fs.existsSync(markerPath), false);
    }
  });
  it('blocks pre-existing DOGE, open orders, insufficient or overfunded quote, incomplete data and unknown balance', async t => {
    const { args, adapter, markerPath } = setup(t);
    for (const [doge, usd] of [[10,100],[0,11.9],[0,5530],[0,NaN]]) {
      adapter.getAccountBalance = async c => balance(c === 'DOGE' ? doge : usd);
      assert.equal((await verifyCoinbaseLivePilot(args)).success, false);
      assert.equal(fs.existsSync(markerPath), false);
    }
    adapter.getAccountBalance = async c => balance(c === 'DOGE' ? 0 : 100);
    for (const orders of [[{ orderId: 'existing' }], Object.assign([], { incomplete: true })]) {
      adapter.getOpenOrders = async () => orders;
      assert.equal((await verifyCoinbaseLivePilot(args)).success, false);
    }
  });
  it('persists only a local identity/cap binding, repeats key check on restart and rejects a different portfolio or higher ceiling', async t => {
    const { args, adapter, calls, config, markerPath } = setup(t);
    const result = await verifyCoinbaseLivePilot(args);
    assert.equal(result.success, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(markerPath)), { version: 1, productId: 'DOGE-USD', portfolioId: ID, principal: 100, ceiling: 100 });
    calls.length = 0;
    assert.equal((await verifyCoinbaseLivePilot({ ...args, hasLiveActivity: true })).success, true);
    assert.deepEqual(calls, ['permissions']);
    config.livePilotPortfolioId = OTHER;
    assert.match((await verifyCoinbaseLivePilot({ ...args, hasLiveActivity: true })).error, /differs/);
    config.livePilotPortfolioId = ID;
    config.depositedCapital = 200;
    config.fixedDeploymentLimit = 200;
    assert.match((await verifyCoinbaseLivePilot({ ...args, hasLiveActivity: true })).error, /differs/);
    config.depositedCapital = config.fixedDeploymentLimit = 100;
    adapter.getKeyPermissions = async () => { throw new Error('secret should not be repeated'); };
    assert.match((await verifyCoinbaseLivePilot({ ...args, hasLiveActivity: true })).error, /verification failed/);
  });
  it('does not attach an existing live ledger to a newly selected pilot', async t => {
    const { args, markerPath } = setup(t);
    assert.match((await verifyCoinbaseLivePilot({ ...args, hasLiveActivity: true })).error, /existing live ledger/);
    assert.equal(fs.existsSync(markerPath), false);
  });
});

// Verify admission at the actual engine boundary, not only the pure preflight.
it('rejects a fresh paper-to-live engine start before recovery or market access', async t => {
  const { createRegimeEngine } = require('../src/regime-engine');
  const { getStateFile } = require('../src/dry-run-state');
  const pair = '__pilot_start_gate__';
  const paperPath = getStateFile('coinbase', pair);
  fs.mkdirSync(path.dirname(paperPath), { recursive: true });
  fs.writeFileSync(paperPath, '{}'); // presence of existing paper data is enough
  t.after(() => fs.rmSync(path.dirname(paperPath), { recursive: true, force: true }));
  const eng = createRegimeEngine('coinbase', pair, { dryRun: false, productId: 'DOGE-USD' }, {});
  t.after(() => eng._test.clearTimers());
  Object.assign(eng._getConfig(), { depositedCapital: 100, fixedDeploymentLimit: 100, maxUsdcDeployed: 107, livePilotPortfolioId: '' });
  eng._test.setAdapter({ getProductDetails: async () => assert.fail('startup must fail before exchange recovery') });
  const first = await eng.start();
  assert.equal(first.success, false);
  assert.match(first.error, /portfolio UUID/);
  eng._getConfig().livePilotPortfolioId = ID;
  eng._test.setAdapter({ getKeyPermissions: async () => ({ canView: true, canTrade: true, canTransfer: false, portfolioId: OTHER }),
    getProductDetails: async () => assert.fail('wrong portfolio must fail before exchange recovery') });
  const second = await eng.start();
  assert.match(second.error, /bot key/);
});
