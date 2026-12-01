# Changelog

## 0.2.0 — unreleased

Not yet audited. See [SECURITY.md](SECURITY.md). The extension manifest still reports 0.1.0 until this version is released.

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

Not yet audited. See [SECURITY.md](SECURITY.md).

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
