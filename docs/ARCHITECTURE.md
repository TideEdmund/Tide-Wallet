# Architecture

Tide Wallet is a Manifest V3 Chrome extension (Chrome 116+). It has four execution contexts and an optional chat server. **Only the service worker ever holds keys.**

<p align="center"><img src="images/diagram-architecture.svg" alt="Architecture overview" width="100%"></p>

| Context | Entry | Holds keys? | Talks to |
|---|---|---|---|
| **Service worker** | `extension/src/bg.js` → `src/core/engine.js` | **yes**, while unlocked (or a trading-session lease) | side panel (port `tm-panel`), content scripts (port `tm-page`), network nodes, DefiLlama, chat server |
| **Side panel / popup / tab** | `src/panel.js` + `wallet/wallet.js` | no | service worker only |
| **Content script** (isolated world) | `src/content.js` | no | the page (`postMessage`) ↔ service worker |
| **Page provider** (main world) | `src/inpage.js` → `window.tide` | no | content script (`postMessage`) |
| Chat server (optional) | `server/chat-proxy/server.mjs` | no wallet keys; holds the model API key | the service worker (`/chat`) and the model provider |

```mermaid
flowchart LR
  subgraph Page["Agent web page"]
    P["window.tide<br/>(inpage.js)"]
  end
  subgraph Ext["Chrome extension"]
    C["content.js<br/>bridge, 14 tide_* methods"]
    SW["Service worker bg.js<br/>engine · vault · rails · trading · nonevm · chat service"]
    UI["Side panel<br/>panel.js + wallet.js"]
  end
  N[("Network nodes<br/>EVM RPC · Esplora · Solana RPC · TronGrid · Horizon")]
  L[("coins.llama.fi")]
  PX["Chat server<br/>(optional)"]
  P -- postMessage --> C -- runtime port --> SW
  UI -- runtime port --> SW
  SW -- reads, signed tx --> N
  SW -- fixed price batches --> L
  SW -. summaries, no addresses .-> PX
```

## Module map

| Module | File(s) | Responsibility |
|---|---|---|
| Engine | `src/core/engine.js` | `createEngine()`: accounts, balances, send, swaps, history, contacts, sites, agents and rails, approvals (time-lock), prices, plans, orders, trading session, dry runs. The single place where money moves. |
| Panel methods | `src/core/methods.js` | allow-list of engine methods the panel may call (shared by `bg.js` and the internal preview build) |
| Vault | `src/core/vault.js` | PBKDF2-SHA256 600 000 + AES-GCM-256 sealing of the phrase; HKDF sub-keys (chat history) |
| Networks | `src/core/chains.js`, `src/core/registry.json` | networks, RPC + fallback, tokens, official USDC, Uniswap v3 addresses, DefiLlama ids; Tempo as "soon" |
| Trading | `src/core/trading.js` | pure functions: trading-rail fields and templates, pair rules, price deviation, drawdown, plan / order validation and schedules, FIFO P&L |
| Non-EVM | `src/core/nonevm/` | `derive.js` (BIP84 / SLIP-0010 / SEP-0005 paths), `btc.js`, `sol.js`, `tron.js`, `xlm.js` (addresses, transaction formats, signing), `net.js` (HTTP with fallback, 2 MB cap, no cookies), `adapters.js` (balances, send quotes, sign and broadcast, status, history) |
| Service worker | `src/bg.js` | hosts the engine; ports for panel and pages; bridge registration (`chrome.scripting`); alarms (auto-lock, approvals, trade tick every minute); notifications; badge |
| Chat service | `src/chat/service.js` | encrypted history, first-message notice state, model-first routing (quick questions on the device), redaction, request / stream to the chat server, ratings, digest |
| Chat local | `src/chat/local.js`, `src/chat/faq.js` | on-device router for quick questions and the demo, offline parsing (RU + EN), view validation, digest, refusal explanations; FAQ generated from `server/chat-proxy/knowledge/` |
| Provider | `src/inpage.js`, `src/content.js` | `window.tide` (frozen, `request()` always resolves) and the bridge with a fixed method list |
| Panel | `src/panel.js` | onboarding (create with a 3-word backup check, import, unlock, *Forgot password*), mounts `wallet.js` with an adapter to the service worker |
| Wallet UI | `wallet/wallet.js`, `wallet/wallet.css` | all screens: home, send / receive / swap, agents and rails, plans and orders, approvals, activity, chat, settings. |
| Sea | `src/tide.js` | the animated background (one small WebGL context, CSS fallback, reduced-motion aware) |

