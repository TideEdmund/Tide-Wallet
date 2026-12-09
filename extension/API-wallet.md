# Extension wallet API: tokens, networks, favourites, swaps

An addition to `wallet/API.md` (that file is unchanged). All methods are called from the panel over the `tm-panel` port; the list of allowed methods is `ALLOWED` in `src/bg.js`. An error answer is always `{ ok:false, code, message }`; successful lists are returned as an array or an object without `ok`.

Network model: signing and sending work on live networks (`enabled:true`): EVM mainnets, the Base Sepolia / Sepolia testnets and non-EVM Bitcoin / Solana / Tron / Stellar (section at the end). Tempo is display only (`enabled:false`, `soonReason`).

## listChains() -> Chain[]

```json
{ "id": "base-sepolia", "name": "Base Sepolia", "chainId": 84532, "symbol": "ETH", "family": "evm",
  "testnet": true, "enabled": true, "explorer": "https://sepolia.basescan.org", "logo": "logos/chains/base-sepolia.png" }
```

Order: working testnets first (`base-sepolia`, `sepolia`), then display networks: `ethereum`, `base`, `arbitrum`, `optimism`, `polygon`, `bnb`, `avalanche`, `linea`, `zksync`, `scroll`, `gnosis`. `logo` is always a path inside the package (png 64x64): in the panel use `chrome.runtime.getURL(logo)` or a path relative to `sidepanel.html`; `img-src 'self'` allows it. Testnets use the main network's logo (Ethereum, Base).

## listTokens(chain, query?) -> Token[]

`chain` is a network id (any from `listChains`). Unknown network -> `[]`. `query` is a case-insensitive substring of `symbol`, `name` and address (e.g. `0x2260`).

```json
{ "chain": "ethereum", "symbol": "USDC", "name": "USD Coin", "decimals": 6, "address": "0xA0b8…eB48",
  "native": false, "priceUsd": 0, "logo": "logos/tokens/usdc.webp", "rank": 2, "favorite": false }
```

- `logo`: a path inside the package (webp 64x64) or `null`: then draw the fallback circle with the first letter of `symbol`.
- `rank`: lower is higher. The network's native coin = 1; then USDC 2, USDT 3, DAI 4, WBTC 5, WETH 6; well-known tokens 10+; the rest 1000+.
- Answer order: favourites, then by `rank`, then by `symbol`.
- `priceUsd` is set only for test USDC (1) for now, everything else is 0 (no prices).
- `native:true` -> `address:null`.
- Registry data is cleaned at build time and on load (length, control characters, EIP-55 address, decimals); still render it only via `textContent`.

## getFavorites(chain?) -> Token[] | { [chain]: Token[] }

With `chain`: an array of the network's favourite tokens (by `rank`, each with `favorite:true`). Without an argument: an object `{ chainId: Token[] }` only for networks that have favourites. Unknown network -> `[]`.

## toggleFavorite({ chain, symbol | address }) -> { ok, favorite, count, limit }

Toggles a token's favourite flag. `favorite` is the state after the call. The address is matched case-insensitively, the native coin by symbol. Stored in `tm.favorites` (per network), survives a restart, erased together with the wallet (Reset).

Errors: `BAD_ARG` (unknown network or token, no `symbol`/`address`, malformed address), `LIMIT` (already 20 favourites on the network: removing is always allowed, adding is not).

## swapQuote / swapExecute: what changed

- `from` and `to` are optional. Both empty: the last pair on this network (`getLastSwap`), else native coin -> the next token in the list (ETH -> USDC on testnets). One given: the other comes from the last pair, else the first suitable one. An explicitly named token that does not exist on the network is still a `BAD_ARG` error: no silent substitution. `amount` is still required.
- In the `swapQuote` answer, `from`/`to` are the pair actually used.
- `from`/`to` accept a symbol or an address.
- Display network: `DISABLED` (nothing signed). The same code for `transferQuote` and agent payments.
- On success `swapExecute` writes `tm.lastSwap = { chain, from, to, at }` and adds to the recent list. An error, an expired quote (`QUOTE_EXPIRED`), `SLIPPAGE` or a network failure write nothing.

