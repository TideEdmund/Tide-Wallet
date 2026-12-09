/*! @tidewallet/agent 0.1.0 | IIFE build: window.TideAgentSDK */
(function (g) {
'use strict';
// @tidewallet/agent — SDK for AI agents that pay through Tide Wallet (window.tide).
// No dependencies. Works in the browser (window.tide from the extension) and in Node (pass your own `provider`).
// The wallet is the only source of permissions: this SDK only shapes requests and answers. A refusal is a normal answer.
// Built into dist/tide-agent.iife.js (global `TideAgentSDK`) by build.mjs: keep every export in the single list at the end.

const VERSION = '0.1.0';

// ---------- errors ----------
// Codes the wallet returns without a verdict (nothing was sent), plus SDK and bridge codes.
const RETRYABLE = new Set(['BUSY', 'RPC', 'UNAVAILABLE', 'RATE_LIMIT', 'LOCKED', 'NONCE', 'BRIDGE_OFFLINE']);   // not TIMEOUT: the outcome is unknown
// After these codes the wallet guarantees nothing was sent, so the same idempotency key may be tried again.
const NOTHING_SENT = new Set(['BUSY', 'RPC', 'RATE_LIMIT', 'LOCKED', 'NOT_CONNECTED', 'SITE_NOT_ALLOWED', 'BAD_ARG', 'BAD_METHOD', 'BAD_ORIGIN',
  'NO_WALLET', 'NONCE', 'REVERTED', 'REJECTED', 'NO_PROVIDER', 'ABORTED', 'BRIDGE_OFFLINE', 'UNAUTHORIZED', 'FORBIDDEN', 'PENDING_UNKNOWN']);
// Never retried automatically, even if listed in retry.on: UNCERTAIN = the payment may have gone out (the wallet counted it and checks it by hash);
// PENDING_UNKNOWN = an earlier transaction of this account is unresolved, nothing new is signed until the wallet finds out.
const NEVER_RETRY = new Set(['UNCERTAIN', 'PENDING_UNKNOWN', 'TIMEOUT', 'BRIDGE_LOST', 'IDEMPOTENCY_UNKNOWN']);

class TideError extends Error {
  constructor(code, message, extra) {
    super(message || explainRefusal(code));
    this.name = 'TideError';
    this.code = String(code || 'ERR');
    this.retryable = extra && typeof extra.retryable === 'boolean' ? extra.retryable : RETRYABLE.has(this.code);
    if (extra) for (const k of ['rail', 'retryAfterMs', 'status', 'data', 'cause']) if (extra[k] !== undefined) this[k] = extra[k];
  }
  toJSON() { const o = { code: this.code, message: this.message, retryable: this.retryable }; if (this.rail) o.rail = this.rail; if (this.retryAfterMs != null) o.retryAfterMs = this.retryAfterMs; return o; }
}

const EXPLAIN = {
  // rails (verdict: refused)
  KILLED: 'The owner shut this agent down. It can no longer pay; ask the owner.',
  EXPIRED: 'The temporary access the owner gave this agent has ended. The agent is paused until the owner turns it on again.',
  PAUSED: 'The owner paused this agent (or pressed "Stop all agents"). Nothing is sent until the owner resumes it.',
  OUTSIDE_HOURS: 'Outside the working hours the owner set for this agent (owner\'s local time). Try again inside the window.',
  NOT_ALLOWED: 'This network is not on the agent\'s chart, or swaps are turned off for this agent ("Can swap" is off by default).',
  UNKNOWN_ADDRESS: 'The recipient is not on the agent\'s allow-list for this network. Only the owner can add addresses.',
  TOKEN_NOT_ALLOWED: 'This coin is not on the agent\'s swap list. An empty list means USDC and the network\'s native coin only.',
  NO_SOURCE: 'No price source was given. Pass `source` (where the price came from) with every payment and swap.',
  NO_QUOTE: 'The pool gave no quote for this pair and amount. Nothing would be swapped.',
  PER_TX_LIMIT: 'A single payment above the owner\'s per-payment limit. It is refused whole; it is not split.',
  LINE_REACHED: 'The daily line is used up (resets at 00:00 UTC). The payment was refused whole.',
  WEEK_LINE_REACHED: 'The weekly line is used up (resets Monday 00:00 UTC). The payment was refused whole.',
  MONTH_LINE_REACHED: 'The monthly line is used up (resets on the 1st, 00:00 UTC). The payment was refused whole.',
  NEEDS_APPROVAL: 'Above the owner\'s approval threshold: the payment waits for the owner. No answer in time means nothing is sent.',
  FUNDS: 'The wallet does not hold enough USDC (or native coin for the network fee). Nothing was sent.',
  SLIPPAGE: 'The price moved past the slippage limit before signing. Nothing was signed.',
  // trading rails (verdict: refused)
  COOLDOWN: 'Too soon after this agent\'s last trade: the owner set a pause between trades. Try after the cooldown.',
  DRAWDOWN_STOP: 'Drawdown stop: the coins this agent trades fell more than the owner allows in 24 h, so the agent paused itself. Only the owner can turn it on again.',
  PAIR_NOT_ALLOWED: 'This pair is not on the agent\'s list of allowed pairs.',
  SLIPPAGE_LIMIT: 'You asked for more slippage than this agent may use (trading.maxSlippageBps). Ask for less.',
  PRICE_DEVIATION: 'The pool quote is too far from the DefiLlama price (the owner\'s pool price guard). Nothing was swapped.',
  NO_REF_PRICE: 'No DefiLlama price to check the pool against, and the owner refuses swaps without one.',
  TRADE_VOLUME_REACHED: 'The agent\'s daily trade volume is used up (resets 00:00 UTC). Swaps only; the swap was refused whole.',
  POSITION_LIMIT: 'After this swap one coin would be above the owner\'s position limit (share of the agent portfolio).',
  NOT_PENDING: 'This plan or order is no longer open (already approved, cancelled, finished or expired).',
  LIMIT: 'Too many open plans or orders for this agent. Cancel one first.',
  // no verdict: nothing was sent
  BUSY: 'The wallet is still sending another payment. Nothing was sent; retry in a few seconds.',
  RPC: 'The network did not answer. Nothing was sent; retry in a few seconds.',
  UNAVAILABLE: 'Tide Wallet restarted or is not reachable. Read calls are retried; for payments check status before retrying.',
  LOCKED: 'Tide Wallet is locked. Ask the owner to unlock it; agent calls do not unlock it.',
  RATE_LIMIT: 'More than 30 requests a minute from this site. Wait a minute.',
  NOT_CONNECTED: 'This site is not connected as an agent. Call connect first.',
  SITE_NOT_ALLOWED: 'The owner has not connected this site. In Tide Wallet: Menu → Connected sites → Connect this site.',
  BAD_ORIGIN: 'Only https sites and localhost can be agents.',
  BAD_ARG: 'A parameter is missing or wrong (network, amount, address or token).',
  BAD_METHOD: 'The wallet does not know this method (older wallet version?).',
  NONCE: 'The account still has a pending transaction. Nothing was sent; retry later.',
  REVERTED: 'The simulation showed the transaction would fail. Nothing was sent.',
  REJECTED: 'The network node rejected the transaction. Nothing was sent.',
  NO_WALLET: 'Tide Wallet is not set up yet.',
  // SDK / bridge
  NO_PROVIDER: 'Site not connected: open Tide Wallet → Menu → Connected sites → Connect this site (reload the page if window.tide does not appear).',
  CONNECT_REJECTED: 'The owner declined the connection request.',
  CONNECT_EXPIRED: 'The owner did not answer the connection request in time (5 minutes).',
  IDEMPOTENCY_UNKNOWN: 'A request with this idempotency key may have reached the wallet. Check the wallet activity or status before sending again with a new key.',
  IDEMPOTENCY_MISMATCH: 'This idempotency key was already used for a different request.',
  TIMEOUT: 'No answer in time.',
  ABORTED: 'Cancelled by the caller.',
  BRIDGE_OFFLINE: 'The tide-bridge tab is not open. Open the bridge page in Chrome and press "Connect agent".',
  BRIDGE_LOST: 'The bridge tab closed while the request was in flight. The result is unknown: check status before retrying.',
  UNAUTHORIZED: 'Missing or wrong bridge token.',
  FORBIDDEN: 'The bridge refused this request (Host/Origin check).',
  // outcome unknown (no verdict)
  UNCERTAIN: 'The network did not confirm whether it was sent. The wallet counted it against the lines and checks it by its hash (err.data.hash). Do not send it again with a new key: check status or the wallet activity.',
  PENDING_UNKNOWN: 'An earlier transaction from this wallet account has an unknown status. Nothing new was signed. Wait until the wallet resolves it (it checks by hash) or ask the owner to check the activity.',
  ERR: 'Something went wrong in the wallet. Try again.'
};
function explainRefusal(code) { return EXPLAIN[String(code || '').toUpperCase()] || 'Unknown code ' + String(code) + '. The wallet decided; see its message.'; }

// ---------- small helpers ----------
const now = () => Date.now();
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(new TideError('ABORTED', 'Cancelled by the caller.')); return; }
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', onAbort); resolve(); }, Math.max(0, ms));
    function onAbort() { clearTimeout(t); reject(new TideError('ABORTED', 'Cancelled by the caller.')); }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}
