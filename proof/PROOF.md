# Tide Wallet: the rails, proven on chain

A paid step is a mined transaction from the agent wallet (links below). A refused step leaves the agent wallet's **nonce unchanged**: no transaction was broadcast. That the rails decide *before* anything is signed is shown by the code (`extension/src/core/engine.js`: the rails run first, signing comes after) and by the step logs; the chain alone cannot show that nothing was signed locally. Anyone can check every line on Etherscan.

## 1. Through the Chrome extension, Ethereum mainnet, real USDC

The released wallet code running as the extension in Chrome. An agent page on `localhost` calls `window.tide`; every owner action (Connect with the "real funds" checkbox, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) is a click in the wallet panel.

- Run: 2026-12-09 00:27 UTC · **25 of 25 checks passed**
- Agent wallet: [`0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43`](https://etherscan.io/address/0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43) · allowed recipient: [`0x041968b3F1c5F08eAe0c53689A82E628027aa5EE`](https://etherscan.io/address/0x041968b3F1c5F08eAe0c53689A82E628027aa5EE) (the second address of the same wallet)
- Rails set by the owner: daily line **0.5 USDC**, per payment **0.25 USDC**, asks the owner above **0.2 USDC**; during the run the owner also sets week and month lines, working hours, "Can swap", a cooldown.

| # | Rail | Agent asks | Wallet answer | On chain | Check |
|---|---|---|---|---|---|
| 1 | — | The site reads its own rails (tide_info) | line 0.5 · per payment 0.25 · asks above 0.2 · ethereum | no transaction · nonce 7 → 7 | pass |
| 2 | dry run | Dry run of 0.05 USDC (tide_check): the same rails, nothing sent | check: allowed | no transaction · nonce 7 → 7 | pass |
| 3 | Spending limits | Pay 0.05 USDC to the allowed address | paid | [tx](https://etherscan.io/tx/0x3b23c33046974feee0851b5cd26c23a8d6b25965fe278a68860f587353434e9b) · 0.05 USDC | pass |
| 4 | Spending limits | Pay 0.3 USDC (per payment 0.25) | `PER_TX_LIMIT` | no transaction · nonce 8 → 8 | pass |
| 5 | Asks you | Pay 0.21 USDC (asks above 0.2): the owner clicks Cancel | needs_approval → cancelled | no transaction · nonce 8 → 8 | pass |
| 6 | Asks you | Pay 0.21 USDC: nobody answers in 10 s (not sent) | needs_approval → expired | no transaction · nonce 8 → 8 | pass |
| 7 | Asks you | Pay 0.22 USDC (asks above 0.2): the owner clicks Approve in the panel | paid | [tx](https://etherscan.io/tx/0x51e52e45bedb13f2e914458c21a681ffd926e2f3d6416b2b9d57a1f8ad8d89df) · 0.22 USDC | pass |
| 8 | Spending limits | Pay 0.24 USDC: 0.27 already spent today, daily line 0.5 | `LINE_REACHED` | no transaction · nonce 9 → 9 | pass |
| 9 | Spending limits | Week line set to 0.3: pay 0.05 USDC | `WEEK_LINE_REACHED` | no transaction · nonce 9 → 9 | pass |
| 10 | Spending limits | Month line set to 0.3: pay 0.05 USDC | `MONTH_LINE_REACHED` | no transaction · nonce 9 → 9 | pass |
| 11 | Allowed list | Pay 0.05 USDC to an address outside the allow-list | `UNKNOWN_ADDRESS` | no transaction · nonce 9 → 9 | pass |
| 12 | Allowed list | Pay 0.05 USDC on a network the agent is not on (Base) | `NOT_ALLOWED` | no transaction · nonce 9 → 9 | pass |
| 13 | Price check | Pay 0.05 USDC with no price source | `NO_SOURCE` | no transaction · nonce 9 → 9 | pass |
| 14 | On/off | Working hours set to a window that excludes now: pay 0.05 USDC | `OUTSIDE_HOURS` | no transaction · nonce 9 → 9 | pass |
| 15 | Allowed list | Swap 0.05 USDC → ETH while "Can swap" is off | `NOT_ALLOWED` | no transaction · nonce 9 → 9 | pass |
| 16 | swap | Swap 0.05 USDC → ETH (owner allowed swaps of USDC and ETH) | done | [tx](https://etherscan.io/tx/0x79678e3ad37026a68535199add5acc71b9a159b019eab20bd86b19e968fb0ef7) · 0.05 USDC | pass |
| 17 | Price check | Swap asking 3 % slippage (the agent may ask at most 0.5 %) | `SLIPPAGE_LIMIT` | no transaction · nonce 11 → 11 | pass |
| 18 | Allowed list | Swap USDC → WBTC (not on the agent’s coin list) | `TOKEN_NOT_ALLOWED` | no transaction · nonce 11 → 11 | pass |
| 19 | plan | DCA plan 0.03 USDC → ETH, 1 run, budget 0.06: the owner approves it in the panel, the wallet runs the step | done | [tx](https://etherscan.io/tx/0x0ade79f458f44c237bc806a5a2fa2d8c3712053454e0e73b7f4770a4bc0ce77c) · 0.03 USDC | pass |
| 20 | order | Limit buy at a price far below the market: the owner approves, it waits, the agent cancels it | order active → cancelled | no transaction · nonce 13 → 13 | pass |
| 21 | On/off | Cooldown 15 min set by the owner: a second swap right away | `COOLDOWN` | no transaction · nonce 13 → 13 | pass |
| 22 | On/off | The owner clicks Pause on the agent card: pay 0.05 USDC | `PAUSED` | no transaction · nonce 13 → 13 | pass |
| 23 | On/off | A request waits for the owner; the owner clicks Stop all agents | `PAUSED` | no transaction · nonce 13 → 13 | pass |
| 24 | On/off | The owner clicks Kill: the agent is stopped for good | `NOT_CONNECTED` | no transaction · nonce 13 → 13 | pass |
| 25 | rails | The site tries methods that would change its own rails | tide_updateAgent → BAD_METHOD | no transaction · nonce 13 → 13 | pass |

Raw data: [ethereum-browser.json](ethereum-browser.json). Script: `extension/tools/proof-browser.cjs`.

## 2. Wallet engine, Ethereum (chain 1, real money)

The same engine without the browser, through the path an agent site uses (`siteConnect → approveConnect → sitePropose`).

- Run: 2026-12-08 23:54 UTC · **9 of 9 checks passed** · agent wallet [`0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43`](https://etherscan.io/address/0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43)

| # | Agent asks | Wallet answer | On chain | Check |
|---|---|---|---|---|
| 0 | Owner swaps 0.0025 ETH → USDC in the wallet (minimum 3.549071 or nothing) | swapped | [tx](https://etherscan.io/tx/0x8bbabbe530d0e69cfb393038adf601f4780b4a912c7ae6f14f2cd2a6cc929d26) · 3.567529 USDC · block 26588877 | pass |
| 1 | Pay 0.5 USDC to the allow-listed recipient | paid | [tx](https://etherscan.io/tx/0x9da5235a0f2acfbfc32d301eeb7467858eb7ad7d89fe494c66bcb75408cbaeca) · 0.5 USDC · block 26588878 | pass |
| 2 | Pay 1.2 USDC (per-payment limit is 1) | `PER_TX_LIMIT` | no transaction · nonce 2 → 2 | pass |
| 3 | Pay 0.9 USDC (asks the owner above 0.8), the owner approves | `NEEDS_APPROVAL` → paid | [tx](https://etherscan.io/tx/0xc514233d06e4e9bdf1c239ab71c254ef62bd3c5cbed810bf6dc14c51725a3651) · 0.9 USDC · block 26588879 | pass |
| 4 | Pay 0.7 USDC (0.5 + 0.9 already spent, daily line 2) | `LINE_REACHED` | no transaction · nonce 3 → 3 | pass |
| 5 | Pay 0.1 USDC to an address outside the allow-list | `UNKNOWN_ADDRESS` | no transaction · nonce 3 → 3 | pass |
| 6 | Pay 0.1 USDC with no price source | `NO_SOURCE` | no transaction · nonce 3 → 3 | pass |
| 7 | Owner pauses the agent, the agent tries 0.1 USDC | `PAUSED` | no transaction · nonce 3 → 3 | pass |
| 8 | The agent site tries to raise its own limits | no such method | no transaction · nonce 3 → 3 | pass |

Raw data: [ethereum.json](ethereum.json). Script: `extension/tools/proof-run.mjs`.

## 3. Time rails (clock moved, nothing sent)

Temporary access cannot be waited for in a live run, so the wallet engine runs with its clock moved forward, on an empty throwaway wallet: only dry-run checks and refusals.

| # | Check | Answer | Result |
|---|---|---|---|
| 1 | Access for 1 hour: the site sees when it ends | accessUntil 2026-12-09T01:04:31.578Z | pass |
| 2 | Within the hour: a 0.3 USDC payment would pass (dry run, nothing sent) | allowed | pass |
| 3 | 59 minutes later: still allowed | allowed | pass |
| 4 | 61 minutes later: refused, access ran out | `EXPIRED` | pass |
| 5 | A real payment after expiry: refused before anything is signed | `EXPIRED` | pass |
| 6 | The agent paused itself (pausedBy: expired); only the owner can turn it on again | paused true · by expired | pass |
| 7 | The owner resumes it with access "until I stop": allowed again | allowed | pass |

Raw data: [time.json](time.json). Script: `extension/tools/proof-time.mjs`.

## Re-run it yourself

- `CHAIN=ethereum node tools/proof-run.mjs --init` creates a new small wallet only for the run; fund it, then `CHAIN=ethereum node tools/proof-run.mjs` (it asks "yes" before anything is sent).
- `node tools/proof-browser.cjs` runs the full list through the extension in Chrome; `PROOF_DRY=1` runs it on an empty throwaway wallet where nothing can be sent.
- Payments go only to the second address of the same wallet, so the money stays with whoever runs it; only gas is spent.
