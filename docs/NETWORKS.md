# Networks

Every network Tide Wallet knows, where it connects, and what works there. Source of truth: `extension/src/core/chains.js` (networks, tokens, swap contracts) and `extension/src/core/nonevm/` (Bitcoin, Solana, Tron, Stellar). If this page and the code disagree, the code wins.

> [!WARNING]
> Mainnets move real funds. Start on the test networks or with small amounts.

## Summary

| | Owner: send / receive | Owner: swap | AI agents (pay, swap, plans, orders) |
|---|---|---|---|
| 15 EVM mainnets | yes | 7 networks (Uniswap v3) | 12 networks with official Circle USDC; agents start on test networks, the owner turns mainnets on per agent |
| Base Sepolia, Sepolia (test) | yes | yes | yes (default) |
| Bitcoin, Solana, Tron, Stellar | yes | not yet ("soon") | no (`BAD_ARG`: agents are EVM-only in this version) |
| Tempo | shown as "soon", disabled | no | no |

## EVM networks

All EVM accounts derive from one recovery phrase at `m/44'/60'/0'/0/i` (up to 20 accounts). Before every signature the engine checks `eth_chainId` of the RPC against the table below; a mismatch is `RPC_CHAIN` and nothing is sent.

| Network | id | Chain id | Native coin | Tokens in registry | Swap | Agents | Gas |
|---|---|---|---|---|---|---|---|
| Ethereum | `ethereum` | 1 | ETH | 41 | yes | yes | EIP-1559 |
| Linea | `linea` | 59144 | ETH | 3 | — | yes | EIP-1559 |
| Base | `base` | 8453 | ETH | 39 | yes | yes | EIP-1559 + L1 data fee |
| Arbitrum | `arbitrum` | 42161 | ETH | 41 | yes | yes | EIP-1559 |
| BNB Chain | `bnb` | 56 | BNB | 41 | yes | no ¹ | legacy (`gasPrice`, EIP-155) |
| OP | `optimism` | 10 | ETH | 37 | yes | yes | EIP-1559 + L1 data fee |
| Polygon | `polygon` | 137 | POL | 40 | yes | yes | EIP-1559 |
| Monad | `monad` | 143 | MON | 2 | — | yes | EIP-1559 |
| Arc | `arc` | 5042 | USDC ² | 1 | — | yes | EIP-1559 |
| Robinhood Chain | `robinhood` | 4663 | ETH | 1 | — | no ¹ | EIP-1559 |
| zkSync Era | `zksync` | 324 | ETH | 4 | — | yes | EIP-1559 |
| Avalanche C-Chain | `avalanche` | 43114 | AVAX | 38 | yes | yes | EIP-1559 |
| HyperEVM | `hyperevm` | 999 | HYPE | 2 | — | yes | EIP-1559 |
| MegaETH | `megaeth` | 4326 | ETH | 1 | — | no ¹ | EIP-1559 + L1 data fee |
| Sei | `sei` | 1329 | SEI | 2 | — | yes | EIP-1559 |
| Base Sepolia (test) | `base-sepolia` | 84532 | ETH | 2 (ETH, USDC) | yes | yes (default) | EIP-1559 |
| Sepolia (test) | `sepolia` | 11155111 | ETH | 2 (ETH, USDC) | yes | yes (default) | EIP-1559 |

¹ No official Circle USDC on this network (BNB Chain has only Binance-Peg USDC), so agents cannot pay there. The owner can still send and receive.
² On Arc the native coin **is** USDC (gas is paid in USDC); the ERC-20 interface `0x3600…0000` shows the same balance.

**Tokens.** The registry (`extension/src/core/registry.json`, built by `tools/build-registry.mjs`) lists the native coin, USDC at Circle's official address, and common tokens. `node tools/check-tokens.mjs --registry` checks each one on-chain (`eth_getCode`, `symbol()`, `decimals()`, checksum). Agent payments use **USDC only**, at the official Circle address of that network.

**L1 data fee.** On OP Stack networks (Base, OP, MegaETH) the funds check adds the L1 data fee from `GasPriceOracle.getL1FeeUpperBound`.

