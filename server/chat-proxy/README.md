# Tide Wallet chat proxy

A server between the wallet chat and the model. The provider is an OpenAI-compatible API. The key is stored **only here** (an environment variable); the extension does not have it. The chat only proposes: the model may call the `propose_swap` tool, the server validates its input and gives the wallet a card; a person signs and confirms on the swap screen.

Node 20.6+ (for `--env-file`), ESM, built-in `node:http` and `fetch`, no dependencies.

## Run

```
npm install
cp .env.example .env   # fill in CHAT_API_KEY, CHAT_BASE_URL, CHAT_MODEL, ALLOWED_ORIGINS
npm start              # node --env-file-if-exists=.env server.mjs
npm test        # test-proxy.mjs: the model call is stubbed, no key and no network needed
```

Without `CHAT_API_KEY` or `CHAT_BASE_URL` the server starts, but `POST /chat` answers `503 {"error":"not_configured"}`; the wallet then answers in offline mode.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `CHAT_API_KEY` | — | provider key; only on the server, in `.env` (never commit) |
| `CHAT_BASE_URL` | — | the OpenAI-compatible API URL, e.g. `https://your-provider.example/v1` |
| `CHAT_MODEL` | `gpt-6-luna` | model id from `GET {CHAT_BASE_URL}/models`; advice, rails, dry run, "why refused", long questions |
| `CHAT_MODEL_FAST` | empty | v5, optional: a fast model for short simple questions (`pickModel`). Empty = everything on `CHAT_MODEL`, as before |
| `CHAT_REASONING_EFFORT` / `CHAT_REASONING_EFFORT_FAST` | empty | `reasoning_effort` for the main / fast model (optional) |
| `ALLOWED_ORIGINS` | empty (everything refused) | comma-separated: `chrome-extension://<id>` (ID from the Chrome Web Store / `chrome://extensions`), for the demo and development `http://localhost:<port>` |
| `PORT` | `8787` | port |
| `HOST` | `127.0.0.1` | address; behind a reverse proxy keep localhost |
| `TRUST_PROXY` | — | the number of your own reverse proxies in front of the server (`1`, `2`…). The client IP is then the N-th address **from the right** in `X-Forwarded-For`. Enable **only** behind your own proxy that appends/overwrites `X-Forwarded-For` itself (Caddy, nginx, Cloudflare), and only if the server is not reachable directly (`HOST=127.0.0.1`). Why from the right: the left parts of the header come from the client and can be forged; the rightmost one was appended by the proxy closest to us. Cloudflare -> Caddy -> server = `2`; a single Caddy or a single Cloudflare = `1` |
| `TRUST_PROXY_HEADER` | — | instead of `X-Forwarded-For`, take one value from a header the proxy sets itself (e.g. `x-real-ip` with Caddy `header_up X-Real-IP {remote_host}`, or `cf-connecting-ip`). Only together with `TRUST_PROXY` |
| `CHAT_MAX_CONCURRENT` | `8` | shared limit of concurrent model calls for the whole server; above it, `503 {error:'busy'}` at once, `Retry-After: 5` (no queue) |
| `CHAT_GLOBAL_PER_MINUTE` | `120` | shared budget of model calls per minute (sliding window); above it, `429 {error:'global_rate_limited'}` with `Retry-After` |
| `DATA_DIR` | — | writable folder for `votes.json` (Tide Pass and points votes) and `points.log` (the Tide Points ledger). Without it both live in memory and are lost on restart. In Docker mount a volume, e.g. `./api-data:/data` and `DATA_DIR=/data` |
| `PASS_SECRET` | random per process | HMAC key for pass, points and chat tier tokens; set it, or every restart signs everyone out. The chat boost reads only `x-tide-tier` (tier + expiry, no address, the same for every holder of a tier that day) |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_NAME` | — | phone alerts (`telegram.mjs`): the bot token from @BotFather and the bot username. Without them `/tg/*` answers `503 not_configured`. The bot uses long polling (no webhook); the phone can only Decline a request or Stop all agents |
| `PASS_RPC` | Robinhood Chain + dRPC | comma-separated RPCs for TIDE reads, tried in order |
| `CHAT_GLOBAL_PER_DAY` | `5000` | shared budget of model calls per UTC day; above it, `429 {error:'daily_budget'}`, `Retry-After` until UTC midnight. The wallet answers offline on any refusal |

## API

`POST /chat`, `content-type: application/json`, an `Origin` header from `ALLOWED_ORIGINS`.

```json
{ "messages": [{ "role": "user", "content": "swap 0.1 @ETH to @USDC" }],
  "context": { "chain": "base-sepolia", "holdings": [{ "symbol": "ETH", "amount": 0.5 }], "mentions": [{ "symbol": "ETH", "chain": "base-sepolia", "address": null }] } }
```

Answer `200 { "text": "…", "proposal": { "type": "swap", "chain": "base-sepolia", "from": "ETH", "to": "USDC", "amount": "0.1" } | null }`.

v3: `context` also has `agents` (up to 20: name, pause, spend for the day/week/month, lines and limits; no addresses) and `contacts` (up to 50: `{name, chain}`, no addresses). Tools: `propose_swap`, `propose_agent_action {agent, action: pause|resume}`, `propose_send {chain, asset, amount, to_contact}` (a contact name; the wallet fills in the address). Every input is validated (`validateProposal` / `validateAgentAction` / `validateSend`: enums, symbols, amount > 0, a name up to 24 characters without control characters that does not look like an address); invalid = no card. Cards: `{type:'swap'…}`, `{type:'agent', agent, action}`, `{type:'send', chain, asset, amount, to}`.

v4 (views): more tools `show_activity {scope, agent?, type?, period?, limit?}`, `show_agent_status {agent}`, `show_agents_overview {}`, `show_agent_report {agent, period?}`, `show_approvals {}`, `show_balances {chain?}`, `show_help {topic}`, `advise_approval {approvalId, recommendation, reasons[1..4]}`, with strict validation (`validateView`: enums, required fields, extra keys → the view is dropped, names without addresses, reasons cleaned of addresses/links/markup), up to 4 views per answer. Answer `{ text, proposal, views }` (the `views` field only when present; the old format is unchanged). `context` also has `approvals` (up to 10: id, agent, amount/pair, USD, network, share of the line, how much of the line is used, the agent's usual payment, the recipient in words `contact NAME` / `on allow-list` / `unknown address`, seconds left), `activity` (up to 15: type, agent, amount, coin, verdict, code, minutes ago), `accounts` (names). Body up to 32 KB. Advice is only about a payment's risk relative to the wallet rules; the owner decides.

**Stream.** `"stream": true` in the body → the provider is called with `stream: true` (SSE `chat.completion.chunk`; `content` and `tool_calls` deltas are collected, tool arguments are glued from pieces), and the client gets `application/x-ndjson`: `{"t":"delta","text":"…"}` as it is generated, then `{"t":"view","view":{…}}` lines (if the model called views) and `{"t":"done","text":…,"proposal":…,"views"?:[…]}`. An error before the first piece gives the normal codes (429/502), after it a `{"t":"error"}` line. If the provider did not answer with SSE, it is parsed as JSON and sent as one piece. Same timeout (58 s for the whole answer).

Errors: `400` (shape), `403` (origin), `405`, `413` (body > 32 KB), `415` (not JSON), `429` (IP limit or the model's `RateLimitError`), `502` (`APIConnectionError` / `APIError`, no details), `503` (no key). `GET /health` → `{ ok, model }`.

**v5.** Tools `propose_rail_change {agent, rule, amount_usd?|off?|hours_from+hours_to|tokens|paused|template}` (one rule of one agent; `validateRailChange`: rule enum, amount 0 < x ≤ 100000, HH:MM, coin symbols, extra keys → no card; card `{type:'rail', agent, rule, value}`), `propose_stop_all {}` (card `{type:'stop_all'}`), views `show_rail_simulation {agent, kind: pay|swap, amount, recipient?: unknown|allow_list|contact, contact?, from?, to?, chain?, has_source?}` and `show_refusal_explain {code, agent?, amount?}`. The wallet applies and runs everything, on the owner's press. In `context` agents also have `hours`, `template`, `swapTokens`, and approvals have `kind` (transfer / swap / approve / approve_unlimited / contract_call) and `firstTime`: words, no addresses. In the stream, stage lines `{"t":"stage","stage":"history|agents|approvals|balances|rails|swap|send|help|writing"}` come before the text, following real tool calls and the start of the text (`STAGE_OF`); the wallet itself starts with "thinking". Simple requests (balance, history, status, my agents, pending, help, stop all) are not sent here by the wallet (local-first). The log shows the model tier (`model fast|main`), no text. `GET /health` → `{ ok, model, fast }`.

## Reference questions (eval)

`eval/questions.json`: 53 questions RU + EN (20 local, 33 model) with the expected view or tool and the model tier, plus 12 inputs that must be rejected.

```
npm run eval          # offline, no network: local/model route (the same routeLocal as in the wallet), local answer view, pickModel, validators
npm run eval:live     # explicit flag only: node --env-file-if-exists=.env eval/eval.mjs --live --limit 10
```
Answer ratings from the wallet (chat → gear → Export ratings, JSON without text, addresses or amounts): `node eval/ratings.mjs ratings.json` gives a "useful / not quite" summary by question category, route (local / model / offline / offline_only), view and language. The server never receives ratings: a developer brings them by hand.

Live mode runs the model-route questions through the same `createServer` to the provider and writes a "question · expected · got · model · time" table to stdout and `eval/last-live.md`. The key is never printed or written to the file.

## How the model is called

`POST {CHAT_BASE_URL}/chat/completions` (Bearer `CHAT_API_KEY`, 58 s timeout, a bit less than the wallet's 60 s; the provider's model answers in 10–27 s): `model`, `max_tokens: 2000`, a first `system` message with the prompt and the knowledge base `knowledge/tide-wallet.md` (an unchanged prefix, the provider caches it itself), the `propose_swap` tool in the `{type: 'function', function: {name, description, parameters}}` format, `tool_choice: 'auto'`. The user's network and coins go at the start of the last user message in a `<context>` block. `finish_reason: content_filter` → a polite refusal, `length` → the text is cut at the last sentence. `tool_calls[].function.arguments` is parsed with `JSON.parse` and validated (network from the list, symbols, amount > 0); broken JSON → no card. If the model returned only a tool call without text, the server adds a short phrase in the user's language. Provider errors: 429 → 429, no connection → 502, others → 502; the provider's response text and the key never leave.

## Limits and what is stored

- Body up to 32 KB, up to 20 history messages, up to 2000 characters per message, 20 requests per minute per IP (in process memory).
- Shared budget of paid calls (independent of IP, counted before the model call): `CHAT_MAX_CONCURRENT` / `CHAT_GLOBAL_PER_MINUTE` / `CHAT_GLOBAL_PER_DAY` (default 8 / 120 / 5000). Counters live in memory: a restart resets them. Requests refused by Origin, body or IP limit do not spend the budget.
- The chat proposes cards (swap, send to a contact) on all live EVM networks of the extension: Base Sepolia, Sepolia and 15 mainnets (`CHAINS` in `server.mjs`; `test-proxy.mjs` checks it against `extension/src/core/chains.js`). In the model context a network is marked `test network` / `mainnet, real funds`; a mainnet card in the wallet says "Mainnet · real funds". Non-EVM networks get no cards.
- The chat stores nothing: no database, no message text. The log has only the method, path, response code, time and "origin ok/refused", **no message text** and no address.
- With `DATA_DIR`: `votes.json` (one vote per address per poll) and `points.log` (Tide Points: one JSON line per entry, `{ id, a, act, pts, at, src, ref?, note? }`, append-only; totals are summed from the lines). Only addresses that linked themselves appear there.
- Team awards: `node points-award.mjs <address> <points> <act> "<note>"` (inside Docker: `docker compose exec api node points-award.mjs …`); `--show <address>`, `--top`. Corrections are negative entries, nothing is edited in place.
- What the wallet sends: message text, mentions, coin symbols with rounded balances, the network. Never: the wallet address, the phrase, keys, transaction history (the wallet replaces addresses in the text with `[address]` before sending).
- The model provider (`CHAT_BASE_URL`) processes the request text under its own terms.

## Deploy

1. Any host with Node 20+ (VPS, Fly.io, Render, etc.) behind HTTPS, e.g. `https://api.tidewallet.cc` (the tidewallet.cc domain on Cloudflare: a proxied record to the server, `TRUST_PROXY=1`).
2. Variables `CHAT_API_KEY`, `CHAT_BASE_URL`, `CHAT_MODEL`, `ALLOWED_ORIGINS=chrome-extension://<id>`; the process under systemd/pm2 with auto-restart.
3. Build the extension with this URL: `cd ../../extension && CHAT_PROXY=https://api.tidewallet.cc npm run pack`.
4. The in-memory request limit is per process; with several instances, use a shared limit at the Cloudflare level.

## Knowledge base

`knowledge/tide-wallet.md` is compiled from the project's texts (landing, docs, `extension/README.md`, `AGENTS.md`, `API-wallet.md`, `STORE.md`); nothing beyond them. The `## FAQ` section is the source of the extension's offline answers: after editing it, run `node tools/build-faq.mjs` in `extension/`.

Support: support@tidewallet.cc.

## Speed and reasoning_effort

The provider's `gpt-6-luna` answers in 10–27 s (it reasons before answering). The `CHAT_REASONING_EFFORT` variable (e.g. `low`) passes `reasoning_effort` to the provider, but in a check on 2026-11-26 the provider with `low` started inserting reasoning headings ("**Planning response…**") right into the answer text and still hit the timeout, so it is not set by default.
