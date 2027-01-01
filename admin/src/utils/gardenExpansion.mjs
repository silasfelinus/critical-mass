// Read-only arithmetic for reviewing a potential pilot authorization.
// This is not a wallet balance, deployment permission or order calculation.
export function previewGardenExpansion(config, value) {
  const principal = config?.depositedCapital
  const ceiling = config?.fixedDeploymentLimit
  const money = n => typeof n === 'number' && Number.isFinite(n) && n > 0 &&
    Number.isSafeInteger(Math.round(n * 100)) && Math.abs(n * 100 - Math.round(n * 100)) < 0.000001
  if (!money(principal) || !money(ceiling) || ceiling > principal) {
    return { ok: false, error: 'A valid recorded principal and fixed ceiling are required.' }
  }
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value) ||
      !money(Number(value))) {
    return { ok: false, error: 'Enter a positive amount in the fund quote currency (up to two decimal places).' }
  }
  const cents = n => Math.round(n * 100)
  const newPrincipal = cents(principal) + cents(Number(value))
  const newCeiling = cents(ceiling) + cents(Number(value))
  if (!Number.isSafeInteger(newPrincipal) || !Number.isSafeInteger(newCeiling)) {
    return { ok: false, error: 'Amount exceeds the supported precision.' }
  }
  return { ok: true, principal, ceiling, additional: Number(value),
    proposedPrincipal: newPrincipal / 100, proposedCeiling: newCeiling / 100 }
}
