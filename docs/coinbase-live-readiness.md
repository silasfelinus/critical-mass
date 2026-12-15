# Coinbase live-readiness checklist

This is an operator checklist for an existing installation. None of the checks below authorizes an order, transfer, credential change, or live activation. Passing automated tests is not a substitute for checking the running gateway and engine.

## 1. Preserve the simulation

- Back up the existing installation using its supported backup workflow; keep the original simulation and configuration.
- Follow [UPGRADE.md](../UPGRADE.md) for a controlled upgrade. Never edit state files while an associated engine is running.
- Create a separate disabled dry-run fund if a new pair is needed. Do not relabel an existing simulated position as another product or treat paper holdings as real inventory.
- Reconcile the simulation's displayed balances, trade history, cost basis, and open positions before treating its results as evidence. Paper fills do not establish live execution quality.

## 2. Check the credential boundary

- In the Coinbase account, identify which portfolio contains funds intended for the bot and which contains other holdings.
- In Critical Mass, use API Keys → Test Connection. Compare the returned portfolio ID with the intended trading portfolio; a successful balance read alone does not establish isolation.
- The bot's key should be scoped to that portfolio, with View and Trade permissions and Transfer disabled. If scope or permissions cannot be verified, do not consider this check complete.
- Account and credential creation, changes, and fund movements require explicit operator approval. Never paste credentials into an issue, PR, or chat.

## 3. Verify the exact fund and saved settings

- Confirm the exchange product ID and quote currency, not just the base asset. BTC-USD and BTC-USDC are different configured products. Use the connection test and fund status to verify the matching quote balance; do not assume that USD will satisfy a USDC budget.
- In Config, use Coinbase spot fees → Check Coinbase fee tier. Compare the current maker/taker rates with the editable fee estimate; the lookup does not save settings.
- Review deposited capital, maximum deployment and deployment percentage. The effective cap is the maximum deployment multiplied by the deployment percentage; it limits new buys, not an exact target exposure or a guarantee against losses. Existing positions and resting orders are not liquidated or cancelled merely by reducing the percentage.
- The entry budget reserves estimated commission. Actual fees, asset increments and exchange rounding may differ.
- Review whether automatic sizing, profit reinvestment, and other dynamic settings can change capital limits after initialization; a starting limit is not a portfolio isolation mechanism.

## 4. Exercise the paper fund

- Confirm the running engine actually reports dry-run mode, not merely the saved toggle.
- Check entry and ladder previews, insufficient-balance handling, fee-inclusive cost, TP estimates, partial-fill recovery, duplicate delivery, restart behavior, and transaction history.
- Compare the ledger's quantities and fees with the dashboard. Record any differences and resolve them before relying on the results.
- Record the test period and market regime; a successful simulation does not demonstrate profitability.

## 5. Human gate

No live start until the operator has confirmed the intended portfolio, credential scope, quote currency, saved configuration, runtime mode, and acceptable risk limits. Verify the running version and preserve the old simulation. This checklist deliberately does not prescribe an investment allocation, entry price, or live order.
