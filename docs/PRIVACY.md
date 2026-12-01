# Privacy

What the Tide Wallet extension keeps, what leaves your device, and where it goes. This page mirrors the privacy policy published at [tidewallet.cc/#docs/privacy](https://tidewallet.cc/#docs/privacy) and is checked against the code (`extension/build.mjs`, `extension/src/core/chains.js`, `extension/src/core/engine.js`, `extension/src/chat/service.js`). If they disagree, the code is what runs; please report the difference.

> **Operator and contact:** questions and requests about your data go to **support@tidewallet.cc**. The operator's legal details will be published here before the first store release.

**Short version.** Your recovery phrase, password and keys are created and kept on your device and never reach us. The extension has no account, no analytics, no tracking and no ads. Nothing is sold.

## What stays on your device

| Data | How it is kept |
|---|---|
| Recovery phrase and keys | Encrypted with your password: PBKDF2-SHA256 (600 000 iterations) + AES-GCM 256. Only the ciphertext is written to disk (`chrome.storage.local`). The unlocked phrase lives in session memory (`chrome.storage.session`, extension pages only) and is wiped on lock, auto-lock or browser close. The password is never stored or sent. |
| Trading session keys | Only while "Run without me" is on: private keys of the covered accounts (never the phrase), in session memory only, dropped when the session ends or the browser closes. See [TRADING.md](TRADING.md#trading-session-run-without-me). |
| Wallet data | Account names and addresses, agents and rails, connected sites, approvals, receipts and history, plans and orders, contacts, settings, last known prices — in the extension's local storage. |
| Chat history | Last 200 messages, up to 30 days, encrypted with a key derived from the unlocked wallet (HKDF-SHA256 → AES-GCM). Unreadable while locked. Answer ratings stay local and encrypted. |
| QR / camera | The camera starts only when you press *Use camera* and Chrome asks first. QR codes are decoded on the device by Chrome's built-in `BarcodeDetector`; no image leaves it. |

## Network requests the extension makes

The extension can reach only the hosts below: the build checks that the CSP `connect-src` and `host_permissions` are exactly these and refuses any other. None of these requests contains your phrase, password or keys.

| Host(s) | When | What it receives |
|---|---|---|
| Public RPC / API nodes of each network (table below) | reading balances, fees, quotes; sending a transaction you signed | your address on that network, the calls needed for it, the signed transaction. Like any server, your IP address. A sent transaction is public on-chain. |
| Uniswap v3 quoter contracts | swap quotes | nothing extra: quotes are read through the same RPC nodes |
| `coins.llama.fi` (DefiLlama) | mainnet USD prices and 24 h change | the **same fixed list of all built-in tokens**, in fixed batches, identical for every user; no address, no holdings, no cookies, no referrer. Never on test networks. |
| Chat server (`api.tidewallet.cc` in release builds) | only when you send a chat message, after the first-message notice | the summary described below. Never with *Offline only* on. |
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

- **Local-first.** Tables, cards, the opening digest, refusal explanations and many answers are produced on your device from the wallet's own data.
- **First-message notice.** Before the first message goes to the server, the chat shows what is sent, with **Continue** and **Offline only**. Until you press one, nothing is sent.
- **Offline only** (chat settings) sends nothing at all.
- **What is sent** when a question needs the model: your recent chat messages (up to 20, each up to 2 000 characters); the coins you mention; coin symbols on your balance in the current network with amounts rounded to 4 significant digits; the current network; a short summary of your agents (name, paused, spent today / week / month, limits; no addresses or sites) and of waiting approvals (a recipient only as "contact *name*", "on allow-list" or "unknown address"); recent events in short form; account names; contact names with their networks.
- **Before sending**, addresses in your text are replaced with `[address]`: EVM (`0x` + 40 hex), Bitcoin (bech32 and legacy), Solana and other base58 addresses, Tron (`T…`) and Stellar (`G…`, `M…`). 64-character hex strings, with or without `0x`, become `[hidden key or hash]`. A message that looks like a recovery phrase (12+ BIP-39 words in a row) or a private key (Stellar `S…` seed, Bitcoin WIF, a base58 Solana secret, a bare 64-hex key, an extended `xprv` key) is neither sent nor saved.
- **Never sent:** your wallet address, contact or recipient addresses, transaction hashes, connected sites, recovery phrase, password or keys.
- The chat server forwards the summary to an AI model provider through an OpenAI-compatible API to write the answer, and logs only method, path, status, timing and model tier, not message text (`server/chat-proxy/server.mjs`).
- The assistant only proposes. Every swap, send, approval and agent change happens when you press the button.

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
- Keep your recovery phrase: without it funds cannot be reached again. Nobody holds a copy.

## Third parties

RPC and API operators in the table above (network teams, PublicNode, dRPC, Tenderly, mempool.space, Blockstream, TronGrid, the Stellar Development Foundation, LOBSTR), DefiLlama for prices, and the AI model provider behind the chat server. Each receives only what this page describes and handles it under its own policy. Google provides Chrome and the Chrome Web Store.

## Children

Tide Wallet is not meant for children under 13.

## Changes and contact

If the extension ever sends anything new, this page and the published policy change first. Questions or deletion requests: **support@tidewallet.cc**.
