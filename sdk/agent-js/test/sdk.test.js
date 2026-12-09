// node --test sdk/agent-js/test/  — SDK against a fake window.tide (no browser, no network, no money).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { TideAgent, TideError, RateLimiter, waitForTide, explainRefusal, toLimits, estimate } from '../src/tide-agent.js';
import { iifeSource } from '../iife.mjs';
import { fakeWallet, PEER, PEER2 } from './fake-wallet.js';

const FAST = { pollMs: 20, retry: { baseMs: 5, maxMs: 20 }, rateLimit: { max: 1000 } };
const pay = (t, x) => t.pay({ chain: 'base-sepolia', amount: 2, to: PEER, source: 'price feed', what: 'data', ...x });
async function connected(o) { const w = fakeWallet({ connected: true, rateMax: 1000, ...o }); const t = await TideAgent.connect({ provider: w, name: 'Test bot', ...FAST }); return { w, t }; }

test('waitForTide: resolves on tide#initialized; clear NO_PROVIDER error with the "Connect this site" hint on timeout', async () => {
  const ev = new EventTarget(); const win = { addEventListener: ev.addEventListener.bind(ev), removeEventListener: ev.removeEventListener.bind(ev) };
  const p = waitForTide({ window: win, timeout: 1000 });
  setTimeout(() => { win.tide = fakeWallet(); ev.dispatchEvent(new Event('tide#initialized')); }, 30);
  assert.equal((await p).isTide, true);
  await assert.rejects(waitForTide({ window: { addEventListener() {}, removeEventListener() {} }, timeout: 50 }), e => e instanceof TideError && e.code === 'NO_PROVIDER' && /Connect this site/.test(e.message) && e.retryable === false);
});

test('connect: pending -> owner approves -> connected; onStatus reports the phases', async () => {
  const w = fakeWallet(); const phases = [];
  setTimeout(() => w.approveConnect(), 80);
  const t = await TideAgent.connect({ provider: w, name: 'Feed buyer', reason: 'buys data', onStatus: e => phases.push(e.phase), ...FAST });
  assert.equal(t.connection.status, 'connected');
  assert.deepEqual([phases[0], phases[1], phases.at(-1)], ['connecting', 'pending', 'connected']);
  assert.equal(w.st.calls[0].params.name, 'Feed buyer');
  assert.ok(w.count('tide_info') >= 1, 'waits by polling tide_info (not counted by the wallet rate limit)');
});

test('connect: owner rejects -> CONNECT_REJECTED; abort signal stops the wait; wait:false returns pending at once; SITE_NOT_ALLOWED is not retried', async () => {
  const w = fakeWallet(); setTimeout(() => w.rejectConnect(), 50);
  await assert.rejects(TideAgent.connect({ provider: w, ...FAST }), e => e.code === 'CONNECT_REJECTED');
  const w2 = fakeWallet(), ac = new AbortController(); setTimeout(() => ac.abort(), 60);
  await assert.rejects(TideAgent.connect({ provider: w2, signal: ac.signal, ...FAST }), e => e.code === 'ABORTED');
  const t3 = await TideAgent.connect({ provider: fakeWallet(), wait: false, ...FAST });
  assert.equal(t3.connection.status, 'pending'); assert.equal(t3.connection.requestId, 'cn-1');
  const w4 = fakeWallet({ allowed: false });
  await assert.rejects(TideAgent.connect({ provider: w4, ...FAST }), e => e.code === 'SITE_NOT_ALLOWED' && !e.retryable);
  assert.equal(w4.count('tide_connect'), 1);
  const w5 = fakeWallet({ connectMs: 30 });
  await assert.rejects(TideAgent.connect({ provider: w5, ...FAST }), e => e.code === 'CONNECT_REJECTED' || e.code === 'CONNECT_EXPIRED');
});

