'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getEffectiveDeploymentCap } = require('./deployment-budget');
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const blocked = error => ({ success: false, error: `Live pilot blocked: ${error}` });
const sameId = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const validAmount = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;

// A persisted binding prevents switching an established pilot ledger to a
// different exchange portfolio or silently increasing its approved principal.
// This records local verification; it is NOT a trade or funding authorization.
async function verifyCoinbaseLivePilot({ adapter, config, productId, markerPath, hasPaperState, hasLiveActivity }) {
  const markerExists = fs.existsSync(markerPath);
  const requested = markerExists || !!config.livePilotPortfolioId ||
    (hasPaperState && config.fixedDeploymentLimit > 0 && !hasLiveActivity);
  if (!requested) return { success: true, pilot: false };
  const portfolioId = config.livePilotPortfolioId;
  const principal = config.depositedCapital;
  const ceiling = config.fixedDeploymentLimit;
  if (!UUID.test(portfolioId || '')) return blocked('set the dedicated portfolio UUID before enabling live mode');
  if (!validAmount(principal) || principal <= 0 || !validAmount(ceiling) || ceiling <= 0 || ceiling > principal ||
      getEffectiveDeploymentCap(config) <= 0) return blocked('an explicit funded principal and a positive independent ceiling are required');
  let marker = null;
  if (markerExists) {
    try { marker = JSON.parse(fs.readFileSync(markerPath, 'utf8')); }
    catch { return blocked('local portfolio verification record is unreadable'); }
    if (marker?.version !== 1 || marker.productId !== productId || !sameId(marker.portfolioId, portfolioId) ||
        !validAmount(marker.principal) || !validAmount(marker.ceiling) || Math.abs(marker.principal - principal) > 0.000001 ||
        ceiling > marker.ceiling) return blocked('portfolio, principal or ceiling differs from the verified pilot');
  } else if (hasLiveActivity) return blocked('an existing live ledger or position cannot be silently assigned to a new pilot portfolio');

  try {
    const perms = await adapter.getKeyPermissions();
    if (!perms?.canView || !perms?.canTrade || perms.canTransfer !== false || !sameId(perms.portfolioId, portfolioId)) {
      return blocked('the bot key must match the dedicated portfolio with view/trade and no transfer permission');
    }
    // First start (or no evidence that any previous start reached live order
    // admission): prove the designated portfolio has only its pilot quote cash
    // for this product, no prior base balance and no open orders. On restart of
    // an active pilot, the existing live recovery path reconciles the ledger.
    if (!hasLiveActivity) {
      const [base, quote] = productId.split('-');
      if (!base || !quote) return blocked('invalid spot product');
      const [baseBalance, quoteBalance, openOrders] = await Promise.all([
        adapter.getAccountBalance(base), adapter.getAccountBalance(quote), adapter.getOpenOrders(productId),
      ]);
      const validBalance = b => b && ['available', 'hold', 'total'].every(k => validAmount(b[k]));
      if (!validBalance(baseBalance) || !validBalance(quoteBalance) || !Array.isArray(openOrders) || openOrders.incomplete) {
        return blocked('portfolio balances or open orders could not be completely verified');
      }
      if (baseBalance.total !== 0 || baseBalance.available !== 0 || baseBalance.hold !== 0 || openOrders.length) {
        return blocked('fresh pilot must have no pre-existing base asset or open product orders');
      }
      if (quoteBalance.available + 1e-8 < principal || quoteBalance.total > principal + 0.01 || quoteBalance.hold > 0.01) {
        return blocked('fresh pilot quote cash must match its explicitly allocated principal');
      }
    }
    if (!marker) {
      fs.mkdirSync(path.dirname(markerPath), { recursive: true });
      // Exclusive create; a corrupt or conflicting marker blocks rather than
      // silently replacing the original verification. Never store the key.
      marker = { version: 1, productId, portfolioId, principal, ceiling };
      const fd = fs.openSync(markerPath, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify(marker) + '\n'); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
    }
    return { success: true, pilot: true, marker };
  } catch {
    // Avoid emitting upstream errors that can include credentials or headers.
    return blocked('dedicated portfolio verification failed');
  }
}


// Generic config saves cannot amend a verified pilot's authorization record.
// Missing record permits initial setup; corrupt/unreadable records fail closed.
const PILOT_CONFIG_FIELDS = ['productId', 'livePilotPortfolioId', 'depositedCapital', 'fixedDeploymentLimit'];
const hasPilotConfigFields = updates => PILOT_CONFIG_FIELDS.some(field => Object.hasOwn(updates, field));
function validatePilotConfigUpdate(markerPath, updates) {
  if (!hasPilotConfigFields(updates)) return null;
  let marker;
  try { marker = JSON.parse(fs.readFileSync(markerPath, 'utf8')); }
  catch (err) {
    if (err.code === 'ENOENT') return null;
    return 'Live pilot configuration blocked: verification record is unreadable.';
  }
  if (marker?.version !== 1 || typeof marker.productId !== 'string' || !marker.productId ||
      !UUID.test(marker.portfolioId || '') || !validAmount(marker.principal) || marker.principal <= 0 ||
      !validAmount(marker.ceiling) || marker.ceiling <= 0 || marker.ceiling > marker.principal) {
    return 'Live pilot configuration blocked: verification record is invalid.';
  }
  const has = field => Object.hasOwn(updates, field);
  const conflicts =
    (has('productId') && updates.productId !== marker.productId) ||
    (has('livePilotPortfolioId') && !sameId(updates.livePilotPortfolioId, marker.portfolioId)) ||
    (has('depositedCapital') && (!validAmount(updates.depositedCapital) ||
      Math.abs(updates.depositedCapital - marker.principal) > 0.000001)) ||
    (has('fixedDeploymentLimit') && (!validAmount(updates.fixedDeploymentLimit) ||
      updates.fixedDeploymentLimit <= 0 || updates.fixedDeploymentLimit > marker.ceiling));
  return conflicts ? 'Verified live pilot capital or identity cannot be changed through Config. Use Expand Garden to review requirements; no expansion is authorized here.' : null;
}

module.exports = { verifyCoinbaseLivePilot, validatePilotConfigUpdate, hasPilotConfigFields, UUID };
