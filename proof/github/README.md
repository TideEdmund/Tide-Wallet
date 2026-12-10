# Refusals, run by GitHub

A refusal sends nothing, so there is no transaction to look up. These 25 steps are therefore run by **GitHub Actions**, not by us: the extension is built from the public code and driven in Chromium on a wallet created for the run and left **empty**. The owner’s clicks (Cancel, Approve, Pause, Stop all, Kill) are made in the wallet panel. After every step the agent wallet’s nonce is read from Ethereum mainnet; a refusal must leave it unchanged.

**Latest run: all passed, 25/25 steps, nonce moved on 0 of 25.** Extension 0.2.8, 2026-12-10T17:25:31.539Z.

## Check it without a GitHub login

Every link below is public JSON or a raw file; no account is needed.

1. The result file GitHub signed: [latest.json](latest.json) ([raw](https://raw.githubusercontent.com/TideEdmund/Tide-Wallet/main/proof/github/latest.json)). Its SHA-256 is `c77b0de746e6c439967dc62091ec301ef576aed2dc4407f9f12f176cc709fe2b`.
2. The signature for exactly that SHA-256, from GitHub’s attestation API: [api.github.com/repos/TideEdmund/Tide-Wallet/attestations/sha256:c77b0de746e6…](https://api.github.com/repos/TideEdmund/Tide-Wallet/attestations/sha256:c77b0de746e6c439967dc62091ec301ef576aed2dc4407f9f12f176cc709fe2b). The signed statement names this workflow (`.github/workflows/proof.yml`) and commit `3cc1e17`.
3. The same signature in the public Sigstore transparency log, entry 4334822465: [rekor.sigstore.dev](https://rekor.sigstore.dev/api/v1/log/entries?logIndex=4334822465) · [search.sigstore.dev](https://search.sigstore.dev/?logIndex=4334822465).
4. The run itself and its status: [api.github.com/repos/TideEdmund/Tide-Wallet/actions/runs/48603319142](https://api.github.com/repos/TideEdmund/Tide-Wallet/actions/runs/48603319142) · [steps](https://api.github.com/repos/TideEdmund/Tide-Wallet/actions/runs/48603319142/jobs) · [run page](https://github.com/TideEdmund/Tide-Wallet/actions/runs/48603319142).

With the GitHub CLI: `curl -sLO https://raw.githubusercontent.com/TideEdmund/Tide-Wallet/main/proof/github/latest.json && gh attestation verify latest.json -R TideEdmund/Tide-Wallet`.

**Which wallet.** `0x5f44e532166268BC13f3B447707EE8cD36106908` is the throwaway empty wallet of this run; a new one is made every run, so its nonce is always 0. The agent wallet of the real-money mainnet proof is a different one, `0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43` ([Etherscan](https://etherscan.io/address/0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43), [PROOF.md](../PROOF.md)): its nonce counts the paid steps.

## The 25 steps

| # | Step | Wallet answer | Nonce | Pass |
|---|---|---|---|---|
| 1 | The site reads its own rails (tide_info) | line 0.5 · per payment 0.25 · asks above 0.2 · ethereum | 0 → 0 | yes |
| 2 | Dry run of 0.05 USDC (tide_check): the same rails, nothing sent | check: allowed | 0 → 0 | yes |
| 3 | Pay 0.05 USDC to the allowed address | FUNDS | 0 → 0 | yes |
| 4 | Pay 0.3 USDC (per payment 0.25) | PER_TX_LIMIT | 0 → 0 | yes |
| 5 | Pay 0.21 USDC (asks above 0.2): the owner clicks Cancel | needs_approval → cancelled | 0 → 0 | yes |
| 6 | Pay 0.21 USDC: nobody answers in 10 s (not sent) | needs_approval → expired | 0 → 0 | yes |
| 7 | Pay 0.22 USDC (asks above 0.2): the owner clicks Approve in the panel | needs_approval → cancelled | 0 → 0 | yes |
| 8 | Pay 0.24 USDC with the daily line lowered to 0.1 (nothing spent in a dry run) | LINE_REACHED | 0 → 0 | yes |
| 9 | Week line set to 0.01: pay 0.05 USDC | WEEK_LINE_REACHED | 0 → 0 | yes |
| 10 | Month line set to 0.01: pay 0.05 USDC | MONTH_LINE_REACHED | 0 → 0 | yes |
| 11 | Pay 0.05 USDC to an address outside the allow-list | UNKNOWN_ADDRESS | 0 → 0 | yes |
| 12 | Pay 0.05 USDC on a network the agent is not on (Base) | NOT_ALLOWED | 0 → 0 | yes |
| 13 | Pay 0.05 USDC with no price source | NO_SOURCE | 0 → 0 | yes |
| 14 | Working hours set to a window that excludes now: pay 0.05 USDC | OUTSIDE_HOURS | 0 → 0 | yes |
| 15 | Swap 0.05 USDC → ETH while "Can swap" is off | NOT_ALLOWED | 0 → 0 | yes |
| 16 | Swap 0.05 USDC → ETH (owner allowed swaps of USDC and ETH) | FUNDS | 0 → 0 | yes |
| 17 | Swap asking 3 % slippage (the agent may ask at most 0.5 %) | SLIPPAGE_LIMIT | 0 → 0 | yes |
| 18 | Swap USDC → WBTC (not on the agent’s coin list) | TOKEN_NOT_ALLOWED | 0 → 0 | yes |
| 19 | DCA plan 0.03 USDC → ETH, 1 run, budget 0.06: the owner approves it in the panel, the wallet runs the step | FUNDS | 0 → 0 | yes |
| 20 | Limit buy at a price far below the market: the owner approves, it waits, the agent cancels it | order active → cancelled | 0 → 0 | yes |
| 21 | Cooldown 15 min set by the owner: a second swap right away | FUNDS | 0 → 0 | yes |
| 22 | The owner clicks Pause on the agent card: pay 0.05 USDC | PAUSED | 0 → 0 | yes |
| 23 | A request waits for the owner; the owner clicks Stop all agents | PAUSED | 0 → 0 | yes |
| 24 | The owner clicks Kill: the agent is stopped for good | NOT_CONNECTED | 0 → 0 | yes |
| 25 | The site tries methods that would change its own rails | tide_updateAgent → BAD_METHOD; tide_set_limits → BAD_METHOD; tide_approve → BAD_METHOD; wallet_updateRails → BAD_METHOD; eth_sendTransaction → BAD_METHOD | 0 → 0 | yes |

Refusals are checked for real. Steps with needsFunds: true (payments, swaps, the plan, COOLDOWN) cannot finish without money and end in FUNDS.

Runs every Monday and on every release tag; this page and latest.json are replaced by each run. Videos of each run stay with the run on GitHub for 90 days.
