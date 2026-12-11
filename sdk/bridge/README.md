# tide-bridge

Local bridge from server-side agents (Node, Python, MCP, curl) to Tide Wallet through one Chrome tab. It has no dependencies.

```bash
npx @tidewallet/bridge [--port 7417] [--name "Agent name"] [--token-dir ~/.tide-bridge]
# from a clone of the repository: node bridge.mjs (same options)
```

1. Open the printed link `http://localhost:7417/#k=…` in Chrome.
2. In Tide Wallet: **Menu → Connected sites → Connect this site**.
3. Press **Connect agent** on the bridge page.

The bridge listens on 127.0.0.1 only and needs a Bearer token on every `/v1` route. It checks Host and Origin, sends no CORS headers and limits bodies to 16 KB. **It holds no keys and cannot bypass the rails.** Each request becomes a `window.tide` call in the owner's tab, and the wallet decides. When the tab is closed, the API answers `503 BRIDGE_OFFLINE`.

The API, the threat model and the codes are in [`../README.md`](../README.md#bridge-http-api-tide-bridge). Tests: `node --test test/*.test.js`.