**Swaps.** Uniswap v3 (`SwapRouter02` + `QuoterV2`), fee tiers 0.05 / 0.3 / 1 %, only where router, quoter, factory and WETH were checked against each other with live calls (`node tools/check-dex.mjs --mainnets`). Elsewhere a quote answers *"Quote unavailable · no swaps on this network yet"* (`NO_DEX`). Test-network pool prices are not market prices; the UI says so.

### EVM RPC endpoints

Public endpoints, no API keys. The build refuses any host that is not in this list (CSP `connect-src` must match `chains.js` exactly). Since 0.2.7 the manifest has no `host_permissions`: every node answers CORS for the extension, so Chrome's install dialog lists no sites. The wallet switches to the fallback on a network error, a 12 s timeout, an HTTP error or a rate limit; node errors (for example a revert) are not retried elsewhere. The primary is tried again after one minute. `node tools/check-chains.mjs` checks every endpoint live.

| Network | Primary | Fallback | Explorer |
|---|---|---|---|
| Ethereum | `ethereum-rpc.publicnode.com` | `eth.drpc.org` | etherscan.io |
| Linea | `rpc.linea.build` | `linea-rpc.publicnode.com` | lineascan.build |
| Base | `mainnet.base.org` | `base-rpc.publicnode.com` | basescan.org |
| Arbitrum | `arb1.arbitrum.io/rpc` | `arbitrum-one-rpc.publicnode.com` | arbiscan.io |
| BNB Chain | `bsc-dataseed.bnbchain.org` | `bsc-rpc.publicnode.com` | bscscan.com |
| OP | `mainnet.optimism.io` | `optimism-rpc.publicnode.com` | optimistic.etherscan.io |
| Polygon | `polygon-bor-rpc.publicnode.com` | `polygon.drpc.org` | polygonscan.com |
| Monad | `rpc.monad.xyz` | `rpc-mainnet.monadinfra.com` | monadscan.com |
| Arc | `rpc.mainnet.arc.io` | `arc.drpc.org` | explorer.arc.io |
| Robinhood Chain | `rpc.mainnet.chain.robinhood.com` | `robinhood.drpc.org` | robinhoodchain.blockscout.com |
| zkSync Era | `mainnet.era.zksync.io` | `zksync.drpc.org` | explorer.zksync.io |
| Avalanche | `api.avax.network/ext/bc/C/rpc` | `avalanche-c-chain-rpc.publicnode.com` | snowtrace.io |
| HyperEVM | `rpc.hyperliquid.xyz/evm` | `hyperliquid.drpc.org` | hyperevmscan.io |
| MegaETH | `mainnet.megaeth.com/rpc` | `megaeth.drpc.org` | mega.etherscan.io |
| Sei | `evm-rpc.sei-apis.com` | `sei-evm-rpc.publicnode.com` | seiscan.io |
| Base Sepolia | `sepolia.base.org` | `base-sepolia-rpc.publicnode.com` | sepolia.basescan.org |
| Sepolia | `ethereum-sepolia-rpc.publicnode.com` | `sepolia.gateway.tenderly.co` | sepolia.etherscan.io |

All endpoints use `https://`.

### Prices

Mainnet USD prices and 24 h change come from the DefiLlama coins API (`https://coins.llama.fi`, no key). The wallet always asks for the **whole built-in token list** in fixed batches of 60, the same URL for every user, with no cookies or referrer, so the request does not reveal the address or the holdings. Prices are cached 60 s in memory; the last good prices are kept locally and shown as *stale* if DefiLlama does not answer. Official USDC counts as 1 USD unless DefiLlama shows it more than 2 % off. Test networks never call DefiLlama: USDC is pegged at 1 and ETH comes from the test pool (with sanity checks). `node tools/check-prices.mjs` runs the same batch live.

## Bitcoin, Solana, Tron, Stellar

Own transaction formats and signing in `extension/src/core/nonevm/`; keys come from the **same recovery phrase**, account index *i* = the EVM account index. Keys are derived only while the wallet is unlocked; only the addresses are stored. Before signing, the engine derives the key again and checks that its address equals the stored address of the account (`BAD_VAULT` otherwise, nothing sent). Every recipient is checked by the network's own rules (`checkAddress`); an address of another family gets a plain refusal ("This is an EVM (0x…) address, not Bitcoin…").

