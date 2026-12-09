#!/usr/bin/env node
// tide-bridge: lets a server-side agent (Node, Python, MCP) use Tide Wallet through one Chrome tab.
//   node bridge.mjs [--port 7417] [--name "My agent"] [--token-dir ~/.tide-bridge]
// The bridge holds no keys and cannot bypass the rails: every request becomes a window.tide call in the bridge tab,
// and the wallet decides exactly as it does for any connected site. No dependencies.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION = '0.1.0';
export const HOST = '127.0.0.1';                       // fixed: the bridge never listens on other interfaces
export const DEFAULT_PORT = 7417;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(HERE, 'public');

// Codes after which the wallet guarantees nothing was sent (same list as the SDK).
const NOTHING_SENT = new Set(['BUSY', 'RPC', 'RATE_LIMIT', 'LOCKED', 'NOT_CONNECTED', 'SITE_NOT_ALLOWED', 'BAD_ARG', 'BAD_METHOD', 'BAD_ORIGIN',
  'NO_WALLET', 'NONCE', 'REVERTED', 'REJECTED', 'NO_PROVIDER', 'ABORTED', 'BRIDGE_OFFLINE', 'IDEMPOTENCY_MISMATCH', 'JOURNAL_UNAVAILABLE', 'CONNECT_REJECTED', 'CONNECT_EXPIRED', 'PENDING_UNKNOWN']);
// UNCERTAIN is deliberately NOT here: the payment may have gone out, so the key stays 'unknown' (IDEMPOTENCY_UNKNOWN on reuse).
const HTTP_OF = { BAD_ARG: 400, BAD_JSON: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, METHOD: 405, NOT_CONNECTED: 409, SITE_NOT_ALLOWED: 409, CONNECT_REJECTED: 409,
  CONNECT_EXPIRED: 409, IDEMPOTENCY_UNKNOWN: 409, UNCERTAIN: 409, PENDING_UNKNOWN: 409, IDEMPOTENCY_MISMATCH: 409, TOO_LARGE: 413, UNSUPPORTED: 415, LOCKED: 423, RATE_LIMIT: 429, RPC: 502, BRIDGE_LOST: 502,
  BUSY: 503, UNAVAILABLE: 503, BRIDGE_OFFLINE: 503, NO_PROVIDER: 503, TIMEOUT: 504 };
const RETRYABLE = new Set(['BUSY', 'RPC', 'UNAVAILABLE', 'RATE_LIMIT', 'LOCKED', 'NONCE', 'BRIDGE_OFFLINE', 'NO_PROVIDER']);
const OFFLINE_HINT = 'The bridge tab is not open. Open the bridge page in Chrome (the link printed by tide-bridge), connect the site in Tide Wallet, then press "Connect agent".';

function sdkSource() {
  const built = path.join(PUB, 'tide-agent.iife.js');
  return import(pathToFileURL(path.join(HERE, '..', 'agent-js', 'iife.mjs')).href).then(m => m.iifeSource()).catch(() => fs.readFileSync(built, 'utf8'));
}
function safeEq(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
const clean = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, '').trim().slice(0, n);

export function tokenPath(dir) { return path.join(dir || path.join(os.homedir(), '.tide-bridge'), 'token'); }
export function writeToken(dir, token) {
  const d = dir || path.join(os.homedir(), '.tide-bridge');
  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const f = path.join(d, 'token');
  fs.writeFileSync(f, token + '\n', { mode: 0o600 });
  try { fs.chmodSync(f, 0o600); } catch (e) { /* Windows: the file inherits the user profile ACL */ }
  return f;
}

