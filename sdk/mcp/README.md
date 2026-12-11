# tide-mcp

MCP server (stdio, JSON-RPC 2.0) that gives an LLM the Tide Wallet tools `tide_info`, `tide_limits`, `tide_check`, `tide_pay`, `tide_swap` and `tide_status`. It works over [tide-bridge](../bridge).

**No dependencies.** The stdio transport (`initialize`, `ping`, `tools/list`, `tools/call`, notifications) is small, so it's implemented here instead of pulling in `@modelcontextprotocol/sdk`. It supports protocol versions `2025-06-18`, `2025-03-26` and `2024-11-05`.

```bash
claude mcp add tide-wallet -- node /absolute/path/to/sdk/mcp/server.mjs
```

Claude Desktop config:

```json
{ "mcpServers": { "tide-wallet": { "command": "npx", "args": ["-y", "@tidewallet/mcp"], "env": { "TIDE_AGENT_NAME": "llm-buyer" } } } }
```

From a clone of the repository instead: `"command": "node", "args": ["/absolute/path/to/sdk/mcp/server.mjs"]`. Listed in the official MCP Registry as `io.github.TideEdmund/tide-wallet`.

Environment variables:

- `TIDE_BRIDGE_URL`: default `http://127.0.0.1:7417`
- `TIDE_BRIDGE_TOKEN` or `TIDE_BRIDGE_TOKEN_FILE`: default `~/.tide-bridge/token`
- `TIDE_AGENT_NAME`: name shown in the bridge journal
- `TIDE_DEFAULT_CHAIN`: default `base-sepolia`

A refusal comes back as a normal tool result (`isError:false`) whose text starts with `REFUSED`, explains the rule and says not to retry it or work around it. Transport and wallet errors (`BRIDGE_OFFLINE`, `LOCKED`, …) come back as `isError:true` with a hint for the user. Example scenario: [`../examples/llm-agent-mcp`](../examples/llm-agent-mcp). Tests: `node --test test/*.test.js`.