function withTimeout(p, ms, onTimeout) {
  if (!ms) return p;
  let t; return Promise.race([p, new Promise(r => { t = setTimeout(() => r(onTimeout), ms); })]).finally(() => clearTimeout(t));
}
function plain(x) { return x && typeof x === 'object' ? JSON.parse(JSON.stringify(x)) : x; }
function strip(r) { if (!r || typeof r !== 'object') return r; const o = { ...r }; delete o.ok; return o; }

// ---------- client-side rate limiter: the wallet allows 30 requests a minute per site ----------
class RateLimiter {
  constructor(opt) { opt = opt || {}; this.max = opt.max || 30; this.windowMs = opt.windowMs || 60000; this.mode = opt.mode || 'wait'; this.hits = []; }
  _trim() { const t = now(); this.hits = this.hits.filter(x => t - x < this.windowMs); }
  waitMs() { this._trim(); return this.hits.length < this.max ? 0 : this.windowMs - (now() - this.hits[0]) + 5; }
  async acquire(signal) {
    for (;;) {
      const w = this.waitMs();
      if (!w) { this.hits.push(now()); return; }
      if (this.mode === 'throw') throw new TideError('RATE_LIMIT', 'Client rate limit: ' + this.max + ' requests per ' + Math.round(this.windowMs / 1000) + ' s. Wait.', { retryAfterMs: w });
      await sleep(w, signal);
    }
  }
  penalize() { const t = now(); this.hits = Array.from({ length: this.max }, () => t); }   // the wallet said RATE_LIMIT: wait a full window
}

