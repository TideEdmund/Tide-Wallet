# Changelog

## 0.2.6 — 2026-12-09

- **Add or import a wallet** after the first one: account menu → *Add or import a wallet*. Create the next account of your phrase, import another recovery phrase (12 or 24 words, with all its networks), import a private key (EVM networks only) or watch an address (no key: balances and history only).
- Imported phrases and keys are stored in a keyring encrypted with a key derived from the main phrase (HKDF-SHA256 → AES-GCM), like the chat history. They are read only while the wallet is unlocked and survive *Forgot password* with the same phrase.
- Every signing path (send, swap, agent payments and swaps, plans, orders, the trading session, Tide Pass link) goes through one signer that checks the account address against its key. Watch-only accounts are refused with `WATCH_ONLY`; agents cannot be put on them.
- Imported and watched accounts can be removed (not the accounts of your own phrase); a watch-only banner on the home screen; Send and Swap explain it instead of opening a form.
- The landing demo shows the import forms with a sample only and never takes a real phrase or key.
- 7 new unit tests (`test/accounts-import.test.js`).
- Source: tag `v0.2.6`. Package `tide-wallet-0.2.6.zip`, SHA-256 `a231a0c38c944fd8a79bd932f1f4873db61ddbf7c1774bb353e82efde9885405`.

## 0.2.5 — 2026-12-09

- Chat guide answers no longer mention an "Offline only" setting: the release build has had no offline-only mode since 0.2.3. The guide now says which questions are answered on the device (quick buttons, guide, refusal explanations) and that the Tide Hub tab reads the news feed from the server.
- No other changes to the wallet, the rails or the agent API.
- Source: tag `v0.2.5`. Package `tide-wallet-0.2.5.zip`, SHA-256 `35d33c2c8d195ee7a7a7c1a8ba358e3f5e701fb8ad82f920bbf3ceb4442b669e`.

## 0.2.4 — 2026-12-09

- Fix: `tide_swap` from `window.tide` now passes `slippageBps` to the rails, so an agent site that asks for more than its limit gets `SLIPPAGE_LIMIT` (before, the value was dropped and the safe 0.5 % default was always used). Found by the on-chain proof run, covered by a test.
- Proof of the rails on Ethereum mainnet through the extension: [proof/PROOF.md](proof/PROOF.md).
- Source: tag `v0.2.4` (commit `63df709`). Package `tide-wallet-0.2.4.zip`, SHA-256 `eb349d9a9b0e4baf15cfeb9f977aaae20b10e2fb1ba78919f3a2219e4efbaf7a`.

## 0.2.3 — 2026-12-08

> **Source note.** Build 0.2.3 from commit `1f93d49`. The tag `v0.2.3` points to an earlier commit (`f9a1640`) that does not contain `extension/`: the release was created before the source was uploaded. Package `tide-wallet-0.2.3.zip`, SHA-256 `0e8a87d099366f9d3ac7fdd8ebb9c48fbf85f153b5ec326894132b204fe3edec`.

