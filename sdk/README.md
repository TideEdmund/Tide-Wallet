# Tide Wallet agent SDK

Connect an AI agent to Tide Wallet in about 10 minutes. There are three ways in: a browser agent, a server agent (Node or Python) through a local bridge, or an LLM agent through MCP.

**The wallet's rails are the only source of permissions.** The SDK, the bridge and the MCP server only shape requests and answers. They hold no keys and can't change or bypass the allow-list, lines, limits, threshold or hours. A refusal is a normal answer, not an error.

```
sdk/
  agent-js/     @tidewallet/agent: ESM + one IIFE file for <script> + index.d.ts; Node client for the bridge (@tidewallet/agent/bridge)
  bridge/       tide-bridge: HTTP on 127.0.0.1:7417 + bridge page (bridge.html) that relays to window.tide
  mcp/          tide-mcp: MCP server (stdio) with tools tide_info, tide_limits, tide_check, tide_pay, tide_swap, tide_status
  python/       tide_client.py (stdlib only) + tests
  examples/     browser-agent/ (Data feed buyer) · node-agent/ · python-agent/ · llm-agent-mcp/ · serve.mjs
  test/         e2e-bridge.cjs: bridge + MCP + Python + examples against the real extension build
```

Node 20 or newer, Python 3.8 or newer. There are no runtime dependencies. All examples default to the `base-sepolia` test network.

---

## Quickstart (10 minutes)

Before you start, install Tide Wallet in Chrome (dev build: `cd extension && npm install && node build.mjs`, then load `extension/dist` as an unpacked extension) and create or import a wallet.

### Path A: browser agent (your agent is a web page)

```bash
node sdk/examples/serve.mjs                      # http://localhost:5173 (127.0.0.1 only)
```

1. Open `http://localhost:5173/examples/browser-agent/`.
2. In Tide Wallet, go to **Menu → Connected sites → Connect this site** and allow it in Chrome's prompt.
3. Press **Connect agent** on the page. In the wallet, pick a template and add the seller's address to the allow-list.
4. Press **Buy feed · 2 USDC**. The empty test address ends in `refused <funds> FUNDS`. Nothing is sent.

In your own page:

```html
<script src="tide-agent.iife.js"></script>   <!-- sdk/agent-js/dist/ -->
<script>
  const { TideAgent, explainRefusal } = window.TideAgentSDK;
  const tide = await TideAgent.connect({ name: 'Feed buyer', reason: 'buys data feeds', onStatus: e => console.log(e.phase) });
  const limits = await tide.limits();            // remaining.today/week/month, perTxLimit, approveAbove, hours, chains, canSwap
  const r = await tide.pay({ chain: 'base-sepolia', amount: 2, to: '0x…', source: 'seller price list', what: 'data feed', idempotencyKey: 'feed-2026-11-28' });
  if (r.status === 'refused') console.log(r.rail, r.code, explainRefusal(r.code));
  if (r.status === 'pending') console.log(await r.wait());   // sent | cancelled | expired
</script>
```

ESM: `import { TideAgent } from '@tidewallet/agent'` (the `sdk/agent-js/src/tide-agent.js` file).

### Path B: server agent (Node or Python) through tide-bridge

```bash
node sdk/bridge/bridge.mjs --name "Credits bot"   # or: npx tide-bridge (once the package is installed)
```

1. Open the printed link `http://localhost:7417/#k=…` in Chrome.
2. In Tide Wallet, go to **Menu → Connected sites → Connect this site** for `http://localhost:7417`.
3. Press **Connect agent** on the bridge page and approve it in the wallet.
4. Run your agent. The token is read from `~/.tide-bridge/token`:

```bash
SELLER=0x… node sdk/examples/node-agent/agent.mjs --once
SELLER=0x… python sdk/examples/python-agent/agent.py --once
curl -s -H "Authorization: Bearer $(cat ~/.tide-bridge/token)" http://127.0.0.1:7417/v1/limits
```

```js
import { TideBridgeClient } from '@tidewallet/agent/bridge';      // sdk/agent-js/src/bridge-client.js
const tide = new TideBridgeClient({ name: 'credits-bot' });
let r = await tide.pay({ chain: 'base-sepolia', amount: 1, to, source: 'api price list', what: 'API credits', idempotencyKey: 'credits-42' });
if (r.status === 'pending') r = await r.wait();
```