// Methods the wallet counts against its 30/min limit (tide_info is not counted).
const LIMITED = new Set(['tide_connect', 'tide_propose', 'tide_swap', 'tide_x402', 'tide_status', 'tide_check', 'tide_plan', 'tide_plans', 'tide_plan_cancel', 'tide_order', 'tide_orders', 'tide_order_cancel', 'tide_report']);
// money moves and proposals: never retried after UNAVAILABLE (the wallet may have taken them), long timeout
const MONEY = new Set(['tide_propose', 'tide_swap', 'tide_x402', 'tide_plan', 'tide_order']);

// ---------- provider ----------
// Waits for window.tide (or the tide#initialized event). In Node pass { provider }.
function waitForTide(opt) {
  opt = opt || {};
  if (opt.provider) return Promise.resolve(opt.provider);
  const g = opt.window || (typeof window !== 'undefined' ? window : globalThis);
  if (g && g.tide && typeof g.tide.request === 'function') return Promise.resolve(g.tide);
  const timeout = opt.timeout == null ? 3000 : opt.timeout;
  return new Promise((resolve, reject) => {
    let done = false, iv = null, tm = null;
    const finish = (err, p) => { if (done) return; done = true; clearInterval(iv); clearTimeout(tm); if (g && g.removeEventListener) g.removeEventListener('tide#initialized', onInit); if (opt.signal) opt.signal.removeEventListener('abort', onAbort); err ? reject(err) : resolve(p); };
    const check = () => { if (g && g.tide && typeof g.tide.request === 'function') finish(null, g.tide); };
    const onInit = () => check();
    const onAbort = () => finish(new TideError('ABORTED', 'Cancelled by the caller.'));
    if (g && g.addEventListener) g.addEventListener('tide#initialized', onInit);
    if (opt.signal) opt.signal.addEventListener('abort', onAbort, { once: true });
    iv = setInterval(check, 250);
    tm = setTimeout(() => finish(new TideError('NO_PROVIDER', EXPLAIN.NO_PROVIDER)), timeout);
  });
}

// ---------- limits ----------
function round6(x) { return Math.round(x * 1e6) / 1e6; }
function toLimits(agent) {
  const a = agent || {};
  const day = Math.max(0, round6((a.dailyLine || 0) - (a.spentToday || 0)));
  const week = a.weekLine == null ? null : Math.max(0, round6(a.weekLine - (a.spentWeek || 0)));
  const month = a.monthLine == null ? null : Math.max(0, round6(a.monthLine - (a.spentMonth || 0)));
  const caps = [day, week, month, a.perTxLimit].filter(x => x != null);
  return {
    asset: a.asset || 'USDC',
    remaining: { today: a.remaining != null ? a.remaining : day, week, month },
    spent: { today: a.spentToday || 0, week: a.spentWeek || 0, month: a.spentMonth || 0 },
    lines: { day: a.dailyLine, week: a.weekLine == null ? null : a.weekLine, month: a.monthLine == null ? null : a.monthLine },
    perTxLimit: a.perTxLimit == null ? null : a.perTxLimit,
    approveAbove: a.approveAbove,
    maxPayNow: caps.length ? Math.min(...caps) : 0,                 // largest single payment the line rails would let through right now
    hours: a.hours || null,
    chains: (a.chains || []).slice(),
    canSwap: !!a.canSwap,
    swapTokens: a.swapTokens || {},
    requireSource: a.requireSource !== false,
    allowlist: (a.allowlist || []).map(x => ({ ...x })),
    paused: !!a.paused,
    accessUntil: a.accessUntil == null ? null : a.accessUntil,
    timelockSec: a.timelockSec || 10,
    trading: a.trading ? { ...a.trading, pairs: (a.trading.pairs || []).slice() } : null
  };
}