test('pay: sent / refused (rail + code + explanation) / pending -> wait() -> sent or cancelled or expired', async () => {
  const { w, t } = await connected();
  const s = await pay(t); assert.equal(s.status, 'sent'); assert.match(s.receipt.hash, /^0x/);
  const r = await pay(t, { to: PEER2 }); assert.deepEqual([r.status, r.rail, r.code], ['refused', 'chart', 'UNKNOWN_ADDRESS']); assert.match(r.explain, /allow-list/);
  const big = await pay(t, { amount: 31 }); assert.equal(big.code, 'PER_TX_LIMIT');
  const p = await pay(t, { amount: 25 }); assert.equal(p.status, 'pending'); assert.ok(p.approvalId && p.expiresAt);
  setTimeout(() => w.approve(p.approvalId), 60);
  const done = await p.wait({ pollMs: 20 }); assert.equal(done.status, 'sent'); assert.ok(done.receipt);
  const p2 = await pay(t, { amount: 21 }); setTimeout(() => w.cancel(p2.approvalId), 40);
  assert.equal((await p2.wait({ pollMs: 20 })).status, 'cancelled');
  const p3 = await pay(t, { amount: 21 });
  assert.equal((await p3.wait({ pollMs: 50 })).status, 'expired', 'no answer before expiresAt (timelockSec) -> expired, nothing sent');
  assert.equal(w.st.sent.length, 2);
});

test('pay: waitForApproval returns the final answer; FUNDS is a refusal with rail funds', async () => {
  const { w, t } = await connected();
  setTimeout(() => { const id = [...w.st.approvals.keys()][0]; w.approve(id); }, 60);
  const f = await pay(t, { amount: 22, waitForApproval: true, pollMs: 20 });
  assert.equal(f.status, 'sent');
  const { t: t2 } = await connected({ funds: 0 });
  const r = await pay(t2); assert.deepEqual([r.status, r.rail, r.code], ['refused', 'funds', 'FUNDS']);
});

test('retries: BUSY and RPC are retried with backoff (nothing was sent); retries exhausted -> TideError retryable', async () => {
  const { w, t } = await connected(); w.st.busy = 2; w.st.rpc = 1;
  const retries = []; t.on('status', e => { if (e.phase === 'retry') retries.push(e.code); });
  assert.equal((await pay(t)).status, 'sent'); assert.deepEqual(retries, ['BUSY', 'BUSY', 'RPC']); assert.equal(w.st.sent.length, 1);
  w.st.busy = 10;
  await assert.rejects(pay(t), e => e instanceof TideError && e.code === 'BUSY' && e.retryable === true);
  const t2 = new TideAgent(w, { retry: { retries: 0 } }); w.st.busy = 1;
  await assert.rejects(pay(t2), e => e.code === 'BUSY');
});

test('retries: UNAVAILABLE is retried for reads but never for payments (the wallet may have restarted mid-send)', async () => {
  const { w, t } = await connected();
  w.st.unavailable = 1; assert.equal((await t.info()).connected, true);
  w.st.unavailable = 1; await assert.rejects(pay(t), e => e.code === 'UNAVAILABLE');
  assert.equal(w.count('tide_propose'), 1);
});

test('rate limiter: at most N wallet-counted calls per window (waits), throw mode, tide_info is not limited; wallet RATE_LIMIT fills the window', async () => {
  const L = new RateLimiter({ max: 3, windowMs: 200 }); const t0 = Date.now();
  for (let i = 0; i < 4; i++) await L.acquire();
  assert.ok(Date.now() - t0 >= 180, 'the 4th call waited for the window');
  const T = new RateLimiter({ max: 1, windowMs: 1000, mode: 'throw' }); await T.acquire();
  await assert.rejects(T.acquire(), e => e.code === 'RATE_LIMIT' && e.retryAfterMs > 0);
  const w = fakeWallet({ connected: true }); const t = new TideAgent(w, { ...FAST, rateLimit: { max: 2, windowMs: 150 } });
  const s0 = Date.now(); for (let i = 0; i < 3; i++) await pay(t, { amount: 1 }); assert.ok(Date.now() - s0 >= 130);
  for (let i = 0; i < 10; i++) await t.info();
  const w2 = fakeWallet({ connected: true, rateMax: 1 }); const t2 = new TideAgent(w2, { rateLimit: { max: 30, windowMs: 120 }, retry: { retries: 1, baseMs: 1 } });
  await pay(t2, { amount: 1 }); w2.st.hits = [Date.now()];
  const s1 = Date.now(); await assert.rejects(pay(t2, { amount: 1 }), e => e.code === 'RATE_LIMIT');
  assert.ok(Date.now() - s1 >= 100, 'after a wallet RATE_LIMIT the SDK waited a full window before retrying');
});

