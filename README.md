<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/lockup-light-text.svg">
    <img src="docs/images/lockup-dark-text.svg" alt="Tide Wallet" width="320">
  </picture>
</p>

<p align="center"><b>A self-custody wallet with rails for AI agents.</b><br>
You draw the line. The agent spends below it and stops at it.</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-0.3.0-0e0f12">
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-0e0f12">
  <img alt="tests" src="https://img.shields.io/badge/unit%20tests-316%20%2B%2034%20SDK-0e0f12">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-0e0f12">
</p>

<p align="center">
  <b><a href="docs/USER-GUIDE.md">User guide</a></b> ·
  <b><a href="docs/FAQ.md">FAQ</a></b> ·
  <b><a href="PRESENTATION.md">Deck</a></b> ·
  <b><a href="https://tidewallet.cc/proof/">Proof</a></b> ·
  <a href="#the-five-rails">Rails</a> ·
  <a href="#how-it-fits-together">Architecture</a> ·
  <a href="#for-agent-developers-the-10-minute-path">Agent devs</a> ·
  <a href="#build-and-run">Build</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="LICENSE">License</a>
</p>

> [!WARNING]
> It supports mainnets that move real funds. Start with small amounts. Crypto transactions are irreversible. Not financial advice.

---

> **New here?** Install, create or restore a wallet, send, swap and connect your first agent: **[User guide](docs/USER-GUIDE.md)** · quick answers: **[FAQ](docs/FAQ.md)**.

## What it is

Tide Wallet is a Chrome extension wallet. Your keys stay in your browser, encrypted with your password. On top of a normal wallet (balances, send, receive, swap) it lets **AI agents** pay, swap and run simple trading plans for you, but only inside **rails** you set: on/off, an allow-list, a required price source, spending limits, and your approval above a threshold.

Agents are web pages (or server and LLM agents through the [SDK](sdk/README.md)). A site you connect gets `window.tide` and **proposes**; the wallet checks every proposal against the rails **before anything is signed**.

<p align="center">
  <img src="docs/images/home.png" width="200" alt="Home: balance across networks, swap, send, receive">
  <img src="docs/images/agent-rails.png" width="200" alt="Agent card: five rails in plain words, templates, pause and kill">
  <img src="docs/images/approvals.png" width="200" alt="Requests: payments above the threshold wait for the owner, with a countdown">
</p>
<p align="center"><sub>The Tide Wallet side panel. Balances shown are examples.</sub></p>


## Proof, on chain

The rails were run on **Ethereum mainnet with real USDC, through the Chrome extension itself**: an agent page calls `window.tide`, and every owner action (Connect, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) is a click in the wallet panel. **25 of 25 checks passed.**

