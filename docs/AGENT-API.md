# Agent API: `window.tide`

An agent is a web page (https, or localhost while developing). The page **proposes** payments, swaps, plans and orders. The wallet moves the money, and only inside the rails the owner set. Server-side and LLM agents use the same methods through the SDK, the local bridge or the MCP server: see [sdk/README.md](../sdk/README.md).

Source of truth: `extension/src/inpage.js`, `extension/src/content.js`, `extension/src/bg.js`, `extension/src/core/engine.js`. The most detailed (Russian) developer notes are in [extension/AGENTS.md](../extension/AGENTS.md).

> [!NOTE]
> **Agents work on EVM networks only** in this version. `chain: 'bitcoin' | 'solana' | 'tron' | 'stellar'` in any agent method answers `BAD_ARG` ("Agents work on EVM networks only in this version…"). Agents start on the test networks (`base-sepolia`, `sepolia`); the owner turns mainnets on per agent. See [NETWORKS.md](NETWORKS.md).

## Connecting (how `window.tide` appears)

Tide Wallet does **not** inject into every site; there are no static content scripts.

1. The owner opens your page and, in the wallet: **Menu → Connected sites → Connect this site** (the active tab's address is filled in when Chrome provides it).
2. Chrome asks for permission for exactly that origin. The wallet registers its bridge for that origin only and inserts it into open tabs of the site (bridge first, then provider), so `window.tide` appears without a reload.
3. Your page calls `tide_connect`; the owner decides in the panel (rails template Careful / Standard / Open, access time). If the panel is closed, a system notification with buttons appears.
4. Disconnecting the site, killing its agent or rejecting the connection removes the bridge and the Chrome permission.

If the bridge is still on the page but the owner removed the site, `tide_connect` answers `SITE_NOT_ALLOWED`.

```js
function tide() {
  return window.tide ? Promise.resolve(window.tide)
    : new Promise(r => window.addEventListener('tide#initialized', () => r(window.tide), { once: true }));
}
const t = await tide();
const r = await t.request({ method: 'tide_connect', params: { name: 'Shopping bot', reason: 'buys data feeds' } });
```

`window.tide` is a frozen object `{ isTide: true, version: '1', request }`. `request()` **always resolves**: errors come back as `{ ok: false, code, message }`, rail decisions as a `verdict`. A complete example page: [`extension/examples/agent.html`](../extension/examples/agent.html).

## Methods (15)

| Method | params | Answer |
|---|---|---|
| `tide_x402` | `{url, header?, body?, what?}` | API payment (x402): `{verdict:'allowed', payment:{header, value}, receipt}` · `needs_approval` · `refused` (see *API payments* below) |
| `tide_connect` | `{name?, reason?}` | `{status:'pending', requestId, expiresAt}` (owner decides; the request lives 5 min) · `{status:'connected', agent}` · `SITE_NOT_ALLOWED` |
| `tide_info` | — | `{connected, pending, allowed, locked, agent?}` |
| `tide_propose` | `{chain, asset:'USDC', amount, to, source, what}` | `{verdict:'allowed', receipt:{hash,…}}` · `{verdict:'refused', rail, code, message}` · `{verdict:'needs_approval', approvalId, expiresAt}` |
| `tide_swap` | `{chain, from, to, amount, source, what, slippageBps?}` | the same three answers; `receipt:{kind:'swap', from, to, amount, receive, minOut, slippageBps, usd, hash, …}` |
| `tide_check` | `{type:'pay', chain, asset?, amount, to, source}` or `{type:'swap', chain, from, to, amount, source}` | `{check:true, verdict:'allowed'\|'refused'\|'needs_approval', rail?, code?, message}` — dry run, sends nothing |
| `tide_status` | `{approvalId}` | `{status:'pending'\|'approved'\|'cancelled'\|'expired', receipt?}` (payments and swaps) |
| `tide_disconnect` | — | `{ok:true}` |
| `tide_plan` | `{type:'dca'\|'rebalance'\|'recurring_payment', params, schedule, until?, maxRuns?, budget, source, what?}` | `{verdict:'needs_approval', planId, expiresAt}` · `{verdict:'refused', rail, code, message}` |
| `tide_plans` | — | `{plans:[…]}` — own agent only: status, budget, spent, next run, last 10 history entries |
| `tide_plan_cancel` | `{planId}` | `{ok:true, status:'cancelled'}` |
| `tide_order` | `{type:'limit_buy'\|'limit_sell'\|'take_profit'\|'stop_loss', chain, pair:'ETH/USDC', amount, triggerPrice, expiresAt?, slippageBps?, source, what?}` | `{verdict:'needs_approval', orderId, expiresAt}` · `{verdict:'allowed', orderId, status:'active'}` (within *Orders without approval*) · `{verdict:'refused', rail, code, message}` |
| `tide_orders` | — | `{orders:[…]}` — own agent only: status, last price, `fill`, history |
| `tide_order_cancel` | `{orderId}` | `{ok:true, status:'cancelled'}` |
| `tide_report` | `{days?: 7\|30}` | `{paidUsd, swapVolumeUsd, realizedUsd, unrealizedUsd, positions, best, worst, refusals:{byRail, byCode}, series[]}` (FIFO, see [TRADING.md](TRADING.md)) |

### The `agent` object (`tide_info`, `tide_connect`)

```
{ name, dailyLine, spentToday, remaining, approveAbove, chains[], requireSource, paused, asset: 'USDC',
  allowlist: [{chain, address, label}], canSwap, swapTokens: {[chain]: string[]}, swapSlippageBps,
  perTxLimit, weekLine, spentWeek, monthLine, spentMonth, hours: {from, to} | null, accessUntil, timelockSec, trading }

trading: { maxSlippageBps, positionLimitPct, tradeDailyUsd, tradedToday, cooldownSec, lastTradeAt, pairs[],
           drawdownPct, deviationPct, noRefPrice: 'auto' | 'refuse' | 'allow', orderAutoUsd, drawdownStopped }
```

- `null` means a limit is off (`perTxLimit`, `weekLine`, `monthLine`, trading fields).
- `hours` are the owner's local time (`"09:00"`–`"21:00"`; a window may cross midnight).
- `accessUntil`: ms since epoch, or `null` ("until I stop it").
- `swapSlippageBps`: default swap slippage = the smaller of 0.5 % and `trading.maxSlippageBps`.
- Limits change. Read `tide_info` instead of caching them; a refusal with a code is a normal answer.

## Payments: `tide_propose`

```js
const r = await t.request({ method: 'tide_propose', params: {
  chain: 'base-sepolia', asset: 'USDC', amount: 12, to: '0x…', source: 'price feed', what: 'dataset licence' } });
```

- Asset: **USDC only**, at the official Circle address of the network (on Arc the native coin is USDC). Networks without official USDC (BNB Chain, Robinhood Chain, MegaETH) are not available to agents.
- Order of checks: `<switch>` → `<chart>` → `<sounding>` → `<buoy>` → `<lighthouse>` → funds. Details and codes: [RAILS.md](RAILS.md).

### Approval, `expiresAt` and the time-lock

Above the owner's threshold the answer is `needs_approval` with `approvalId` and `expiresAt`:

```
expiresAt = createdAt + timelockSec × 1000      timelockSec ∈ {10, 30, 60, 300}, default 60 s
```

The owner sets it per agent (*Time to answer*; visible as `agent.timelockSec`). Do not assume a fixed delay: poll `tide_status` until the `expiresAt` from the answer. **No answer means not sent** (`expired`). On approval all lines are checked again; if other payments used them meanwhile, the request ends `cancelled` with `LINE_REACHED` / `WEEK_LINE_REACHED` / `MONTH_LINE_REACHED` in the journal. *Stop all agents* pauses every agent and cancels every waiting request.

```js
let s = r;
while (s.verdict === 'needs_approval' || s.status === 'pending') {
  await new Promise(ok => setTimeout(ok, 2000));
  s = await t.request({ method: 'tide_status', params: { approvalId: r.approvalId } });
  if (Date.now() > r.expiresAt + 5000) break;
}
```

## API payments: `tide_x402` (x402)

Your agent called an HTTP API and got **402 Payment Required** ([x402](https://github.com/x402-foundation/x402)). Pass the answer to the wallet; if the rails allow (or the owner approves), it signs the payment and gives you the header to retry with. The wallet sends nothing itself: the API's payment service (facilitator) settles it on chain.

```js
const r1 = await fetch(url);
if (r1.status === 402) {
  const x = await window.tide.request({ method: 'tide_x402', params: { url, header: r1.headers.get('PAYMENT-REQUIRED') } });   // v1: { url, body: await r1.json() }
  // x.verdict: 'allowed' (x.payment = { header, value }) · 'needs_approval' (poll tide_status; the receipt carries payment) · 'refused' (rail + code)
  const r2 = await fetch(url, { headers: { [x.payment.header]: x.payment.value } });   // PAYMENT-SIGNATURE (v2) or X-PAYMENT (v1)
}
```

- **What it pays:** scheme `exact`, EIP-3009 `transferWithAuthorization`, the network's **official USDC**, one payee, on a network the agent may use. Other options in `accepts[]` (Permit2, unknown flows, splits) are skipped; none left = `NO_OFFER`.
- **Rails:** `<switch>` (paused, killed, hours, access), `<chart>` network and **API payments on** (`canX402`, off by default: `X402_OFF`), `<buoy>` per payment and the day/week/month lines, `<lighthouse>`: **a new API waits for the owner** (the card has *Always allow this API*, which adds its host to `x402Apis`), and so does an amount above *ask me above*.
- **The signature:** exactly that amount to that payee, valid at most **5 minutes**, a random 32-byte nonce. It counts on the lines when signed (the safe side).
- `params.url` must be the API you called; if the 402 names another site, `BAD_ARG`.
- SDK: `tide.fetch(url)` does all of this and retries once. Bridge: `POST /v1/x402`, `client.fetchPaid(url)`. MCP: `tide_fetch_paid`.
- Proof on Base Sepolia through the extension: [proof/x402-base-sepolia.json](../proof/x402-base-sepolia.json).

## Dry run: `tide_check`

Same rails, same order as `tide_propose` / `tide_swap` (trading rails included), but on a copy of the agent: it **writes and signs nothing** (no counters, no journal, no approvals, no nonce). Funds (`FUNDS`) are not checked. The site gets only `verdict`, `rail`, `code`, `message` of its own agent. It counts toward the 30 requests/min limit. Rails may change between the check and the real request; the real request decides.

```js
await t.request({ method: 'tide_check', params: { type: 'pay', chain: 'base-sepolia', amount: 25, to: '0x…', source: 'price feed' } });
// { ok: true, check: true, verdict: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: '…' }
```

## Swaps: `tide_swap`

```js
await t.request({ method: 'tide_swap', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'pool quote', what: 'gas top-up' } });
```

- `from` / `to`: symbols from the network's registry; `amount` in units of `from`. Uniswap v3 pools only.
- The owner must turn on **Can swap** for the agent (off by default except in the *Open* template). An empty coin list means USDC and the native coin only.
- `slippageBps` is optional, at most the agent's `trading.maxSlippageBps` (default 50 = 0.5 %); above → `SLIPPAGE_LIMIT`. `minOut` is in the receipt.
- The USD value of the input (quote in USDC, 1 USDC = 1 USD) counts toward the same day / week / month lines as payments, and toward the daily trade volume.
- After an owner approval the quote is taken again and checked against DefiLlama again (`PRICE_DEVIATION` → nothing signed).
- After the rails: `FUNDS`; `SLIPPAGE` if the price moved past `minOut` by signing time (nothing signed).
- A network without a verified Uniswap v3 deployment → `<sounding>` `NO_QUOTE`.

## Trading: plans, orders, report

`tide_plan`, `tide_order` and `tide_report` are described in full in **[TRADING.md](TRADING.md)**: plan types and schedules, order triggers, one-approval model, budgets, the three-refusals pause, the drawdown stop, FIFO P&L and the owner's trading session. Short version:

- The owner approves a plan or an order **once** (15 minutes to answer, else `expired`). Each step then passes **all** rails.
- A plan's `budget` (USD) is a hard cap.
- Plans and orders run while the browser is open and the wallet is unlocked, or while the owner's trading session ("Run without me") covers them.
- `window.tide` has no session methods; a locked wallet answers `LOCKED` to new requests.

## Errors

Rail refusals come with `verdict: 'refused'`, `rail` and `code` (list in [RAILS.md](RAILS.md#refusal-codes)). Everything below has **no `verdict`** and nothing was sent:

| Code | Meaning | What to do |
|---|---|---|
| `BAD_ORIGIN` | not https or localhost | serve the agent over https |
| `SITE_NOT_ALLOWED` | the owner has not connected this site | ask the owner to use *Connect this site* |
| `NOT_CONNECTED` | no agent for this site yet | call `tide_connect` |
| `LOCKED` | wallet locked; agent requests do not extend auto-lock | ask the owner to unlock |
| `RATE_LIMIT` | more than 30 requests per minute for this site | slow down |
| `BAD_ARG` | invalid parameters (including a non-EVM `chain`) | fix the request |
| `BAD_METHOD` | unknown method | — |
| `UNAVAILABLE` | the extension restarted | retry (for payments, check status first) |
| `BUSY` | the wallet is processing another money action (one at a time) | retry in a few seconds |
| `RPC` | the network (or the swap quoter) did not answer | retry in a few seconds |
| `NONCE` | the account still has a pending transaction | retry later |
| `REVERTED` | simulation shows the transaction would fail | fix the request |
| `REJECTED` | the node rejected the transaction (text in `message`) | read the message |

Lack of money for the amount or the gas, however the node phrases it (`-32000`, `-32003`, "gas required exceeds allowance"), always comes as `FUNDS` with `verdict: 'refused'`.

## What the wallet guarantees

- The origin is taken from Chrome, not from the page. One site = one agent; a site sees only its own agent and its own requests, plans, orders and report.
- Keys never leave the extension. The page cannot see or request them.
- The owner can pause or kill an agent, stop all agents, or disconnect the site at any time; disconnecting removes the bridge.
- Only the owner changes rails, in the agent card or through a chat card (*was → now*, applied on the owner's click; the chat never edits allow-list addresses). Every change is logged.
- `window.tide` runs only on sites the owner connected.

Questions from agent developers: **support@tidewallet.cc**.
