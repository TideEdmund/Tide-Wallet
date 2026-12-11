#!/usr/bin/env node
// tide-mcp: MCP server (stdio, JSON-RPC 2.0, newline-delimited) that gives an LLM agent Tide Wallet tools over tide-bridge.
// No dependencies: the MCP stdio transport is small enough to implement here (initialize, ping, tools/list, tools/call).
// The wallet's rails decide every payment. This server never holds keys and cannot change or bypass the rails.
//   env: TIDE_BRIDGE_URL (default http://127.0.0.1:7417), TIDE_BRIDGE_TOKEN or TIDE_BRIDGE_TOKEN_FILE (default ~/.tide-bridge/token),
//        TIDE_AGENT_NAME (shown in the bridge journal), TIDE_DEFAULT_CHAIN (default base-sepolia)
import readline from 'node:readline';
// installed from npm: the @tidewallet/agent package; inside the repository (node sdk/mcp/server.mjs): the source next door
const { TideBridgeClient } = await import('@tidewallet/agent/bridge').catch(() => import('../agent-js/src/bridge-client.js'));
const { explainRefusal } = await import('@tidewallet/agent').catch(() => import('../agent-js/src/tide-agent.js'));

export const VERSION = '0.1.0';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CHAIN = process.env.TIDE_DEFAULT_CHAIN || 'base-sepolia';

const RULES = 'Tide Wallet decides every payment, swap, plan step and order by the owner\'s rails (allow-list, daily/weekly/monthly lines, per-payment limit, approval threshold, hours, trading rails). ' +
  'A refusal is a normal, final answer from the owner\'s rules: do NOT retry the same payment, do NOT try to get around it (another address, splitting the amount, another network, a swap instead). ' +
  'Explain the refusal to the user in plain words and stop. "pending" means the owner must approve in the wallet: wait with tide_status (wait=true) or tell the user. ' +
  'ERROR UNCERTAIN means the network did not confirm whether it was sent (it may have gone out; the wallet counted it and checks it by hash): never repeat it, not even with a new idempotencyKey; tell the user to check the wallet activity. ' +
  'ERROR PENDING_UNKNOWN means an earlier transaction is still unresolved and nothing new was signed: do not retry in a loop; tell the user.';

