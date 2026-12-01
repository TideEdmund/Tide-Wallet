# Agent trading: plans, orders, report, trading session

An agent can ask the wallet to run a **plan** (DCA, rebalance, recurring payment) or place an **order** (limit, take-profit, stop-loss). The owner approves each plan or order **once**; after that the wallet runs the steps itself, and **every step goes through all the rails**, exactly like a single `tide_swap` or `tide_propose`.

Source of truth: `extension/src/core/trading.js` (pure checks and arithmetic) and the trading part of `extension/src/core/engine.js`. Agent-side calls: [AGENT-API.md](AGENT-API.md). Rails and codes: [RAILS.md](RAILS.md).

> [!IMPORTANT]
> Trading is a tool, not a strategy. Tide Wallet does not predict prices and makes no promise of returns. Plans and orders can lose money. The wallet is **not externally audited yet**. Agents trade on **EVM networks only**. Not financial advice.

## The model in one table

| | Plan | Order |
|---|---|---|
| Types | `dca`, `rebalance`, `recurring_payment` | `limit_buy`, `limit_sell`, `take_profit`, `stop_loss` |
| Approval | owner approves once (15 min to answer, then `expired`) | owner approves once; or none, if under *Orders without approval* |
| Runs | on schedule, checked every minute (`chrome.alarms`); first step right after approval | price checked every minute; fires on the trigger |
| Each step | all rails, plan budget | all rails |
| Limits | budget (hard cap), `until` (≤ 1 year), `maxRuns` (1–1000) | `expiresAt` (≤ 90 days, default 7) |
| Ends | `completed` (runs, date or budget), `cancelled`, paused | `filled`, `cancelled`, `expired`, `failed`, `rejected` |

Limits per wallet: 200 plans, 300 orders, 20 open per agent.

## Plans

```js
await window.tide.request({ method: 'tide_plan', params: {
  type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 },
  schedule: { everySec: 86400 }, maxRuns: 30, budget: 150, source: 'DefiLlama', what: 'daily DCA' } });
// -> { verdict: 'needs_approval', planId, expiresAt }  or  { verdict: 'refused', rail, code, message }
```

| Type | `params` | Each step |
|---|---|---|
| `dca` | `{chain, from, to, amount}` | swap `amount` of `from` into `to` |
| `rebalance` | `{chain, targets: {ETH: 50, USDC: 50}, tolerancePct: 5, maxStepUsd}` | if a coin is outside target ± tolerance, **one** swap from the most overweight to the most underweight coin, at most `maxStepUsd` |
| `recurring_payment` | `{chain, to, amount}` | pay `amount` USDC (official address) to an address on the agent's allow-list |

- **Schedule:** `{everySec}` from 60 s to 90 days, or a string: `'1m' '5m' '15m' '1h' '4h' '1d' '7d' '30d'`.
- **End:** `until` (ms, at most one year ahead) and/or `maxRuns` (1–1000). Without either, at most one year.
- **Budget (USD):** a **hard cap** for the whole plan. A step that would cross it is not executed and the plan ends (`completed`, `endReason: 'budget'`).

**When the agent proposes a plan**, the wallet checks what it can check in advance: `<switch>`; `<chart>` (network, *Can swap*, coins, pairs, allow-list address); `<sounding>` (source); `<buoy>` (one step against the per-payment limit, the day line and the daily trade volume). A refusal comes back at once and no plan is created. Otherwise the owner sees a plan card (what, how much, how often, total budget, until when) and approves or rejects it.

**While a plan runs**, each step runs every rail again. A refused step is skipped and logged in the plan history and in Activity (identical refusals in a row collapse into one line with a counter); the plan continues.

**Three refusals in a row pause the plan.** Three rail refusals in a row (not counting `<switch>` refusals such as a paused agent, working hours or cooldown) pause the plan by itself. Killing an agent cancels its plans and orders.

**Missed runs.** If the browser was closed or the wallet locked (and no trading session covered the plan), missed runs are caught up **once** at the next opportunity; the rest are skipped and counted as `missed`. The schedule stays on its own grid.

## Orders

```js
await window.tide.request({ method: 'tide_order', params: {
  type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 10, triggerPrice: 2900,
  expiresAt: Date.now() + 864e5, source: 'DefiLlama' } });
```

