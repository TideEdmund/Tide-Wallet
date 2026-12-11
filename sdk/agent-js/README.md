# @tidewallet/agent

SDK for AI agents that pay through Tide Wallet (`window.tide`). It has no dependencies. Install: `npm install @tidewallet/agent`. You get:

- `src/tide-agent.js`: ESM (`import { TideAgent } from '@tidewallet/agent'`)
- `dist/tide-agent.iife.js`: one file for `<script>`, global `TideAgentSDK` (`node build.mjs` rebuilds it)
- `src/bridge-client.js`: Node client for tide-bridge (`import { TideBridgeClient } from '@tidewallet/agent/bridge'`)
- `index.d.ts`, `bridge.d.ts`: types

The full guide (quickstart, API, codes, security) is in [`../README.md`](../README.md). Tests: `node --test test/*.test.js`.
