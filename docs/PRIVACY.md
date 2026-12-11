# Privacy

What the Tide Wallet extension keeps, what leaves your device, and where it goes. This page mirrors the privacy policy published at [tidewallet.cc/#docs/privacy](https://tidewallet.cc/#docs/privacy) and is checked against the code (`extension/build.mjs`, `extension/src/core/chains.js`, `extension/src/core/engine.js`, `extension/src/chat/service.js`). If they disagree, the code is what runs; please report the difference.

> **Operator and contact:** Tide Wallet is maintained by the team behind [github.com/TideEdmund/Tide-Wallet](https://github.com/TideEdmund/Tide-Wallet). Questions and requests about your data go to **support@tidewallet.cc**. Formal legal details of the operator are not published yet; this line changes when they are.

**Short version.** Your recovery phrase, password and keys are created and kept on your device and never reach us. The extension has no account, no analytics, no tracking and no ads. Nothing is sold.

## What stays on your device

| Data | How it is kept |
|---|---|
| Recovery phrase and keys | Encrypted with your password: PBKDF2-SHA256 (600 000 iterations) + AES-GCM 256. Only the ciphertext is written to disk (`chrome.storage.local`). The unlocked phrase lives in session memory (`chrome.storage.session`, extension pages only) and is wiped on lock, auto-lock or browser close. The password is never stored or sent. |
| Imported phrases and keys (optional) | Only if you add an existing wallet: encrypted with AES-GCM 256 under a key derived from your main recovery phrase (HKDF-SHA256), in the extension's local storage. Readable only while the wallet is unlocked. A watched address is stored like any account address; it has no key. Nothing of this is sent anywhere. |
| Trading session keys | Only while "Run without me" is on: private keys of the covered accounts (never the phrase), in session memory only, dropped when the session ends or the browser closes. See [TRADING.md](TRADING.md#trading-session-run-without-me). |
| Wallet data | Account names and addresses, agents and rails, connected sites, approvals, receipts and history, plans and orders, contacts, settings, last known prices — in the extension's local storage. |
| Chat history | Last 200 messages, up to 30 days, encrypted with a key derived from the unlocked wallet (HKDF-SHA256 → AES-GCM). Unreadable while locked. Answer ratings stay local and encrypted. |
| QR / camera | The camera starts only when you press *Use camera* and Chrome asks first. QR codes are decoded on the device by Chrome's built-in `BarcodeDetector`; no image leaves it. |

## Network requests the extension makes

The extension can reach only the hosts below: the build checks that the CSP `connect-src` is exactly these and refuses any other. Since 0.2.7 the extension asks for **no site access at install** (`host_permissions` is empty): these public nodes answer the wallet's requests through standard CORS, so it needs no permission to "read and change data" on them. None of these requests contains your phrase, password or keys.

| Host(s) | When | What it receives |
|---|---|---|
| Public RPC / API nodes of each network (table below) | reading balances, fees, quotes; sending a transaction you signed | your address on that network, the calls needed for it, the signed transaction. Like any server, your IP address. A sent transaction is public on-chain. |
| Uniswap v3 quoter contracts | swap quotes | nothing extra: quotes are read through the same RPC nodes |
| `coins.llama.fi` (DefiLlama) | mainnet USD prices and 24 h change | the **same fixed list of all built-in tokens**, in fixed batches, identical for every user; no address, no holdings, no cookies, no referrer. Never on test networks. |
| Chat server (`api.tidewallet.cc` in release builds): `POST /chat` | when you send a chat message that is not one of the quick buttons, after the first-message notice | the summary described below |
| Chat server: `GET /hub/news` (Tide Hub) | when the wallet shows the Tide Hub banner or tab: at most every 10 minutes, or when you press *Refresh* in the Hub | nothing about you: a plain request with no address, balance or id. If you linked a Tide Pass, the 24-hour pass token is attached (see below). Like any server, your IP address. |
| Chat server: `GET /token` (TIDE card) | when you open Tide Hub: at most every 30 seconds, or when you press *Refresh*; and, until the wallet has seen TIDE live once, in the background at most every 15 minutes (for the one-time *TIDE is live* notice), then never again in the background; once TIDE is live, while the wallet panel is open, at most every 2 minutes to price TIDE in the token list (0.3.0) | nothing about you: a plain request without your address or balances; the answer is public chain data about the TIDE token (address, launch stage, curve progress, price) |
| Chat server: daily counters | on every request to the chat server | nothing about you: the server adds one to a per-day total for that address (by result: ok / error, and by caller: extension / site / other) and counts accepted Tide Pass, Tide Points and phone links. No IP, address or id is stored with them. Kept 400 days (`DATA_DIR/stats.json`). |
| Chat server: `POST /pass/link`, `POST /hub/vote`, `/points/*` (Tide Pass, Tide Points) | only when you press *Link pass* or vote | see *Tide Pass* below |
| Block explorers, faucets | only when you click a link | opened in a normal browser tab; the extension sends them nothing |

### Nodes by network

| Network | Main | Backup |
|---|---|---|
| Ethereum | ethereum-rpc.publicnode.com | eth.drpc.org |
| Linea | rpc.linea.build | linea-rpc.publicnode.com |
| Base | mainnet.base.org | base-rpc.publicnode.com |
| Arbitrum | arb1.arbitrum.io | arbitrum-one-rpc.publicnode.com |
| BNB Chain | bsc-dataseed.bnbchain.org | bsc-rpc.publicnode.com |
| OP | mainnet.optimism.io | optimism-rpc.publicnode.com |
| Polygon | polygon-bor-rpc.publicnode.com | polygon.drpc.org |
| Monad | rpc.monad.xyz | rpc-mainnet.monadinfra.com |
| Arc | rpc.mainnet.arc.io | arc.drpc.org |
| Robinhood Chain | rpc.mainnet.chain.robinhood.com | robinhood.drpc.org |
| zkSync Era | mainnet.era.zksync.io | zksync.drpc.org |
| Avalanche | api.avax.network | avalanche-c-chain-rpc.publicnode.com |
| HyperEVM | rpc.hyperliquid.xyz | hyperliquid.drpc.org |
| MegaETH | mainnet.megaeth.com | megaeth.drpc.org |
| Sei | evm-rpc.sei-apis.com | sei-evm-rpc.publicnode.com |
| Bitcoin | mempool.space | blockstream.info |
| Solana | api.mainnet-beta.solana.com | solana-rpc.publicnode.com |
| Tron | api.trongrid.io | tron-rpc.publicnode.com |
| Stellar | horizon.stellar.org | horizon.stellar.lobstr.co |
| Base Sepolia (test) | sepolia.base.org | base-sepolia-rpc.publicnode.com |
| Sepolia (test) | ethereum-sepolia-rpc.publicnode.com | sepolia.gateway.tenderly.co |

## The wallet assistant (chat)

- **The model answers.** Since 0.2.3 the release build sends your questions to the model through the chat server. There is no offline-only mode in the release build any more.
- **Answered on your device, nothing sent:** the quick buttons under the input (*What's pending*, *My agents*, *Activity*, *Help*, *Watch a test agent*), the guide and FAQ questions as they are written, a click on a refusal in your history ("why was it refused?"), the opening digest, and completing a swap card you are already filling in.
- **First-message notice.** Before the first message goes to the server, the chat shows what is sent, with **Continue**. Until you press it, nothing is sent; *Help* and *Watch a test agent* work without it.
- **If you do not want anything sent,** use only the quick buttons and the guide, or do not use the chat: the wallet itself works without it.
- **If the server does not answer,** the chat says so and offers *Try again*; it does not make up an answer on the device.
- **What is sent** when a question goes to the model: your recent chat messages (up to 20, each up to 2 000 characters); the coins you mention; coin symbols on your balance in the current network with amounts rounded to 4 significant digits; the current network; a short summary of your agents (name, paused, spent today / week / month, limits; no addresses or sites) and of waiting approvals (a recipient only as "contact *name*", "on allow-list" or "unknown address"); recent events in short form; account names; contact names with their networks.
- **Before sending**, addresses in your text are replaced with `[address]`: EVM (`0x` + 40 hex), Bitcoin (bech32 and legacy), Solana and other base58 addresses, Tron (`T…`) and Stellar (`G…`, `M…`). 64-character hex strings, with or without `0x`, become `[hidden key or hash]`. A message that looks like a recovery phrase (12+ BIP-39 words in a row) or a private key (Stellar `S…` seed, Bitcoin WIF, a base58 Solana secret, a bare 64-hex key, an extended `xprv` key) is neither sent nor saved.
- **Never sent:** your wallet address, contact or recipient addresses, transaction hashes, connected sites, recovery phrase, password or keys.
- The chat server forwards the summary to an AI model provider through an OpenAI-compatible API to write the answer, and logs only method, path, status, timing and model tier, not message text (`server/chat-proxy/server.mjs`).
- The assistant only proposes. Every swap, send, approval and agent change happens when you press the button.

## Tide Points (optional)

Tide Points are earned for actions our server can check (linking an address, a roadmap vote) and for work the team rewards by hand (bug reports, quests). They unlock product features only: no payouts, no conversion is promised.

- **Nothing is sent until you press *Link* in Tide Hub.** Linking signs a plain-text message with one account (not a transaction, costs nothing). The server checks the signature and returns a points token valid for 30 days; it stays on your device.
- **What the server keeps:** that one address and a ledger of its points (action, points, time, whether it was automatic or awarded by the team, and the team's note). Nothing else about you, and nothing from your other accounts.
- **Where the token goes:** only to the Tide Hub requests (news, votes, points). It is **never** sent with chat messages, so chat questions are not tied to the address.
- **The public board** shows the top addresses shortened (`0x12…ab34`) with their points.
- **Invites (optional).** If you enter someone's invite code when you link, the server keeps your address and theirs as a pending invite, and reads the transaction count (nonce) of your address on Ethereum, Base, Arbitrum, OP and Polygon from public nodes, to count the invite only after your wallet is really used (3 transactions within 30 days).
- **Agent payments for points.** When your linked address has agent payments or swaps that went through Tide, the wallet sends their transaction hashes (only those from the linked address) so the server can check them on chain. Transactions are public anyway; this ties them to your points.
- **The `tide` tag on agent transactions.** Agent payments and swaps carry a short ERC-8021 attribution suffix (`tide`) at the end of the transaction data, visible on chain. Your own sends and swaps carry nothing.
- **Unlink** removes the token from your device. To have the address and its ledger deleted from the server, write to support@tidewallet.cc.

## API payments (x402)

When an agent pays an API that asks for x402, the wallet signs a USDC authorization with the agent's account and gives it to the agent page, which sends it to that API. The API and its payment service see the authorization (your agent account's address, the amount, the payee) and settle it on chain, where it is public. Our servers are not involved.

## Phone alerts (optional, Telegram)

- **Off until you link it** in Menu → Phone alerts. The wallet makes a random device id and key; our server keeps the id, a hash of the key and your Telegram chat id. No address, no balance.
- **What an alert contains:** the agent's name, the amount, the coin and the network of a request that waits for you, and how long you have. No addresses. It goes through our server and Telegram.
- **What the phone can do:** Decline that request or Stop all agents. It can never approve or send anything: approving stays in the wallet.
- **Unlink** in the same place; to have the device record deleted, write to support@tidewallet.cc.

## Tide Pass (future TIDE token)

Tide Pass is not live yet: the TIDE token does not exist, and the wallet shows *Soon*. When it is live:

- **Your tier is computed on your device.** The wallet reads the TIDE balance of its own accounts and the total supply from Robinhood Chain nodes (a public read, like any balance). Nothing about the result is sent anywhere.
- **Linking the pass is optional** and is the only time an address goes to our server. *Link pass* signs a plain-text message (not a transaction, costs nothing) with the account that holds the most TIDE. The server checks the signature and reads that address's TIDE balance, then returns a pass token valid for 24 hours. The server keeps no list of linked addresses; the address is inside the token, which stays on your device.
- **Votes (Tide tier only).** A vote stores your address and your choice for that poll on the server (one vote per address, replaced if you vote again), so that each holder votes once. When votes are kept on disk they are in one file (`votes.json`) on the server; without a data folder they live in memory until a restart. Votes are not published with addresses; only counts are shown.
- **The chat never gets your address.** For a bigger assistant budget the chat sends only a *tier token*: the tier and an expiry, no address. It is the same token for every holder of that tier on the same day, so it cannot tell holders apart. The pass token with your address goes only to the Tide Hub requests.
- **Unlink** removes the token from your device. To have a vote deleted, write to support@tidewallet.cc.

## Agent sites

A site sees nothing until you press *Connect this site* and allow it in Chrome's prompt. A connected site sees only its own agent (name, limits, what is left today, networks, allowed addresses), the answers to its own requests (including transaction hashes), its own plans, orders and report. It never sees your keys, phrase, balances or other agents. The bridge does not read page content. Disconnecting removes access.

## What we never collect

- Your recovery phrase, password or private keys. We will never ask for them in any message, form or chat.
- Browsing history, page content, location or device contacts.
- Analytics, crash reports, advertising ids or fingerprints from the extension.
- Anything to sell. Data is not sold, not used for advertising and not used to judge credit.

## Deleting your data

- **Erase this wallet:** unlock screen → *Forgot password?* → *Erase this wallet* → type `ERASE`. Everything the extension stored is deleted, bridges are removed from all sites.
- **Remove wallet:** Settings → *Remove wallet from this browser* (password required). Removing the extension deletes its data too.
- **Chat:** *Clear history* in the chat settings.
- **Tide Pass:** *Unlink* in Tide Hub removes the pass token from your device.
- **Tide Points:** *Unlink* removes the points token from your device; to delete the address and its points on the server, write to support@tidewallet.cc.
- Keep your recovery phrase: without it funds cannot be reached again. Nobody holds a copy.

## Third parties

RPC and API operators in the table above (network teams, PublicNode, dRPC, Tenderly, mempool.space, Blockstream, TronGrid, the Stellar Development Foundation, LOBSTR), DefiLlama for prices, and the AI model provider behind the chat server. Each receives only what this page describes and handles it under its own policy. Google provides Chrome and the Chrome Web Store.

## Children

Tide Wallet is not meant for children under 13.

## Changes and contact

If the extension ever sends anything new, this page and the published policy change first. Questions or deletion requests: **support@tidewallet.cc**.