test('idempotency: the same key is sent once per session (replayed answer); different params -> mismatch; nothing-sent errors free the key', async () => {
  const { w, t } = await connected();
  const [a, b] = await Promise.all([pay(t, { idempotencyKey: 'k1' }), pay(t, { idempotencyKey: 'k1' })]);
  assert.equal(a.status, 'sent'); assert.equal(b.status, 'sent'); assert.equal(w.count('tide_propose'), 1, 'two parallel calls, one request');
  const c = await pay(t, { idempotencyKey: 'k1' }); assert.equal(c.replayed, true); assert.equal(c.receipt.id, a.receipt.id); assert.equal(w.st.sent.length, 1);
  await assert.rejects(pay(t, { idempotencyKey: 'k1', amount: 3 }), e => e.code === 'IDEMPOTENCY_MISMATCH');
  const r1 = await pay(t, { idempotencyKey: 'k2', to: PEER2 }), r2 = await pay(t, { idempotencyKey: 'k2', to: PEER2 });
  assert.equal(r1.status, 'refused'); assert.equal(r2.replayed, true); assert.equal(w.count('tide_propose'), 2);
  const t0 = new TideAgent(w, { retry: { retries: 0 } }); w.st.busy = 1;
  await assert.rejects(pay(t0, { idempotencyKey: 'k3' }), e => e.code === 'BUSY');
  assert.equal((await pay(t0, { idempotencyKey: 'k3' })).status, 'sent', 'BUSY: nothing was sent, the key can be used again');
  w.st.unavailable = 1;
  await assert.rejects(pay(t0, { idempotencyKey: 'k4' }), e => e.code === 'UNAVAILABLE');
  await assert.rejects(pay(t0, { idempotencyKey: 'k4' }), e => e.code === 'IDEMPOTENCY_UNKNOWN' && !e.retryable, 'unknown outcome: the SDK refuses to send again');
  const p = await pay(t, { idempotencyKey: 'k5', amount: 25 }), p2 = await pay(t, { idempotencyKey: 'k5', amount: 25 });
  assert.equal(p2.approvalId, p.approvalId); assert.equal(typeof p2.wait, 'function');
});

test('limits(): remaining today/week/month, perTxLimit, approveAbove, hours, chains, canSwap, maxPayNow', async () => {
  const { t } = await connected({ agent: { spentToday: 10, weekLine: 100, spentWeek: 95, hours: { from: '09:00', to: '21:00' } } });
  const L = await t.limits();
  assert.deepEqual(L.remaining, { today: 40, week: 5, month: null });
  assert.equal(L.perTxLimit, 30); assert.equal(L.approveAbove, 20); assert.equal(L.maxPayNow, 5);
  assert.deepEqual(L.hours, { from: '09:00', to: '21:00' }); assert.deepEqual(L.chains, ['base-sepolia']); assert.equal(L.canSwap, false);
  assert.equal(toLimits({ dailyLine: 5, spentToday: 0, approveAbove: 1, perTxLimit: null }).maxPayNow, 5);
});

test('check(): uses the wallet tide_check when present (estimate:false); falls back to a marked local estimate on older wallets', async () => {
  const { w, t } = await connected();
  const c = await t.check({ chain: 'base-sepolia', amount: 25, to: PEER, source: 's' });
  assert.deepEqual([c.verdict, c.code, c.estimate, c.source], ['needs_approval', 'NEEDS_APPROVAL', false, 'wallet']);
  assert.equal(w.st.sent.length, 0); assert.equal(w.count('tide_propose'), 0);
  const { t: t2 } = await connected({ noCheck: true });
  const e1 = await t2.check({ chain: 'base-sepolia', amount: 2, to: PEER, source: 's' });
  assert.deepEqual([e1.verdict, e1.estimate, e1.source], ['allowed', true, 'local']); assert.match(e1.note, /wallet decides/);
  assert.equal((await t2.check({ chain: 'base-sepolia', amount: 2, to: PEER2, source: 's' })).code, 'UNKNOWN_ADDRESS');
  assert.equal((await t2.check({ chain: 'sepolia', amount: 2, to: PEER, source: 's' })).code, 'NOT_ALLOWED');
  assert.equal((await t2.check({ chain: 'base-sepolia', amount: 31, to: PEER, source: 's' })).code, 'PER_TX_LIMIT');
  assert.equal((await t2.check({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 's' })).code, 'NOT_ALLOWED', 'canSwap off');
  assert.equal(estimate({ chains: ['base-sepolia'], canSwap: true, swapTokens: {}, dailyLine: 50, spentToday: 0, approveAbove: 20 }, { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 1, source: 's' }).verdict, 'unknown', 'non-USDC swap value needs a quote');
  assert.equal(estimate({ chains: ['base-sepolia'], paused: true }, { chain: 'base-sepolia', amount: 1 }).code, 'PAUSED');
});

