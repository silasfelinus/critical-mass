/**
 * An additional, strictly reducing cap on NEW quote-currency deployment.
 * The operator's maxUsdcDeployed remains the financial ceiling and accounting
 * base. Reducing exposure here does not sell held assets or cancel resting buys.
 * Older funds have no percentage field: they retain their historical 100% cap.
 */
function getEffectiveDeploymentCap(config) {
  const ceiling = config?.maxUsdcDeployed;
  const percent = config?.maxDeploymentPercent ?? 100;
  const fixedLimit = config?.fixedDeploymentLimit ?? 0;
  if (!Number.isFinite(ceiling) || ceiling < 0 ||
      !Number.isFinite(fixedLimit) || fixedLimit < 0 ||
      !Number.isInteger(percent) || percent < 0 || percent > 100) {
    return 0; // Fail closed if a malformed runtime config bypasses validation.
  }
  // A nonzero independent ceiling remains binding even when compounding or
  // automatic sizing raises maxUsdcDeployed. Zero preserves legacy behavior.
  const effective = Math.min(ceiling * percent / 100, fixedLimit || Infinity);
  return Math.floor((effective + Number.EPSILON) * 100) / 100;
}

/**
 * Convert gross quote headroom (including estimated entry commissions) to
 * order notional. Floor to quote cents; malformed fee estimates fail closed.
 * Actual exchange execution fees and quantity rounding remain authoritative.
 */
function feeReservedBuyNotional(grossBudget, feeRate) {
  if (!Number.isFinite(grossBudget) || grossBudget <= 0 ||
      !Number.isFinite(feeRate) || feeRate < 0 || feeRate > 0.1) return 0;
  const grossCents = Math.floor(grossBudget * 100 + 1e-9);
  return Math.floor(grossCents / (1 + feeRate) + 1e-9) / 100;
}

module.exports = { getEffectiveDeploymentCap, feeReservedBuyNotional };
