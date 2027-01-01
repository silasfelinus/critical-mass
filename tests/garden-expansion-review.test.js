'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validatePilotConfigUpdate } = require('../src/coinbase-live-pilot');

const marker = { version: 1, productId: 'DOGE-USD',
  portfolioId: '11111111-1111-4111-8111-111111111111', principal: 100, ceiling: 80 };
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-pilot-edit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'coinbase-live-pilot.json');
}
test('generic pilot edits reject changed identity, principal and raised/disabled ceiling without changing record', t => {
  const file = fixture(t);
  const original = JSON.stringify(marker);
  fs.writeFileSync(file, original);
  for (const updates of [{ depositedCapital: 200 }, { depositedCapital: 0 },
    { fixedDeploymentLimit: 81 }, { fixedDeploymentLimit: 0 }, { fixedDeploymentLimit: NaN },
    { livePilotPortfolioId: '' }, { livePilotPortfolioId: '22222222-2222-4222-8222-222222222222' },
    { productId: 'DOGE-USDC' }]) {
    assert.match(validatePilotConfigUpdate(file, updates), /Verified live pilot/);
  }
  for (const updates of [{ depositedCapital: 100 }, { fixedDeploymentLimit: 70 },
    { productId: 'DOGE-USD' }, { livePilotPortfolioId: marker.portfolioId }, { maxUsdcDeployed: 500 }]) {
    assert.equal(validatePilotConfigUpdate(file, updates), null);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});
test('initial setup remains possible; malformed records block protected edits only', t => {
  const file = fixture(t);
  assert.equal(validatePilotConfigUpdate(file, { depositedCapital: 100 }), null);
  fs.writeFileSync(file, 'not json');
  assert.match(validatePilotConfigUpdate(file, { depositedCapital: 200 }), /unreadable/);
  assert.equal(validatePilotConfigUpdate(file, { maxUsdcDeployed: 500 }), null);
  fs.writeFileSync(file, JSON.stringify({ ...marker, ceiling: 0 }));
  assert.match(validatePilotConfigUpdate(file, { fixedDeploymentLimit: 10 }), /invalid/);
});
test('read-only garden review validates positive quote cents and preserves ceiling gap', async () => {
  const { previewGardenExpansion } = await import('../admin/src/utils/gardenExpansion.mjs');
  const config = { depositedCapital: 100, fixedDeploymentLimit: 80 };
  assert.deepEqual(previewGardenExpansion(config, '25.50'), {
    ok: true, principal: 100, ceiling: 80, additional: 25.5, proposedPrincipal: 125.5, proposedCeiling: 105.5,
  });
  for (const amount of ['', '0', '-1', '1e3', '12.345', 'Infinity', '1extra', '90071992547409999']) {
    assert.equal(previewGardenExpansion(config, amount).ok, false, amount);
  }
  assert.equal(previewGardenExpansion({ ...config, fixedDeploymentLimit: 0 }, '10').ok, false);
  assert.deepEqual(config, { depositedCapital: 100, fixedDeploymentLimit: 80 });
});

test('flat and full config save boundaries reject bound principal before persistence or IPC', t => {
  const file = fixture(t);
  fs.writeFileSync(file, JSON.stringify(marker));
  const vm = require('node:vm');
  const module = { exports: {} };
  const routeFile = require.resolve('../src/routes/config-update');
  const mocks = {
    '../config-utils': {
      getRegimeConfig: () => ({}),
      getFundConfig: () => ({}),
      productIdMatchesPair: () => ({ ok: true }),
      updateFundConfig: () => assert.fail('validation must not save'),
    },
    '../migration': { resolveFundDataDir: () => path.dirname(file) },
    '../coinbase-live-pilot': require('../src/coinbase-live-pilot'),
    '../ipc/ipc-protocol': { IPC_CHANNELS: {} },
    '../config-validator': { validateAndSanitizeRegimeConfig: value => ({ valid: true, value, droppedKeys: [] }) },
    'node:path': path,
  };
  // Exercise the real shared route boundary; stub surrounding config/storage
  // services so this test cannot interact with an installed fund.
  vm.runInNewContext(fs.readFileSync(routeFile, 'utf8'), { module, require: name => {
    assert.ok(Object.hasOwn(mocks, name), name);
    return mocks[name];
  } });
  const prepare = module.exports.prepareConfigUpdate;
  const common = { exchange: 'coinbase', pair: 'DOGE-USD' };
  assert.equal(prepare({ ...common, updates: { depositedCapital: 200 } }).valid, false);
  assert.equal(prepare({ ...common, fullConfig: true, updates: {}, rawRegime: { depositedCapital: 200 } }).valid, false);
  assert.equal(prepare({ ...common, updates: { fixedDeploymentLimit: 70 } }).valid, true);
  assert.equal(prepare({ ...common, fullConfig: true, updates: { productId: 'DOGE-USDC' } }).valid, false);
  assert.equal(prepare({ ...common, exchange: 'gemini', updates: { depositedCapital: 200 } }).valid, true);
  assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(marker));
});
