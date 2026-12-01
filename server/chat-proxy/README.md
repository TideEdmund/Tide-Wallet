# Tide Wallet chat proxy

A small server between the wallet's chat and a language model. It exists for one reason: **the model API key lives here, never in the extension.** The proxy forwards questions to any OpenAI-compatible API and returns text, *views* (instructions to draw a table or a card from the wallet's own data) and *proposals* (cards the owner must confirm). It never signs, never changes settings, never stores anything.

Node.js 20.6+, ESM, no runtime dependencies (built-in `node:http` and `fetch`).

## Run

```bash
cp .env.example .env    # fill CHAT_API_KEY, CHAT_BASE_URL, CHAT_MODEL, ALLOWED_ORIGINS
npm start               # node --env-file-if-exists=.env server.mjs  -> :8787
npm test                # 30 checks, no key and no network
npm run eval            # reference questions, offline
```

| Variable | Meaning |
|---|---|
| `CHAT_API_KEY` | provider key (secret) |
| `CHAT_BASE_URL` | OpenAI-compatible base URL (`…/v1`) |
| `CHAT_MODEL` | main model; `CHAT_MODEL_FAST` optional for short simple questions |
| `ALLOWED_ORIGINS` | comma-separated; in production `chrome-extension://<extension-id>` |
| `PORT` | default 8787 |
| `TRUST_PROXY` | `1` behind a reverse proxy (client IP from `X-Forwarded-For`) |

Build the extension against it: `cd ../../extension && CHAT_PROXY=https://your-chat-server npm run pack`. The build puts exactly this origin into the extension's CSP `connect-src`.

## API

`POST /chat` (`application/json`, `Origin` must be in `ALLOWED_ORIGINS`):

```json
{ "messages": [{ "role": "user", "content": "swap 0.1 @ETH to @USDC" }],
  "context": { "chain": "base-sepolia", "holdings": [{ "symbol": "ETH", "amount": 0.5 }] },
  "stream": false }
```

Answer: `{ "text": "…", "proposal": {…} | null, "views"?: [ … ] }`. With `"stream": true` the answer is NDJSON: `{"t":"stage"}`, `{"t":"delta","text"}`, `{"t":"view"}`, then `{"t":"done", …}`.

- **Proposals** (`propose_swap`, `propose_send` to a *contact name*, `propose_agent_action`, `propose_rail_change`, `propose_stop_all`) are validated strictly (enumerations, amounts, names that do not look like addresses); invalid ones are dropped. The wallet shows them as cards; nothing happens without the owner's click.
- **Views** (`show_activity`, `show_agent_status`, `show_agents_overview`, `show_agent_report`, `show_approvals`, `show_balances`, `show_help`, `advise_approval`, `show_rail_simulation`, `show_refusal_explain`) are validated the same way and drawn by the wallet from its local data.

Errors: `400` shape, `403` origin, `405`, `413` body > 32 KB, `415` not JSON, `429` rate limit, `502` provider error (no details leaked), `503` no key. `GET /health` → `{ ok, model, fast }`.

## Privacy

- The wallet sends: message text (addresses replaced by `[address]` before sending), coin symbols with rounded balances, the network, agent names with limits and spend, contact **names**, pending approvals and recent events described in words. **Never** wallet addresses, transaction hashes, site origins, keys or the recovery phrase.
- The proxy stores nothing (no database, no files). Logs contain method, path, status, timing and origin ok/refused — not message text.
- The model provider processes the text under its own terms.
- In the wallet, *offline only* mode sends nothing to this server.

## Limits

Body ≤ 32 KB, ≤ 20 history messages, ≤ 2000 characters per message, 20 requests per minute per IP (in process memory; use a shared limit at the edge if you run several instances), 58 s timeout per answer.

### Global budget and client IP

Checked before every paid model call, independent of the client IP. Counters live in memory, so a restart resets them.

| Variable | Default | Meaning |
|---|---|---|
| `CHAT_MAX_CONCURRENT` | 8 | concurrent model calls; beyond that `503 {error:'busy'}` with `Retry-After: 5` |
| `CHAT_GLOBAL_PER_MINUTE` | 120 | model calls per minute for the whole server; beyond that `429` with `Retry-After` |
| `CHAT_GLOBAL_PER_DAY` | 5000 | model calls per UTC day; beyond that `429` |
| `TRUST_PROXY` | off | number of your own reverse proxies in front of the server. The client IP is then the N-th address from the **right** of `X-Forwarded-For` (the left part is client-controlled). Cloudflare → Caddy → server = `2`. Enable only when the server is not reachable directly. |
| `TRUST_PROXY_HEADER` | off | read one value from a header your proxy sets itself (`x-real-ip`, `cf-connecting-ip`) instead of `X-Forwarded-For`. Only together with `TRUST_PROXY`. |

## Knowledge base

`knowledge/tide-wallet.md` is the product reference the model answers from. Keep it in sync with the wallet when behaviour changes.