## getLastSwap(chain?) -> { chain, from, to } | null

The last successful swap (on the given network if `chain` is set). None -> `null`.

## getRecentSwaps(chain?) -> { chain, from, to, at }[]

Up to 5 latest unique pairs (newest first; a repeated pair moves to the top instead of duplicating). Up to 5 are kept per network; without `chain`, the 5 freshest across all networks. Good for a quick pair picker.

## Error codes (new and affected)

| code | when |
|---|---|
| `DISABLED` | display-only network: signing, sending, swaps and agent payments are off for now |
| `LIMIT` | favourites: more than 20 on one network |
| `BAD_ARG` | bad arguments (unknown network/token, address format, no amount) |
| `QUOTE_EXPIRED`, `SLIPPAGE`, `NO_ROUTE`, `RPC`, `RPC_CHAIN`, `BUSY`, `LOCKED` | as before (`wallet/API.md`) |
| `NO_ROUTE` + `reason` (ui5) | `reason: 'no_pool'`: there is no pool for the pair (a tiny amount does not quote either); `'liquidity'`: a pool exists, but this amount does not go through. A network failure is always `RPC` without `reason`. |

## Send outcome: sent / not sent / unknown (`UNCERTAIN`, `PENDING_UNKNOWN`)

Every EVM send (`transferExecute`, `swapExecute`, agent payments and swaps, plan steps, orders) is tied to the signature hash: `keccak256(signed)` is computed before sending, and an "in flight" record (`tm.inflight`: network, address, nonce, hash, signed bytes, agent / request / plan / order context) is written to storage **before** `eth_sendRawTransaction`.

| Outcome | When | Answer | History / lines |
|---|---|---|---|
| sent | the node accepted; "already known"; the lookup by hash found it | `ok:true, hash` | `pending` -> `done`/`failed` by the block receipt |
| not sent | a node refusal before acceptance with no connection failure before it (`FUNDS`, `REVERTED`, `REJECTED`, `NONCE`, -32000); or the nonce is taken by ANOTHER transaction (a successful lookup did not find ours, `latest` > our nonce), then one retry with a fresh nonce | error code, "Nothing was sent" | nothing is written or counted |
| unknown | a drop / timeout while sending (the same bytes are retried up to 3 times), a lookup failure, "nonce too low" without our transaction, a fallback node refusal after a primary failure | `ok:false, code:'UNCERTAIN', hash` (+ `receiptId`, `receipt`, and `explorer` for an owner send), message "The network did not confirm whether it was sent. Check the activity before trying again." | record `status:'unknown'`; for an agent the amount is counted in the lines at once, receipt `status:'unknown'` |

Until the in-flight record is resolved, no new nonce is signed from this account on this network: `PENDING_UNKNOWN` (+ `hash`). Before that the wallet tries to resolve it on the spot: lookup by hash -> resend of THE SAME bytes (one transaction per nonce, a second transfer is impossible) -> `latest` nonce. `getActivity` (at most once per 20 s) and the receipt wait do the same check. Result: found/accepted, `unknown` -> `pending`, a normal receipt, the request `approved`; nonce taken by another, `failed`: the lines (day/week/month/swap volume), the plan budget and step counter, and the receipt (`status:'failed'`, excluded from reports) are given back; an order goes back to `active` (or `expired`). There is no manual "reset unknown".

Non-EVM (Bitcoin, Solana, Tron, Stellar): the transaction id is computed before sending; a drop while sending, a "different id" in the answer, or a fallback node refusal after a primary failure -> `UNCERTAIN` + `hash` + `explorer`, history `unknown`, the status by id is checked later (mempool = `pending`). New sends are not blocked there.