test('TideError and explainRefusal: codes, retryable flags, JSON form, English explanations', () => {
  const e = new TideError('BUSY'); assert.equal(e.retryable, true); assert.match(e.message, /another payment/);
  assert.equal(new TideError('SITE_NOT_ALLOWED').retryable, false); assert.equal(new TideError('LOCKED').retryable, true);
  assert.deepEqual(JSON.parse(JSON.stringify(new TideError('RATE_LIMIT', 'x', { retryAfterMs: 5 }))), { code: 'RATE_LIMIT', message: 'x', retryable: true, retryAfterMs: 5 });
  for (const c of ['PER_TX_LIMIT', 'LINE_REACHED', 'WEEK_LINE_REACHED', 'MONTH_LINE_REACHED', 'UNKNOWN_ADDRESS', 'NO_SOURCE', 'OUTSIDE_HOURS', 'EXPIRED', 'KILLED', 'PAUSED', 'FUNDS', 'NEEDS_APPROVAL', 'TOKEN_NOT_ALLOWED', 'NO_QUOTE', 'SLIPPAGE', 'BRIDGE_OFFLINE'])
    assert.ok(explainRefusal(c).length > 20 && !/^Unknown code/.test(explainRefusal(c)), c);
  assert.match(explainRefusal('whatever'), /^Unknown code/);
  assert.equal(explainRefusal('per_tx_limit'), explainRefusal('PER_TX_LIMIT'));
});

test('IIFE build: one <script> file defines window.TideAgentSDK with the same API and works against a provider', async () => {
  const src = iifeSource(); const ctx = { setTimeout, clearTimeout, setInterval, clearInterval, console, Event, EventTarget }; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const S = ctx.TideAgentSDK; assert.equal(typeof S.TideAgent.connect, 'function'); assert.equal(typeof S.explainRefusal, 'function');
  ctx.tide = fakeWallet({ connected: true });
  const t = await S.TideAgent.connect({ name: 'x' }); assert.equal((await t.limits()).approveAbove, 20);
  const dist = new URL('../dist/tide-agent.iife.js', import.meta.url);
  if (fs.existsSync(dist)) assert.equal(fs.readFileSync(dist, 'utf8'), src, 'dist is up to date (run node build.mjs)');
});

test('timeouts: a lost read is retried (UNAVAILABLE); a lost payment is TIMEOUT (unknown outcome) and blocks its idempotency key', async () => {
  const w = fakeWallet({ connected: true, rateMax: 1000 }); let drop = 1;
  const lossy = { request: a => (drop-- > 0 ? new Promise(() => {}) : w.request(a)) };
  const t = new TideAgent(lossy, { ...FAST, readTimeoutMs: 50, moneyTimeoutMs: 80 });
  assert.equal((await t.info()).connected, true, 'first message lost, retried');
  drop = 1; await assert.rejects(pay(t, { idempotencyKey: 'z' }), e => e.code === 'TIMEOUT' && e.retryable === false, 'unknown outcome: not retryable');
  await assert.rejects(pay(t, { idempotencyKey: 'z' }), e => e.code === 'IDEMPOTENCY_UNKNOWN');
});

