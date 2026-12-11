# Changelog

## 0.3.0 — 2026-12-11

- **TIDE has a dollar value.** The official TIDE (signed address only) is priced from Pons: our server reads the curve or pool price and multiplies it by ETH from DefiLlama. The row shows it and the total counts it; the source and time are in the price tooltip. No 24-hour change: right after launch the price jumps.
- **A token's own contract is never a recipient.** Sending to the address of a token on the wallet's list (TIDE, USDC…) is refused: whatever goes there is lost for good. A recipient that is another token contract gets a warning, and a plain *not the official one* when it calls itself like TIDE; any other contract gets a note. ETH to the network's WETH contract is allowed (it wraps). The review sheet now shows these warnings on EVM networks too.
- **Fees on Robinhood Chain when the network does not answer.** The ETH line of the TIDE card keeps the last known amount with its time, offers *Retry* and tries again by itself three times, 15 seconds apart; before the first read it says *checking*.
- **Launch slide.** Once the wallet has verified the signed TIDE address itself, Home's carousel shows *TIDE is live. Check the address.* (the image ships in the package; before that the slide stays hidden even if the feed lists it).
- TIDE card: *Check on explorer* (the Blockscout page of the signed address), and a line that the wallet lists only checked tokens, so a "TIDE" sent from anywhere else never shows up.
- Fixes: the TIDE row shows the TIDE logo (the token list now reloads when a token joins it after load); the "did not answer" notice wraps instead of cutting off the time; the icon badge could stay empty while a request waited (two recounts finished out of order: they now run one at a time).
- Packaging: `tools/pack.mjs` refuses a store package without the `api.tidewallet.cc` server (`PACK_OFFLINE=1` to build one on purpose).
- Privacy: once TIDE is live and while the panel is open, the TIDE price comes from `GET /token` at most every 2 minutes; the request carries nothing about you. See docs/PRIVACY.md.
- Tests: 316 unit (new `v030.test.js`: Pons price, badge queue; `engine.test.js`: token-contract recipients, WETH); `tools/pass-live.mjs` 45 checks, `e2e-hub.cjs` 15.
- Source: tag `v0.3.0`. Package `tide-wallet-0.3.0.zip`, SHA-256 `c1b24b9dabb66a06a3c96595dbc56843401d9f17a212622c27fbecdd04af5894`.

## 0.2.9 — 2026-12-11

- **Only the signed TIDE address counts.** The team signs TIDE's address once, offline (Ed25519; the key never touches the server). The wallet ships the public key and checks the signature before it lists TIDE, marks it *Official* or builds the Pons link. An address without a valid signature (a hacked server, a DNS trick) is shown as *Address not verified*, gets no links and is never listed. `tools/tide-sign.mjs` signs and verifies; the server passes the signature in `/token` and in the Hub feed (`PASS_TOKEN_SIG`).
- **"Is this TIDE?"** Paste any Robinhood Chain address in Tide Hub: the wallet says whether it is the official TIDE, and flags lookalike names and symbols (T1DE, TIDE with a Greek or Cyrillic letter, "Tide Wallet"…). Read-only; nothing is signed.
- **Robinhood Chain under load.** When every node of a network fails (overload, rate limits, timeouts), balances show the last known amounts marked *last known* and a notice says which network did not answer and since when, with *Retry*. A network that was never read says the balances are unknown, not zero. Before, a failed batch read showed 0 for every coin. The Tide Pass keeps its last tier, marked stale.
- **Getting TIDE in.** The TIDE card opens the Pons page of the signed address (Tide Wallet does not connect to Pons: buy with a wallet that does, then send TIDE here). It shows your ETH on Robinhood Chain, what a trade has cost in fees (measured on real Pons trades) and two links taken from Robinhood's documentation: the canonical Arbitrum bridge and Robinhood's list of bridges.
- **Launch day.** The first time the wallet sees the signed address, the icon shows *NEW* and Tide Hub shows *TIDE is live* once (no price, no "buy"). For ten minutes from then the card warns that an anti-sniper tax can take up to 99% of a buy.
- Tide Pass: watch-only accounts no longer count toward the tier. The server gives a $ market cap for USDG / USDC / USDT pairs too.
- Agents: tests now pin that agents cannot use Robinhood Chain, pay in TIDE or swap TIDE by default.
- Hub feed: `hidden` entries are not served; `below` entries are shown only to older versions.
- Tests: 312 unit (new: `a3-balances.test.js`, `b9-b10.test.js`, more in `tide.test.js`, `pass.test.js`, `engine.test.js`), server `test-tide.mjs` 10 groups; `e2e-tide.cjs` (18, throwaway signing key); `tools/pass-live.mjs` runs the Tide Pass end to end against real Pons tokens with a local relay (39 checks, nothing bought).
- Source: tag `v0.2.9`. Package `tide-wallet-0.2.9.zip`, SHA-256 `2311c3aee773ee373ac75583eb36ba55648de83075172b39956f0fc47a74a1a0`.

## 0.2.8 — 2026-12-10