// Owner's working hours "HH:MM"–"HH:MM", may wrap midnight. Evaluated in THIS machine's local time (an estimate).
function inHours(h, d) {
  if (!h || !h.from || !h.to) return true;
  const m = s => { const [x, y] = String(s).split(':').map(Number); return x * 60 + (y || 0); };
  const t = d.getHours() * 60 + d.getMinutes(), f = m(h.from), e = m(h.to);
  return f <= e ? t >= f && t < e : t >= f || t < e;
}

// Local estimate in the wallet's rail order. The wallet decides; this only predicts.
function estimate(agent, act) {
  const a = agent || {}, L = toLimits(a), swap = act.type === 'swap';
  const r = (verdict, rail, code, message) => ({ verdict, rail, code, message: message || explainRefusal(code), estimate: true, source: 'local',
    note: 'Estimate from tide_info. The wallet decides; funds are checked only on a real payment.' });
  if (a.paused) return r('refused', 'switch', 'PAUSED');
  if (a.accessUntil != null && now() >= a.accessUntil) return r('refused', 'switch', 'EXPIRED');
  if (!inHours(a.hours, new Date())) return r('refused', 'switch', 'OUTSIDE_HOURS');
  if (L.chains.indexOf(act.chain) < 0) return r('refused', 'chart', 'NOT_ALLOWED');
  const amount = Number(act.amount);
  if (!(amount > 0)) return { verdict: 'error', code: 'BAD_ARG', message: 'Amount must be above zero.', estimate: true, source: 'local' };
  let usd = amount;
  if (swap) {
    if (!L.canSwap) return r('refused', 'chart', 'NOT_ALLOWED');
    const list = (L.swapTokens[act.chain] || []).map(s => String(s).toUpperCase());
    if (list.length && (list.indexOf(String(act.from).toUpperCase()) < 0 || list.indexOf(String(act.to).toUpperCase()) < 0)) return r('refused', 'chart', 'TOKEN_NOT_ALLOWED');
    if (String(act.from).toUpperCase() !== 'USDC') usd = null;   // USD value needs the wallet's pool quote
  } else {
    const okAddr = L.allowlist.some(x => x.chain === act.chain && String(x.address).toLowerCase() === String(act.to || '').toLowerCase());
    if (!okAddr) return r('refused', 'chart', 'UNKNOWN_ADDRESS');
  }
  if ((L.requireSource || swap) && !act.source) return r('refused', 'sounding', 'NO_SOURCE');
  if (usd == null) return { ...r('unknown', null, null, 'USD value of this swap needs a pool quote; only the wallet can check the line rails.'), verdict: 'unknown' };
  if (L.perTxLimit != null && usd > L.perTxLimit + 1e-9) return r('refused', 'buoy', 'PER_TX_LIMIT');
  if (usd > L.remaining.today + 1e-9) return r('refused', 'buoy', 'LINE_REACHED');
  if (L.remaining.week != null && usd > L.remaining.week + 1e-9) return r('refused', 'buoy', 'WEEK_LINE_REACHED');
  if (L.remaining.month != null && usd > L.remaining.month + 1e-9) return r('refused', 'buoy', 'MONTH_LINE_REACHED');
  if (usd > L.approveAbove + 1e-9) return r('needs_approval', 'lighthouse', 'NEEDS_APPROVAL');
  return { verdict: 'allowed', message: 'Would pass the rails as far as tide_info shows.', estimate: true, source: 'local', note: 'Estimate from tide_info. The wallet decides; funds are checked only on a real payment.' };
}

// ---------- the agent ----------
class TideAgent {
  constructor(provider, opt) {
    if (!provider || typeof provider.request !== 'function') throw new TideError('NO_PROVIDER', EXPLAIN.NO_PROVIDER);
    opt = opt || {};
    this.provider = provider;
    this.agent = null;                 // last agent view from the wallet (tide_info / tide_connect)
    this.connection = null;            // { status, requestId?, expiresAt? }
    const rt = opt.retry || {};
    this._retry = { retries: rt.retries == null ? 3 : rt.retries, baseMs: rt.baseMs == null ? 400 : rt.baseMs, maxMs: rt.maxMs == null ? 8000 : rt.maxMs,
      on: new Set(rt.on || ['BUSY', 'RPC', 'UNAVAILABLE', 'RATE_LIMIT']) };
    this._limiter = opt.rateLimit === false ? null : new RateLimiter(opt.rateLimit);
    this._idem = new Map();
    this._ls = new Map();
    this._poll = opt.pollMs || 1500;
    this._readTimeout = opt.readTimeoutMs || 10000;
    this._moneyTimeout = opt.moneyTimeoutMs || 120000;
  }

