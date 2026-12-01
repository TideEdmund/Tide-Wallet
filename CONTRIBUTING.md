# Contributing

Thanks for your interest. Tide Wallet handles keys and money, so changes are reviewed carefully and must come with tests.

## Setup

```bash
cd extension
npm ci                 # Node.js 22+
npm run build          # -> extension/dist, load it unpacked in chrome://extensions
npm test               # 232 unit tests, no network
```

Other suites:

```bash
cd sdk && npm test                                   # SDK, bridge, MCP (Node 20+)
cd sdk/python && python -m unittest test_tide_client.py
cd server/chat-proxy && npm test                     # no key, no network
```

End-to-end tests run the built extension in Chromium through Playwright:

```bash
npm i --no-save playwright && npx playwright install chromium
node test/e2e.cjs      # also e2e-agent, e2e-trading, e2e-session, e2e-nonevm, …
```

Live network checks (read-only, no keys): `node tools/check-chains.mjs`, `check-tokens.mjs`, `check-dex.mjs`, `check-prices.mjs`, `check-nonevm.mjs`.

## Ground rules

- **No secrets in the repository.** Never commit `.env`, keys, recovery phrases or test wallet files (`extension/test/.testnet-wallet.json` is ignored on purpose).
- **No remote code.** No CDN scripts, no `eval`, no `new Function`. The build checks this.
- **Keys stay in the service worker.** Do not move key material or signing into the panel, the content script or the page.
- **User text is text.** Render names, labels and site strings with `textContent`, never `innerHTML`.
- **Rails change only with tests.** Any change to `railCheck`, `switchRail`, `budgetRail`, `swapRails`, `src/core/trading.js` or the approval flow needs a unit test for the new rule and for its refusal code; update [docs/RAILS.md](docs/RAILS.md) and [docs/TRADING.md](docs/TRADING.md).
- **Non-EVM signing changes** need a published test vector or a recorded real transaction (see `test/nonevm.test.js`, `test/fixtures/`).
- **New networks or contracts** must be verified on-chain with the scripts in `extension/tools/` (`check-chains.mjs`, `check-tokens.mjs`, `check-dex.mjs`, `check-nonevm.mjs`), not copied from a website; update [docs/NETWORKS.md](docs/NETWORKS.md).
- **Privacy changes** (a new host, a new field sent to the chat server) must update [docs/PRIVACY.md](docs/PRIVACY.md) in the same pull request.
- Keep pull requests small and focused; describe what changes for the user and how you tested it.

## Security issues

Do not open public issues for vulnerabilities: see [SECURITY.md](SECURITY.md).

## Language and licence

Code, comments and docs are in English. The only exception is product data: the wallet chat understands and answers Russian, so its keyword lists, answer strings and their tests contain Russian text.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE). Forks and contributions must not use the Tide Wallet name or logo as their own: see [TRADEMARKS.md](TRADEMARKS.md).
