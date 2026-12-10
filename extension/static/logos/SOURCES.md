# Logo and token list sources

The files here are built by `tools/build-registry.mjs` (run by a person, not by the build or the extension). At runtime the extension contacts none of these hosts: everything is inside the package.

## Logos (chains/*.png, tokens/*.webp, 64x64)

- Source: the Trust Wallet assets repository, https://github.com/trustwallet/assets (MIT licence, Copyright (c) 2019-2023 Trust Wallet). Paths: `blockchains/<network>/info/logo.png` (networks) and `blockchains/<network>/assets/<address>/logo.png` (tokens).
- MIT notice: use, copying, modification and distribution are permitted provided the copyright notice and licence text are kept (https://github.com/trustwallet/assets/blob/master/LICENSE). The files are re-encoded (shrunk to 64x64, png/webp).
- Caveat: the MIT licence applies to the repository; the marks and project names themselves remain trademarks of their owners. Logos are shown only as identifying icons of a network or token, with no claim of partnership or endorsement. We never call brands connected or partners.
- Sepolia and Base Sepolia have no logos of their own: the Ethereum and Base marks are used respectively (files `chains/sepolia.png`, `chains/base-sepolia.png`). The UI marks them as TESTNET.
- `tokens/tide.webp`: our own mark (Tide Wallet brand, `brand/tide-wallet-avatar-1000.png`), for the TIDE token on Robinhood Chain. The token is added to the list at runtime once its address is known.
- Native coins: `tokens/eth.webp`, `pol.webp`, `bnb.webp`, `avax.webp`, `xdai.webp` are taken from the network logos of Ethereum, Polygon, BNB Chain (smartchain), Avalanche C-Chain, Gnosis (xdai).
- Polygon: the network and POL coin mark is the current purple POL mark from the same repository, `blockchains/ethereum/assets/0x455e53CBB86018Ac2B8092FdCd39d8444aFFC3F6/logo.png` (`blockchains/polygon/info/logo.png` has the old white mark). Files `chains/polygon.png`, `tokens/pol.webp`.
- Tokens without a logo in Trust Wallet assets get `logo: null`; the UI draws a fallback icon with a letter.

## Freshness check, 2026-11-26

Each file was downloaded again from Trust Wallet assets (master branch), shrunk to 64x64 with `tools/resize-logos.py` and compared pixel by pixel with the one in the package. Other tokens were not rechecked: their files come from the 2026-11-25 build (same source).

| File | Source (https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/…) | Result |
|---|---|---|
| `chains/ethereum.png, chains/sepolia.png, tokens/eth.webp` | `ethereum/info/logo.png` | unchanged |
| `chains/base.png, chains/base-sepolia.png` | `base/info/logo.png` | unchanged (the blue Base square; matches the official "The Square" mark, github.com/base/brand-kit) |
| `chains/arbitrum.png` | `arbitrum/info/logo.png` | unchanged |
| `chains/optimism.png` | `optimism/info/logo.png` | unchanged |
| `chains/polygon.png, tokens/pol.webp` | `ethereum/assets/0x455e53CBB86018Ac2B8092FdCd39d8444aFFC3F6/logo.png` | UPDATED: purple POL mark instead of the white one |
| `chains/bnb.png, tokens/bnb.webp` | `smartchain/info/logo.png` | unchanged |
| `chains/avalanche.png, tokens/avax.webp` | `avalanchec/info/logo.png` | unchanged |
| `chains/zksync.png` | `zksync/info/logo.png` | unchanged (nothing newer in the source) |
| `chains/linea.png` | `linea/info/logo.png` | unchanged |
| `chains/scroll.png` | `scroll/info/logo.png` | unchanged |
| `chains/gnosis.png, tokens/xdai.webp` | `xdai/info/logo.png` | unchanged |
| `tokens/usdc.webp` | `ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png` | unchanged |
| `tokens/usdt.webp` | `ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png` | unchanged |
| `tokens/dai.webp` | `ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png` | unchanged |
| `tokens/weth.webp` | `ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png` | unchanged |
| `tokens/wbtc.webp` | `ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png` | unchanged |
| `tokens/link.webp` | `ethereum/assets/0x514910771AF9Ca656af840dff83E8264EcF986CA/logo.png` | unchanged |
| `tokens/uni.webp` | `ethereum/assets/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/logo.png` | unchanged |
| `tokens/aave.webp` | `ethereum/assets/0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9/logo.png` | unchanged |

## Token lists (src/core/registry.json)

- Uniswap default token list, https://tokens.uniswap.org (data: address, name, symbol, decimals; the list itself is published for general use, the tooling repository https://github.com/Uniswap/token-lists is MIT). Logos from this list's `logoURI` field are NOT used (they live on third-party hosts with unclear licences).
- Linea, zkSync Era, Scroll and Gnosis have almost no tokens in the Uniswap list: `blockchains/<network>/tokenlist.json` from Trust Wallet assets (MIT) is added. Scroll: the source has no tokens, only native ETH remains.
- All entries are cleaned at build time and again on load (length, characters, EIP-55 address, decimals); the zero address and duplicate symbols on a network are dropped.
- This is display data. Mainnet addresses were not verified on-chain (signing there is off). Before enabling any mainnet: verify the addresses with `tools/check-tokens.mjs` against its RPC.

## Limit

The total size of `logos/` is at most 1.5 MB (checked by `build.mjs`). Allowed formats: png, svg, webp.