Panel: the Send / Swap screen shows "Status unknown — check Activity" with the hash and an Activity button (not a "nothing was sent" error and not a retry button); the approval card shows the `unknown` step ("Status unknown · check Activity"), and the `txstep` event carries `step:'unknown'`.

## Request status 'unknown' (recovery after a service worker crash)

An agent approval request (`listApprovals`) has the statuses `pending | approved | cancelled | expired | sending | unknown`. If the service worker died while the request was `sending`, after 90 seconds (checked once a minute and at start) it becomes `unknown`, not `cancelled`: the payment may or may not have gone out. If the receipt is already written, the request becomes `approved`. `unknown` has a `note` field: "The wallet restarted while this payment was being sent. It may or may not have gone out. Check the history and the block explorer before paying again." Show it as is and do not write "not sent". History gets a record with `status:'unknown'` (previously `pending | done | failed | refused`). Such a request cannot be approved: `approve` -> `NOT_PENDING` with the same text. For the agent site, `tide_status` returns `status:'unknown'` and `message`.

## Example

```js
const chains = await call('listChains');                       // networks for the picker; enabled:false -> grey, no actions
const toks = await call('listTokens', ['base-sepolia', 'us']); // [{symbol:'USDC', logo:'logos/tokens/usdc.webp', favorite:false, rank:2, …}]
const r = await call('toggleFavorite', [{ chain: 'ethereum', symbol: 'LINK' }]);   // { ok:true, favorite:true, count:1, limit:20 }
const last = await call('getLastSwap', ['base-sepolia']);      // { chain:'base-sepolia', from:'ETH', to:'USDC' } | null
const q = await call('swapQuote', [{ chain: 'base-sepolia', amount: 0.01 }]);      // from/to are filled in
```

## Where the registry comes from

`src/core/registry.json` is built by `tools/build-registry.mjs` (run by a person; at runtime the extension contacts nothing): addresses and parameters from the Uniswap default token list, logos from Trust Wallet assets (MIT), and for Linea, zkSync, Scroll and Gnosis, tokens from Trust Wallet. Sources and licences: `static/logos/SOURCES.md`. Testnet tokens are pinned by hand and verified on-chain: `npm run check-tokens`.

## Agent swaps (tide_swap / agentSwap)