```python
from tide_client import TideClient                               # sdk/python/tide_client.py
tide = TideClient(name="credits-bot")
r = tide.pay(amount=1, to=SELLER, source="api price list", what="API credits", idempotency_key="credits-42")
if r["status"] == "pending":
    r = tide.wait(r["approvalId"], r["expiresAt"])
```

### Path C: LLM agent through MCP

With the bridge from path B running:

```bash
claude mcp add tide-wallet -- node /absolute/path/to/sdk/mcp/server.mjs
```

For Claude Desktop, put this in `claude_desktop_config.json`:

```json
{ "mcpServers": { "tide-wallet": { "command": "node", "args": ["/absolute/path/to/sdk/mcp/server.mjs"], "env": { "TIDE_AGENT_NAME": "llm-buyer" } } } }
```

For the "buy a data feed under $5, explain refusals" scenario, see `examples/llm-agent-mcp/` (README and prompt). The tool descriptions tell the model that a refusal is final: don't retry it or work around it.

---

## Architecture

```
 Browser agent (path A)                        Server agent (path B)          LLM (path C)
 ┌────────────────────────┐                    ┌──────────────────┐          ┌─────────────────┐
 │ your page + SDK        │                    │ Node / Python /  │          │ Claude Desktop, │
 │ TideAgent.connect/pay  │                    │ curl  (Bearer)   │          │ Claude Code ... │
 └──────────┬─────────────┘                    └────────┬─────────┘          └────────┬────────┘
            │ window.tide.request                       │ HTTP 127.0.0.1:7417          │ stdio JSON-RPC
            │                                           ▼                              ▼
            │                                  ┌──────────────────────┐       ┌────────────────┐
            │                                  │ tide-bridge (Node)   │◄──────┤ tide-mcp       │
            │                                  │ token · Host/Origin  │ HTTP  │ (bridge client)│
            │                                  │ check · body limit · │       └────────────────┘
            │                                  │ idempotency · queue  │
            │                                  └──────────┬───────────┘
            │                                             │ long-poll (page key)
            │                                  ┌──────────▼───────────┐
            │                                  │ bridge tab in Chrome │  journal · Disconnect
            │                                  │ http://localhost:7417│
            │                                  │ SDK -> window.tide   │
            │                                  └──────────┬───────────┘
            ▼                                             ▼
 ┌────────────────────────────────────────────────────────────────────────────────────┐
 │ Tide Wallet extension: origin from Chrome -> one site = one agent -> RAILS         │
 │ <switch> → <chart> → <sounding> → <buoy> → <lighthouse> → funds → sign & send      │
 │ keys never leave the extension; the owner approves, cancels, pauses, disconnects   │
 └────────────────────────────────────────────────────────────────────────────────────┘
```

The bridge is just another connected site (`http://localhost:7417`) with its own agent and rails. To the wallet, every server agent behind it is that one agent.

---

## SDK reference (`@tidewallet/agent`)

| Call | What it does |
|---|---|
| `waitForTide({timeout})` | Waits for `window.tide` or `tide#initialized`. On timeout throws `NO_PROVIDER` with the hint "Site not connected: open Tide Wallet → Connect this site" |
| `TideAgent.connect({name, reason, onStatus, signal, wait})` | `tide_connect`. If pending, polls `tide_info` until the owner decides (5 min), then throws `CONNECT_REJECTED` / `CONNECT_EXPIRED`. Cancel with an `AbortSignal`. `wait:false` returns right away |
| `tide.info()` / `tide.limits()` | Raw agent view / a convenient limits object (`remaining.today/week/month`, `perTxLimit`, `approveAbove`, `maxPayNow`, `hours`, `chains`, `canSwap`, `allowlist`, `timelockSec`) |
| `tide.pay({chain, amount, to, source, what, idempotencyKey, waitForApproval})` | `{status:'sent', receipt}` · `{status:'refused', rail, code, message, explain}` · `{status:'pending', approvalId, expiresAt, wait()}` |
| `tide.swap({chain, from, to, amount, source, what, …})` | Same three answers |
| `pending.wait()` / `tide.waitApproval(id)` | Polls `tide_status` until `expiresAt` (adaptive interval, within 30/min). Returns `sent` / `cancelled` / `expired` / `unknown` |
| `tide.check({...})` | Pre-check without sending. Uses the wallet's `tide_check` (`estimate:false`). Falls back to a local estimate from `tide_info` on older wallets (`estimate:true`, "the wallet decides") |
| `tide.on('status', fn)` | Phases: `connecting`, `pending`, `connected`, `retry`, `approval`, `waiting`, `sent`, `cancelled`, `expired` |
| `TideError` | `code`, `message`, `retryable`, `retryAfterMs?`, `rail?` |
| `explainRefusal(code)` | Plain-English explanation of any code |