- **TIDE, ready for launch.** When TIDE's address is known (the one our server announces, or `PASS_TOKEN` in `pass.js`), the wallet adds TIDE to the token list of Robinhood Chain: balance, send and token page work like any other token. Until then nothing changes.
- **TIDE card in Tide Hub.** Address with copy, launch stage and, while the token is on a Pons bonding curve, the progress to graduation; market cap; links to Pons and Blockscout (built in the wallet from the address, not taken from the server). Before launch it says the address will appear here and on tidewallet.cc at the same moment.
- Server: `tide-token.mjs`, route `GET /token` (public chain data, cached 30 s, readable from any page). The launch stack is read on chain, not configured: the Pons v2 factory (bonding curve: `realQuoteReserve / graduationThreshold`, phase curve → swept → Uniswap v4 pool) or the Pons v3 factory (no curve, a locked Uniswap v4 pool from the first block). Pool price from Uniswap v4 `StateView.getSlot0`. Tests: `test-tide.mjs` (8 groups); checked against live Pons v2 and v3 tokens on Robinhood Chain.
- Privacy: the TIDE card asks `api.tidewallet.cc/token` when you open Tide Hub (at most every 30 s); the request carries nothing about you. See docs/PRIVACY.md.
- Tests: `extension/test/tide.test.js` (4). `e2e-hub.cjs` reads the number of banner slides from the bundled feed.
- Source: tag `v0.2.8`. Package `tide-wallet-0.2.8.zip`, SHA-256 `a0ba5a9d52ab491e9a9fe7712753294602bffd150af4c83964d5e8b68dfa8dee`.

## 0.2.7 — 2026-12-09

- **Tide Points.** Tide Hub → Tide Points: link one account (a signed plain-text message, no transaction) and earn points for actions the server can check (linking: 100 once; a roadmap vote: 10 per poll) and for work the team rewards by hand (bug and security reports, quests). Automatic points are capped at 300 a week. 500 points open the Ripple perks without TIDE (themes, holder ring, roadmap votes), 2000 add early posts. Points unlock features only: no payouts, no conversion promised.
- Server: `points.mjs` keeps an append-only ledger (`DATA_DIR/points.log`, one JSON line per entry); totals are summed from the lines. `points-award.mjs` adds team awards and corrections. New routes `/points/link`, `/points/me`, `/points/top` (shortened addresses only). The points token goes only to the Hub routes, never with chat messages.
- Roadmap polls are open to Tide-tier holders and to 500+ points; the first vote in a poll earns 10 points.
- **The chat never carries an address.** The Tide Pass chat boost now uses a tier-only token (`x-tide-tier`: tier and expiry, no address; the same string for every holder of a tier on the same UTC day). The address-bearing pass token goes only to the Hub routes; the chat server ignores it.
- Tests: `server/chat-proxy/test-points.mjs` (12), `test-telegram.mjs` (5), more in `test-pass.mjs` (12); `extension/test/points.test.js` (2); ERC-8021 checks in `engine.test.js`.
- **Points, phase two.** Quests in the Hub (the team marks them done with `points-award.mjs --ref <quest>`, once per address). Invite codes: an invite counts (+50, and +25 to the invited wallet) only after the invited address makes 3 transactions on Ethereum, Base, Arbitrum, OP or Polygon within 30 days; at most 10 a month. Agent payments through Tide earn 5 each, checked on chain by hash (`/points/claim`).
- **ERC-8021 attribution.** Agent payments (USDC transfer) and agent swaps (router call) carry the `tide` attribution suffix at the end of the calldata, so anyone can see on chain that a payment went through the rails. Owner sends and swaps carry nothing.
- **API payments (x402).** An agent that gets 402 Payment Required from an API asks the wallet (`tide_x402`); the wallet runs the rails (new switch *API payments*, off by default; a new API waits for the owner with *Always allow this API*; per payment and lines as usual) and signs an EIP-3009 USDC authorization for exactly that amount to that payee, valid at most 5 minutes. x402 v2 (`PAYMENT-REQUIRED` / `PAYMENT-SIGNATURE`) and v1 (`X-PAYMENT`). SDK `tide.fetch(url)`, bridge `POST /v1/x402` and `fetchPaid`, MCP `tide_fetch_paid`. Proven through the extension on Base Sepolia with the public x402 facilitator: [proof/x402-base-sepolia.json](proof/x402-base-sepolia.json).
- **Phone alerts (Telegram).** Menu → Phone alerts: when an agent asks above the line, the phone shows it and can Decline the request or Stop all agents. The phone can never approve. Server: `telegram.mjs`, routes `/tg/*`, `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_NAME`.
- **Votes by snapshot.** A Tide Pass vote counts only if the address held the Tide tier at the poll's snapshot block (`snapshotBlock` in the feed, or fixed at the first vote and kept). `PASS_RPC` takes a list: Robinhood Chain with a dRPC fallback.
- **Research: rails on chain with EIP-7702** (`research/rails-7702/`, test networks only, not audited): a delegate contract that enforces an agent's per-payment limit, daily line, allow-list, pause, Stop all and Kill, so a refused payment is a reverted transaction. 8 tests in a local Prague EVM; a Base Sepolia script.
- **No site access at install.** The manifest has no `host_permissions` any more, so Chrome's install dialog no longer lists dozens of node addresses under "Read and change data on several sites". Every RPC node, the Bitcoin / Solana / Tron / Stellar nodes, DefiLlama and the chat server answer the wallet's requests through standard CORS (checked for each host from the extension origin), so no permission is needed.
- Where the wallet may connect is still fixed by CSP `connect-src`, and the build still refuses any host outside `chains.js`. A release build now also fails if it asks for any host permission.
- Optional permissions are unchanged: an agent site gets access only when you connect it.
- Checked in Chromium on the release build with no host permissions: balances on all 17 EVM networks and on Bitcoin, Solana and Tron, prices, and a swap quote.
- Source: tag `v0.2.7`. Package `tide-wallet-0.2.7.zip`, SHA-256 `e285a2d643eab066fe53c8a70b1c996270045d11559d228d2869ed364efd190a`.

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