// Idempotency journal on disk (idem.json next to the token, same 0700 dir, file 0600): survives a bridge restart.
// Entries in state inflight/unknown are never evicted (the payment may have reached the wallet); after a restart an
// 'inflight' entry becomes 'unknown' -> the same key answers IDEMPOTENCY_UNKNOWN. 'done' entries replay their stored result
// and are evicted only when older than keepMs (7 days) or beyond maxDone (oldest first).
export function idemPath(dir) { return path.join(dir || path.join(os.homedir(), '.tide-bridge'), 'idem.json'); }
export function openIdemJournal(file, o = {}) {
  const keepMs = o.keepMs || 7 * 86400000, maxDone = o.maxDone || 2000, clock = o.now || (() => Date.now());
  const m = new Map();
  let unreadable = false;                                                  // journal file exists but cannot be read: money ops stop (fail closed)
  if (file) {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [k, e] of Object.entries(j && j.entries && typeof j.entries === 'object' ? j.entries : {})) {
        if (!e || typeof e.fp !== 'string' || typeof k !== 'string' || k.length > 128) continue;
        const done = e.state === 'done' && e.result && typeof e.result === 'object';
        m.set(k, { fp: e.fp, at: Number(e.at) || clock(), state: done ? 'done' : 'unknown', result: done ? e.result : undefined });   // inflight before the restart -> unknown
      }
    } catch (e) { if (!(e && e.code === 'ENOENT')) unreadable = true; }   // no journal yet = fine; present but unreadable/corrupt = fail closed
  }
  function prune() {
    const t = clock(), done = [...m.entries()].filter(([, e]) => e.state === 'done').sort((a, b) => a[1].at - b[1].at);
    for (const [k, e] of done) if (t - e.at > keepMs) m.delete(k);
    const left = done.filter(([k]) => m.has(k)); for (let i = 0; i < left.length - maxDone; i++) m.delete(left[i][0]);
  }
  prune();
  function flush() {
    if (!file) return true;
    prune();
    const entries = {}; for (const [k, e] of m) entries[k] = { fp: e.fp, at: e.at, state: e.state, ...(e.state === 'done' ? { result: e.result } : {}) };
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, entries }), { mode: 0o600 });
      fs.renameSync(tmp, file); try { fs.chmodSync(file, 0o600); } catch (e) { /* Windows: profile ACL */ }
      return true;
    } catch (e) { return false; }                                          // disk full / read-only: caller refuses the money op
  }
  return {
    file, get: k => m.get(k), size: () => m.size,
    // Returns null when the journal cannot be trusted or written: the payment must NOT go to the wallet then.
    start(k, fp) { if (unreadable) return null; const e = { fp, at: clock(), state: 'inflight' }; m.set(k, e); if (!flush()) { m.delete(k); return null; } return e; },
    done(k, result) { const e = m.get(k); if (!e) return; e.state = 'done'; e.result = result; e.at = clock(); flush(); },
    unknown(k) { const e = m.get(k); if (!e) return; e.state = 'unknown'; e.at = clock(); flush(); },
    drop(k) { if (m.delete(k)) flush(); }
  };
}

