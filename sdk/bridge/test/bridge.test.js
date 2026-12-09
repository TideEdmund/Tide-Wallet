// node --test sdk/bridge/test/  — the bridge server: security (token, Host, Origin, 127.0.0.1, body limit) and the job flow with a fake tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { startBridge, HOST, openIdemJournal, idemPath } from '../bridge.mjs';
import { fakeWallet, PEER, PEER2 } from '../../agent-js/test/fake-wallet.js';
import { req, fakePage, until } from './helpers.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tide-bridge-'));
const start = o => startBridge({ port: 0, quiet: true, tokenDir: tmp(), offlineMs: 300, pollHoldMs: 2000, ...o });
const PAY = { chain: 'base-sepolia', amount: 2, to: PEER, source: 'price feed', what: 'api credits' };

test('listens on 127.0.0.1 only (not 0.0.0.0, not other interfaces); --host is not an option', async () => {
  const b = await start();
  try {
    assert.equal(HOST, '127.0.0.1'); assert.equal(b.server.address().address, '127.0.0.1');
    const ext = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
    if (ext) {
      const r = await new Promise(res => { const s = net.connect({ host: ext.address, port: b.port, timeout: 1500 }); s.on('connect', () => { s.destroy(); res('open'); }); s.on('error', () => res('refused')); s.on('timeout', () => { s.destroy(); res('refused'); }); });
      assert.equal(r, 'refused', 'not reachable on ' + ext.address);
    }
    const src = fs.readFileSync(new URL('../bridge.mjs', import.meta.url), 'utf8');
    assert.match(src, /server\.listen\(port0, HOST/); assert.match(src, /--host is not supported/);
  } finally { await b.close(); }
});

test('token: generated at start, saved to <dir>/token (user-only on POSIX), required as Bearer for every /v1 route', async () => {
  const dir = tmp(); const b = await start({ tokenDir: dir });
  try {
    assert.ok(b.token.length >= 32); const f = path.join(dir, 'token');
    assert.equal(fs.readFileSync(f, 'utf8').trim(), b.token);
    if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
    for (const [m, p] of [['GET', '/v1/info'], ['GET', '/v1/health'], ['POST', '/v1/pay'], ['GET', '/v1/status/ap-1'], ['POST', '/v1/check'], ['POST', '/v1/connect'], ['GET', '/v1/limits']]) {
      const r = await req(b.port, m, p, { body: m === 'POST' ? PAY : undefined });
      assert.equal(r.status, 401, m + ' ' + p); assert.equal(r.json.error.code, 'UNAUTHORIZED');
    }
    assert.equal((await req(b.port, 'GET', '/v1/info', { token: b.token + 'x' })).status, 401);
    assert.equal((await req(b.port, 'GET', '/v1/info', { headers: { authorization: 'Basic ' + b.token } })).status, 401);
    const h = await req(b.port, 'GET', '/v1/health', { token: b.token }); assert.equal(h.status, 200); assert.equal(h.json.page, false);
    const b2 = await start({ tokenDir: dir }); assert.notEqual(b2.token, b.token, 'new token every start'); await b2.close();
  } finally { await b.close(); }
});

test('Host and Origin: foreign Host -> 403 (DNS rebinding); any browser Origin on /v1 -> 403; foreign Origin on the page -> 403; no CORS at all', async () => {
  const b = await start();
  try {
    for (const host of ['evil.example:' + b.port, 'evil.example', '127.0.0.1:1', '0.0.0.0:' + b.port, '[::1]:' + b.port, '127.0.0.1.nip.io:' + b.port])
      assert.equal((await req(b.port, 'GET', '/v1/health', { token: b.token, headers: { host } })).status, 403, host);
    assert.equal((await req(b.port, 'GET', '/', { headers: { host: 'evil.example:' + b.port } })).status, 403, 'page too');
    assert.equal((await req(b.port, 'GET', '/v1/health', { token: b.token, headers: { host: 'localhost:' + b.port } })).status, 200, 'localhost:port is fine');
    for (const origin of ['https://evil.example', 'http://localhost:' + b.port, 'null'])
      assert.equal((await req(b.port, 'POST', '/v1/pay', { token: b.token, body: PAY, headers: { origin } })).status, 403, origin);
    assert.equal((await req(b.port, 'GET', '/v1/info', { token: b.token, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.equal((await req(b.port, 'POST', '/page/poll', { body: {}, headers: { 'x-bridge-key': b.pageKey, origin: 'https://evil.example' } })).status, 403);
    assert.equal((await req(b.port, 'POST', '/page/poll', { body: {}, headers: { 'x-bridge-key': b.pageKey, 'sec-fetch-site': 'cross-site' } })).status, 403);
    assert.equal((await req(b.port, 'POST', '/page/poll', { body: {}, headers: { 'x-bridge-key': 'nope' } })).status, 401, 'page needs its own key');
    const o = await req(b.port, 'OPTIONS', '/v1/pay', { headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
    assert.equal(o.status, 403); assert.equal(o.headers['access-control-allow-origin'], undefined);
    const html = await req(b.port, 'GET', '/');
    assert.equal(html.status, 200); assert.match(html.text, /Connect agent/); assert.match(html.text, /Disconnect/);
    assert.match(html.headers['content-security-policy'], /frame-ancestors 'none'/); assert.equal(html.headers['x-frame-options'], 'DENY');
    assert.equal(html.headers['access-control-allow-origin'], undefined);
    assert.match((await req(b.port, 'GET', '/sdk/tide-agent.js')).text, /TideAgentSDK/);
  } finally { await b.close(); }
});

test('body limit -> 413; bad JSON -> 400; wrong content type -> 415; unknown route -> 404', async () => {
  const b = await start({ bodyLimit: 1024 });
  try {
    const big = await req(b.port, 'POST', '/v1/pay', { token: b.token, raw: JSON.stringify({ ...PAY, what: 'x'.repeat(5000) }) });
    assert.equal(big.status, 413); assert.equal(big.json.error.code, 'TOO_LARGE');
    assert.equal((await req(b.port, 'POST', '/page/poll', { raw: 'x'.repeat(5000), headers: { 'x-bridge-key': b.pageKey } })).status, 413);
    assert.equal((await req(b.port, 'POST', '/v1/pay', { token: b.token, raw: '{oops' })).status, 400);
    assert.equal((await req(b.port, 'POST', '/v1/pay', { token: b.token, raw: '[]' })).status, 400);
    assert.equal((await req(b.port, 'POST', '/v1/pay', { token: b.token, raw: 'a=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 415);
    assert.equal((await req(b.port, 'GET', '/v1/nope', { token: b.token })).status, 404);
  } finally { await b.close(); }
});

test('BRIDGE_OFFLINE: no tab -> 503 with a hint; tab closes -> back to 503; owner Disconnect -> 503 at once', async () => {
  const b = await start();
  try {
    const r = await req(b.port, 'GET', '/v1/info', { token: b.token });
    assert.equal(r.status, 503); assert.equal(r.json.error.code, 'BRIDGE_OFFLINE'); assert.equal(r.json.error.retryable, true); assert.match(r.json.error.message, /Connect agent/);
    const w = fakeWallet({ connected: true }); const pg = fakePage(b, w);
    assert.ok(await until(() => b.isOnline()));
    assert.equal((await req(b.port, 'GET', '/v1/info', { token: b.token })).status, 200);
    pg.kill(); assert.ok(await until(() => !b.isOnline()), 'tab gone -> offline');
    assert.equal((await req(b.port, 'GET', '/v1/info', { token: b.token })).json.error.code, 'BRIDGE_OFFLINE');
    const pg2 = fakePage(b, w); assert.ok(await until(() => b.isOnline()));
    await pg2.close();
    assert.equal((await req(b.port, 'GET', '/v1/info', { token: b.token })).json.error.code, 'BRIDGE_OFFLINE', 'Disconnect: offline right away');
  } finally { await b.close(); }
});

test('flow with a fake tab: connect (pending -> owner approves), info, limits, check, pay sent/refused/pending -> wait, status; who is logged', async () => {
  const b = await start(); const w = fakeWallet(); const pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const T = (m, p, body) => req(b.port, m, p, { token: b.token, body, headers: { 'x-agent-name': 'credits-bot' } });
    const c0 = await T('POST', '/v1/connect', { name: 'Credits bot', wait: false });
    assert.equal(c0.status, 200); assert.equal(c0.json.status, 'pending'); assert.equal(w.st.calls[0].params.name, 'Credits bot');
    setTimeout(() => w.approveConnect(), 100);
    const c1 = await T('POST', '/v1/connect', { name: 'Credits bot' }); assert.equal(c1.json.status, 'connected');
    const i = await T('GET', '/v1/info'); assert.equal(i.json.connected, true); assert.equal(i.json.agent.approveAbove, 20);
    const l = await T('GET', '/v1/limits'); assert.equal(l.json.remaining.today, 50); assert.equal(l.json.perTxLimit, 30);
    const ck = await T('POST', '/v1/check', { ...PAY, amount: 25 }); assert.equal(ck.json.verdict, 'needs_approval'); assert.equal(ck.json.estimate, false);
    const s = await T('POST', '/v1/pay', PAY); assert.equal(s.json.status, 'sent');
    const r = await T('POST', '/v1/pay', { ...PAY, to: PEER2 }); assert.equal(r.status, 200, 'a refusal is a normal answer'); assert.deepEqual([r.json.status, r.json.rail, r.json.code], ['refused', 'chart', 'UNKNOWN_ADDRESS']);
    const p = await T('POST', '/v1/pay', { ...PAY, amount: 25 }); assert.equal(p.json.status, 'pending'); assert.ok(p.json.approvalId);
    assert.equal((await T('GET', '/v1/status/' + p.json.approvalId)).json.status, 'pending');
    setTimeout(() => w.approve(p.json.approvalId), 80);
    const f = await T('POST', '/v1/wait/' + p.json.approvalId + '?expiresAt=' + p.json.expiresAt, {}); assert.equal(f.json.status, 'sent');
    const p2 = await T('POST', '/v1/pay', { ...PAY, amount: 22, waitForApproval: true }); assert.equal(p2.json.status, 'expired', 'waitForApproval: owner silent -> expired, nothing sent');
    assert.equal(w.st.sent.length, 2);
    assert.ok(b.journal.some(e => e.who === 'credits-bot' && e.op === 'pay' && e.verdict === 'refused'));
    const bad = await T('POST', '/v1/pay', { ...PAY, amount: 0 }); assert.equal(bad.status, 400); assert.equal(bad.json.error.code, 'BAD_ARG');
    w.st.locked = true; const lk = await T('POST', '/v1/pay', PAY); assert.equal(lk.status, 423); assert.equal(lk.json.error.code, 'LOCKED'); w.st.locked = false;
  } finally { await pg.close(); await b.close(); }
});

test('idempotency at the bridge: same key -> one wallet request (replayed), even across a tab reload; unknown outcome blocks the key', async () => {
  const b = await start({ jobTimeoutMs: 400 }); const w = fakeWallet({ connected: true }); let pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const P = body => req(b.port, 'POST', '/v1/pay', { token: b.token, body });
    const [a1, a2] = await Promise.all([P({ ...PAY, idempotencyKey: 'order-1' }), P({ ...PAY, idempotencyKey: 'order-1' })]);
    assert.equal(a1.json.status, 'sent'); assert.equal(a2.json.status, 'sent'); assert.equal(w.count('tide_propose'), 1);
    pg.kill(); await until(() => !b.isOnline()); pg = fakePage(b, w); await until(() => b.isOnline());   // new tab = new SDK session
    const a3 = await P({ ...PAY, idempotencyKey: 'order-1' }); assert.equal(a3.json.replayed, true); assert.equal(w.count('tide_propose'), 1);
    assert.equal((await P({ ...PAY, amount: 3, idempotencyKey: 'order-1' })).json.error.code, 'IDEMPOTENCY_MISMATCH');
    pg.kill(); await until(() => !b.isOnline());
    let swallowed = 0; pg = fakePage(b, w, { swallow: j => j.op === 'pay' && ++swallowed > 0 }); await until(() => b.isOnline());
    const lost = await P({ ...PAY, idempotencyKey: 'order-2' });
    assert.equal(lost.status, 504); assert.equal(lost.json.error.code, 'TIMEOUT');
    const again = await P({ ...PAY, idempotencyKey: 'order-2' }); assert.equal(again.status, 409); assert.equal(again.json.error.code, 'IDEMPOTENCY_UNKNOWN');
  } finally { pg.kill(); await b.close(); }
  const b2 = await start({ jobTimeoutMs: 10000 }); const pg2 = fakePage(b2, w, { swallow: j => j.op === 'pay' });
  try {
    await until(() => b2.isOnline());
    const pr = req(b2.port, 'POST', '/v1/pay', { token: b2.token, body: { ...PAY, idempotencyKey: 'order-3' } }); await new Promise(r => setTimeout(r, 100)); pg2.kill();
    const l3 = await pr; assert.equal(l3.status, 502); assert.equal(l3.json.error.code, 'BRIDGE_LOST', 'tab closed mid-request: result unknown, not "offline"');
    assert.equal((await req(b2.port, 'POST', '/v1/pay', { token: b2.token, body: { ...PAY, idempotencyKey: 'order-3' } })).json.error.code, 'IDEMPOTENCY_UNKNOWN');
  } finally { pg2.kill(); await b2.close(); }
});

test('trading over the bridge: /v1/plan -> pending (owner approves once), /v1/plans, /v1/order, /v1/orders, cancel, /v1/report; refusal is HTTP 200', async () => {
  const b = await start(); const w = fakeWallet({ connected: true, agent: { canSwap: true } }); const pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const T = (m, p, body) => req(b.port, m, p, { token: b.token, body, headers: { 'x-agent-name': 'trader' } });
    const pl = await T('POST', '/v1/plan', { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 86400 }, budget: 30, source: 'DefiLlama' });
    assert.equal(pl.status, 200); assert.equal(pl.json.status, 'pending'); assert.ok(pl.json.planId); assert.equal(pl.json.wait, undefined);
    w.approvePlan(pl.json.planId);
    const ps = await T('GET', '/v1/plans'); assert.equal(ps.json.plans[0].status, 'active');
    const no = await T('POST', '/v1/plan', { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', budget: 30 });
    assert.equal(no.status, 200); assert.deepEqual([no.json.status, no.json.code], ['refused', 'NO_SOURCE']);
    const od = await T('POST', '/v1/order', { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 10, triggerPrice: 2900, source: 'DefiLlama' });
    assert.equal(od.json.status, 'pending'); assert.equal((await T('GET', '/v1/orders')).json.orders.length, 1);
    assert.equal((await T('POST', '/v1/order/cancel', { orderId: od.json.orderId })).json.status, 'cancelled');
    assert.equal((await T('POST', '/v1/plan/cancel', { planId: pl.json.planId })).json.status, 'cancelled');
    const rep = await T('GET', '/v1/report?days=30'); assert.equal(rep.json.series.length, 30); assert.equal(rep.json.method, 'FIFO');
    assert.ok(b.journal.some(e => e.who === 'trader' && e.op === 'plan'));
  } finally { await pg.close(); await b.close(); }
});

test('idempotency journal on disk: a done key replays after a bridge restart; in flight at the crash -> IDEMPOTENCY_UNKNOWN; UNCERTAIN keeps the key unknown and passes the hash', async () => {
  const dir = tmp(); const w = fakeWallet({ connected: true });
  let b = await start({ tokenDir: dir }); let pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const P = (bb, body) => req(bb.port, 'POST', '/v1/pay', { token: bb.token, body });
    assert.equal((await P(b, { ...PAY, idempotencyKey: 'disk-1' })).json.status, 'sent');
    w.st.uncertain = 1; const u = await P(b, { ...PAY, idempotencyKey: 'disk-2' });
    assert.equal(u.status, 409); assert.equal(u.json.error.code, 'UNCERTAIN'); assert.equal(u.json.error.retryable, false); assert.equal(u.json.error.hash, '0x' + 'ff'.repeat(32));
    assert.equal((await P(b, { ...PAY, idempotencyKey: 'disk-2' })).json.error.code, 'IDEMPOTENCY_UNKNOWN');
    w.st.pendingUnknown = 1; assert.equal((await P(b, { ...PAY, idempotencyKey: 'disk-3' })).json.error.code, 'PENDING_UNKNOWN');
    const st = fs.statSync(idemPath(dir)); assert.ok(st.size > 0);
    const j = JSON.parse(fs.readFileSync(idemPath(dir), 'utf8'));
    assert.equal(j.entries['disk-1'].state, 'done'); assert.equal(j.entries['disk-2'].state, 'unknown'); assert.equal(j.entries['disk-3'], undefined, 'nothing signed: key freed');
  } finally { pg.kill(); await b.close(); }
  // restart the bridge with the same directory
  b = await start({ tokenDir: dir }); pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const before = w.count('tide_propose');
    const r1 = await req(b.port, 'POST', '/v1/pay', { token: b.token, body: { ...PAY, idempotencyKey: 'disk-1' } });
    assert.equal(r1.json.status, 'sent'); assert.equal(r1.json.replayed, true); assert.equal(w.count('tide_propose'), before, 'not sent to the wallet again');
    assert.equal((await req(b.port, 'POST', '/v1/pay', { token: b.token, body: { ...PAY, idempotencyKey: 'disk-2' } })).json.error.code, 'IDEMPOTENCY_UNKNOWN');
  } finally { pg.kill(); await b.close(); }
});

test('idempotency journal: inflight at a crash becomes unknown; inflight/unknown are never evicted; done entries expire by age and cap', () => {
  const dir = tmp(), f = idemPath(dir); let t = 1000;
  const J = openIdemJournal(f, { now: () => t, keepMs: 1000, maxDone: 2 });
  J.start('a', 'fp-a'); J.start('u', 'fp-u'); J.unknown('u');
  for (const k of ['d1', 'd2', 'd3']) { J.start(k, 'fp-' + k); J.done(k, { status: 'sent' }); t += 10; }
  assert.equal(J.get('d1'), undefined, 'over the cap: the oldest done entry goes'); assert.ok(J.get('d3'));
  const J2 = openIdemJournal(f, { now: () => t });                         // "restart"
  assert.equal(J2.get('a').state, 'unknown', 'in flight at the crash -> unknown'); assert.equal(J2.get('u').state, 'unknown'); assert.equal(J2.get('d3').state, 'done');
  t += 5000; J2.start('x', 'fp-x'); J2.done('x', { status: 'sent' });
  const J3 = openIdemJournal(f, { now: () => t, keepMs: 1000 });
  assert.equal(J3.get('d3'), undefined, 'old done entries expire'); assert.ok(J3.get('a') && J3.get('u'), 'unknown entries are kept whatever their age'); assert.ok(J3.get('x'));
});

test('idempotency journal fails closed: unreadable or unwritable journal refuses to start a money op', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-idem-'));
  const bad = path.join(dir, 'idem.json'); fs.writeFileSync(bad, '{ not json');
  assert.equal(openIdemJournal(bad).start('k', 'fp'), null, 'corrupt journal -> no start');
  const blocker = path.join(dir, 'file'); fs.writeFileSync(blocker, 'x');
  assert.equal(openIdemJournal(path.join(blocker, 'idem.json')).start('k', 'fp'), null, 'unwritable journal -> no start');
  const j = openIdemJournal(path.join(dir, 'fresh', 'idem.json'));
  assert.ok(j.start('k', 'fp'), 'missing file is fine'); assert.equal(j.get('k').state, 'inflight');
});

test('x402 through the bridge: POST /v1/x402 returns the payment header; fetchPaid pays a 402 API and retries once', async () => {
  const { TideBridgeClient } = await import('../../agent-js/src/bridge-client.js');
  const b = await start(); const w = fakeWallet({ connected: true }); const pg = fakePage(b, w);
  try {
    await until(() => b.isOnline());
    const r = await req(b.port, 'POST', '/v1/x402', { token: b.token, body: { url: 'https://api.weather.example/v1', header: 'eyJ4NDAyVmVyc2lvbiI6Mn0=' } });
    assert.equal(r.status, 200); assert.equal(r.json.status, 'sent'); assert.equal(r.json.payment.header, 'PAYMENT-SIGNATURE');
    const c = new TideBridgeClient({ url: 'http://127.0.0.1:' + b.port, token: b.token, name: 'x402-bot' }), seen = [];
    const api = async (url, init) => { const h = new Headers((init && init.headers) || {}); seen.push(h.get('PAYMENT-SIGNATURE')); return h.get('PAYMENT-SIGNATURE') ? new Response('{"ok":1}', { status: 200 }) : new Response('{}', { status: 402, headers: { 'PAYMENT-REQUIRED': 'eyJ4NDAyVmVyc2lvbiI6Mn0=' } }); };
    const res = await c.fetchPaid('https://api.weather.example/v1', {}, { fetch: api }); assert.equal(res.status, 200); assert.deepEqual(seen, [null, 'cGFpZA==']);
    w.st.agent.canX402 = false;
    await assert.rejects(c.fetchPaid('https://api.weather.example/v1', {}, { fetch: api }), e => e.code === 'X402_OFF');
  } finally { pg.stop && pg.stop(); await b.close(); }
});