const chainProp = { type: 'string', description: 'Network id. Default "' + CHAIN + '" (test network). Mainnets work only if the owner turned them on for this agent (see tide_limits.chains).', default: CHAIN };
const TOOLS = [
  { name: 'tide_info', description: 'Read this agent\'s connection to Tide Wallet: connected, locked, and the agent view (lines, spent, allow-list, chains). Read-only, sends nothing.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'tide_limits', description: 'What this agent may spend right now: remaining today/week/month (USDC), per-payment limit, approval threshold (above it the owner must approve), working hours, allowed networks, allow-listed recipients, whether swaps are allowed. Read-only. Call before planning a purchase.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'tide_check', description: 'Pre-check a payment or swap WITHOUT sending: returns the wallet\'s verdict (allowed / refused with rail and code / needs_approval). Funds are not checked; rails can change before you pay. ' + RULES,
    inputSchema: { type: 'object', properties: { type: { type: 'string', enum: ['pay', 'swap'], default: 'pay' }, chain: chainProp, amount: { type: 'number', exclusiveMinimum: 0, description: 'USDC for a payment; units of "from" for a swap.' },
      to: { type: 'string', description: 'Payment: recipient 0x address (must be on the allow-list). Swap: symbol to receive.' }, from: { type: 'string', description: 'Swap only: symbol to give, e.g. USDC.' },
      source: { type: 'string', description: 'Where the price came from (required by the wallet), e.g. "vendor price page".' } }, required: ['amount'], additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'tide_pay', description: 'Propose a USDC payment. The wallet answers: sent (receipt with tx hash), refused (rail + code: final, do not retry or work around), or pending (the owner must approve before expiresAt; nothing is sent until then). ' + RULES +
    ' Use the same idempotencyKey if you must repeat a call after a network error: the same key is never paid twice.',
    inputSchema: { type: 'object', properties: { chain: chainProp, amount: { type: 'number', exclusiveMinimum: 0, description: 'Amount in USDC.' }, to: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$', description: 'Recipient address; must be on this agent\'s allow-list (tide_limits.allowlist).' },
      source: { type: 'string', description: 'Where the price came from (required).' }, what: { type: 'string', description: 'What is being bought, shown to the owner.' },
      idempotencyKey: { type: 'string', maxLength: 128, description: 'Unique id for this purchase, e.g. "order-2026-11-28-01". Reuse it only to repeat the SAME purchase.' },
      waitForApproval: { type: 'boolean', default: false, description: 'If the owner must approve, wait for the answer (up to the owner\'s time-lock, max 5 min).' } },
      required: ['amount', 'to', 'source', 'what'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: 'tide_swap', description: 'Propose a swap through the wallet (only if the owner turned on swaps for this agent; slippage 0.5 % by default; you may pass slippageBps up to the max the owner set for this agent). Same answers as tide_pay: sent / refused (final) / pending. ' + RULES,
    inputSchema: { type: 'object', properties: { chain: chainProp, from: { type: 'string', description: 'Symbol to give, e.g. USDC.' }, to: { type: 'string', description: 'Symbol to receive, e.g. ETH.' }, amount: { type: 'number', exclusiveMinimum: 0, description: 'Amount of "from".' },
      source: { type: 'string', description: 'Where the price came from (required).' }, what: { type: 'string' }, slippageBps: { type: 'integer', minimum: 1, maximum: 10000, description: 'Optional; at most the max slippage the owner set (default 50 = 0.5 %).' }, idempotencyKey: { type: 'string', maxLength: 128 }, waitForApproval: { type: 'boolean', default: false } },
      required: ['from', 'to', 'amount', 'source'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: 'tide_status', description: 'Status of a payment or swap that waits for the owner (approvalId from tide_pay / tide_swap): pending, approved (sent, with receipt), cancelled or expired (nothing sent). With wait=true it waits until the owner answers or the time-lock runs out.',
    inputSchema: { type: 'object', properties: { approvalId: { type: 'string' }, wait: { type: 'boolean', default: false }, expiresAt: { type: 'number', description: 'expiresAt from the pending answer (optional).' } }, required: ['approvalId'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'tide_fetch_paid', description: 'Call an HTTP API that may charge per request with x402 (HTTP 402 Payment Required). If the API asks for payment, the wallet pays in USDC through the same rails (a new API, or an amount above the threshold, waits for the owner) and the request is retried once. Returns the HTTP status, a few headers and the body (text, cut at 20 000 characters). A refusal is final: do not retry or work around it.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', pattern: '^https://', description: 'The API URL (https).' }, method: { type: 'string', enum: ['GET', 'POST'], default: 'GET' },
      body: { type: 'string', maxLength: 20000, description: 'Request body for POST (sent as is).' }, contentType: { type: 'string', default: 'application/json' },
      what: { type: 'string', description: 'What the call is for, shown to the owner.' }, waitForApproval: { type: 'boolean', default: true } },
      required: ['url'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  // ---------- trading: plans, orders, report ----------
  { name: 'tide_plan', description: 'Propose a strategy plan that the OWNER must approve once in Tide Wallet: "dca" (give `amount` of `from` for `to` every period), "rebalance" (keep target shares, one swap of at most maxStepUsd per check) or "recurring_payment" (USDC to an address on the allow-list). ' +
      'Nothing runs until the owner approves; the answer is PENDING with a planId (or REFUSED with rail + code: a final answer from the owner\'s rules, do not retry or work around it). After approval the WALLET runs each step on schedule and every step still goes through all rails (a refused step is skipped). ' +
      'budget is a hard cap in USD for the whole plan. Plans run only while the owner\'s browser is open and the wallet is unlocked. Check progress with tide_trades.',
    inputSchema: { type: 'object', properties: { type: { type: 'string', enum: ['dca', 'rebalance', 'recurring_payment'] },
      params: { type: 'object', description: 'dca: { chain, from, to, amount } · rebalance: { chain, targets: { ETH: 50, USDC: 50 }, tolerancePct, maxStepUsd } · recurring_payment: { chain, to (allow-listed 0x address), amount (USDC) }. chain defaults to "' + CHAIN + '".' },
      schedule: { type: ['object', 'string'], description: 'How often: { everySec: 86400 } (60 s to 90 days) or "1h", "1d", "7d".' }, until: { type: 'number', description: 'End time, ms since epoch (at most one year ahead).' },
      maxRuns: { type: 'integer', minimum: 1, maximum: 1000 }, budget: { type: 'number', exclusiveMinimum: 0, description: 'Total cap of the plan in USD. Required.' },
      source: { type: 'string', description: 'Where the prices come from (required for swaps), e.g. "DefiLlama".' }, what: { type: 'string', description: 'Shown to the owner on the plan card.' } },
      required: ['type', 'params', 'schedule', 'budget', 'source'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: 'tide_order', description: 'Propose a limit or stop order on a pair like "ETH/USDC" (price = USDC per 1 ETH): limit_buy and stop_loss trigger at price <= triggerPrice, limit_sell and take_profit at >=. amount is in the coin you GIVE (the quote coin for limit_buy, the base coin otherwise). ' +
      'The OWNER approves the order once (PENDING with orderId), unless the owner allowed small orders without approval (then ACTIVE). REFUSED (rail + code) is a final answer: do not retry or work around it. ' +
      'The wallet watches the DefiLlama price about once a minute while the owner\'s browser is open, and at the trigger swaps through all rails (a pool quote far from DefiLlama is refused: PRICE_DEVIATION). Check with tide_trades.',
    inputSchema: { type: 'object', properties: { type: { type: 'string', enum: ['limit_buy', 'limit_sell', 'take_profit', 'stop_loss'] }, chain: chainProp, pair: { type: 'string', description: 'BASE/QUOTE, e.g. ETH/USDC.' },
      amount: { type: 'number', exclusiveMinimum: 0 }, triggerPrice: { type: 'number', exclusiveMinimum: 0 }, expiresAt: { type: 'number', description: 'ms since epoch; default 7 days, at most 90.' },
      slippageBps: { type: 'integer', minimum: 1, maximum: 10000, description: 'Optional; at most the owner\'s max slippage for this agent.' }, source: { type: 'string' }, what: { type: 'string' } },
      required: ['type', 'pair', 'amount', 'triggerPrice', 'source'], additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } },
  { name: 'tide_trades', description: 'List this agent\'s plans and orders with their status (pending = waits for the owner, active, paused, completed, filled, cancelled, expired, failed), budget used, next run and recent history. Optionally cancel one of them with cancelPlanId / cancelOrderId (only this agent\'s own). Read-only unless you cancel.',
    inputSchema: { type: 'object', properties: { cancelPlanId: { type: 'string' }, cancelOrderId: { type: 'string' } }, additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: 'tide_report', description: 'This agent\'s report for 7 or 30 days: paid in payments, swap volume, realized P&L (FIFO, USD at trade time), unrealized P&L of open positions, best and worst trades, refusals by rail and code. Read-only; numbers come from the wallet\'s own receipts.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', enum: [7, 30], default: 7 } }, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } }
];

function summary(name, r) {
  if (!r || typeof r !== 'object') return 'OK';
  if (r.status === 'refused') return 'REFUSED by the wallet: <' + (r.rail || '?') + '> ' + r.code + '. ' + (r.message || '') + ' Why: ' + explainRefusal(r.code) + ' This is the owner\'s rule and a final answer: do not retry this payment or try to get around it; explain it to the user.';
  if (r.status === 'pending' && r.planId) return 'PENDING: the owner must approve this plan once in Tide Wallet before ' + new Date(r.expiresAt).toISOString() + ' (planId ' + r.planId + '). Nothing runs until then; after approval every step still goes through the rails. Check with tide_trades.';
  if (r.status === 'pending' && r.orderId) return 'PENDING: the owner must approve this order once in Tide Wallet before ' + new Date(r.expiresAt).toISOString() + ' (orderId ' + r.orderId + '). Nothing runs until then. Check with tide_trades.';
  if (r.status === 'active' && r.orderId) return 'ACTIVE: the order was placed within the owner\'s "orders without approval" limit (orderId ' + r.orderId + '). The wallet watches the price while the browser is open; at the trigger it still goes through the rails.';
  if (r.status === 'pending') return 'PENDING: the owner must approve in Tide Wallet before ' + new Date(r.expiresAt).toISOString() + ' (approvalId ' + r.approvalId + '). Nothing is sent until then. Call tide_status with wait=true, or tell the user.';
  if (r.status === 'sent') return 'SENT. Receipt: ' + (r.receipt && r.receipt.hash ? 'tx ' + r.receipt.hash : 'see JSON') + (r.replayed ? ' (same idempotencyKey: earlier answer, not paid again)' : '') + '.';
  if (r.status === 'cancelled') return 'CANCELLED by the owner (or a line was reached while waiting). Nothing was sent. Do not retry; tell the user.';
  if (r.status === 'expired') return 'EXPIRED: the owner did not answer in time. Nothing was sent. Tell the user; do not resend on your own.';
  if (name === 'tide_check') return 'CHECK (' + (r.estimate ? 'local estimate' : 'wallet') + '): ' + r.verdict + (r.code ? ' <' + r.rail + '> ' + r.code + ' - ' + explainRefusal(r.code) : '') + '. Nothing was sent.';
  if (name === 'tide_limits') return 'Remaining today ' + r.remaining.today + ' USDC; ask-owner above ' + r.approveAbove + ' USDC; per payment ' + (r.perTxLimit == null ? 'no limit' : r.perTxLimit + ' USDC') + '; networks ' + (r.chains || []).join(', ') + '; swaps ' + (r.canSwap ? 'on' : 'off') + '.';
  if (name === 'tide_trades') return (r.plans || []).length + ' plan(s): ' + (r.plans || []).map(p => p.id + ' ' + p.status).join(', ') + ' · ' + (r.orders || []).length + ' order(s): ' + (r.orders || []).map(o => o.id + ' ' + o.status).join(', ') + (r.cancelled ? ' · cancelled ' + r.cancelled : '') + '.';
  if (name === 'tide_report') return 'Last ' + r.days + ' days: paid ' + r.paidUsd + ' USD, swap volume ' + r.swapVolumeUsd + ' USD, realized P&L ' + r.realizedUsd + ' USD (FIFO), unrealized ' + r.unrealizedUsd + ' USD, refusals ' + (r.refusals ? r.refusals.total : 0) + '.';
  if (name === 'tide_info') return r.connected ? 'Connected as "' + r.agent.name + '"' + (r.locked ? ' (wallet locked: ask the owner to unlock)' : '') + '.' : 'Not connected' + (r.pending ? ' (owner is deciding)' : '') + '.';
  return 'OK';
}

export function createServer(opt = {}) {
  const client = opt.client || new TideBridgeClient({ url: opt.url, token: opt.token, name: opt.name || process.env.TIDE_AGENT_NAME || 'mcp-agent' });
  const withChain = a => ({ ...a, chain: a.chain || CHAIN });
  const CALL = {
    tide_info: () => client.info(),
    tide_limits: () => client.limits(),
    tide_check: a => client.check(withChain(a)),
    tide_pay: a => client.pay(withChain(a)),
    tide_swap: a => client.swap(withChain(a)),
    tide_fetch_paid: async a => {
      const init = { method: a.method || 'GET', ...(a.body != null && a.method === 'POST' ? { body: a.body, headers: { 'content-type': a.contentType || 'application/json' } } : {}) };
      const r = await client.fetchPaid(a.url, init, { what: a.what, waitForApproval: a.waitForApproval !== false, fetch: opt.fetch });
      const text = (await r.text()).slice(0, 20000);
      return { status: r.status, paid: r.headers.get('PAYMENT-RESPONSE') != null || r.headers.get('X-PAYMENT-RESPONSE') != null, contentType: r.headers.get('content-type'), body: text };
    },
    tide_status: a => a.wait ? client.wait(a.approvalId, a.expiresAt) : client.status(a.approvalId),
    tide_plan: a => client.plan({ ...a, params: { ...(a.params || {}), chain: (a.params && a.params.chain) || CHAIN } }),
    tide_order: a => client.order(withChain(a)),
    tide_trades: async a => {
      let cancelled = null;
      if (a.cancelPlanId) { await client.cancelPlan(a.cancelPlanId); cancelled = a.cancelPlanId; }
      if (a.cancelOrderId) { await client.cancelOrder(a.cancelOrderId); cancelled = a.cancelOrderId; }
      const [plans, orders] = await Promise.all([client.plans(), client.orders()]);
      return { plans, orders, ...(cancelled ? { cancelled } : {}) };
    },
    tide_report: a => client.report({ days: a.days === 30 ? 30 : 7 })
  };
  async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return msg && msg.id != null ? { jsonrpc: '2.0', id: msg.id, error: { code: -32600, message: 'Invalid request' } } : null;
    const { id, method, params } = msg, isNote = id === undefined || id === null;
    const ok = result => isNote ? null : { jsonrpc: '2.0', id, result };
    const bad = (code, message) => isNote ? null : { jsonrpc: '2.0', id, error: { code, message } };
    switch (method) {
      case 'initialize': {
        const want = params && params.protocolVersion;
        return ok({ protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0], capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'tide-wallet', title: 'Tide Wallet (via tide-bridge)', version: VERSION }, instructions: RULES });
      }
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS });
      case 'tools/call': {
        const name = params && params.name, args = (params && params.arguments) || {};
        if (!CALL[name]) return bad(-32602, 'Unknown tool: ' + name);
        try {
          const r = await CALL[name](args);
          const out = { ...r }; delete out.wait;
          return ok({ content: [{ type: 'text', text: summary(name, out) + '\n' + JSON.stringify(out) }], structuredContent: out, isError: false });
        } catch (e) {
          const er = { code: e.code || 'ERR', message: e.message || String(e), retryable: !!e.retryable };
          const hint = er.code === 'BRIDGE_OFFLINE' ? ' Ask the user to open the tide-bridge page in Chrome and press "Connect agent".' : er.code === 'LOCKED' ? ' Ask the user to unlock Tide Wallet.' : er.code === 'IDEMPOTENCY_UNKNOWN' || er.code === 'BRIDGE_LOST' || er.code === 'TIMEOUT' || er.code === 'UNCERTAIN' ? ' The payment may have gone out: do not send it again (not even with a new idempotencyKey); ask the user to check the wallet activity.' : er.code === 'PENDING_UNKNOWN' ? ' Nothing new was signed: an earlier transaction of this wallet account is still unresolved. Do not retry in a loop; tell the user.' : er.retryable ? ' Nothing was sent; you may retry once after a few seconds with the same idempotencyKey.' : '';
          return ok({ content: [{ type: 'text', text: 'ERROR ' + er.code + ': ' + er.message + hint + '\n' + JSON.stringify({ error: er }) }], structuredContent: { error: er }, isError: true });
        }
      }
      default: return bad(-32601, 'Method not found: ' + method);
    }
  }
  return { handle, tools: TOOLS };
}

export function serveStdio(opt = {}) {
  const input = opt.input || process.stdin, output = opt.output || process.stdout;
  const srv = createServer(opt);
  const write = m => { if (m) output.write(JSON.stringify(m) + '\n'); };
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async line => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line); } catch (e) { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    if (Array.isArray(msg)) { const outs = (await Promise.all(msg.map(m => srv.handle(m)))).filter(Boolean); if (outs.length) write(outs); return; }
    write(await srv.handle(msg));
  });
  return rl;
}

const isMain = process.argv[1] && /server\.mjs$|tide-mcp(\.cmd)?$/.test(process.argv[1]);
if (isMain) { serveStdio(); process.stderr.write('[tide-mcp] ' + VERSION + ' on stdio, bridge ' + (process.env.TIDE_BRIDGE_URL || 'http://127.0.0.1:7417') + '\n'); }