export async function startBridge(opt = {}) {
  const port0 = opt.port == null ? DEFAULT_PORT : Number(opt.port);
  const token = opt.token || crypto.randomBytes(24).toString('base64url');
  const pageKey = opt.pageKey || crypto.randomBytes(18).toString('base64url');
  const bodyLimit = opt.bodyLimit || 16 * 1024;
  const log = opt.quiet ? () => {} : (opt.log || (s => process.stderr.write(s + '\n')));
  const offlineMs = opt.offlineMs || 4000;
  const jobMs = opt.jobTimeoutMs || 90000;
  const defaultName = clean(opt.name, 24) || 'Server agent';
  const sdk = await sdkSource();
  const files = {
    '/': ['bridge.html', 'text/html; charset=utf-8'], '/bridge.js': ['bridge.js', 'text/javascript; charset=utf-8'], '/bridge.css': ['bridge.css', 'text/css; charset=utf-8'],
    '/favicon.svg': ['favicon.svg', 'image/svg+xml']
  };

  // ---------- page session (the Chrome tab) ----------
  const S = { held: null, lastSeen: 0, state: null, queue: [], jobs: new Map(), seq: 0, journal: [] };
  const idem = openIdemJournal(opt.idemFile === null ? null : opt.idemFile || idemPath(opt.tokenDir), { keepMs: opt.idemKeepMs, maxDone: opt.idemMaxDone });
  const online = () => !!S.held || Date.now() - S.lastSeen < offlineMs;
  function failJobs(code, message, onlyDelivered) {
    for (const [id, j] of S.jobs) { if (onlyDelivered && !j.delivered) continue; S.jobs.delete(id); clearTimeout(j.timer); j.resolve({ ok: false, error: { code: j.delivered ? 'BRIDGE_LOST' : code, message: j.delivered ? 'The bridge tab closed while the request was in flight. The result is unknown: check status before retrying.' : message } }); }
    S.queue = S.queue.filter(j => S.jobs.has(j.id));
  }
  const sweep = setInterval(() => { if (!online() && S.jobs.size) failJobs('BRIDGE_OFFLINE', OFFLINE_HINT); }, Math.min(1000, offlineMs)); sweep.unref();

  function dispatch(op, params, meta) {
    return new Promise(resolve => {
      if (!online()) { resolve({ ok: false, error: { code: 'BRIDGE_OFFLINE', message: OFFLINE_HINT } }); return; }
      const id = 'j' + (++S.seq) + '-' + crypto.randomBytes(4).toString('hex');
      const ms = op === 'wait' ? 330000 + jobMs : op === 'connect' && params.wait !== false ? 330000 : (params.waitForApproval ? 330000 + jobMs : jobMs);
      const j = { id, op, params, who: meta.who, at: Date.now(), delivered: false, resolve, timer: setTimeout(() => { S.jobs.delete(id); S.queue = S.queue.filter(x => x.id !== id); resolve({ ok: false, error: { code: 'TIMEOUT', message: 'The bridge tab did not answer in time.' + (j.delivered ? ' The result is unknown: check status before retrying.' : '') } }); }, ms) };
      S.jobs.set(id, j); S.queue.push(j); flush();
    });
  }
  function flush() {
    if (!S.held || !S.queue.length) return;
    const h = S.held; S.held = null; clearTimeout(h.timer);
    const out = S.queue.splice(0).map(j => { j.delivered = true; return { id: j.id, op: j.op, params: j.params, who: j.who, at: j.at }; });
    send(h.res, 200, { jobs: out, defaultName }); S.lastSeen = Date.now();
  }

  // ---------- HTTP ----------
  const hosts = p => new Set(['127.0.0.1:' + p, 'localhost:' + p]);
  const origins = p => new Set(['http://127.0.0.1:' + p, 'http://localhost:' + p]);
  function send(res, code, obj, extra) {
    if (res.writableEnded) return;
    const body = typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(extra || {}) });
    res.end(body);
  }
  const fail = (res, code, message, extra) => send(res, HTTP_OF[code] || 500, { ok: false, error: { code, message, retryable: RETRYABLE.has(code), ...(extra || {}) } });
  function readBody(req, res) {
    return new Promise(resolve => {
      const len = Number(req.headers['content-length'] || 0);
      if (len > bodyLimit) { fail(res, 'TOO_LARGE', 'Body over ' + bodyLimit + ' bytes.'); req.resume(); resolve(undefined); return; }
      let n = 0, chunks = [], over = false;
      req.on('data', c => { if (over) return; n += c.length; if (n > bodyLimit) { over = true; fail(res, 'TOO_LARGE', 'Body over ' + bodyLimit + ' bytes.'); resolve(undefined); return; } chunks.push(c); });
      req.on('end', () => {
        if (over) return;
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) { resolve({}); return; }
        try { const v = JSON.parse(raw); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object'); resolve(v); } catch (e) { fail(res, 'BAD_JSON', 'Body must be a JSON object.'); resolve(undefined); }
      });
      req.on('error', () => resolve(undefined));
    });
  }
  function journal(e) { S.journal.unshift(e); if (S.journal.length > 200) S.journal.length = 200; }

  const pick = (b, keys) => { const o = {}; for (const k of keys) if (b[k] !== undefined) o[k] = b[k]; return o; };
  const ROUTES = {
    'POST /v1/connect': b => ['connect', { name: clean(b.name, 24) || undefined, reason: clean(b.reason, 140) || undefined, wait: b.wait !== false }],
    'GET /v1/info': () => ['info', {}],
    'GET /v1/limits': () => ['limits', {}],
    'POST /v1/check': b => ['check', pick(b, ['type', 'chain', 'amount', 'to', 'from', 'source', 'asset'])],
    'POST /v1/pay': b => ['pay', pick(b, ['chain', 'amount', 'to', 'source', 'what', 'asset', 'idempotencyKey', 'waitForApproval'])],
    'POST /v1/swap': b => ['swap', pick(b, ['chain', 'from', 'to', 'amount', 'source', 'what', 'slippageBps', 'idempotencyKey', 'waitForApproval'])],
    // x402: the agent got 402 from an API; the wallet signs the payment if the rails allow (or the owner approves). Returns payment { header, value }.
    'POST /v1/x402': b => ['x402', pick(b, ['url', 'header', 'body', 'what', 'idempotencyKey', 'waitForApproval'])],
    // trading: the owner approves a plan and an order ONCE in the wallet; the bridge only passes them on (the wallet checks rails and budget)
    'POST /v1/plan': b => ['plan', pick(b, ['type', 'params', 'schedule', 'until', 'maxRuns', 'budget', 'source', 'what'])],
    'GET /v1/plans': () => ['plans', {}],
    'POST /v1/plan/cancel': b => ['plan_cancel', { planId: clean(b.planId, 64) }],
    'POST /v1/order': b => ['order', pick(b, ['type', 'chain', 'pair', 'amount', 'triggerPrice', 'expiresAt', 'slippageBps', 'source', 'what'])],
    'GET /v1/orders': () => ['orders', {}],
    'POST /v1/order/cancel': b => ['order_cancel', { orderId: clean(b.orderId, 64) }],
    'GET /v1/report': (b, url) => ['report', { days: url && url.searchParams.get('days') === '30' ? 30 : 7 }]
  };

  async function api(req, res, url) {
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('Bearer ') || !safeEq(auth.slice(7).trim(), token)) { fail(res, 'UNAUTHORIZED', 'Send Authorization: Bearer <token> (printed by tide-bridge, saved in ' + tokenPath(opt.tokenDir) + ').'); return; }
    if (url.pathname === '/v1/health' && req.method === 'GET') { send(res, 200, { ok: true, bridge: 'tide-bridge', version: VERSION, page: online(), tide: !!(S.state && S.state.tide), connected: !!(S.state && S.state.connected), pending: !!(S.state && S.state.pending), origin: S.state && S.state.origin || null }); return; }
    let key = req.method + ' ' + url.pathname, op, params;
    const ms = url.pathname.match(/^\/v1\/(status|wait)\/([A-Za-z0-9_-]{1,64})$/);
    if (ms && (req.method === 'GET' || (ms[1] === 'wait' && req.method === 'POST'))) { op = ms[1]; params = { approvalId: ms[2] }; const e = Number(url.searchParams.get('expiresAt')); if (e > 0) params.expiresAt = e; }
    else if (ROUTES[key]) {
      if (req.method === 'POST') {
        if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) { fail(res, 'UNSUPPORTED', 'Content-Type must be application/json.'); req.resume(); return; }
        const b = await readBody(req, res); if (b === undefined) return;
        [op, params] = ROUTES[key](b);
      } else [op, params] = ROUTES[key]({}, url);
    } else { fail(res, Object.keys(ROUTES).some(k => k.endsWith(' ' + url.pathname)) ? 'METHOD' : 'NOT_FOUND', 'No such endpoint. See the README for /v1 routes.'); return; }
    const who = clean(req.headers['x-agent-name'], 40) || 'agent';
    const t0 = Date.now();
    let out;
    const ik = (op === 'pay' || op === 'swap' || op === 'x402') && params.idempotencyKey != null ? clean(params.idempotencyKey, 128) : null;
    if (ik) {
      const fp = op + JSON.stringify({ ...params, idempotencyKey: undefined, waitForApproval: undefined });
      const prev = idem.get(ik);
      if (prev && prev.fp !== fp) out = { ok: false, error: { code: 'IDEMPOTENCY_MISMATCH', message: 'This idempotency key was already used for a different request.' } };
      else if (prev && prev.state === 'unknown') out = { ok: false, error: { code: 'IDEMPOTENCY_UNKNOWN', message: 'A request with this idempotency key may have reached the wallet. Check status or the wallet activity before sending again with a new key.' } };
      else if (prev) { out = prev.promise ? await prev.promise : { ok: true, result: prev.result }; if (out.ok) out = { ...out, result: { ...out.result, replayed: true } }; }
      else {
        const ent = idem.start(ik, fp);                                    // on disk before the wallet sees it
        if (!ent) out = { ok: false, error: { code: 'JOURNAL_UNAVAILABLE', message: 'The bridge cannot read or write its idempotency journal (' + idem.file + '), so it will not move money. Fix the file or folder permissions and retry.' } };
        else {
        ent.promise = dispatch(op, { ...params, idempotencyKey: ik }, { who });
        out = await ent.promise;
        if (out.ok) idem.done(ik, out.result); else if (NOTHING_SENT.has(out.error && out.error.code)) idem.drop(ik); else idem.unknown(ik);
        }
      }
    } else out = await dispatch(op, params, { who });
    const verdict = out.ok ? (out.result && (out.result.status || out.result.verdict)) || 'ok' : out.error.code;
    journal({ at: t0, who, op, verdict, ms: Date.now() - t0 });
    log('[tide-bridge] ' + new Date(t0).toISOString().slice(11, 19) + ' ' + who + ' ' + op + (params.amount != null ? ' ' + params.amount : '') + ' -> ' + verdict + (out.ok && out.result && out.result.code ? ' ' + out.result.code : ''));
    if (out.ok) send(res, 200, { ok: true, ...out.result });
    else fail(res, out.error.code || 'ERR', out.error.message || 'Error.', out.error.rail || out.error.hash ? { ...(out.error.rail ? { rail: out.error.rail } : {}), ...(out.error.hash ? { hash: out.error.hash } : {}) } : null);
  }

  async function page(req, res, url) {
    if (!safeEq(String(req.headers['x-bridge-key'] || ''), pageKey)) { fail(res, 'UNAUTHORIZED', 'Wrong bridge page key. Open the link printed by tide-bridge.'); return; }
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) { fail(res, 'UNSUPPORTED', 'Content-Type must be application/json.'); req.resume(); return; }
    const b = await readBody(req, res); if (b === undefined) return;
    S.lastSeen = Date.now();
    if (url.pathname === '/page/poll') {
      if (b.state && typeof b.state === 'object') S.state = { tide: !!b.state.tide, connected: !!b.state.connected, pending: !!b.state.pending, origin: clean(b.state.origin, 80), agent: clean(b.state.agent, 24) };
      if (S.held) { const h = S.held; S.held = null; clearTimeout(h.timer); send(h.res, 200, { jobs: [], replaced: true }); }
      if (b.hello && !S.queue.length) { send(res, 200, { jobs: [], defaultName, hello: true }); return; }   // first poll of a tab: answer at once (the tab shows "online")
      const h = { res, timer: setTimeout(() => { if (S.held === h) { S.held = null; S.lastSeen = Date.now(); send(res, 200, { jobs: [], defaultName }); } }, opt.pollHoldMs || 20000) };
      S.held = h;
      res.on('close', () => { if (S.held === h) { S.held = null; clearTimeout(h.timer); S.lastSeen = Date.now(); } });
      flush();
      return;
    }
    if (url.pathname === '/page/result') {
      const j = S.jobs.get(String(b.id || '')); if (!j) { send(res, 200, { ok: true, stale: true }); return; }
      S.jobs.delete(j.id); clearTimeout(j.timer);
      if (b.ok) j.resolve({ ok: true, result: b.result && typeof b.result === 'object' ? b.result : {} });
      else { const hash = b.error && typeof b.error.hash === 'string' && /^(0x)?[0-9A-Za-z]{32,128}$/.test(b.error.hash) ? b.error.hash : null;   // UNCERTAIN: hash to check the outcome
        j.resolve({ ok: false, error: { code: clean(b.error && b.error.code, 40) || 'ERR', message: clean(b.error && b.error.message, 400) || 'Error in the bridge tab.', ...(hash ? { hash } : {}) } }); }
      send(res, 200, { ok: true }); return;
    }
    if (url.pathname === '/page/bye') { S.lastSeen = 0; if (S.held) { const h = S.held; S.held = null; clearTimeout(h.timer); send(h.res, 200, { jobs: [], bye: true }); } S.state = null; failJobs('BRIDGE_OFFLINE', 'The owner disconnected the bridge.'); send(res, 200, { ok: true }); return; }
    fail(res, 'NOT_FOUND', 'No such endpoint.');
  }

  let realPort = port0;
  const server = http.createServer(async (req, res) => {
    try {
      // DNS rebinding: the Host header must name this bridge exactly. Other sites in the browser: Origin must be ours (and /v1 takes no Origin at all).
      if (!hosts(realPort).has(String(req.headers.host || '').toLowerCase())) { fail(res, 'FORBIDDEN', 'Host not allowed.'); req.resume(); return; }
      const origin = req.headers.origin, sfs = String(req.headers['sec-fetch-site'] || '');
      const url = new URL(req.url, 'http://' + req.headers.host);
      if (req.method === 'OPTIONS') { fail(res, 'FORBIDDEN', 'No CORS.'); return; }        // no preflight is ever allowed
      if (url.pathname.startsWith('/v1/')) {
        if (origin !== undefined || (sfs && sfs !== 'none')) { fail(res, 'FORBIDDEN', 'Browser requests to /v1 are not allowed. Call the bridge from your agent process.'); req.resume(); return; }
        await api(req, res, url); return;
      }
      if (origin !== undefined && !origins(realPort).has(origin)) { fail(res, 'FORBIDDEN', 'Origin not allowed.'); req.resume(); return; }
      if (sfs === 'cross-site' || sfs === 'same-site') { fail(res, 'FORBIDDEN', 'Cross-site request.'); req.resume(); return; }
      if (url.pathname.startsWith('/page/')) { if (req.method !== 'POST') { fail(res, 'METHOD', 'POST only.'); return; } await page(req, res, url); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { fail(res, 'METHOD', 'GET only.'); return; }
      const sec = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
        'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
      if (url.pathname === '/sdk/tide-agent.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', ...sec }); res.end(sdk); return; }
      const f = files[url.pathname]; if (!f) { fail(res, 'NOT_FOUND', 'Not found.'); return; }
      res.writeHead(200, { 'content-type': f[1], ...sec }); res.end(fs.readFileSync(path.join(PUB, f[0])));
    } catch (e) { fail(res, 'ERR', 'Bridge error.'); }
  });
  server.requestTimeout = 0; server.headersTimeout = 30000; server.keepAliveTimeout = 5000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port0, HOST, () => { server.off('error', reject); resolve(); }); });
  realPort = server.address().port;
  let tokenFile = null;
  if (opt.writeToken !== false) tokenFile = writeToken(opt.tokenDir, token);
  const url = 'http://localhost:' + realPort;
  return {
    server, port: realPort, host: HOST, token, pageKey, url, pageUrl: url + '/#k=' + pageKey, tokenFile, journal: S.journal, isOnline: online, state: () => S.state,
    close() { clearInterval(sweep); failJobs('BRIDGE_OFFLINE', 'The bridge stopped.'); if (S.held) { send(S.held.res, 200, { jobs: [], bye: true }); S.held = null; } return new Promise(r => { server.close(() => r()); server.closeAllConnections && server.closeAllConnections(); }); }
  };
}