- `pair` is `'BASE/QUOTE'`; the price is QUOTE per 1 BASE.
- `amount` is in the coin the agent **gives**: QUOTE for `limit_buy`, BASE for `limit_sell`, `take_profit`, `stop_loss`.
- `limit_buy` and `stop_loss` fire at price **≤** `triggerPrice`; `limit_sell` and `take_profit` at **≥**.
- `expiresAt`: at most 90 days ahead, default 7 days. Optional `slippageBps` (up to the agent's max slippage).

**Approval.** The owner approves an order once. If the owner turned on *Orders without approval* (`orderAutoUsd`), an order worth no more than that amount **and** no more than the approval threshold becomes active at once (`verdict: 'allowed', status: 'active'`).

**Watching.** The wallet checks the price every minute (DefiLlama on mainnets; on test networks the reference price, else the pool). On the trigger it swaps through all rails, including the pool-price check against DefiLlama (`PRICE_DEVIATION`).

**Temporary vs final refusals.** `COOLDOWN`, `OUTSIDE_HOURS`, `PRICE_DEVIATION`, `NO_QUOTE`, `NO_REF_PRICE`, `PAUSED`, `EXPIRED`, `DRAWDOWN_STOP`, `SLIPPAGE`, `BUSY`, `RPC`, `NONCE`, `LOCKED` keep the order active; it tries again at the next check. Other refusals (for example `LINE_REACHED`, `FUNDS`) mark it `failed`.

Statuses: `pending` → `active` → `filled` | `cancelled` | `expired` | `failed` | `rejected`; `paused` (by the owner or *Stop all agents*).

## Trading rails

Agent card → **Trading**. Defaults are off or conservative; templates set them as below. Templates still turn swaps on only in *Open*; the narrow Careful / Standard values apply if the owner turns *Can swap* on.

| Rail field | Default | Careful | Standard | Open | Refusal |
|---|---|---|---|---|---|
| Max slippage (`maxSlippageBps`) | 50 (0.5 %) | 30 | 50 | 100 | `<sounding>` `SLIPPAGE_LIMIT` |
| Position limit (`positionLimitPct`) | off | 20 % | 35 % | 60 % | `<buoy>` `POSITION_LIMIT` |
| Daily trade volume (`tradeDailyUsd`) | off | 20 USD | 100 USD | 500 USD | `<buoy>` `TRADE_VOLUME_REACHED` |
| Cooldown (`cooldownSec`) | off | 900 s | 300 s | 60 s | `<switch>` `COOLDOWN` |
| Allowed pairs (`pairs`) | any pair of the swap list | — | — | — | `<chart>` `PAIR_NOT_ALLOWED` |
| Drawdown stop (`drawdownPct`) | off | 5 % | 10 % | 20 % | `<switch>` `DRAWDOWN_STOP` |
| Pool price guard (`deviationPct`) | 2 % | 1 % | 2 % | 3 % | `<sounding>` `PRICE_DEVIATION` |
| No reference price (`noRefPrice`) | `auto` | `auto` | `auto` | `auto` | `<sounding>` `NO_REF_PRICE` |
| Orders without approval (`orderAutoUsd`) | off | off | off | 25 USD | — |

Definitions:

- **Agent portfolio** — the coins of the agent's swap list, on its networks, on its account, at wallet prices. Stablecoins (USDC) are not limited by the position limit: the agent can always go back to cash.
- **Position limit** — refused if, **after** the trade, one coin would be more than X % of the agent portfolio.
- **Daily trade volume** — a separate line for swaps only (resets 00:00 UTC). Swaps **also** count toward the normal day / week / month lines together with payments: a trade must pass both.
- **Pool price guard** — the rate implied by the pool quote vs. the DefiLlama reference: `|implied / (price_from / price_to) − 1| × 100 > deviationPct` → refused.
- **No reference price** — `auto`: refuse on mainnets, allow on test networks; `refuse`; `allow`.
- **Drawdown** — value of the portfolio coins now vs. the value of **the same coins** at prices 24 h ago (from DefiLlama's 24 h change): `before = Σ usd / (1 + ch24/100)`, `drop = 1 − now / before`. Deposits and withdrawals by the owner do not trigger it. Checked before every trade and every minute for agents with running plans or orders. When it fires: the agent pauses itself, waiting approvals are cancelled, the owner gets an Activity entry and a notification, and **every** request of that agent (payments too) gets `DRAWDOWN_STOP` until the owner resumes it.

No trading rail weakens an older rail: they only add refusals.

## P&L report (`tide_report`)

The report covers 7 or 30 days (UTC) for one agent; a site sees only its own agent.

| Field | Meaning |
|---|---|
| `paidUsd` | payments in USD |
| `swapVolumeUsd` | swap volume in USD |
| `realizedUsd` | realized P&L, **FIFO** |
| `unrealizedUsd` | open lots at current prices minus their cost |
| `positions` | open lots per coin: amount, cost, price, value, P&L |
| `best`, `worst` | up to 3 best and worst trades |
| `refusals` | `byRail` and `byCode` |
| `series[]` | per day: `paid`, `swaps`, `realized`, `cum` |

**Method.** Each swap is a sale of `from` (proceeds = the swap's USD value at the time of the trade, from the pool quote; USDC = 1 USD) and a purchase of `to` (cost = the same USD value). Stablecoins are cash and have no lots. Sales consume the oldest lots first (FIFO). **Network fees are not included.** If the agent sells a coin it never bought (the owner put it there), the cost of that part is unknown: its P&L is 0 and the trade is marked `unmatched`.

## Trading session: "Run without me"

Auto-lock (5–60 min) wipes the recovery phrase from memory. Without a session, a plan or order then waits until the owner unlocks. A trading session lets **already approved** plans and orders keep running while the owner is away.

**Start.** Card of a running plan or order → **Run without me** → 1 h / 4 h / 8 h / *until the plan ends* (hard cap 24 h) → **password again** (checked against the encrypted vault, with the same wrong-password back-off).

**Lease model.**

- At start the wallet derives **only the private keys of the accounts whose agents have running, approved plans or orders** and keeps them as a lease `{keys: {walletId: key}, until, startedAt, planIds, orderIds}` in `chrome.storage.session` (extension pages only, `TRUSTED_CONTEXTS`; content scripts and sites cannot read it) and in service-worker memory.
- **No recovery phrase and no password are in the lease.** On disk there is only a key-less marker ("a session was running", a timestamp) so Activity can show that it ended when the browser closed.
- Auto-lock still works: the phrase is wiped as usual; the lease is not. Everything the owner does (balances, send, swap, approvals, new plans or orders, bigger budgets, rail changes, connecting sites, showing the phrase) still requires unlocking. Agent sites see a locked wallet (`LOCKED`) and cannot create new plans or orders.
- Every minute the trade tick takes **only** the plans and orders whose ids are in the lease and signs with the key of **their** account (the key's address is checked against the agent's account). Steps take the same path as with an unlocked wallet, so **all rails, plan budgets and lines apply unchanged**. A plan or order approved after the session started is not covered.

**Visibility.** Toolbar badge "▶" with the tooltip "agents trading until HH:MM" (waiting requests take priority with a red count); a banner on the home and lock screens with **End**; a line on the plan or order card; a notification for each executed step and each new refusal (repeated identical refusals → one notification, still counted); start and end lines in Activity.

**The session ends** (keys dropped, Activity line; plans and orders stay as they are and resume after unlock with one catch-up run) when:

- the time is up;
- no covered plan or order is running any more (completed, cancelled, expired, paused, agent killed or drawdown-stopped; a plan paused after three refusals);
- the owner presses *Stop all agents*;
- the owner presses **End** (home, card or lock screen; no password needed, it is the safe direction);
- a new session replaces it;
- **the browser closes** (Chrome clears session memory).

With several covered agents, a drawdown stop or pause of one does not end the session for the others; the key of an account with nothing covered left running is dropped at once.

**Limits, honestly.**

- Chrome must be **running** (the window may be minimised) and the computer **awake**. During sleep or with the browser closed, alarms do not fire; missed work is caught up once.
- Closing the browser ends the session.
- Malware on the computer that can read browser memory is out of scope, as it is for an unlocked wallet.
- Keys are JavaScript strings: "dropping" them means removing every reference (the lease object is cleared and session storage is deleted), not overwriting bytes in memory.

The agent site sees no difference: `window.tide` has no session methods; the only effect is that steps of already approved plans and orders also run while the wallet is locked.

## Owner controls

- Pause or resume an agent, a plan or an order at any time.
- **Stop all agents** pauses every agent and every running plan and order, cancels waiting approvals and ends the trading session.
- The wallet chat can show P&L (`show_agent_pnl`) and explain refusals, but only proposes; changes happen on the owner's click.
