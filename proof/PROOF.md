# Tide Wallet: the rails, proven on chain

**Every proof on one page, with links that work without an account: [tidewallet.cc/proof](https://tidewallet.cc/proof/).**

A paid step is a mined transaction from the agent wallet (links below). A refused step leaves the agent wallet's **nonce unchanged**: no transaction was broadcast. That the rails decide *before* anything is signed is shown by the code (`extension/src/core/engine.js`: the rails run first, signing comes after) and by the step logs; the chain alone cannot show that nothing was signed locally. Anyone can check every line on Etherscan.

## Check the refusals yourself, without money

A refusal leaves nothing on chain: there is no transaction to look up, and an unchanged nonce only shows that nothing was sent. So for refused steps the mainnet table below is our own log. You do not have to trust it: the same 25 steps run on an **empty wallet** that the script creates for each run. Nothing can be sent, no money or gas is needed, and every refusal comes from the same rails code.

**Run by GitHub, not by us.** The workflow [`.github/workflows/proof.yml`](../.github/workflows/proof.yml) runs these same steps on GitHub’s own machines on every release tag and every Monday: unit tests, the extension built from the tagged code, the 25 steps in Chromium with the owner’s clicks (Cancel, Approve, Pause, Stop all, Kill) made in the wallet panel. Each run publishes the step table in its summary and keeps the result JSON and two videos for 90 days. The JSON and the videos are signed with a build provenance attestation (Sigstore): `gh attestation verify ethereum-browser-dry.json -R TideEdmund/Tide-Wallet` shows that the file came from that workflow at that commit. Runs: [Actions → Proof (refusals, dry run)](https://github.com/TideEdmund/Tide-Wallet/actions/workflows/proof.yml). **The latest result, readable and checkable without a GitHub login:** [proof/github](github/README.md) (the signed file, its SHA-256, and public links to the signature and the run).

To run it on your own machine instead:

```bash
git clone https://github.com/TideEdmund/Tide-Wallet && cd Tide-Wallet
git diff --stat v0.2.7 -- extension/src wallet # empty: the wallet code is exactly release 0.2.7 (the latest release)
cd extension && npm ci && node build.mjs          # dev build: see the note below
npm i --no-save playwright@1.61.1 && npx playwright install chromium
PROOF_DRY=1 RECORD=1 node tools/proof-browser.cjs # about 2 minutes; RECORD=1 also saves a video
npm test                                          # the unit tests, one per refusal code (table below)
```

PowerShell: `$env:PROOF_DRY=1; $env:RECORD=1; node tools/proof-browser.cjs`.

Why a dev build: in the store build, connecting a `localhost` agent page asks Chrome for permission in a system dialog that a script cannot click. The dev build allows `localhost` in advance. The rails, the engine and the panel are the same code.

Our dry run (2026-12-09 13:34 UTC, extension 0.2.6): **25 of 25 steps as expected**, nonce of the empty wallet stayed at 0. Video: [wallet panel](dry/video/wallet-panel.webm), [agent page](dry/video/agent-page.webm). Raw data: [dry/ethereum-browser-dry.json](dry/ethereum-browser-dry.json).

| # | Agent asks | Dry run (no money) | Mainnet run | Same rails code? | Unit test |
|---|---|---|---|---|---|
| 1 | The site reads its own rails (tide_info) | line 0.5 · per payment 0.25 · asks above 0.2 · ethereum | line 0.5 · per payment 0.25 · asks above 0.2 · ethereum | yes | — |
| 2 | Dry run of 0.05 USDC (tide_check): the same rails, nothing sent | check: allowed | check: allowed | yes | — |
| 3 | Pay 0.05 USDC to the allowed address | `FUNDS` | paid | needs money: rails passed, ended in `FUNDS` | — |
| 4 | Pay 0.3 USDC (per payment 0.25) | `PER_TX_LIMIT` | `PER_TX_LIMIT` | yes | `engine.test.js`: <buoy> PER_TX_LIMIT: one payment above the limit is refused whole, before the day line |
| 5 | Pay 0.21 USDC (asks above 0.2): the owner clicks Cancel | needs_approval → cancelled | needs_approval → cancelled | yes | `engine.test.js`: sites: lighthouse request is visible only to its site; status follows the owner |
| 6 | Pay 0.21 USDC: nobody answers in 10 s (not sent) | needs_approval → expired | needs_approval → expired | yes | `engine.test.js`: sites: lighthouse request is visible only to its site; status follows the owner |
| 7 | Pay 0.22 USDC (asks above 0.2): the owner clicks Approve in the panel | needs_approval → cancelled | paid | needs money | `engine.test.js`: sites: lighthouse request is visible only to its site; status follows the owner |
| 8 | Pay 0.24 USDC with the daily line lowered to 0.1 (nothing spent in a dry run) | `LINE_REACHED` | `LINE_REACHED` | yes | `engine.test.js`: approve: the line is rechecked under the lock |
| 9 | Week line set to 0.01: pay 0.05 USDC | `WEEK_LINE_REACHED` | `WEEK_LINE_REACHED` | yes | `engine.test.js`: <buoy> WEEK_LINE_REACHED and MONTH_LINE_REACHED: reset on Monday 00:00 UTC and on the 1st |
| 10 | Month line set to 0.01: pay 0.05 USDC | `MONTH_LINE_REACHED` | `MONTH_LINE_REACHED` | yes | `engine.test.js`: <buoy> WEEK_LINE_REACHED and MONTH_LINE_REACHED |
| 11 | Pay 0.05 USDC to an address outside the allow-list | `UNKNOWN_ADDRESS` | `UNKNOWN_ADDRESS` | yes | `engine.test.js`: rails: order and codes, nothing sent on refusal |
| 12 | Pay 0.05 USDC on a network the agent is not on (Base) | `NOT_ALLOWED` | `NOT_ALLOWED` | yes | `engine.test.js`: agent swap: Can swap is off by default -> <chart> NOT_ALLOWED, nothing signed |
| 13 | Pay 0.05 USDC with no price source | `NO_SOURCE` | `NO_SOURCE` | yes | `engine.test.js`: agent swap: <sounding> needs a source and a quote |
| 14 | Working hours set to a window that excludes now: pay 0.05 USDC | `OUTSIDE_HOURS` | `OUTSIDE_HOURS` | yes | `engine.test.js`: <switch> OUTSIDE_HOURS: owner local time, window edges, overnight window |
| 15 | Swap 0.05 USDC → ETH while "Can swap" is off | `NOT_ALLOWED` | `NOT_ALLOWED` | yes | `engine.test.js`: agent swap: Can swap is off by default -> <chart> NOT_ALLOWED, nothing signed |
| 16 | Swap 0.05 USDC → ETH (owner allowed swaps of USDC and ETH) | `FUNDS` | paid | needs money: rails passed, ended in `FUNDS` | — |
| 17 | Swap asking 3 % slippage (the agent may ask at most 0.5 %) | `SLIPPAGE_LIMIT` | `SLIPPAGE_LIMIT` | yes | `trading.test.js`: <sounding> SLIPPAGE_LIMIT: the agent may ask up to its max slippage |
| 18 | Swap USDC → WBTC (not on the agent’s coin list) | `TOKEN_NOT_ALLOWED` | `TOKEN_NOT_ALLOWED` | yes | `engine.test.js`: agent swap: token outside the swap list -> TOKEN_NOT_ALLOWED |
| 19 | DCA plan 0.03 USDC → ETH, 1 run, budget 0.06: the owner approves it in the panel, the wallet runs the step | `FUNDS` | paid | needs money: rails passed, ended in `FUNDS` | — |
| 20 | Limit buy at a price far below the market: the owner approves, it waits, the agent cancels it | order active → cancelled | order active → cancelled | yes | — |
| 21 | Cooldown 15 min set by the owner: a second swap right away | `FUNDS` | `COOLDOWN` | not shown without money (needs an earlier swap): see the unit test | `trading.test.js`: <chart> PAIR_NOT_ALLOWED and <switch> COOLDOWN |
| 22 | The owner clicks Pause on the agent card: pay 0.05 USDC | `PAUSED` | `PAUSED` | yes | `engine.test.js`: rails: order and codes, nothing sent on refusal |
| 23 | A request waits for the owner; the owner clicks Stop all agents | `PAUSED` | `PAUSED` | yes | `engine.test.js`: rails: order and codes, nothing sent on refusal |
| 24 | The owner clicks Kill: the agent is stopped for good | `NOT_CONNECTED` | `NOT_CONNECTED` | yes | `engine.test.js`: rails: kill cancels waiting requests; new UTC day resets the line |
| 25 | The site tries methods that would change its own rails | tide_updateAgent → BAD_METHOD | tide_updateAgent → BAD_METHOD | yes | no unit test: the bridge accepts only the methods listed in src/content.js (METHODS); checked by the dry run |

What the dry run cannot show: steps that move money (payments, swaps, the DCA step, the approved payment) stop at `FUNDS` after passing the rails, and `COOLDOWN` needs an earlier swap, so it is covered by its unit test. For `LINE_REACHED` the dry run lowers the daily line to 0.1, because an empty wallet has spent nothing. The paid steps are the ones you can check on Etherscan in the mainnet table.

What this still does not do: put the rails on chain. They run in the wallet, before signing, by design. A refusal visible on chain would need a smart-contract account that enforces the limits itself; that is a different architecture.

## 1. Through the Chrome extension, Ethereum mainnet, real USDC

The wallet code running as the extension in Chrome (a dev build: it allows the `localhost` agent page without the Chrome permission dialog; the rails are the same code as in the store build). An agent page on `localhost` calls `window.tide`; every owner action (Connect with the "real funds" checkbox, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) is a click in the wallet panel.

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

## API payments (x402), through the extension on Base Sepolia

An agent page calls a paid API that answers **402 Payment Required** (x402 v2). The agent asks the wallet (`tide_x402`); the wallet runs the rails and signs a USDC authorization; the API hands it to the public x402 test facilitator, which settles it on chain. The wallet itself broadcasts nothing.

- Run: 2026-12-09 17:01 UTC · Base Sepolia (eip155:84532), test USDC · 0.01 USDC per call · facilitator `https://x402.org/facilitator`
- Payer (the agent's account): `0x21FCc7656ACe14dfD3256526B0bDd2892aC064d3` · payee (the API): `0x87E8a601Fd7Ed7fe5e3C9522F4127956d93EBDb6`

| # | What happened | Owner | API answer | On chain |
|---|---|---|---|---|
| 1 | new API, owner clicked "Always allow this API" | asked (new API) | 200 | [tx](https://sepolia.basescan.org/tx/0x46b18d78374976447108b6f0de620f4719099ff61fd58ecdf6a73111c3029eac) |
| 2 | allowed API, below the threshold: paid without asking | not asked | 200 | [tx](https://sepolia.basescan.org/tx/0x33e627c580aa6beb6b9c99eab00d7071c98717a5165657162bdc9eb222fdf937) |

Before this run, `extension/tools/x402/facilitator-check.mjs settle` had the same facilitator settle one more payment built by the wallet's x402 code (`src/core/x402.js`) for the same two accounts, outside the extension window: [tx](https://sepolia.basescan.org/tx/0x6d3fef5bd4d4641d60ddce83bcdf56e69d70b6da28d8d11191aef77c29e5d4ae). Three payments in all, every one on chain.

Raw data: [x402-base-sepolia.json](x402-base-sepolia.json). Script: `extension/tools/x402/e2e-x402.mjs` (dev build, test USDC); `extension/tools/x402/facilitator-check.mjs verify` checks a wallet-made payment against the facilitator without moving anything.

## Re-run it yourself

- `CHAIN=ethereum node tools/proof-run.mjs --init` creates a new small wallet only for the run; fund it, then `CHAIN=ethereum node tools/proof-run.mjs` (it asks "yes" before anything is sent).
- `node build.mjs && node tools/proof-browser.cjs` runs the full list through the extension in Chrome with real money (it asks "yes" first). Without money: see "Check the refusals yourself" above.
- Payments go only to the second address of the same wallet, so the money stays with whoever runs it; only gas is spent.