// ---------- CLI ----------
function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === '--port' || a === '-p') o.port = Number(v());
    else if (a === '--name') o.name = v();
    else if (a === '--token-dir') o.tokenDir = v();
    else if (a === '--quiet') o.quiet = true;
    else if (a === '--host') { console.error('tide-bridge listens on 127.0.0.1 only; --host is not supported.'); process.exit(2); }
    else if (a === '--help' || a === '-h') { console.log('tide-bridge [--port 7417] [--name "Agent name"] [--token-dir DIR]\nListens on 127.0.0.1 only. Prints a token for agents and a link for the bridge tab.'); process.exit(0); }
  }
  if (process.env.TIDE_BRIDGE_PORT && o.port == null) o.port = Number(process.env.TIDE_BRIDGE_PORT);
  return o;
}
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) || /tide-bridge(\.cmd)?$/.test(process.argv[1] || '');
if (isMain) {
  const o = args(process.argv.slice(2));
  startBridge(o).then(b => {
    console.log('\n  Tide bridge ' + VERSION + ' on http://' + HOST + ':' + b.port + ' (127.0.0.1 only)\n');
    console.log('  1. Open in Chrome:   ' + b.pageUrl);
    console.log('  2. Tide Wallet → Menu → Connected sites → Connect this site   (site: ' + b.url + ')');
    console.log('  3. On the page press "Connect agent" and approve it in the wallet.\n');
    console.log('  Agent token (Bearer): ' + b.token);
    console.log('  Saved to:             ' + b.tokenFile + '\n');
    console.log('  The bridge holds no keys and cannot bypass the rails. Ctrl+C to stop.\n');
    const stop = () => { b.close().then(() => process.exit(0)); };
    process.on('SIGINT', stop); process.on('SIGTERM', stop);
  }).catch(e => { console.error(e && e.code === 'EADDRINUSE' ? 'Port ' + (o.port || DEFAULT_PORT) + ' is busy. Use --port.' : String(e && e.stack || e)); process.exit(1); });
}