**Assistant**
- The model answers. Only the quick buttons (What's pending, My agents, Activity, Help), the guide questions as written, a refusal click and the swap draft are answered on the device.
- No offline mode: if the server does not answer, the chat says so and offers Try again instead of a stand-in answer.
- The model can show an "Open Tide Hub" button (`show_hub`).

**Tide Hub and Tide Pass**
- A Tide Hub tab: releases and news from the server feed (`GET /hub/news`), with the copy bundled in the build when offline.
- A banner carousel under the network picker on Home (images shipped in the package, `static/hub/`); pauses on hover and focus, no auto-turn with reduced motion.
- Tide Pass: holder tiers of the future TIDE token on Robinhood Chain by share of supply (Ripple 0.01 %, Current 0.1 %, Tide 0.5 %). The wallet reads the balance itself. Perks are product features only: themes, a holder ring, more open plans and orders per agent, longer trading sessions, an assistant reserve, early posts and roadmap votes. No payouts, no yield, no fee share. `PASS_TOKEN` is empty until TIDE is live.
- Opt-in pass link: a signed plain-text message (no transaction) -> a 24 h pass token from the chat server (`POST /pass/link`); votes `POST /hub/vote`.

**Fixes**
- The agent bridge refuses to move money if its idempotency journal cannot be read or written (`JOURNAL_UNAVAILABLE`).
- A balance read that finishes after the wallet is erased writes nothing.

## 0.2.2 — 2026-12-06

- Confirm screens for swap, send and agent approvals: what you pay, what you receive, the minimum in its own box, a real-funds banner on mainnets.
- Amounts in dollars on Swap and Send (ETH ⇄ $).
- Mainnets in the agent connect sheet, with a real-funds note and a checkbox (checked again by the engine).
- The assistant understands coin names, typos and dollar amounts, and answers cross-network swap requests honestly.
- Solana: a backup node when a public node refuses browser-extension requests (401 / 403).
- viem 2.58.10.

## 0.2.1 — 2026-12-02

- Token pages with a price chart, transaction status bar and receipts, an in-wallet guide and a simulated test agent.

## 0.2.0 — 2026-12-01


**Agent trading** ([docs/TRADING.md](docs/TRADING.md))
- Plans: `dca`, `rebalance`, `recurring_payment` with a schedule (1 min – 90 days), `until` / `maxRuns` and a hard USD budget. Orders: `limit_buy`, `limit_sell`, `take_profit`, `stop_loss` (expiry up to 90 days, default 7).
- One-approval model: the owner approves a plan or order once (15 min to answer); every step passes all rails.
- Trading rails: max slippage, position limit, daily trade volume, cooldown, allowed pairs, drawdown stop, pool-price guard against DefiLlama, no-reference-price policy, optional orders without approval. New codes: `COOLDOWN`, `DRAWDOWN_STOP`, `PAIR_NOT_ALLOWED`, `SLIPPAGE_LIMIT`, `PRICE_DEVIATION`, `NO_REF_PRICE`, `TRADE_VOLUME_REACHED`, `POSITION_LIMIT`.
- Three rail refusals in a row pause a plan; missed runs are caught up once.
- Report: payments, swap volume, realized / unrealized P&L (FIFO, fees not included), best and worst trades, refusals by rail and code, 7 / 30-day series.
- Agent API: `tide_check` (dry run), `tide_plan`, `tide_plans`, `tide_plan_cancel`, `tide_order`, `tide_orders`, `tide_order_cancel`, `tide_report` (14 methods in total); `slippageBps` on `tide_swap` up to the agent's limit.

**Trading session — "Run without me"**
- Password-confirmed lease of the keys of covered accounts only (never the phrase) in session memory, 1 / 4 / 8 h or until the plan ends, hard cap 24 h. Ends on time, *End*, *Stop all agents*, when nothing covered runs, or on browser close. Badge, banners, notifications and Activity lines.

**Bitcoin, Solana, Tron, Stellar** ([docs/NETWORKS.md](docs/NETWORKS.md))
- Send and receive BTC (native SegWit), SOL / USDC / USDT, TRX / USDT, XLM / USDC from the same recovery phrase (BIP84, SLIP-0010, SEP-0005 paths); primary and fallback public nodes; address checks per network; local transaction building with pre-sign verification (Tron `raw_data` decoded back, Stellar envelope checked); history read from the network.
- Agents stay EVM-only (`BAD_ARG` on non-EVM chains). Swaps on these networks: soon. Tempo listed as soon, disabled.

**Send reliability: every send is tied to its hash**
- The signed bytes and their hash are stored before broadcast. Three outcomes: sent, not sent, unknown (`UNCERTAIN` + hash). While an outcome is unknown, no new nonce is signed on that account (`PENDING_UNKNOWN`); the wallet settles by looking up the hash, resending the same bytes and checking the latest nonce, so a retry can never pay twice. Lines, plan budgets and receipts follow the settled outcome.
- A read error while looking up a transaction is no longer treated as "not found"; "nonce too low" after a node failover is no longer treated as sent.
- Non-EVM: the transaction id is computed before sending; a drop while sending gives `UNCERTAIN` with that id. Node responses are capped in bytes while streaming.

**SDK, bridge, MCP** ([sdk/README.md](sdk/README.md))
- `@tidewallet/agent` (browser ESM + IIFE + types), `tide-bridge` (HTTP on 127.0.0.1 with a per-start token), `tide-mcp` (stdio MCP server), Python client, examples including a trading agent. Idempotency keys, retries for `BUSY` / `RPC`, client-side rate limiter.

**Prices**
- Mainnet prices and 24 h change from DefiLlama (`coins.llama.fi`): a fixed batch of all built-in tokens, the same for every user, no address; stale prices are marked; official USDC pegged unless more than 2 % off.

**UX**
- Reworked agent card (Rails / Plans / Report tabs, plain rail names), plans-and-orders list, approval cards for plans and orders, bottom navigation (Home, AI, Agents, Activity), account menu with addresses for every network family.

**Chat**
- First-message notice: what is sent and what never is, with *Continue* / *Offline only*; nothing is sent before a choice.
- Trading answers (P&L view, new refusal codes explained), refusal explanations, opening digest.

**Repository**
- [MIT License](LICENSE) for the code and docs; [TRADEMARKS.md](TRADEMARKS.md) protects the Tide Wallet name and logo, so forks ship under their own name and icons.
- English only: every code comment, test, tool and developer doc was translated. The public export now fails on non-English text, except the chat's Russian-language support data.
- `license: MIT` in the extension, SDK and chat server `package.json`.

**Docs**
- For users: [User guide](docs/USER-GUIDE.md) (install, create, restore, send, swap, agents, approvals, troubleshooting) and [FAQ](docs/FAQ.md).
- [PRESENTATION.md](PRESENTATION.md): the project in 12 slides. Four diagrams (rails, architecture, send outcome, key lifecycle) in README and docs.
- New: TRADING, NETWORKS, PRIVACY. Updated: AGENT-API, RAILS, SECURITY-MODEL, ARCHITECTURE. The documented default time to answer is now 60 s, as in the extension (earlier docs said 10 s).

**Tests**
- 232 extension unit tests (was 140), 30 SDK / bridge / MCP tests, 3 Python tests, 33 chat server checks; new e2e suites for trading, the trading session and non-EVM networks; dedicated tests for the send outcome (`inflight.test.js`) and non-EVM node limits (`nonevm-net.test.js`).

## 0.1.0 — first release


**Wallet**
- Self-custody: 12-word recovery phrase, password-encrypted vault (PBKDF2-SHA256 600k + AES-GCM-256), session-only plaintext, auto-lock, back-off after wrong passwords, *Forgot password* via the recovery phrase or *Erase*.
- 15 EVM mainnets and the test networks Base Sepolia and Sepolia, with primary and fallback public RPCs; `eth_chainId` checked before every signature.
- Balances, send (EIP-1559, legacy on BNB Chain, OP Stack L1 data fee), receive with QR, QR scan on send, history with filters, accounts from one phrase, contacts.
- Swaps through verified Uniswap v3 deployments; exact-amount approvals; simulation before signing.

**Agents**
- Five rails (`<switch>`, `<chart>`, `<sounding>`, `<buoy>`, `<lighthouse>`), templates, per-payment limit, day / week / month lines, working hours, temporary access, adjustable time to answer, agent swaps, 7-day report, *Stop all agents*.
- `window.tide` provider only on sites the owner connected; origin from Chrome; notifications with Approve / Cancel.

**Chat**
- Local-first answers, proposal cards confirmed by the owner, encrypted history, offline-only mode; optional chat proxy that holds the model key.