How the SDK behaves:

- **Retries.** `BUSY`, `RPC`, `UNAVAILABLE` and `RATE_LIMIT` are retried with backoff and jitter. Configure with `retry: {retries, baseMs, maxMs, on}`. `UNAVAILABLE` is never retried for payments, because the wallet may have restarted mid-send. `UNCERTAIN`, `PENDING_UNKNOWN`, `TIMEOUT`, `BRIDGE_LOST` and `IDEMPOTENCY_UNKNOWN` are never retried, even if listed in `retry.on`.
- **Rate limit.** A client-side limiter keeps 30 wallet-counted requests per minute (`tide_info` is not counted). It waits by default; `rateLimit: {mode:'throw'}` throws instead. When the wallet answers `RATE_LIMIT`, the limiter waits a full window.
- **Idempotency.** The same `idempotencyKey` is sent at most once per session. A repeat returns the earlier answer with `replayed: true`. The same key with different parameters fails with `IDEMPOTENCY_MISMATCH`. If the outcome is unknown (`UNAVAILABLE`/`TIMEOUT`/`UNCERTAIN` on a payment), the next call with that key fails with `IDEMPOTENCY_UNKNOWN` and nothing is sent. If the wallet guarantees nothing was sent (`BUSY`, `RPC`, `LOCKED`, …), the key is freed. The bridge keeps its own key table on disk (`~/.tide-bridge/idem.json`, next to the token, file mode 0600), so keys survive a bridge-tab reload and a bridge restart: a key that was in flight when the bridge stopped answers `IDEMPOTENCY_UNKNOWN`; a done key replays its stored answer. In-flight and unknown keys are never evicted; done keys are dropped after 7 days or beyond 2000 (oldest first).
- **Timeouts.** A read that gets lost is retried after 10 s. A lost payment ends after 120 s as `TIMEOUT`, which means the outcome is unknown and it is not retried.

### Paying APIs (x402)

```js
const res = await tide.fetch('https://api.example.com/weather');   // a 402 is paid through the wallet's rails, then retried once
const data = await res.json();                                     // res.tidePayment = { receipt, settlement }
```

`tide.x402({ url, header | body })` is the low-level call. A new API waits for the owner (*Always allow this API*). A refusal throws `TideError` with the rail's code (`X402_OFF`, `NO_OFFER`, `LINE_REACHED`, …). Node: `client.fetchPaid(url)` through the bridge (`POST /v1/x402`). MCP: the `tide_fetch_paid` tool.

## Bridge HTTP API (`tide-bridge`)

Every `/v1` route needs `Authorization: Bearer <token>`. JSON in and out, with the same shapes as the SDK. A refusal comes back as **HTTP 200**.

| Route | Body / answer |
|---|---|
| `GET /v1/health` | `{page, tide, connected, pending, origin}` |
| `POST /v1/connect` | `{name?, reason?, wait?=true}` → `{status:'connected', agent}` or `{status:'pending', requestId, expiresAt}` |
| `GET /v1/info` · `GET /v1/limits` | as `tide.info()` / `tide.limits()` |
| `POST /v1/check` | `{type?, chain, amount, to, from?, source}` → `{verdict, rail?, code?, estimate, source}` |
| `POST /v1/pay` · `POST /v1/swap` | as `tide.pay` / `tide.swap`, plus `idempotencyKey`, `waitForApproval` |
| `GET /v1/status/:approvalId` | `{status:'pending'\|'sending'\|'approved'\|'cancelled'\|'expired'\|'unknown', receipt?}` |
| `POST /v1/wait/:approvalId?expiresAt=` | waits for the owner → `{status:'sent'\|'cancelled'\|'expired'\|'unknown'}` |

Errors look like `{ok:false, error:{code, message, retryable}}`. HTTP statuses: 400 `BAD_ARG`/`BAD_JSON` · 401 `UNAUTHORIZED` · 403 `FORBIDDEN` · 409 `NOT_CONNECTED`/`SITE_NOT_ALLOWED`/`IDEMPOTENCY_*`/`UNCERTAIN` (with `error.hash`)/`PENDING_UNKNOWN` · 413 `TOO_LARGE` · 415 · 423 `LOCKED` · 429 `RATE_LIMIT` · 502 `RPC`/`BRIDGE_LOST` · 503 `BRIDGE_OFFLINE`/`NO_PROVIDER`/`BUSY`/`UNAVAILABLE` · 504 `TIMEOUT`.
Clients can send `X-Agent-Name: …` to show who is calling in the bridge journal.

