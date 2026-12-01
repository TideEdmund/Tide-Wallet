// node --test sdk/mcp/test/  — the MCP server over real stdio against a fake bridge HTTP API.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const TOKEN = 'test-token-123', PEER = '0x' + 'ab'.repeat(20);

function fakeBridge() {
  const seen = [];
  const s = http.createServer((q, r) => {
    let b = ''; q.on('data', c => { b += c; }); q.on('end', () => {
      seen.push({ method: q.method, url: q.url, auth: q.headers.authorization, who: q.headers['x-agent-name'], body: b ? JSON.parse(b) : null });
      const j = (code, o) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
      if (q.headers.authorization !== 'Bearer ' + TOKEN) return j(401, { ok: false, error: { code: 'UNAUTHORIZED', message: 'bad token' } });
      if (s.offline) return j(503, { ok: false, error: { code: 'BRIDGE_OFFLINE', message: 'tab closed', retryable: true } });
      const body = b ? JSON.parse(b) : {};
      if (q.url === '/v1/limits') return j(200, { ok: true, remaining: { today: 40, week: null, month: null }, approveAbove: 5, perTxLimit: 10, chains: ['base-sepolia'], canSwap: false, allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'data' }] });
      if (q.url === '/v1/info') return j(200, { ok: true, connected: true, locked: false, agent: { name: 'LLM buyer' } });
      if (q.url === '/v1/check') return j(200, { ok: true, verdict: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', estimate: false, source: 'wallet', message: 'waits' });
      if (q.url === '/v1/pay') {
        if (body.amount > 10) return j(200, { ok: true, status: 'refused', rail: 'buoy', code: 'PER_TX_LIMIT', message: 'Above the per-payment limit. Nothing was paid.' });
        if (body.amount > 5) return j(200, { ok: true, status: 'pending', approvalId: 'ap-1', expiresAt: Date.now() + 10000, message: 'waits' });
        return j(200, { ok: true, status: 'sent', receipt: { hash: '0x' + '1'.repeat(64) } });
      }
      if (q.url === '/v1/status/ap-1') return j(200, { ok: true, status: 'pending', expiresAt: Date.now() + 5000 });
      if (q.url.startsWith('/v1/wait/ap-1')) return j(200, { ok: true, status: 'cancelled', approvalId: 'ap-1' });
      if (q.url === '/v1/plan') return body.source ? j(200, { ok: true, status: 'pending', planId: 'pl-1', expiresAt: Date.now() + 900000 }) : j(200, { ok: true, status: 'refused', rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given.' });
      if (q.url === '/v1/order') return body.amount <= 5 ? j(200, { ok: true, status: 'active', orderId: 'od-2', expiresAt: Date.now() + 864e5 }) : j(200, { ok: true, status: 'pending', orderId: 'od-1', expiresAt: Date.now() + 900000 });
      if (q.url === '/v1/plans') return j(200, { ok: true, plans: [{ id: 'pl-1', status: 'pending' }] });
      if (q.url === '/v1/orders') return j(200, { ok: true, orders: [{ id: 'od-1', status: 'active' }] });
      if (q.url === '/v1/order/cancel') return j(200, { ok: true, status: 'cancelled' });
      if (q.url.startsWith('/v1/report')) return j(200, { ok: true, days: q.url.includes('days=30') ? 30 : 7, paidUsd: 4, swapVolumeUsd: 45, realizedUsd: 1.2, unrealizedUsd: -0.3, refusals: { total: 2, byRail: {}, byCode: {} }, series: [] });
      j(404, { ok: false, error: { code: 'NOT_FOUND', message: 'nope' } });
    });
  });
  return new Promise(res => s.listen(0, '127.0.0.1', () => res({ s, seen, url: 'http://127.0.0.1:' + s.address().port })));
}

function mcp(env) {
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', n = 0; const waiters = new Map(), raw = [];
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); raw.push(line); const m = JSON.parse(line); const w = waiters.get(m.id); if (w) { waiters.delete(m.id); w(m); } } });
  return { p, raw,
    send(method, params) { const id = ++n; p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); return new Promise(r => waiters.set(id, r)); },
    note(method, params) { p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); },
    line(s) { p.stdin.write(s + '\n'); },
    close() { p.stdin.end(); p.kill(); } };
}