  static async connect(opt) {
    opt = opt || {};
    const p = await waitForTide({ provider: opt.provider, timeout: opt.timeout, signal: opt.signal });
    const t = new TideAgent(p, opt);
    if (typeof opt.onStatus === 'function') t.on('status', opt.onStatus);
    await t._connect(opt);
    return t;
  }

  on(event, fn) { if (!this._ls.has(event)) this._ls.set(event, new Set()); this._ls.get(event).add(fn); return () => this._ls.get(event).delete(fn); }
  _emit(event, data) { (this._ls.get(event) || []).forEach(fn => { try { fn(data); } catch (e) { /* listener error is the caller's */ } }); }

  // Raw call with retries and the client limiter. Throws TideError for answers without a verdict.
  async call(method, params, opt) {
    opt = opt || {};
    const money = MONEY.has(method);
    for (let attempt = 0; ; attempt++) {
      if (this._limiter && LIMITED.has(method)) await this._limiter.acquire(opt.signal);
      if (opt.signal && opt.signal.aborted) throw new TideError('ABORTED', 'Cancelled by the caller.');
      let r;
      try {
        // a lost message (e.g. the wallet's bridge script not in place yet) must not hang the agent: reads time out and are retried as UNAVAILABLE,
        // payments time out as TIMEOUT (outcome unknown, never retried automatically)
        const ms = money ? this._moneyTimeout : this._readTimeout;
        r = await withTimeout(this.provider.request({ method, params: plain(params || {}) }), ms, money ? { ok: false, code: 'TIMEOUT', message: 'The wallet did not answer in time. The outcome is unknown: check status or the wallet activity before sending again.' } : { ok: false, code: 'UNAVAILABLE', message: 'The wallet did not answer in time.' });
      }
      catch (e) { r = e instanceof TideError ? { ok: false, code: e.code, message: e.message } : { ok: false, code: 'UNAVAILABLE', message: 'Provider failed: ' + String(e && e.message || e) }; }
      if (!r || typeof r !== 'object') r = { ok: false, code: 'ERR', message: 'Empty answer from the wallet.' };
      if (r.ok === false && !r.verdict) {
        const code = r.code || 'ERR';
        if (code === 'RATE_LIMIT' && this._limiter) this._limiter.penalize();
        // UNAVAILABLE during a payment may mean the wallet restarted mid-send: never retried automatically.
        const can = this._retry.on.has(code) && !NEVER_RETRY.has(code) && !(money && code === 'UNAVAILABLE') && attempt < this._retry.retries;
        if (can) {
          this._emit('status', { phase: 'retry', method, code, attempt: attempt + 1 });
          if (code !== 'RATE_LIMIT' || !this._limiter) await sleep(Math.min(this._retry.maxMs, this._retry.baseMs * 2 ** attempt) * (0.75 + Math.random() * 0.5), opt.signal);
          continue;
        }
        throw new TideError(code, r.message || explainRefusal(code), { retryAfterMs: code === 'RATE_LIMIT' ? 60000 : undefined, retryable: NEVER_RETRY.has(code) ? false : undefined,
          data: r.hash || r.receiptId ? { hash: r.hash || null, receiptId: r.receiptId || null } : undefined });
      }
      return r;
    }
  }

  // Ask the wallet to connect this site as an agent (same as TideAgent.connect, on an existing instance).
  requestConnect(opt) { return this._connect(opt || {}); }

  async _connect(opt) {
    this._emit('status', { phase: 'connecting' });
    const r = await this.call('tide_connect', { name: opt.name, reason: opt.reason }, opt);
    if (r.status === 'connected') { this.agent = r.agent || null; this.connection = { status: 'connected' }; this._emit('status', { phase: 'connected', agent: this.agent }); return this; }
    this.connection = { status: 'pending', requestId: r.requestId, expiresAt: r.expiresAt };
    this._emit('status', { phase: 'pending', requestId: r.requestId, expiresAt: r.expiresAt });
    if (opt.wait === false) return this;
    return this.waitConnected(opt);
  }