---

## Security

**What the wallet guarantees** (see `extension/AGENTS.md`):
- The origin comes from Chrome, not from the page. One site is one agent, and a site sees only its own agent and requests.
- Keys never leave the extension.
- The rails are checked for every payment and swap, and only the owner changes them. `tide_check` runs the same rails on a copy and writes, counts and signs nothing.
- Above the threshold the owner approves. No answer means nothing is sent. The owner can pause, kill, "Stop all agents" or disconnect at any time.

**What the bridge guarantees:**
- It listens on `127.0.0.1` only. There is no `--host` option, so it is never reachable from the network.
- The access token is generated at every start (24 random bytes). It is printed to the console and saved to `~/.tide-bridge/token` (folder 0700, file 0600 on POSIX; on Windows the file inherits the user-profile ACL). Every `/v1` route needs it as `Bearer`, compared in constant time.
- The bridge tab has a **separate page key**. It travels in the link fragment (`#k=…`, never sent in a URL to the server and removed from the address bar). Without it nobody can take the agents' jobs or fake answers.
- **DNS rebinding:** the `Host` header must be exactly `127.0.0.1:<port>` or `localhost:<port>`; anything else gets 403.
- **Other sites in the browser:** `/v1` refuses any request with an `Origin` header or `Sec-Fetch-Site` other than `none` (403). The page endpoints accept only the bridge's own origin. There is no CORS, `OPTIONS` gets 403, and no `Access-Control-*` headers are ever sent. The page is served with a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`), so it can't be framed to trick a click on Connect.
- POST needs `Content-Type: application/json`. Bodies are limited to 16 KB (413 above that).
- **The bridge holds no keys and cannot bypass the rails.** It only turns HTTP into `window.tide` calls in the owner's tab. The wallet sees one connected site with its own rails, and every payment shows in the wallet journal "from http://localhost:7417".
- When the tab is closed, the API answers `503 BRIDGE_OFFLINE`. If the tab closes mid-request, the answer is `502 BRIDGE_LOST` (outcome unknown) and the idempotency key is blocked.
- The big **Disconnect** button stops the tab and calls `tide_disconnect`, which disconnects the site in the wallet.

**Threat model of the bridge:**

| Threat | Covered by |
|---|---|
| A website in the same browser calls `127.0.0.1:7417` | Origin / Sec-Fetch-Site check, no CORS, token |
| DNS rebinding (`evil.example` resolves to 127.0.0.1) | Host must be `127.0.0.1:<port>` or `localhost:<port>` |
| Another machine on the network | listens on 127.0.0.1 only |
| Clickjacking the bridge page | `frame-ancestors 'none'`, `X-Frame-Options: DENY` |
| A local process fakes the bridge tab | separate page key: without it no process gets jobs or can post answers |
| An agent retries and pays twice | idempotency keys (SDK and bridge); unknown outcome blocks the key |
| A process running **as the same OS user** | **not covered**: it can read `~/.tide-bridge/token` like any other user secret. It still can't exceed the rails, and the owner sees every request in the wallet and in the bridge journal. Use a separate OS user for untrusted code. |
| A leaked token | restart the bridge (new token), or press Disconnect. Every payment is still limited by the rails |

---

## Codes