test('MCP stdio: initialize, tools/list with JSON schemas, tools/call through the bridge (sent / refused / pending / status / check / limits)', async () => {
  const fb = await fakeBridge(); const c = mcp({ TIDE_BRIDGE_URL: fb.url, TIDE_BRIDGE_TOKEN: TOKEN, TIDE_AGENT_NAME: 'claude-test' });
  try {
    const init = await c.send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(init.result.protocolVersion, '2025-06-18'); assert.ok(init.result.capabilities.tools); assert.equal(init.result.serverInfo.name, 'tide-wallet');
    assert.match(init.result.instructions, /do NOT retry/);
    c.note('notifications/initialized');
    assert.deepEqual((await c.send('ping')).result, {});
    const old = await c.send('initialize', { protocolVersion: '2024-11-05' }); assert.equal(old.result.protocolVersion, '2024-11-05');
    const list = (await c.send('tools/list')).result.tools;
    assert.deepEqual(list.map(t => t.name), ['tide_info', 'tide_limits', 'tide_check', 'tide_pay', 'tide_swap', 'tide_status', 'tide_plan', 'tide_order', 'tide_trades', 'tide_report']);
    for (const t of list) { assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 40, t.name); }
    const payT = list.find(t => t.name === 'tide_pay');
    assert.deepEqual(payT.inputSchema.required, ['amount', 'to', 'source', 'what']); assert.match(payT.description, /refus/i); assert.match(payT.description, /do NOT retry/);
    const call = (name, args) => c.send('tools/call', { name, arguments: args });
    const lim = (await call('tide_limits', {})).result; assert.equal(lim.isError, false); assert.equal(lim.structuredContent.remaining.today, 40); assert.match(lim.content[0].text, /Remaining today 40/);
    const sent = (await call('tide_pay', { amount: 2, to: PEER, source: 'price page', what: 'data' })).result;
    assert.equal(sent.isError, false); assert.match(sent.content[0].text, /^SENT/);
    assert.equal(fb.seen.at(-1).body.chain, 'base-sepolia', 'default chain is the test network'); assert.equal(fb.seen.at(-1).who, 'claude-test');
    const ref = (await call('tide_pay', { amount: 50, to: PEER, source: 'p', what: 'data' })).result;
    assert.equal(ref.isError, false, 'a refusal is a normal tool answer'); assert.match(ref.content[0].text, /^REFUSED.*PER_TX_LIMIT.*do not retry/s);
    assert.equal(ref.structuredContent.code, 'PER_TX_LIMIT');
    const pend = (await call('tide_pay', { amount: 7, to: PEER, source: 'p', what: 'data' })).result; assert.match(pend.content[0].text, /^PENDING/); assert.equal(pend.structuredContent.approvalId, 'ap-1');
    assert.equal((await call('tide_status', { approvalId: 'ap-1' })).result.structuredContent.status, 'pending');
    assert.match((await call('tide_status', { approvalId: 'ap-1', wait: true })).result.content[0].text, /^CANCELLED/);
    assert.match((await call('tide_check', { amount: 7, to: PEER, source: 'p' })).result.content[0].text, /^CHECK \(wallet\): needs_approval/);
    assert.equal((await call('tide_info', {})).result.structuredContent.connected, true);
    fb.s.offline = true;
    const off = (await call('tide_info', {})).result; assert.equal(off.isError, true); assert.match(off.content[0].text, /BRIDGE_OFFLINE.*Connect agent/);
    const unk = await c.send('tools/call', { name: 'tide_steal', arguments: {} }); assert.equal(unk.error.code, -32602);
    assert.equal((await c.send('nope/method')).error.code, -32601);
    c.line('{not json'); await new Promise(r => setTimeout(r, 100));
    assert.ok(c.raw.every(l => { try { return JSON.parse(l).jsonrpc === '2.0'; } catch (e) { return false; } }), 'stdout carries only JSON-RPC');
    assert.ok(fb.seen.every(s => s.auth === 'Bearer ' + TOKEN));
  } finally { c.close(); fb.s.close(); }
});

test('MCP: wrong token -> isError with UNAUTHORIZED (no crash)', async () => {
  const fb = await fakeBridge(); const c = mcp({ TIDE_BRIDGE_URL: fb.url, TIDE_BRIDGE_TOKEN: 'wrong' });
  try {
    await c.send('initialize', { protocolVersion: '2025-06-18' });
    const r = (await c.send('tools/call', { name: 'tide_limits', arguments: {} })).result;
    assert.equal(r.isError, true); assert.equal(r.structuredContent.error.code, 'UNAUTHORIZED');
  } finally { c.close(); fb.s.close(); }
});

test('MCP trading tools: tide_plan -> PENDING (owner approves once) or REFUSED (normal answer), tide_order PENDING/ACTIVE, tide_trades lists and cancels, tide_report', async () => {
  const fb = await fakeBridge(); const c = mcp({ TIDE_BRIDGE_URL: fb.url, TIDE_BRIDGE_TOKEN: TOKEN, TIDE_AGENT_NAME: 'claude-trader' });
  try {
    await c.send('initialize', { protocolVersion: '2025-06-18' });
    const list = (await c.send('tools/list')).result.tools, planT = list.find(t => t.name === 'tide_plan'), orderT = list.find(t => t.name === 'tide_order');
    assert.match(planT.description, /OWNER must approve once/); assert.match(planT.description, /final answer/); assert.match(planT.description, /browser is open/);
    assert.deepEqual(planT.inputSchema.required, ['type', 'params', 'schedule', 'budget', 'source']); assert.match(orderT.description, /approves the order once/);
    const call = (name, args) => c.send('tools/call', { name, arguments: args });
    const p = (await call('tide_plan', { type: 'dca', params: { from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', budget: 50, source: 'DefiLlama' })).result;
    assert.equal(p.isError, false); assert.match(p.content[0].text, /^PENDING: the owner must approve this plan once/); assert.equal(fb.seen.at(-1).body.params.chain, 'base-sepolia', 'default chain inside params');
    const r = (await call('tide_plan', { type: 'dca', params: { from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', budget: 50, source: '' })).result;
    assert.equal(r.isError, false); assert.match(r.content[0].text, /^REFUSED.*NO_SOURCE/s);
    assert.match((await call('tide_order', { type: 'limit_buy', pair: 'ETH/USDC', amount: 10, triggerPrice: 2900, source: 'DefiLlama' })).result.content[0].text, /^PENDING: the owner must approve this order once/);
    assert.match((await call('tide_order', { type: 'stop_loss', pair: 'ETH/USDC', amount: 5, triggerPrice: 2500, source: 'x' })).result.content[0].text, /^ACTIVE/);
    const tr = (await call('tide_trades', { cancelOrderId: 'od-1' })).result; assert.equal(tr.structuredContent.cancelled, 'od-1'); assert.equal(tr.structuredContent.plans[0].id, 'pl-1');
    const rep = (await call('tide_report', { days: 30 })).result; assert.match(rep.content[0].text, /^Last 30 days: paid 4 USD, swap volume 45 USD, realized P&L 1.2 USD \(FIFO\)/);
  } finally { c.close(); fb.s.close(); }
});