  // Polls tide_info until the owner decides on the connection request.
  async waitConnected(opt) {
    opt = opt || {};
    const exp = this.connection && this.connection.expiresAt || now() + 5 * 60000;
    for (;;) {
      await sleep(opt.pollMs || this._poll, opt.signal);
      const i = await this.info(opt);
      if (i.connected) { this.connection = { status: 'connected' }; this._emit('status', { phase: 'connected', agent: this.agent }); return this; }
      if (!i.pending) { this.connection = { status: 'rejected' }; this._emit('status', { phase: 'rejected' }); throw new TideError('CONNECT_REJECTED', EXPLAIN.CONNECT_REJECTED); }
      if (now() > exp + 5000) { this.connection = { status: 'expired' }; this._emit('status', { phase: 'expired' }); throw new TideError('CONNECT_EXPIRED', EXPLAIN.CONNECT_EXPIRED); }
    }
  }

  async info(opt) {
    const r = strip(await this.call('tide_info', {}, opt));
    if (r.agent) this.agent = r.agent;
    return r;
  }
  async limits(opt) {
    const i = await this.info(opt);
    if (!i.connected) throw new TideError('NOT_CONNECTED', EXPLAIN.NOT_CONNECTED);
    return toLimits(i.agent);
  }
  async disconnect(opt) { const r = strip(await this.call('tide_disconnect', {}, opt)); this.agent = null; this.connection = { status: 'disconnected' }; return r; }

  // Pre-check without sending. Uses the wallet's tide_check when present; otherwise a local estimate from tide_info.
  async check(p, opt) {
    p = p || {}; opt = opt || {};
    const type = p.type || (p.from != null ? 'swap' : 'pay');
    const params = type === 'swap' ? { type, chain: p.chain, from: p.from, to: p.to, amount: p.amount, source: p.source }
      : { type, chain: p.chain, asset: p.asset || 'USDC', amount: p.amount, to: p.to, source: p.source };
    if (opt.local !== true) {
      try {
        const r = await this.call('tide_check', params, opt);
        const out = { verdict: r.verdict, message: r.message, estimate: false, source: 'wallet', note: 'Checked by the wallet now. Funds are checked only on a real payment; rails can change before you pay.' };
        if (r.rail) out.rail = r.rail; if (r.code) out.code = r.code;
        return out;
      } catch (e) { if (!(e instanceof TideError) || e.code !== 'BAD_METHOD') throw e; }
    }
    const i = await this.info(opt);
    if (!i.connected) throw new TideError('NOT_CONNECTED', EXPLAIN.NOT_CONNECTED);
    return estimate(i.agent, { ...params, type });
  }

  pay(p, opt) {
    p = p || {};
    return this._money('tide_propose', { chain: p.chain, asset: p.asset || 'USDC', amount: p.amount, to: p.to, source: p.source, what: p.what }, p, opt);
  }
  swap(p, opt) {
    p = p || {};
    return this._money('tide_swap', { chain: p.chain, from: p.from, to: p.to, amount: p.amount, source: p.source, what: p.what, slippageBps: p.slippageBps }, p, opt);
  }

  // ---------- x402: paying HTTP APIs that answer 402 Payment Required ----------
  // x402({ url, header?, body?, what? }): header = the PAYMENT-REQUIRED value (x402 v2), body = the 402 JSON (v1). Same shapes as pay():
  // sent (with payment: { header, value } to put on the retry) | refused | pending (the owner decides; a new API always asks first).
  x402(p, opt) {
    p = p || {};
    return this._money('tide_x402', { url: p.url, header: p.header, body: p.body, what: p.what }, p, opt);
  }
  // fetch(url, init?, opt?): like fetch(); a 402 is paid through the wallet's rails (waiting for the owner if needed) and the request is
  // retried once with the payment header. Other statuses come back untouched. Throws TideError when the wallet does not pay.
  // The returned Response has tidePayment = { receipt, settlement } (settlement: the PAYMENT-RESPONSE header, base64, if the API sent it).
  async fetch(url, init, opt) {
    opt = opt || {};
    const f = opt.fetch || globalThis.fetch.bind(globalThis);
    const first = await f(url, init);
    if (first.status !== 402) return first;
    const header = first.headers.get('PAYMENT-REQUIRED');
    let body; if (!header) { try { body = await first.clone().json(); } catch (e) { body = undefined; } }
    const out = await this.x402({ url: String(url), header: header || undefined, body, what: opt.what }, { ...opt, waitForApproval: opt.waitForApproval !== false });
    if (out.status !== 'sent') throw new TideError(out.code || (out.status === 'pending' ? 'NEEDS_APPROVAL' : 'NOT_PAID'), out.message || 'The wallet did not pay this API.', { data: out, retryable: false });
    const pay = out.payment || (out.receipt && out.receipt.payment);
    if (!pay || !pay.header || !pay.value) throw new TideError('NOT_PAID', 'The wallet returned no payment header.', { data: out, retryable: false });
    const h = new Headers((init && init.headers) || {}); h.set(pay.header, pay.value);
    const second = await f(url, { ...(init || {}), headers: h });
    try { second.tidePayment = { receipt: out.receipt || null, settlement: second.headers.get('PAYMENT-RESPONSE') || second.headers.get('X-PAYMENT-RESPONSE') || null }; } catch (e) { /* frozen Response */ }
    return second;
  }