| Code | Rail / kind | Meaning | Retry? |
|---|---|---|---|
| `KILLED` `EXPIRED` `PAUSED` `OUTSIDE_HOURS` | `<switch>` refused | agent stopped, temporary access ended, paused, outside hours | no (ask the owner / wait for the hours) |
| `NOT_ALLOWED` `UNKNOWN_ADDRESS` `TOKEN_NOT_ALLOWED` | `<chart>` refused | network, recipient or coin not allowed | no |
| `NO_SOURCE` `NO_QUOTE` | `<sounding>` refused | no price source / no pool quote | fix the request |
| `PER_TX_LIMIT` `LINE_REACHED` `WEEK_LINE_REACHED` `MONTH_LINE_REACHED` | `<buoy>` refused | above the per-payment limit / line used up | no (lines reset at 00:00 UTC, Monday, the 1st) |
| `NEEDS_APPROVAL` | `<lighthouse>` pending | waits for the owner until `expiresAt` | wait, don't resend |
| `FUNDS` `SLIPPAGE` | refused after the rails | not enough USDC or gas / price moved over 0.5 % | no |
| `BUSY` `RPC` `NONCE` | no verdict, nothing sent | wallet busy / network did not answer / pending tx | yes (SDK retries `BUSY`/`RPC`) |
| `UNCERTAIN` | no verdict, **outcome unknown** | the signed tx went out but the network did not confirm it; `err.data.hash` (+ `receiptId`). The wallet counted it on the lines and reconciles it by hash | **never** (not even with a new idempotency key): check status / the wallet activity. Bridge: HTTP 409, `error.hash`; the key stays `IDEMPOTENCY_UNKNOWN` |
| `PENDING_UNKNOWN` | no verdict, nothing sent | an earlier tx of this wallet account on this network is unresolved; nothing new is signed until the wallet finds out | not automatically (never in a loop); the same key may be used later. Bridge: HTTP 409 |
| `LOCKED` | no verdict | wallet locked | after the owner unlocks |
| `RATE_LIMIT` | no verdict | over 30 requests per minute | after a minute (SDK limiter) |
| `UNAVAILABLE` | no verdict | extension restarted | reads yes; payments: check first |
| `NOT_CONNECTED` `SITE_NOT_ALLOWED` `NO_PROVIDER` | setup | connect the agent / Connect this site | after setup |
| `BAD_ARG` `BAD_METHOD` `BAD_ORIGIN` `REVERTED` `REJECTED` | error | wrong request / node rejected | fix the request |
| `CONNECT_REJECTED` `CONNECT_EXPIRED` | SDK | owner declined / did not answer in 5 min | ask again |
| `IDEMPOTENCY_MISMATCH` `IDEMPOTENCY_UNKNOWN` | SDK / bridge | key reused for another request / outcome unknown | no: check the wallet |
| `TIMEOUT` `BRIDGE_LOST` | SDK / bridge | no answer; outcome unknown | no: check the wallet |
| `BRIDGE_OFFLINE` | bridge | the bridge tab is closed | after the owner opens it |
| `UNAUTHORIZED` `FORBIDDEN` `TOO_LARGE` | bridge | token, Host/Origin check, body limit | fix the client |

---

## Tests

```bash
cd sdk
node --test agent-js/test/*.test.js bridge/test/*.test.js mcp/test/*.test.js   # SDK, bridge, MCP (in-memory wallet and bridge)
cd python && python -m unittest test_tide_client.py
cd ../../extension && node build.mjs && cd .. && NODE_PATH=<playwright node_modules> node sdk/test/e2e-bridge.cjs   # real extension build
```

No test makes a real transaction. The E2E uses the empty test-phrase address on Base Sepolia, so a payment that passes every rail ends in `FUNDS`.

## Trading: plans, orders, report

Agents can propose a **plan** (`dca`, `rebalance`, `recurring_payment`) or a **limit / stop order** (`limit_buy`, `limit_sell`, `take_profit`, `stop_loss`). The owner approves each **once** in the wallet; then the wallet runs the steps on schedule and watches order prices, and **every step goes through all rails** (including the trading rails: max slippage, position limit, daily trade volume, cooldown, allowed pairs, drawdown stop, pool price guard against DefiLlama). A plan budget is a hard cap. Plans and orders run while the owner's browser is open and Tide Wallet is unlocked, or during the owner's trading session ("Run without me", up to 24 h: only the keys of the covered accounts stay in memory, auto-lock still locks everything else). A missed run is caught up once.

| | browser SDK | bridge (HTTP) | MCP | Python |
|---|---|---|---|---|
| plan | `agent.plan({type, params, schedule, budget, source})` → `pending` + `wait()` / `refused` | `POST /v1/plan` | `tide_plan` | `tide.plan(...)` |
| list / cancel | `plans()`, `cancelPlan(id)` | `GET /v1/plans`, `POST /v1/plan/cancel` | `tide_trades` | `plans()`, `cancel_plan(id)` |
| order | `agent.order({type, chain, pair, amount, triggerPrice, expiresAt, source})` → `pending` / `active` / `refused` | `POST /v1/order` | `tide_order` | `tide.order(...)` |
| list / cancel | `orders()`, `cancelOrder(id)` | `GET /v1/orders`, `POST /v1/order/cancel` | `tide_trades` | `orders()`, `cancel_order(id)` |
| report | `agent.report({days: 7 \| 30})` | `GET /v1/report?days=30` | `tide_report` | `report(days=30)` |

Example: `examples/trading-agent/` (DCA + a limit order on base-sepolia). Rails, codes and the order of checks: `extension/AGENTS.md` → "Trading".

