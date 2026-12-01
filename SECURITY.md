# Security policy

Tide Wallet holds keys and moves money, so we take reports seriously and handle them privately.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report privately by one of these:

- GitHub: **Security → Report a vulnerability** on this repository (private vulnerability reporting), or
- email **support@tidewallet.cc** with the subject `SECURITY`.

Include what you found, the affected version or commit, steps to reproduce, and the impact you expect. A proof of concept on a **test network** (Base Sepolia, Sepolia) is ideal. Please do not test against mainnet funds that are not yours.

## What to expect

- We aim to acknowledge a report within a few working days and to keep you updated until it is resolved. We do not promise a fixed deadline.
- We fix first and disclose after: a public advisory is published once a fixed version is available.
- With your permission, we credit you in the advisory and the changelog.
- There is **no paid bug bounty yet**. If one starts, its terms will be published here.

## Scope

In scope:

- the extension code in this repository (`extension/`, `wallet/`): key storage, unlock and recovery, signing (EVM, Bitcoin, Solana, Tron, Stellar), transaction building, swaps, rails and trading rails, plans and orders, the trading session ("Run without me") key lease, the `window.tide` provider and bridge, message handling between extension contexts, permissions and CSP;
- the agent SDK, the local bridge (`tide-bridge`) and the MCP server in `sdk/`;
- the chat proxy in `server/chat-proxy/`;
- the build and packaging scripts.

Out of scope:

- third-party sites and dapps, public RPC providers, Uniswap and other on-chain contracts;
- social engineering, phishing that relies on the owner approving an action, physical access to an unlocked computer;
- a compromised browser, OS or extension store account;
- denial of service against public infrastructure;
- reports from automated scanners without a demonstrated impact.

## Rules for testing

- Use test networks and your own wallets only. Do not access other people's funds or data.
- Do not test against other users or degrade services for them.
- Give us reasonable time to fix before any public disclosure.

## Supported versions

| Version | Status |
|---|---|
| `main` (0.2.0, unreleased) | receives fixes |
| 0.1.0 | superseded; please test against `main` |

Only the latest version receives security fixes.

## Audit status

No external security audit has been completed yet. When one is, the report will be linked from the README and here.