- `createAgent` / `updateAgent` accept `canSwap` (bool, default `false`) and `swapTokens` (an array of symbols, up to 20; each must be a token on at least one working network, otherwise `BAD_ARG`; empty = USDC and the network's native coin). `listAgents` returns both fields.
- `agentSwap({ agentId, chain, from, to, amount, source, what })` from the panel (the "Agent proposes this swap" button in the agent card); an agent site calls `tide_swap` (see `docs/AGENT-API.md`). Answers as for `agentPropose`: `allowed` + `receipt`, `refused {rail, code, message}`, `needs_approval {approvalId, expiresAt}`; `BUSY`/`RPC` without `verdict`.
- New codes: `TOKEN_NOT_ALLOWED` (`<chart>`), `NO_QUOTE` (`<sounding>`). Slippage is fixed: `AGENT_SLIP_BPS = 50` (0.5 %).
- `listApprovals` request: `action.type === 'swap'`, fields `from, to, amount, usd, receive, minOut` (at quote time; after approval it is quoted again, and `minOut` in the receipt follows the new quote).
- `listReceipts` receipt: `kind:'swap', from, to, amount, receive, minOut, slippageBps, usd, hash`. Agent swap history records have `swap:true`.
- An agent swap does not change the owner's "last swap" (`getLastSwap`).

## Wallet chat (chat.send / chat.history / chat.clear / chat.dismiss)

Panel methods handled by `src/chat/service.js` in the service worker (not the engine). The chat **only proposes**: an answer may carry a card. Nothing is signed or sent, and no settings change without the owner's press:

- `{ type:'swap', chain, from, to, amount, error? }`: "Open swap" opens the swap screen with the fields filled in;
- `{ type:'send', chain, asset, amount, to: <contact name>, error? }`: "Open send" opens Send; **the panel takes the address from its own contacts** by name and network (the model and the server never see addresses); confirmation happens on the Send screen;
- `{ type:'agent', agent: <name>, action:'pause'|'resume', error? }`: the Pause / Resume button on the card calls the existing `pauseAgent(id)` / `resumeAgent(id)` only on the owner's click.

Balance and agent spend ("what's my balance", "how much did agent X spend today / this week / this month", in English or Russian) are answered as text from context, without a card.

| Method | Arguments | Answer |
|---|---|---|
| `chat.send` | `{ text, mentions:[{symbol, chain}], chain, holdings:[{symbol, amount}], agents?:[{name, paused, killed, spentToday, spentWeek, spentMonth, dailyLine, weekLine, monthLine, perTxLimit, approveAbove}], contacts?:[{name, chain}] }` | `{ ok, user, reply, offline }`; `reply.proposal` is one of the cards above. While the answer is being written, `chat.delta` events `{ text }` (the full text so far) go to the panel port |
| `chat.history` | — | `{ ok, messages, online, offlineOnly }` (v6: the last 200, no older than 30 days; `tm.chat` is AES-GCM with a key from the unlocked session phrase; locked = `LOCKED`, `messages: []`; cards from a previous session or older than 15 min have `stale: true`) |
| `chat.settings` / `chat.setOfflineOnly` | — / `true\|false` | `{ ok, offlineOnly }`: "offline only" = not a single request to the server. **Dev builds only:** in release builds (model-first, since 0.2.3) `setOfflineOnly` clears the flag and always returns `offlineOnly: false` |
| `chat.rate` | `messageId, 'up'\|'down'\|null` | `{ ok, rating }`: the rating is local only (`tm.chatRatings`, encrypted; category, route, view; no text, addresses or amounts) |
| `chat.exportRatings` | — | `{ ok, count, json }`: JSON for the developer (`kind: 'tide-wallet-chat-ratings'`) |
| `chat.digest` / `chat.digestState` | `{agents, approvals, refusals, gas}` / `{dismissed?, collapsed?}` | `{ ok, items, show, collapsed, ru }`: the digest on open, from local data, no server |
| `chat.clear` | — | `{ ok }`: history (ratings stay); erasing the wallet erases everything: history, ratings, settings, digest |
| `chat.dismiss` | `messageId` | `{ ok }`: hide a card |

Only this goes to the server (`CHAT_PROXY` + `/chat`): `messages:[{role, content}]` (up to the last 20, as text; past cards as `[proposed swap: …]`, `[proposed send: 5 USDC to Bob on …]`, `[proposed agent action: pause X]`), `context:{chain, holdings:[{symbol, amount}] (4 significant digits), mentions:[{symbol, chain, token address}], agents?:[…up to 20, only name, pause, spend and lines; no allowlist, sites or addresses], contacts?:[{name, chain} …up to 50, no addresses]}`, `stream:true` (if the panel waits for a stream).

**Stream.** The panel passes `onDelta` → the service worker sends `stream:true`; the server answers `application/x-ndjson`: lines `{t:'delta', text}` (a new piece) … `{t:'done', text, proposal}` or `{t:'error'}`. The bubble text appears as it is generated, the card comes with `done`. If the stream breaks or the answer is not a stream, one normal request (`{text, proposal}`); a 30 s timeout per request, and after a stream timeout no second request is made: an offline answer. An old server without streaming answers JSON, which also works. Addresses (any `0x…40`) and 64-char hex in the text are replaced with `[address]` / `[hidden key or hash]`; text that looks like a recovery phrase (12+ consecutive BIP-39 words) is neither sent nor saved. Server unavailable, a non-200 answer, or 30 s without an answer → an offline answer (`offline:true`): RU/EN swap phrase parsing and the FAQ from `src/chat/faq.js` (built by `node tools/build-faq.mjs` from `server/chat-proxy/knowledge/tide-wallet.md`).

The proxy URL is a build constant: `node build.mjs` (dev) → `http://localhost:8787`; `CHAT_PROXY=https://api.tidewallet.cc node build.mjs --release` → that URL (an example); `--release` without `CHAT_PROXY` → offline-only chat. Exactly this one origin is added to CSP `connect-src`.

## Accounts (v3)

One phrase, several accounts (`m/44'/60'/0'/0/i`). Keys are still derived only from the phrase in `chrome.storage.session` after unlocking.

- `listWallets()` -> `[{id, name, address, kind, source, canSign, evmOnly, archived, index, path, addresses, paths}]`. `kind`: `'account'` (main phrase, `index`), `'imported-phrase'`, `'imported-key'` (EVM only, `evmOnly:true`, no non-EVM addresses), `'watch'` (`canSign:false`).
- `importAccount({kind:'phrase', phrase, index?, name?} | {kind:'key', key, name?} | {kind:'watch', address, name?})` -> `{ok, id, name, address, kind}`; the new account becomes current. Errors: `BAD_ARG` (with `word` for a misspelt word), `BAD_CHECKSUM`, `MAIN_PHRASE` (the wallet's own phrase: use `createWallet`), `DUPLICATE` (address already in the wallet), `LIMIT` (20 imported). Phrases and keys go to the encrypted keyring (`tm.keyring`, HKDF of the main phrase → AES-GCM), never to plain storage.
- `removeAccount(id)` -> `{ok}`: imported or watch-only accounts only (`NOT_ALLOWED` for the main phrase); `HAS_AGENTS` while an agent or a running plan uses it. Its phrase or key leaves the keyring when no other account uses it.
- Signing from a watch-only account: `transferQuote`, `swapQuote`, agent payments and swaps, `createAgent` → `WATCH_ONLY`. A key account on Bitcoin, Solana, Tron or Stellar → `EVM_ONLY`.
- `createWallet(name?)` -> `{ok, id, address, index, name}`: the next index; without a name, "Account N"; at most 20 (`LIMIT`).
- `renameWallet(id, name)` -> `{ok, name}` (up to 24 characters, the text is cleaned).
- `setActiveWallet(id)`: switching (in the header). `getBalances(walletId?)`: each account has its own balances.
- `getActivity(limit?, walletId?)`: history of the current account (or `walletId`). A record has `walletId`; agent records belong to the agent's account. Migration: old records without `walletId` go to account 0 (agent records to the agent's account); nothing is lost.
- An agent is bound to an account (`walletId`) and pays only from it. `approveConnect(id, { walletId?, create | agentId })`: the account for a new site agent (current by default; unknown = `BAD_ARG`). The connection sheet has an "Account" field when there is more than one account.
- `stopAllAgents()` pauses the agents of all accounts; the "All agents stopped" record goes to the current account's history.

## Send screen: QR (v3)

The "Scan QR" button: the camera (`getUserMedia` only on pressing "Use camera", recognition with `BarcodeDetector` every 300 ms) or "Scan from image" (`<input type=file>` → `createImageBitmap` → the same `BarcodeDetector`). It understands `0x…` and EIP-681: `ethereum:0x…@chainId?value=<wei>` (address, network, amount in ETH; `1.5e15` works too) and `ethereum:<token>@chainId/transfer?address=0x…&uint256=…` (a coin from the network list and an amount). Unknown network or coin: only the address is filled in and a warning is shown. No `BarcodeDetector` (Chrome on Windows/Linux): the sheet explains and asks to paste the address. No external libraries or network requests, no manifest permissions needed (the camera on an extension page is a normal Chrome prompt; in the side panel Chrome may not show the prompt, then use "Open full screen" or "Scan from image").

## Test coin faucet, history with filters, empty states (v3, panel only)

- "Get test ETH" (empty balance, empty history, Receive screen) → choose a network → links to faucet pages in a new tab (Base Sepolia: docs.base.org Network faucets; Sepolia: sepolia-faucet.pk910.de and the Google Cloud Web3 faucet); on click the address is copied with the toast "Address copied — paste it on the faucet page". The wallet itself requests nothing.
- History: network chips (All / Base Sepolia / Sepolia), type chips (All / Sends / Swaps / Agents / Receives, if any) and an agent dropdown; the choice is in `localStorage` `tw.histf`.
- Empty states: no coins (Get test ETH, Receive), no agents (Connect a site, link `https://tidewallet.cc/#docs/agents`), no history, no contacts, nothing matches the filters (Clear filters), chat (suggestions and the Swap / My agents / Balance / How rails work chips).

## Rails v2 (panel methods; the list is `src/core/methods.js`)

- `createAgent(p)` / `updateAgent(id, p)` also accept: `template` (`'careful' | 'standard' | 'open'`, the base, explicit fields on top), `perTxLimit`, `weekLine`, `monthLine` (a number > 0 or `null`/empty = off), `hours` (`{from:'HH:MM', to:'HH:MM'}` or `null`, the owner's local time), `timelockSec` (10 / 30 / 60 / 300), `accessFor` (`'1h' | '1d' | '7d' | 'forever'`; a new term lifts the "access ended" pause). `updateAgent` answers `{ok, template, accessUntil}`.
- `listAgents()`: new agent fields: `template` (`careful|standard|open|custom`, computed), `perTxLimit`, `weekLine`, `spentWeek`, `week`, `monthLine`, `spentMonth`, `month`, `hours`, `accessUntil`, `accessFor`, `timelockSec`, `pausedBy` (`owner|panic|expired|null`), `refused` (`{[rail]: n}`).
- `listTemplates()` -> `[{id, label, dailyLine, approveAbove, perTxLimit, canSwap, swapTokens?}]`.
- `agentReport(id)` -> `{ok, days:[{day:'YYYY-MM-DD', usd, n}] ×7 (UTC, the last one is today), total7, top:[{to, label, usd, n}] ≤3, refusals:{[rail]: n}, refusedTotal, spentWeek, spentMonth}`.
- `stopAllAgents()` -> `{ok, paused, cancelled, rejected}`: all agents paused (`pausedBy:'panic'`), pending approvals cancelled, connection requests rejected. Back on: `resumeAgent` one by one.
- `removeAgent(id)`: only a killed agent (otherwise `BAD_ARG`); receipts stay.
- `resumeAgent(id)`: if the access term has already ended, it lifts it (`accessUntil:null`).
- `confirmBackup()`: the owner checked 3 words; `getState()/status()` return `backedUp` (a new wallet is `false` until checked; imports and v1 wallets are `true`).
- `rpcStatus()` -> `[{chain, urls:[main, backup], active, switches}]`; `listChains()` also returns `rpcFallback`.
- Sites: `listSites()` -> `[{origin, agentId, agent, pending}]`, `removeSite(origin)`. The panel allows a site through `connectSite(origin)` (handled by `bg.js`: checks the Chrome permission, calls `allowSite`, registers the bridge and injects it into open tabs) -> `{ok, origin, injected}` · `NO_PERMISSION` · `BAD_ORIGIN`.
- Port events: `rpc` (`{chain, active}`), `sites` (`{origins}`), `open` (`{view}`: a notification asks to show the inbox).
- Rail refusal codes: `EXPIRED`, `OUTSIDE_HOURS` (`<switch>`), `PER_TX_LIMIT`, `WEEK_LINE_REACHED`, `MONTH_LINE_REACHED` (`<buoy>`); `approve()` may return `WEEK_LINE_REACHED` / `MONTH_LINE_REACHED` / `EXPIRED`. Site: `SITE_NOT_ALLOWED`.

## Prices: `getPrices()` (ui5)

`{ ok, at, prices: { [chain]: { [SYM]: { usd|null, ch24|null, src: 'peg'|'ref'|'pool'|null, why? } } } }`, with no external APIs and no new hosts.
- `peg`: the price is pinned in `chains.js` (test USDC = 1 USD), `ch24: null`.
- `ref`: a reference snapshot passed by the host (`createEngine({ refPrices })`; used by the internal preview build only).
- `pool`: a quote from the testnet Uniswap v3 pool to USDC on the same network. Accepted only if the prices for 0.01 and 0.001 of the token differ by at most 5 % (otherwise `why:'thin'`) and the price is within the plausibility band `PRICE_BAND` (ETH/WETH $300–30,000, stablecoins $0.9–1.1, others 1e-6–1e6; otherwise `why:'absurd'`).
- `ch24` for `pool` comes only from its own history (a snapshot once an hour, `tm.priceHist`, 26 h): a snapshot aged 22–26 h is needed, otherwise `null`.
- No price (`usd:null`, `why: no_pool|thin|absurd|rpc`): the UI writes "—", not "$0.00". 60 s cache; it signs and sends nothing.

## "Run without me" trading session (panel methods)

- `startTradeSession({ password, hours: 1|4|8 } | { password, untilPlan: true })` → `{ ok, until, accounts, items, planIds, orderIds }`. The password is checked against the vault (`BAD_PASSWORD`; a pause after 5 errors, `TOO_MANY`). It covers plans and orders that are running now (`active`, the agent neither paused nor killed); nothing to cover = `NOTHING`. `untilPlan` runs until the latest end of the covered items (plan until, an estimate by `maxRuns`, order expiry), never more than 24 h; other durations = `BAD_ARG`. A new session replaces the previous one.
- `stopTradeSession()` → `{ ok, ended }`: no password, works with the wallet locked.
- `tradeSessionStatus()` → `{ ok, active, until, accounts, items, startedAt, planIds, orderIds, steps, refusals }` (no keys).
- `status()` / `getState()`: a `tradeSession: { active, until, accounts, items }` field (no keys). In `listPlans` / `listOrders` plans and orders have `inSession`.
- Port event `session`: `{ event: 'started'|'step'|'refused'|'ended', … }`; `ended` carries `reason`: `until`, `owner`, `stop_all`, `done`, `drawdown`, `refusals`, `replaced`. bg.js shows system notifications and the "▶" badge from it.
- Lease: `tm.lease` in `chrome.storage.session` is `{ keys:{walletId: private key}, until, startedAt, planIds, orderIds, steps, refusals }`, no phrase; a key-less marker `tm.leaseMark` lives in `storage.local`. Details: `docs/AGENT-API.md`, "Owner trading session".

## Non-EVM networks: Bitcoin, Solana, Tron, Stellar (live, mainnet)

Own signing and transaction formats (`src/core/nonevm/`), keys from the same phrase, only while the wallet is unlocked (the BIP39 seed stays in memory until lock; only the addresses `tm.accounts[].nx` are on disk).

| Network | Path (i = account index) | Address | Coins | Nodes (primary · fallback) |
|---|---|---|---|---|
| `bitcoin` | BIP84 `m/84'/0'/i'/0/0` | `bc1q…` (P2WPKH) | BTC | `mempool.space/api` · `blockstream.info/api` (Esplora) |
| `solana` | `m/44'/501'/i'/0'` (SLIP-0010, like Phantom) | base58 | SOL, USDC, USDT (SPL) | `api.mainnet-beta.solana.com` · `solana-rpc.publicnode.com` |
| `tron` | `m/44'/195'/i'/0/0` | `T…` | TRX, USDT (TRC-20) | `api.trongrid.io` · `tron-rpc.publicnode.com` |
| `stellar` | SEP-0005 `m/44'/148'/i'` | `G…` | XLM, USDC (Circle) | `horizon.stellar.org` · `horizon.stellar.lobstr.co` |

- `listChains()`: these networks have `nonEvm:true`, `family` (`bitcoin`/`solana`/`tron`/`stellar`), `chainId:null`, `decimals`, `reserve` (what MAX leaves), `feeLevels` (Bitcoin), `memo` (Stellar), `addressHint`, `path`, `txUrl`; `swap:false`, `agentOk:false`.
- `listWallets()`: an account has `addresses: { evm, bitcoin, solana, tron, stellar }` and `paths: {…}`.
- `getBalances()`: these networks' coins are in the shared list. A node answer is awaited at most ~3.5 s: too late, the last known value (`stale:true`) or an `errors` entry with `loading:true`; when the node answers, the `balances` port event makes the panel re-read.
- `checkAddress(chain, address)` -> `{ ok, address, warn? }` | `{ ok:false, error }`: bech32/bech32m/base58check (Bitcoin), base58 32 bytes (Solana), base58check `0x41` (Tron), StrKey + CRC16 (Stellar); an address of another family gets a clear refusal ("This is an EVM (0x…) address, not Bitcoin…"). For EVM networks: 0x/EIP-55 and the same refusal for non-EVM addresses.
- `transferQuote({ chain, asset, to, amount, feeLevel?, memo? })`: `feeLevel` is `slow`/`normal`/`fast` (Bitcoin, sat/vB), `memo` is `{ type:'text'|'id', value }` (Stellar). Answer: `nonEvm:true`, `mainnet:true`, `from`, `fee: { gasNative, maxNative?, symbol, rate?, level?, rates?, energy?, bandwidth?, rent?, reserve? }`, `notes[]` (change, ATA rent, Tron energy "up to X TRX", Stellar reserve), `warnings[]`, `errors[]`. Code `BAD_ADDRESS`: the address failed the network check.
- `transferExecute(id)` -> `{ ok, hash, explorer }`; history gets a `send` record with `status:'pending'`; the network node checks the status (`done`/`failed`).
- `getChainHistory(chain, walletId?)` -> `{ ok, chain, address, items:[{ hash, ts, status, dir:'in'|'out'|null, asset, amount }], explorer }`: address history straight from the network (read-only).
- `swapQuote` on these networks: `NO_DEX`, `reason:'nonevm'`, "Swaps on <Network> — soon".
- Agents: EVM only. `tide_propose` / `tide_check` / plans / orders with `chain:'bitcoin'|'solana'|'tron'|'stellar'` → `BAD_ARG` "Agents work on EVM networks only in this version…".

Send rules. Bitcoin: confirmed UTXOs only, largest first, change to the same address (simpler and visible in history, but it links payments on-chain), a remainder below dust goes to the fee, RBF on, at least 1 sat/vB. Solana: a new SOL recipient needs ≥ 0.00089088 SOL (rent); keep ≥ rent for yourself or send everything; SPL: the recipient's ATA is created in the same transaction (rent 0.00203928 SOL, paid by the sender); a token account address instead of a wallet is refused. Tron: the wallet builds `raw_data` itself (ref_block from `getnowblock`), and before signing parses the protobuf back and checks the owner, recipient, amount, contract and fee limit; USDT: energy is estimated with `triggerconstantcontract`, the missing part is burned in TRX ("about X, up to Y TRX"); not enough TRX = refused before signing; TRX to a non-activated address costs +1.1 TRX. Stellar: a non-existent address can only receive XLM via `create_account` ≥ 1 XLM; USDC only if the recipient has a USDC (Circle) trustline; the reserve (2 + subentries) × 0.5 XLM is not sent; memo text ≤ 28 bytes or an ID; timebounds 5 min.