| Network | Derivation path | Address | Coins | Primary API | Fallback API | Explorer |
|---|---|---|---|---|---|---|
| Bitcoin | BIP84 `m/84'/0'/i'/0/0` (secp256k1) | `bc1q…` native SegWit (P2WPKH) | BTC | `mempool.space/api` (Esplora) | `blockstream.info/api` (Esplora) | mempool.space |
| Solana | `m/44'/501'/i'/0'` (SLIP-0010 ed25519, as Phantom / Solflare) | base58 | SOL, USDC, USDT (SPL Token) | `api.mainnet-beta.solana.com` | `solana-rpc.publicnode.com` | solscan.io |
| Tron | `m/44'/195'/i'/0/0` (secp256k1, as TronLink) | `T…` | TRX, USDT (TRC-20) | `api.trongrid.io` | `tron-rpc.publicnode.com` | tronscan.org |
| Stellar | SEP-0005 `m/44'/148'/i'` (SLIP-0010 ed25519) | `G…` | XLM, USDC (Circle) | `horizon.stellar.org` | `horizon.stellar.lobstr.co` | stellar.expert |

Token addresses are pinned by hand from the issuers: Solana USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`, Solana USDT `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`, Tron USDT `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`, Stellar USDC issuer `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`.

Balances wait about 3.5 s for the node; after that the last known value is shown as stale and refreshed when the node answers. History is read straight from the network (read-only). Swaps on these networks answer *"Swaps on <Network> — soon"* (`NO_DEX`).

### Per-network send notes

| Network | What the wallet does | What you should know |
|---|---|---|
| **Bitcoin** | Uses confirmed UTXOs only, largest first. Fee levels slow / normal / fast in sat/vB (minimum 1 sat/vB). RBF is on (`nSequence 0xfffffffd`). A remainder below the dust limit goes to the fee. | **Change returns to the same address.** Simple and visible in history, but an observer can link your payments (less private than fresh change addresses). The send sheet says so. One address per account. |
| **Solana** | Recent blockhash and fee from the node. For SPL tokens the recipient's associated token account (ATA) is created in the same transaction if missing; the sender pays its rent (0.00203928 SOL). | A new SOL recipient must receive at least the rent minimum (0.00089088 SOL). Keep at least the rent on your own account or send everything. Sending to a token-account address instead of a wallet is refused. MAX keeps 0.002 SOL. |
| **Tron** | Builds `raw_data` itself (reference block from `getnowblock`), then **decodes the protobuf back and checks owner, recipient, amount, contract and fee limit before signing**. USDT energy is estimated with `triggerconstantcontract`. | Missing energy is paid by burning TRX: the sheet shows "about X, up to Y TRX". Not enough TRX → refused before signing. TRX to a not-yet-activated address costs about 1.1 TRX extra. MAX keeps 2 TRX. |
| **Stellar** | Builds and checks the XDR envelope (source, one operation, destination, amount) before signing; timebounds 5 minutes. | A new (non-existent) address can receive **only XLM**, via `create_account`, at least 1 XLM. USDC goes only to an account that already has a USDC (Circle) trustline. The base reserve ((2 + subentries) × 0.5 XLM) cannot be sent. Memo: text up to 28 bytes, or an ID — exchanges often require one. |

## Tempo: why "soon"

Tempo (chain id 4217) is listed with a logo but **disabled**: no RPC, no addresses, no keys. Tempo has **no native coin**: every transaction pays its fee in a TIP-20 stablecoin chosen per transaction (transaction type `0x76`, field `feeToken`). The wallet does not yet have a checked Tempo token list, a flow for choosing the fee token, or fee estimation in a stablecoin, and its signing has not been tested against real network data. Rather than guess the format, it does not sign there.

## Adding a network

New networks, tokens and contracts must be verified on-chain with `tools/check-chains.mjs`, `tools/check-tokens.mjs`, `tools/check-dex.mjs` (and `tools/check-nonevm.mjs` for non-EVM), never copied from a website. See [CONTRIBUTING.md](../CONTRIBUTING.md).