  // ---------- trading: plans and orders (the owner approves each ONCE; every step still goes through the rails) ----------
  // plan({ type: 'dca'|'rebalance'|'recurring_payment', params, schedule, until?, maxRuns?, budget, source, what? })
  //   -> { status: 'pending', planId, expiresAt, wait() } | { status: 'refused', rail, code, message, explain }
  async plan(p, opt) {
    p = p || {};
    const r = await this.call('tide_plan', { type: p.type, params: p.params, schedule: p.schedule, until: p.until, maxRuns: p.maxRuns, budget: p.budget, source: p.source, what: p.what }, opt);
    if (r.verdict === 'refused') return { status: 'refused', rail: r.rail || null, code: r.code, message: r.message || explainRefusal(r.code), explain: explainRefusal(r.code) };
    const self = this, planId = r.planId, expiresAt = r.expiresAt;
    this._emit('status', { phase: 'plan', planId, expiresAt });
    return { status: 'pending', planId, expiresAt, message: r.message, wait(o) { return self.waitPlan(planId, { expiresAt, ...(o || {}) }); } };
  }
  async plans(opt) { const r = await this.call('tide_plans', {}, opt); return r.plans || []; }
  async cancelPlan(planId, opt) { return strip(await this.call('tide_plan_cancel', { planId }, opt)); }
  // Polls tide_plans until the owner answers: active (approved) / rejected / expired / cancelled.
  async waitPlan(planId, opt) { return this._waitTrade('plans', planId, opt); }
  // order({ type: 'limit_buy'|'limit_sell'|'take_profit'|'stop_loss', chain, pair: 'ETH/USDC', amount, triggerPrice, expiresAt?, slippageBps?, source, what? })
  //   -> { status: 'pending', orderId, expiresAt, wait() } | { status: 'active', orderId, expiresAt } | { status: 'refused', … }
  async order(p, opt) {
    p = p || {};
    const r = await this.call('tide_order', { type: p.type, chain: p.chain, pair: p.pair, amount: p.amount, triggerPrice: p.triggerPrice, expiresAt: p.expiresAt, slippageBps: p.slippageBps, source: p.source, what: p.what }, opt);
    if (r.verdict === 'refused') return { status: 'refused', rail: r.rail || null, code: r.code, message: r.message || explainRefusal(r.code), explain: explainRefusal(r.code) };
    if (r.verdict === 'allowed') return { status: 'active', orderId: r.orderId, expiresAt: r.expiresAt, message: r.message };
    const self = this, orderId = r.orderId, expiresAt = r.expiresAt;
    this._emit('status', { phase: 'order', orderId, expiresAt });
    return { status: 'pending', orderId, expiresAt, message: r.message, wait(o) { return self.waitOrder(orderId, { expiresAt, ...(o || {}) }); } };
  }
  async orders(opt) { const r = await this.call('tide_orders', {}, opt); return r.orders || []; }
  async cancelOrder(orderId, opt) { return strip(await this.call('tide_order_cancel', { orderId }, opt)); }
  async waitOrder(orderId, opt) { return this._waitTrade('orders', orderId, opt); }
  // Report of this agent: paid, swap volume, realized P&L (FIFO, USD at trade time), unrealized, best/worst trades, refusals, series by day.
  async report(p, opt) { p = p || {}; return strip(await this.call('tide_report', { days: p.days === 30 ? 30 : 7 }, opt)); }
  async _waitTrade(kind, id, opt) {
    opt = opt || {};
    const exp = opt.expiresAt || now() + 15 * 60000;
    for (;;) {
      const list = kind === 'plans' ? await this.plans(opt) : await this.orders(opt), x = list.find(y => y.id === id);
      if (!x) return { status: 'unknown', id, message: 'Not found in this agent\'s ' + kind + '.' };
      if (x.status !== 'pending') return { status: x.status, id, [kind === 'plans' ? 'plan' : 'order']: x };
      if (now() > exp + 15000) return { status: 'expired', id, message: 'No answer from the owner in time. Nothing runs.' };
      await sleep(opt.pollMs || Math.max(3000, Math.min(15000, Math.round((exp - now()) / 10))), opt.signal);
    }
  }