// ---------- trading: plan(), order(), orders(), report() ----------
test('trading: plan() waits for the owner once (wait -> active / rejected), refusal is a normal answer; order() pending or active within orderAutoUsd; cancel; report()', async () => {
  const { w, t } = await connected({ agent: { canSwap: true } });
  const pl = await t.plan({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 86400 }, budget: 50, source: 'DefiLlama' });
  assert.equal(pl.status, 'pending'); assert.ok(pl.planId && pl.expiresAt);
  setTimeout(() => w.approvePlan(pl.planId), 40);
  const done = await pl.wait({ pollMs: 20 }); assert.equal(done.status, 'active'); assert.equal(done.plan.id, pl.planId);
  const nos = await t.plan({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', budget: 50 });
  assert.deepEqual([nos.status, nos.rail, nos.code], ['refused', 'sounding', 'NO_SOURCE']); assert.match(nos.explain, /price source/);
  const pl2 = await t.plan({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', budget: 50, source: 'x' });
  setTimeout(() => w.rejectPlan(pl2.planId), 30); assert.equal((await pl2.wait({ pollMs: 20 })).status, 'rejected');
  await assert.rejects(t.plan({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d', source: 'x' }), e => e instanceof TideError && e.code === 'BAD_ARG');
  const od = await t.order({ type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 10, triggerPrice: 2900, source: 'DefiLlama' });
  assert.equal(od.status, 'pending'); setTimeout(() => w.approveOrder(od.orderId), 30); assert.equal((await od.wait({ pollMs: 20 })).status, 'active');
  w.st.agent.orderAutoUsd = 10;
  const auto = await t.order({ type: 'stop_loss', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 5, triggerPrice: 2500, source: 'x' }); assert.equal(auto.status, 'active');
  assert.equal((await t.orders()).length, 2); assert.equal((await t.cancelOrder(auto.orderId)).status, 'cancelled');
  await assert.rejects(t.cancelOrder(auto.orderId), e => e.code === 'NOT_PENDING');
  assert.equal((await t.cancelPlan(pl.planId)).status, 'cancelled'); assert.equal((await t.plans()).find(x => x.id === pl.planId).status, 'cancelled');
  const rep = await t.report({ days: 30 }); assert.equal(rep.method, 'FIFO'); assert.equal(rep.series.length, 30); assert.equal(rep.ok, undefined);
  for (const c of ['COOLDOWN', 'DRAWDOWN_STOP', 'PAIR_NOT_ALLOWED', 'SLIPPAGE_LIMIT', 'PRICE_DEVIATION', 'NO_REF_PRICE', 'TRADE_VOLUME_REACHED', 'POSITION_LIMIT']) assert.ok(!/^Unknown code/.test(explainRefusal(c)), c);
});

test('trading: plan and order are proposals: never retried after UNAVAILABLE (the wallet may have taken them); swap passes slippageBps', async () => {
  const { w, t } = await connected({ agent: { canSwap: true } });
  w.st.unavailable = 1;
  await assert.rejects(t.order({ type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 10, triggerPrice: 2900, source: 'x' }), e => e.code === 'UNAVAILABLE');
  assert.equal(w.count('tide_order'), 1);
  await t.swap({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 2, source: 'q', slippageBps: 30 });
  assert.equal(w.st.calls.filter(c => c.method === 'tide_swap')[0].params.slippageBps, 30);
  const lim = await t.limits(); assert.equal(lim.trading, null, 'older wallets: no trading block');
});

test('UNCERTAIN / PENDING_UNKNOWN: never retried (even if listed in retry.on), carry the hash; UNCERTAIN blocks its idempotency key, PENDING_UNKNOWN frees it', async () => {
  const w = fakeWallet({ connected: true, rateMax: 1000 });
  const t = await TideAgent.connect({ provider: w, name: 'Test bot', pollMs: 20, rateLimit: { max: 1000 }, retry: { baseMs: 1, maxMs: 2, on: ['BUSY', 'RPC', 'UNCERTAIN', 'PENDING_UNKNOWN'] } });
  w.st.uncertain = 1; const n0 = w.st.calls.filter(c => c.method === 'tide_propose').length;
  const e = await pay(t, { idempotencyKey: 'k-u' }).catch(x => x);
  assert.ok(e instanceof TideError); assert.equal(e.code, 'UNCERTAIN'); assert.equal(e.retryable, false); assert.equal(e.data.hash, '0x' + 'ff'.repeat(32)); assert.equal(e.data.receiptId, 'rc-u');
  assert.equal(w.st.calls.filter(c => c.method === 'tide_propose').length, n0 + 1, 'sent to the wallet once, not retried');
  assert.match(explainRefusal('UNCERTAIN'), /Do not send it again/);
  assert.equal((await pay(t, { idempotencyKey: 'k-u' }).catch(x => x)).code, 'IDEMPOTENCY_UNKNOWN', 'the key stays blocked: it may have gone out');
  w.st.pendingUnknown = 1; const n1 = w.st.calls.filter(c => c.method === 'tide_propose').length;
  const p = await pay(t, { idempotencyKey: 'k-p' }).catch(x => x); assert.equal(p.code, 'PENDING_UNKNOWN'); assert.equal(p.retryable, false);
  assert.equal(w.st.calls.filter(c => c.method === 'tide_propose').length, n1 + 1);
  assert.equal((await pay(t, { idempotencyKey: 'k-p' })).status, 'sent', 'nothing was signed: the same key may be used once the wallet resolves it');
});

// ---------- x402: tide.fetch pays a 402 through the wallet and retries once ----------
function x402Wallet(mode) {
  const w = fakeWallet({ connected: true, rateMax: 1000 }), inner = w.request.bind(w), calls = [];
  w.request = async q => {
    calls.push(q.method);
    if (q.method === 'tide_x402') {
      if (mode === 'refused') return { ok: false, verdict: 'refused', rail: 'chart', code: 'X402_OFF', message: 'API payments are off.' };
      if (mode === 'pending') return { ok: true, verdict: 'needs_approval', approvalId: 'ap-x', expiresAt: Date.now() + 2000 };
      return { ok: true, verdict: 'allowed', receipt: { id: 'rc-x', payment: { header: 'PAYMENT-SIGNATURE', value: 'cGFpZA==' } }, payment: { header: 'PAYMENT-SIGNATURE', value: 'cGFpZA==' } };
    }
    if (q.method === 'tide_status' && q.params.approvalId === 'ap-x') return { ok: true, status: 'approved', expiresAt: Date.now() + 2000, receipt: { id: 'rc-x', payment: { header: 'PAYMENT-SIGNATURE', value: 'cGFpZA==' } } };
    return inner(q);
  };
  return { w, calls };
}
function apiFetch() {
  const seen = [];
  const f = async (url, init) => {
    const h = new Headers((init && init.headers) || {}); seen.push(h.get('PAYMENT-SIGNATURE'));
    if (h.get('PAYMENT-SIGNATURE') === 'cGFpZA==') return new Response('{"temp":21}', { status: 200, headers: { 'PAYMENT-RESPONSE': 'c2V0dGxlZA==' } });
    return new Response('{}', { status: 402, headers: { 'PAYMENT-REQUIRED': 'eyJ4NDAyVmVyc2lvbiI6Mn0=' } });
  };
  return { f, seen };
}
test('x402: fetch pays a 402 and retries once with PAYMENT-SIGNATURE; other statuses pass untouched', async () => {
  const { w, calls } = x402Wallet('allowed'); const t = await TideAgent.connect({ provider: w, name: 'Test bot', ...FAST }); const { f, seen } = apiFetch();
  const r = await t.fetch('https://api.weather.example/v1/today', { method: 'GET' }, { fetch: f });
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { temp: 21 }); assert.deepEqual(seen, [null, 'cGFpZA==']);
  assert.equal(r.tidePayment.settlement, 'c2V0dGxlZA=='); assert.ok(calls.includes('tide_x402'));
  const plain = await t.fetch('https://x.example', {}, { fetch: async () => new Response('ok', { status: 200 }) }); assert.equal(plain.status, 200);
});
test('x402: a new API waits for the owner, then the call goes through; a refusal throws and nothing is retried', async () => {
  const p = x402Wallet('pending'); const t = await TideAgent.connect({ provider: p.w, name: 'Test bot', ...FAST }); const a = apiFetch();
  const r = await t.fetch('https://api.weather.example/v1/today', {}, { fetch: a.f }); assert.equal(r.status, 200); assert.ok(p.calls.includes('tide_status'));
  const q = x402Wallet('refused'); const t2 = await TideAgent.connect({ provider: q.w, name: 'Test bot', ...FAST }); const b = apiFetch();
  await assert.rejects(t2.fetch('https://api.weather.example/v1/today', {}, { fetch: b.f }), e => e instanceof TideError && e.code === 'X402_OFF');
  assert.equal(b.seen.length, 1, 'no paid retry after a refusal');
});