## Engine

- **Accounts:** EVM `m/44'/60'/0'/0/i`, up to 20 per phrase; each account also has Bitcoin, Solana, Tron and Stellar addresses at the same index (paths in [NETWORKS.md](NETWORKS.md)). Only addresses are stored.
- **RPC:** primary + fallback per network; switch on transport failure, timeout, HTTP error or rate limit; primary retried after a minute. `eth_chainId` checked before every EVM signature.
- **Guard:** one money action at a time; single-use quotes.
- **Rails:** [RAILS.md](RAILS.md). **Trading:** [TRADING.md](TRADING.md).
- **Trade tick:** `chrome.alarms` every minute runs due plan steps, checks order prices and drawdowns. With the wallet locked, only plans and orders covered by a trading-session lease run, signed with the leased key of their own account.

The service worker accepts panel commands only from the extension's own pages and only from `methods.js`. Page requests arrive on a separate port and can call only the 14 `tide_*` methods; the page origin is `sender.origin` from Chrome, never from the message.

## Agent sites

```mermaid
sequenceDiagram
  autonumber
  participant O as Owner (side panel)
  participant SW as Service worker (engine)
  participant CS as content.js
  participant P as Agent page (window.tide)
  participant N as Network RPC

  O->>SW: Connect this site (origin)
  SW->>O: Chrome asks permission for exactly this origin
  SW->>CS: register bridge for this origin only
  P->>CS: tide_connect {name, reason}
  CS->>SW: forward (origin from Chrome)
  SW-->>O: request in panel / notification
  O->>SW: approve with rails (template, lines, access time)
  P->>CS: tide_propose / tide_swap / tide_plan / tide_order
  CS->>SW: forward
  SW->>SW: <switch> → <chart> → <sounding> → <buoy> → <lighthouse>
  alt allowed
    SW->>N: chain id check, simulate, sign, send
    SW-->>P: verdict allowed + receipt
  else needs approval
    SW-->>O: Approve / Cancel (time-lock, default 60 s; plans and orders 15 min)
    SW-->>P: verdict needs_approval + expiresAt
  else refused
    SW-->>P: verdict refused + rail + code
  end
```

There are **no static content scripts**. The bridge (`inpage.js` in the main world + `content.js`) is registered with `chrome.scripting` only for connected origins, under an optional host permission for exactly that origin. Disconnecting, killing the agent or rejecting the connection unregisters it and removes the permission. The local `tide-bridge` from `sdk/` is just another connected site (`http://localhost:7417`).

## Chat

Model-first (release builds since 0.2.3): the quick buttons, guide and FAQ questions as written, the opening digest and refusal explanations are answered on the device. Other questions go to the chat server after the first-message notice, with a summary that contains no addresses, hashes or sites. The model returns text, views (re-validated locally) and proposal cards; every action is the owner's click on the same engine methods as the UI. *Offline only* sends nothing. History is encrypted (HKDF-SHA256 from the unlocked phrase → AES-GCM). See [PRIVACY.md](PRIVACY.md).

## Build

`extension/build.mjs` bundles the entry points with esbuild and copies the static files. The build fails if:

- a bundle contains `eval(` or `new Function(`, or loads a remote script;
- CSP `connect-src` differs from the node hosts in `chains.js` plus `https://coins.llama.fi` (the chat server origin `CHAT_PROXY` is added to `connect-src` only);
- an icon is missing.

`npm run pack` = release build + `tools/check-release.mjs` (no localhost in CSP, no source maps, no local paths, no `console.log`, …) + store zip.

## Storage keys (`chrome.storage.local`)

Prefixed `tm.` (the project's working name was *Tidemark*): vault ciphertext, accounts and their addresses, agents and rails, approvals, receipts, activity, plans, orders, contacts, connected sites, settings, price history, last DefiLlama prices, encrypted chat history and ratings, a key-less trading-session marker. Session-only (`chrome.storage.session`): the unlocked secret and the trading-session lease. No key, phrase or password is ever stored in plain text.