  async _money(method, params, p, opt) {
    opt = { ...(opt || {}) };
    if (p.waitForApproval != null && opt.waitForApproval == null) opt.waitForApproval = p.waitForApproval;
    if (p.signal && !opt.signal) opt.signal = p.signal;
    const key = p.idempotencyKey != null ? String(p.idempotencyKey) : null;
    const run = async () => {
      const r = await this.call(method, params, opt);
      const out = this._normalize(r, opt);
      return out;
    };
    if (!key) { const out = await run(); return opt.waitForApproval && out.status === 'pending' ? out.wait(opt) : out; }
    const fp = method + JSON.stringify(params);
    const prev = this._idem.get(key);
    if (prev) {
      if (prev.fp !== fp) throw new TideError('IDEMPOTENCY_MISMATCH', EXPLAIN.IDEMPOTENCY_MISMATCH);
      if (prev.state === 'unknown') throw new TideError('IDEMPOTENCY_UNKNOWN', EXPLAIN.IDEMPOTENCY_UNKNOWN, { retryable: false });
      const out = await prev.promise;
      const rep = { ...out, replayed: true };
      return opt.waitForApproval && rep.status === 'pending' ? rep.wait(opt) : rep;
    }
    const ent = { fp, state: 'inflight', promise: null };
    ent.promise = run().then(out => { ent.state = 'done'; return out; }, e => {
      if (e instanceof TideError && NOTHING_SENT.has(e.code)) this._idem.delete(key); else ent.state = 'unknown';
      throw e;
    });
    this._idem.set(key, ent);
    const out = await ent.promise;
    return opt.waitForApproval && out.status === 'pending' ? out.wait(opt) : out;
  }

  _normalize(r, opt) {
    if (r.verdict === 'allowed') return { status: 'sent', receipt: r.receipt || null, receiptId: r.receiptId || (r.receipt && r.receipt.id) || null, ...(r.payment || (r.receipt && r.receipt.payment) ? { payment: r.payment || r.receipt.payment } : {}) };
    if (r.verdict === 'refused') return { status: 'refused', rail: r.rail || null, code: r.code, message: r.message || explainRefusal(r.code), explain: explainRefusal(r.code) };
    if (r.verdict === 'needs_approval') {
      const approvalId = r.approvalId, expiresAt = r.expiresAt;
      this._emit('status', { phase: 'approval', approvalId, expiresAt });
      const self = this;
      return { status: 'pending', approvalId, expiresAt, message: r.message || EXPLAIN.NEEDS_APPROVAL, wait(o) { return self.waitApproval(approvalId, { expiresAt, ...(opt || {}), ...(o || {}) }); } };
    }
    throw new TideError(r.code || 'ERR', r.message || 'Unexpected answer from the wallet.', { data: r });
  }

  async status(approvalId, opt) { return strip(await this.call('tide_status', { approvalId }, opt)); }

  // Polls tide_status until the owner answers or the time-lock runs out. Returns sent / cancelled / expired / unknown.
  async waitApproval(approvalId, opt) {
    opt = opt || {};
    let exp = opt.expiresAt || now() + 10000, sendingSince = 0;
    for (;;) {
      const left = exp - now();
      const step = opt.pollMs || Math.max(1500, Math.min(10000, Math.round(left / 8)));   // fewer polls for long time-locks (30 req/min)
      const s = await this.status(approvalId, opt);
      if (s.expiresAt) exp = s.expiresAt;
      if (s.status === 'approved') { const out = { status: 'sent', approvalId, receipt: s.receipt || null }; this._emit('status', { phase: 'sent', approvalId }); return out; }
      if (s.status === 'cancelled') { this._emit('status', { phase: 'cancelled', approvalId }); return { status: 'cancelled', approvalId, message: 'The owner cancelled it, or a line was reached while waiting. Nothing was sent.' }; }
      if (s.status === 'expired') { this._emit('status', { phase: 'expired', approvalId }); return { status: 'expired', approvalId, message: 'The owner did not answer in time. Default is safe: nothing was sent.' }; }
      if (s.status === 'unknown') return { status: 'unknown', approvalId, message: s.message || 'The wallet could not tell whether it was sent. Check the wallet activity.' };
      if (s.status === 'sending') { sendingSince = sendingSince || now(); if (now() - sendingSince > 180000) return { status: 'unknown', approvalId, message: 'Still sending after 3 minutes. Check the wallet activity.' }; }
      else if (now() > exp + 15000) return { status: 'expired', approvalId, message: 'No answer before the time-lock ran out (local timeout). Nothing was sent.' };
      this._emit('status', { phase: 'waiting', approvalId, status: s.status, expiresAt: exp });
      await sleep(s.status === 'sending' ? 1500 : Math.min(step, Math.max(250, exp - now() + 300)), opt.signal);
    }
  }
}



g.TideAgentSDK = Object.freeze({ TideAgent, TideError, RateLimiter, waitForTide, explainRefusal, toLimits, estimate, EXPLAIN, RETRYABLE, NOTHING_SENT, NEVER_RETRY, VERSION });
})(typeof window !== 'undefined' ? window : globalThis);
