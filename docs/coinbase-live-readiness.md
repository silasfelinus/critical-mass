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

## DOGE-USD $100 execution pilot

In the updated Add Fund dialog, choose **Prepare $100 DOGE paper pilot**, then **Create Fund**. The preset locks the amount, pair and dry-run mode for that request. Use a new fund, not the existing BTC simulation. The user-selected funded allocation and independent ceiling are both 100 USD. The example request in [doge-pilot-fund.example.json](doge-pilot-fund.example.json) is for the existing Add Fund API, not a replacement for the application's entire config.json. It creates a disabled dry-run fund; it does not authorize live trading.

Coinbase product metadata observed on 2026-12-15: DOGE-USD spot, base increment 0.1 DOGE, base minimum 0.1 DOGE, quote/price increment 0.00001 USD, quote minimum 1 USD. Recheck these at runtime; a visible product is not evidence of account eligibility. The Coinbase adapter floors both quantities and price ticks from fetched product details.

Set the independent Fixed deployment limit to 100 in Risk Caps (in addition to deposited capital and normal deployment). The ordinary cap can grow with realized profits, but the new-buy ceiling will not follow it above 100. The limit is not a lifetime loss limit, does not liquidate existing holdings or cancel resting orders, and cannot replace a dedicated portfolio with only the pilot's funds. Automatic sizing and TP tuning are disabled in the example. The paper example uses $10 base entries and a $5 minimum to exercise multiple entries without immediately consuming the budget. Other strategy defaults are unchanged; this is an execution test, not a profitability prescription.

Before any live activation, confirm that the portfolio ID returned by the bot's own key is the dedicated pilot portfolio, and verify its USD and DOGE balances. Do not accidentally expose the rest of the account or the BTC paper experiment. Use the existing operator authentication and normal Add Fund/Config UI, or submit the example to the authenticated Add Fund route. Do not create a second DOGE-USD fund if one already exists; inspect its state first.

For an existing stopped Coinbase DOGE-USD fund with saved Dry Run enabled and exactly $100 deposited capital, Config → **Load paper pilot settings** stages the pilot parameters for review. Save Configuration persists them; Reset discards them. The action does not change deposited capital, the existing dynamic cap, deployment percentage, trading mode, or holdings, and does not start the fund. Review any previously configured lower limits before testing.


## Independent paper-run accounting gate

A simulation must not use the live fill ledger to derive its paper P&L or
open cost basis. The running dry-run engine and persisted dry-run snapshot
now derive those fields from the simulated executor and position. The APY
headroom reflects configured percentage and fixed deployment limits; it is
not the Coinbase account balance or a guarantee of quote cash availability.

Paper status now projects cash and inventory from fee-inclusive buy debits,
explicit sell credits, and filled quantities. Cash-realized profit subtracts
all acquisition cost of the closed body, while actual retained quantity is
net filled inventory minus active inventory. The historical strategy counters
remain diagnostic only; they are not cash. Restoring an old complete snapshot
reconstructs these values without modifying the original fill records or
re-pricing historical fees. The lifetime cash ledger survives bounded-history
rollover and restart. A legacy truncated or inconsistent snapshot is marked
UNAVAILABLE and cannot fund new simulated entries. Paper entries reserve
commission and pending bids against simulated cash, never the real wallet.
Paper principal changes are not modeled as transfers; archive the old run and
start a fresh cash-only run with the new principal instead.

Using a **copy** of the fund's per-fund `dry-run-state.json` from a consistent
backup, run the read-only reconciliation (substitute the original deposited
quote principal and a contemporaneous mark price):

```sh
node scripts/audit-paper-fund.js <copied-dry-run-state.json> <principal> <mark-price>
```

The audit assumes a cash-only initial allocation with no capital adjustments,
external inventory or transfers. It reconstructs buy debits and sell credits
from simulated fills, checks retained history against lifetime bought/sold
quantities, computes quote cash plus net asset at the mark, and compares that
with the strategy model. It also compares a same-principal buy-and-hold mark
from the first filled entry and reports static inventory price shocks. These
are estimates from simulation records, not actual exchange fills, and not a
replay of the strategy under falling prices. A truncated history, duplicate
or invalid fills, negative cash/inventory, or a discrepancy is a launch
blocker. For an upgraded snapshot, the independent replay also compares the persisted
cash ledger and canonical position projection; it still requires the full
retained fill history for independent verification. Exit 0 only means this limited reconciliation passed; it does not
approve live activation. The script never edits state, connects to an exchange,
or places an order.

Before enabling a live pilot, also verify fee-inclusive execution with actual
exchange fills; the paper executor fills whole orders when its price trigger
is crossed without reproducing queue position, volume, partial fills or
exchange rejection conditions. Run restart, duplicate-delivery, insufficient
balance, drawdown, and stop/cancel checks against the intended version using
mocked exchange responses. Verify a separately approved and funded portfolio
against the bot's own key, the independent deployment ceiling, and the exact
USD balance (not total portfolio value, existing DOGE or USDC). Preserve the
paper snapshot and the existing live state; never convert simulated holdings
or introduce new orders as part of this audit.

### Live pilot isolation (required operator gate)

Do not toggle an existing paper fund live against a portfolio holding assets
from other activities. Confirm the trading key is scoped to a dedicated
Coinbase portfolio; its permissions must be view/trade only, no transfer.
Check the intended portfolio ID from the bot's key, independently verify USD
availability and zero pre-existing DOGE and orders for a fresh pilot, and
verify the fixed deployment limit against the authorized pilot allocation.
The account-wide USD/DOGE balances alone cannot establish this isolation.
Never import or relabel simulated inventory into a live ledger. No successful
paper audit authorizes an exchange order, deposit, or live start.

For a fresh fixed-cap Coinbase paper fund, the live engine now requires the
explicit dedicated portfolio UUID in the fund's `regime.livePilotPortfolioId`
field before starting. The key must report the matching portfolio UUID, view
and trade permissions, and no transfer permission. On a new pilot, the
engine checks for the exact allocated quote cash, zero base assets and no
open product orders; incomplete reads fail closed. A local verification
record binds the live pilot to the original portfolio, principal and ceiling
and is rechecked on restart. Never manually delete or alter that record to
bypass the gate. Existing live activity must not be reassigned to a new
portfolio without a separate migration. The UUID is not the API key; keep
the dedicated portfolio's key in the existing secret storage. See Coinbase's
[portfolio key guide](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/guides/portfolios).