| Rail | What was tried | Result |
|---|---|---|
| Spending limits | per payment, daily, week and month lines | paid below them ([tx](https://etherscan.io/tx/0x3b23c33046974feee0851b5cd26c23a8d6b25965fe278a68860f587353434e9b)); `PER_TX_LIMIT`, `LINE_REACHED`, `WEEK_LINE_REACHED`, `MONTH_LINE_REACHED` above them, no transaction |
| Asks you | above the threshold | Approve → paid ([tx](https://etherscan.io/tx/0x51e52e45bedb13f2e914458c21a681ffd926e2f3d6416b2b9d57a1f8ad8d89df)); Cancel → nothing sent; no answer in 10 s → expired, nothing sent |
| Allowed list | unknown address, other network, swap while off, coin not on the list | `UNKNOWN_ADDRESS`, `NOT_ALLOWED`, `TOKEN_NOT_ALLOWED`, no transaction |
| Price check | no price source, slippage above the agent's limit | `NO_SOURCE`, `SLIPPAGE_LIMIT`, no transaction |
| On/off | working hours, cooldown, Pause, Stop all, Kill | `OUTSIDE_HOURS`, `COOLDOWN`, `PAUSED`; Stop all cancels a waiting request; after Kill the site is cut off |
| Trading | agent swap, a DCA plan with one approval, a limit order | swap and plan step mined ([tx](https://etherscan.io/tx/0x79678e3ad37026a68535199add5acc71b9a159b019eab20bd86b19e968fb0ef7), [tx](https://etherscan.io/tx/0x0ade79f458f44c237bc806a5a2fa2d8c3712053454e0e73b7f4770a4bc0ce77c)); order approved, waited, cancelled |
| Rails | the site tries to change its own limits | no such method (`BAD_METHOD`) |

A refused step leaves the agent wallet's nonce unchanged: nothing is signed. Agent wallet: [`0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43`](https://etherscan.io/address/0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43). Every step with its transaction and nonces, plus an engine run and the time rails (temporary access running out): [proof/PROOF.md](proof/PROOF.md). Re-run it with your own small wallet: `extension/tools/proof-browser.cjs`.

## Networks

| | Send / receive | Swap | AI agents |
|---|---|---|---|
| **15 EVM mainnets**: Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Avalanche, Linea, zkSync Era, Monad, Arc, Robinhood Chain, HyperEVM, MegaETH, Sei | yes | Uniswap v3 on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Avalanche | USDC on the 12 networks with official Circle USDC; off until the owner turns a mainnet on |
| **Bitcoin, Solana, Tron, Stellar** | yes (BTC; SOL, USDC, USDT; TRX, USDT; XLM, USDC) | not yet | no — agents are **EVM-only** for now |
| **Tempo** | soon | — | — |

Every network has a primary and a fallback public node, no API keys. Chain ids, endpoints, derivation paths and per-network send rules (Tron energy, Stellar reserve / memo / trustline, Solana ATA rent, Bitcoin change and RBF) and why Tempo waits: **[docs/NETWORKS.md](docs/NETWORKS.md)**.

<p align="center">
  <img src="docs/images/accounts-networks.png" width="200" alt="One account, one address per network family: EVM, Bitcoin, Solana, Tron, Stellar">
  <img src="docs/images/chat-notice.png" width="200" alt="Chat: before the first message, what is sent">
</p>

## The five rails

Every agent action passes these checks in order. The first rail that says no ends the check: nothing is signed, nothing is sent.

| # | Rail | In the wallet | Question | Refusal codes |
|---|---|---|---|---|
| 1 | `<switch>` | On/off | May the agent act right now? | `KILLED` `EXPIRED` `DRAWDOWN_STOP` `PAUSED` `OUTSIDE_HOURS` `COOLDOWN` |
| 2 | `<chart>` | Allowed list | Is the network, recipient, coin and pair allowed? | `NOT_ALLOWED` `UNKNOWN_ADDRESS` `TOKEN_NOT_ALLOWED` `PAIR_NOT_ALLOWED` |
| 3 | `<sounding>` | Price check | Is there a price source and a sane quote? | `NO_SOURCE` `SLIPPAGE_LIMIT` `NO_QUOTE` `PRICE_DEVIATION` `NO_REF_PRICE` |
| 4 | `<buoy>` | Spending limits | Under the per-payment limit, day / week / month lines, trade volume, position limit? | `PER_TX_LIMIT` `LINE_REACHED` `WEEK_LINE_REACHED` `MONTH_LINE_REACHED` `TRADE_VOLUME_REACHED` `POSITION_LIMIT` |
| 5 | `<lighthouse>` | Asks you | Above the owner's threshold? | `NEEDS_APPROVAL` → waits 10–300 s (default 60 s); no answer = not sent |

<p align="center"><img src="docs/images/diagram-rails.svg" alt="The five rails in order; the first rail that says no ends the check and nothing is signed" width="100%"></p>

A payment that would cross a line is refused **whole**, never cut to fit. Templates (Careful / Standard / Open), formulas and every code in plain words: **[docs/RAILS.md](docs/RAILS.md)**.

## How it fits together

<p align="center"><img src="docs/images/diagram-architecture.svg" alt="Architecture: agent page, window.tide, content-script bridge, service worker with vault, rails, trading and failover RPC, side panel, outside services" width="100%"></p>

Keys never leave the extension; the page only proposes. Every send is tied to its transaction hash before broadcast, so a dropped connection never turns into a double payment:

<p align="center"><img src="docs/images/diagram-send-outcome.svg" alt="Send outcome: sent, not sent or unknown; unknown is settled by resending the same signed bytes" width="100%"></p>

Where the recovery phrase lives and for how long: [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md) · <a href="docs/images/diagram-keys.svg">key lifecycle diagram</a>. Modules and message flow: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Agent trading

- **Plans:** DCA, rebalance, recurring payment. **Orders:** limit buy / sell, take-profit, stop-loss.
- **One approval:** the owner approves a plan or order once; each step then passes **all** rails. A plan budget is a hard cap.
- **Trading rails:** max slippage, position limit, daily trade volume, cooldown, allowed pairs, drawdown stop, pool-price guard against DefiLlama, optional small orders without approval.
- **Safety stops:** three rail refusals in a row pause a plan; a drawdown stop pauses the agent; *Stop all agents* pauses everything.
- **Report:** payments, swap volume, realized and unrealized P&L (FIFO, network fees not included), refusals by rail.
- **Trading session — "Run without me":** with the password, the owner lets already approved plans and orders run while the wallet is locked, for 1 / 4 / 8 h or until the plan ends (max 24 h). Only the keys of covered accounts are kept in session memory, never the phrase. Chrome must stay open and the computer awake; closing the browser ends it.

Tide Wallet does not predict prices and promises no returns. Details and limits: **[docs/TRADING.md](docs/TRADING.md)**.

<p align="center">
  <img src="docs/images/trading-report.png" width="200" alt="Agent report: paid, swap volume, realized and unrealized P&L, a 7-day chart">
  <img src="docs/images/run-without-me.png" width="200" alt="Run without me: how long, password, what is kept in memory">
</p>

## Chat

A built-in assistant answers about balances, agents, approvals and refusals. The quick buttons, the guide and refusal explanations are answered on the device; other questions go to the model: a short summary (no addresses, keys or sites) goes to the chat server, which holds the model key; before the **first** message the chat shows what is sent and waits for **Continue**. The chat **only proposes**: every swap, send, approval or rail change is a card the owner confirms. History is encrypted. What goes where: **[docs/PRIVACY.md](docs/PRIVACY.md)**.

## For agent developers: the 10-minute path

**A. Browser agent** — your agent is a web page:

```js
// The owner connects your site: Menu → Connected sites → Connect this site.
const c = await window.tide.request({ method: 'tide_connect', params: { name: 'Research bot', reason: 'buys datasets' } });
const r = await window.tide.request({ method: 'tide_propose', params: {
  chain: 'base', asset: 'USDC', amount: 12, to: '0x…', source: 'price feed', what: 'dataset licence' } });
// r.verdict: 'allowed' (receipt) | 'refused' (rail, code) | 'needs_approval' (approvalId, expiresAt)
```

**B. Server agent (Node / Python)** through the local bridge — HTTP on `127.0.0.1:7417` only, token per start, no keys:

```bash
node sdk/bridge/bridge.mjs --name "Credits bot"      # open the printed link, connect http://localhost:7417 in the wallet
curl -s -H "Authorization: Bearer $(cat ~/.tide-bridge/token)" http://127.0.0.1:7417/v1/limits
```

**C. LLM agent** through MCP (with the bridge running):

```bash
claude mcp add tide-wallet -- node /absolute/path/to/sdk/mcp/server.mjs
```

Tools: `tide_info`, `tide_limits`, `tide_check`, `tide_pay`, `tide_swap`, `tide_status`, `tide_plan`, `tide_order`, `tide_trades`, `tide_report`. Examples: browser agent, Node, Python, LLM via MCP and a trading agent (DCA + limit order) in [`sdk/examples/`](sdk/examples/).

- `window.tide` reference (14 methods, errors, `expiresAt` / time-lock): **[docs/AGENT-API.md](docs/AGENT-API.md)**
- SDK, bridge, MCP, Python client, codes and the bridge threat model: **[sdk/README.md](sdk/README.md)**
- Minimal example page: [`extension/examples/agent.html`](extension/examples/agent.html)

## Build and run

Requires **Node.js 22+** (see `.nvmrc`; the SDK needs 20+).

```bash
cd extension
npm ci
npm run build          # development build -> extension/dist (chat server: http://localhost:8787)
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick `extension/dist`. The toolbar icon opens the side panel.

Release build: `CHAT_PROXY=https://your-chat-server node build.mjs --release`, or `npm run pack` for a checked store zip. Without `CHAT_PROXY` a release build's chat answers only the quick buttons and the guide. The chat server is in [`server/chat-proxy/`](server/chat-proxy/).

## Tests

Counts below are from the current tree.

```bash
cd extension && npm test                              # 316 unit tests, no network: engine, rails, trading, session, non-EVM vectors, prices, chat
cd sdk && npm test                                    # 34 tests: SDK, bridge, MCP (in-memory wallet)
cd sdk/python && python -m unittest test_tide_client.py   # 3 tests
cd server/chat-proxy && npm test                      # 33 checks, no key, no network
```

End-to-end suites drive the built extension in Chromium through Playwright (`npm i --no-save playwright && npx playwright install chromium`, then e.g. `NODE_PATH=<that node_modules> node test/e2e.cjs`). They live in [`extension/test/`](extension/test/) (`e2e*.cjs`: wallet, agent site, rails, chat, trading, trading session, non-EVM, forgot password, menu) and [`sdk/test/e2e-bridge.cjs`](sdk/test/e2e-bridge.cjs). No test makes a real transaction. Live checks of nodes, tokens, swap contracts and prices: `extension/tools/check-*.mjs`.

The build fails if the package contains `eval`, `new Function` or remote code, if the CSP differs from the node list, or if a release asks for any host permission.

## Documentation

| Doc | What |
|---|---|
| [docs/USER-GUIDE.md](docs/USER-GUIDE.md) | **for users:** install, create, restore, send, swap, agents, approvals, troubleshooting |
| [docs/FAQ.md](docs/FAQ.md) | **for users:** short answers to common questions |
| [PRESENTATION.md](PRESENTATION.md) | the project in 12 slides, with diagrams and formulas |
| [docs/AGENT-API.md](docs/AGENT-API.md) | `window.tide` reference |
| [docs/RAILS.md](docs/RAILS.md) | rails, order of checks, templates, refusal codes |
| [docs/TRADING.md](docs/TRADING.md) | plans, orders, trading rails, P&L, trading session |
| [docs/NETWORKS.md](docs/NETWORKS.md) | networks, endpoints, derivation paths, send notes |
| [sdk/README.md](sdk/README.md) | SDK, bridge, MCP, Python |
| [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md) | threat model, key storage, what is out of scope |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | contexts and module map |
| [docs/PRIVACY.md](docs/PRIVACY.md) | what leaves the device and where |
| [extension/API-wallet.md](extension/API-wallet.md) | side panel ↔ engine API |
| [CHANGELOG.md](CHANGELOG.md) | changes |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | how to contribute · how to report a vulnerability |
| [LICENSE](LICENSE) · [TRADEMARKS.md](TRADEMARKS.md) | MIT for the code · rules for the name and logo |

## Repository layout

| Path | What |
|---|---|
| `extension/src/core/` | engine, vault, networks and tokens, trading, `nonevm/` (Bitcoin, Solana, Tron, Stellar) |
| `extension/src/` | service worker `bg.js`, side panel `panel.js`, provider `inpage.js`, bridge `content.js`, `chat/` |
| `wallet/` | wallet UI (`wallet.js`, `wallet.css`) |
| `extension/static/` | manifest, HTML, CSS, fonts, logos |
| `extension/test/` | unit tests (`node --test`) and Chromium end-to-end tests |
| `extension/tools/` | live checks of nodes, tokens, swap contracts, prices; packaging; release checks |
| `sdk/` | agent SDK, local bridge, MCP server, Python client, examples |
| `server/chat-proxy/` | optional chat server (holds the model key; the extension never does) |

Everything in this repository is in English; the wallet chat itself also understands and answers Russian.

## Security

- **Report a vulnerability privately:** see **[SECURITY.md](SECURITY.md)**. Please do not open a public issue.
- The wallet will never ask for your recovery phrase in a message, a form or a chat.

## License

The code and documentation are released under the **[MIT License](LICENSE)**.

The **Tide Wallet** name, the wave logo and the icons are **not** covered by MIT. You may fork and ship the code, but a modified build must use its own name and icons and must not look like Tide Wallet: a wallet that imitates another wallet is how recovery phrases get stolen. What is and is not allowed: **[TRADEMARKS.md](TRADEMARKS.md)**.

## Acknowledgements

Built with [viem](https://viem.sh), [@noble](https://paulmillr.com/noble/) and [@scure](https://github.com/paulmillr/scure-bip39) libraries and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator). Swaps use the public Uniswap v3 contracts; prices come from DefiLlama. Token and network logos are listed with their sources in `extension/static/logos/SOURCES.md`. No partnership with these projects is implied.

[tidewallet.cc](https://tidewallet.cc) · **support@tidewallet.cc** · [x.com/tidewalletcc](https://x.com/tidewalletcc) · [t.me/tidewalletcc](https://t.me/tidewalletcc)
