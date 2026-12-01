# Trading agent (DCA + limit order, base-sepolia)

A server-side agent that proposes two things to Tide Wallet through `tide-bridge`:

1. **DCA plan** — buy ETH with 5 USDC every day, total budget 50 USD (a hard cap).
2. **Limit order** — buy ETH with 10 USDC when ETH ≤ 2900 USDC, valid 7 days.

The owner approves each **once** in the wallet (Inbox → plan / order card). After that the **wallet** runs the plan steps on schedule and watches the order price (DefiLlama on mainnets; on test networks the wallet's test price). Every step goes through all rails: lines, chart, price source, trading rails (max slippage, position limit, daily trade volume, cooldown, pairs, drawdown stop, pool price guard). A refused step is skipped and shown to the owner; this agent never retries around a refusal.

Honest limit: plans and orders run only while the owner's browser is open and Tide Wallet is unlocked. A run missed while the browser was closed or the wallet locked is caught up once; the rest are skipped.

```bash
node sdk/bridge/bridge.mjs                         # once; open the printed link in Chrome → Connect this site → Connect agent
# in the wallet: agent card of the bridge agent → Swaps → Can swap on
node sdk/examples/trading-agent/agent.mjs          # --dca 5 --every 1d --budget 50 --buy-below 2900 --order 10
```

The same in the browser SDK: `agent.plan({...})`, `agent.order({...})`, `agent.plans()`, `agent.orders()`, `agent.report({ days: 7 })`. In MCP: `tide_plan`, `tide_order`, `tide_trades`, `tide_report`. Test network only by default; no real funds.
