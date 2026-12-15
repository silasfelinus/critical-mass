const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createCoinbaseAdapter } = require('../src/adapters/coinbase/api');

let dir, keysPath, originalFetch;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-key-permissions-'));
  keysPath = path.join(dir, 'keys.json');
  const { privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  fs.writeFileSync(keysPath, JSON.stringify({ name: 'organizations/test/apiKeys/test-key', privateKey }));
  originalFetch = global.fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('Coinbase key permissions', () => {
  it('reads the authenticated key scope and returns only allowed fields', async () => {
    let calls = 0;
    global.fetch = async (url, init) => {
      calls++;
      assert.equal(new URL(url).pathname, '/api/v3/brokerage/key_permissions');
      assert.equal(init.method, 'GET');
      return { ok: true, status: 200, json: async () => ({
        can_view: true, can_trade: true, can_transfer: false,
        portfolio_uuid: 'test-portfolio', portfolio_type: 'CONSUMER', unexpected: 'ignored',
      }) };
    };
    assert.deepEqual(await createCoinbaseAdapter(keysPath).getKeyPermissions(), {
      canView: true, canTrade: true, canTransfer: false,
      portfolioId: 'test-portfolio', portfolioType: 'CONSUMER',
    });
    assert.equal(calls, 1);
  });
  it('rejects missing or non-boolean permissions and preserves explicit false', async () => {
    const adapter = createCoinbaseAdapter(keysPath);
    global.fetch = async () => ({ ok: true, status: 200, json: async () => ({
      can_view: true, can_trade: false, can_transfer: false,
    }) });
    assert.deepEqual(await adapter.getKeyPermissions(), {
      canView: true, canTrade: false, canTransfer: false, portfolioId: null, portfolioType: null,
    });
    for (const data of [{}, { can_view: true, can_trade: 'true', can_transfer: false }]) {
      global.fetch = async () => ({ ok: true, status: 200, json: async () => data });
      await assert.rejects(adapter.getKeyPermissions(), /invalid key permissions/);
    }
  });
});
