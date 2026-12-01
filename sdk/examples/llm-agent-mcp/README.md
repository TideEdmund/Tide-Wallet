# LLM agent with Tide Wallet over MCP

Scenario: "buy a data feed cheaper than $5; if the wallet refuses, explain why to the user". The LLM gets six tools (`tide_info`, `tide_limits`, `tide_check`, `tide_pay`, `tide_swap`, `tide_status`). The wallet's rails decide every payment, and the MCP server can't change them.

## 1. Bridge (once per session)

```bash
node sdk/bridge/bridge.mjs --name "LLM buyer"
```

Open the printed link (`http://localhost:7417/#k=…`) in Chrome. Then in Tide Wallet go to **Menu → Connected sites → Connect this site**, press **Connect agent** on the page, and approve it in the wallet. Pick the Careful or Standard template and add the seller's address to the allow-list.

## 2. Add the MCP server

Claude Code:

```bash
claude mcp add tide-wallet -- node /absolute/path/to/sdk/mcp/server.mjs
# optional: -e TIDE_AGENT_NAME=llm-buyer -e TIDE_BRIDGE_URL=http://127.0.0.1:7417
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "tide-wallet": {
      "command": "node",
      "args": ["/absolute/path/to/sdk/mcp/server.mjs"],
      "env": { "TIDE_AGENT_NAME": "llm-buyer" }
    }
  }
}
```

The server reads its token from `~/.tide-bridge/token`, which the bridge rewrites on every start, so there's nothing to copy. You can also set `TIDE_BRIDGE_TOKEN` yourself.

## 3. Prompt

Use [`prompt.md`](prompt.md) as the system prompt, or paste it into the chat. Then ask:

> Buy the 24 h gas-price feed from 0xABAB…ABAB if it costs less than $5.

What should happen:

| Wallet answer | What the LLM does |
|---|---|
| `SENT` | reports the tx hash |
| `REFUSED <buoy> PER_TX_LIMIT` (or another code) | explains the rule in plain words and stops. It does not retry, split the amount, or switch address or network |
| `PENDING` | tells the user the owner must approve, then calls `tide_status` with `wait=true` |
| `ERROR BRIDGE_OFFLINE` | asks the user to open the bridge tab |

All of this runs on `base-sepolia` (test network) by default. The test address is empty, so a payment that passes every rail ends in `FUNDS`. Nothing is sent.
