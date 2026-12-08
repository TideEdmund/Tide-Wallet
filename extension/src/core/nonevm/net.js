// HTTP to public nodes of non-EVM networks: primary and fallback URL (chains.js: rpc + rpcFallback), like makeFailover for EVM.
// Switch on connection failure, timeout, HTTP 429 / 401 / 403 / 5xx. Any other 4xx is an answer (e.g. 404 "no such account").
// The primary is retried after RETRY_PRIMARY_MS. No cookies, no Referer; response at most MAX_BODY BYTES: a larger Content-Length is refused at once,
// otherwise the body is streamed with a running byte count and the read is aborted as soon as the limit is exceeded.
// A response after switching to the fallback is marked failedOver: the request may have reached the primary (this matters when sending a transaction).
export const RETRY_PRIMARY_MS = 60000, MAX_BODY = 2e6;
// response body -> string; bytes > max throws. Stream (body.getReader) is the main path; arrayBuffer() is the fallback (mocks, old runtimes), same limit.
export async function readCapped(r, max, ctl) {
  const len = Number(r.headers && typeof r.headers.get === 'function' ? r.headers.get('content-length') : NaN);
  const tooBig = () => { try { if (ctl) ctl.abort(); } catch (e) { /* already */ } return Object.assign(new Error('response too large'), { tooLarge: true }); };
  if (Number.isFinite(len) && len > max) { try { if (r.body && r.body.cancel) await r.body.cancel(); } catch (e) { /* stream already closed */ } throw tooBig(); }
  const dec = new TextDecoder('utf-8', { fatal: false });
  if (r.body && typeof r.body.getReader === 'function') {
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      const u = value instanceof Uint8Array ? value : new Uint8Array(value);
      n += u.byteLength;
      if (n > max) { try { await rd.cancel(); } catch (e) { /* stream already closed */ } throw tooBig(); }
      parts.push(u);
    }
    const all = new Uint8Array(n); let o = 0; for (const u of parts) { all.set(u, o); o += u.byteLength; }
    return dec.decode(all);
  }
  if (typeof r.arrayBuffer === 'function') { const b = await r.arrayBuffer(); if (b.byteLength > max) throw tooBig(); return dec.decode(new Uint8Array(b)); }
  const t = await r.text(); if (new TextEncoder().encode(t).byteLength > max) throw tooBig(); return t;   // last fallback path: still counted in bytes
}
export function makeRest(chain, o = {}) {
  const urls = [chain.rpc, ...(chain.rpcFallback || [])].filter(Boolean), fetchFn = o.fetch || ((...a) => fetch(...a)), clock = o.now || (() => Date.now());
  const timeoutMs = o.timeoutMs || 8000, st = { urls, active: 0, at: 0, switches: 0 };
  async function one(base, path, opt) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), opt.timeoutMs || timeoutMs);
    try {
      const r = await fetchFn(base + path, { method: opt.method || 'GET', headers: opt.headers, body: opt.body, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!r) throw new Error('HTTP no response');
      if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) throw Object.assign(new Error('HTTP ' + r.status), { http: r.status });   // 401/403: the node refuses this client (api.mainnet-beta.solana.com answers 403 to requests with a chrome-extension Origin): try the backup
      const txt = await readCapped(r, opt.maxBody || MAX_BODY, ctl);
      let data = txt; if (!opt.text) { try { data = txt ? JSON.parse(txt) : null; } catch (e) { if (r.ok) throw new Error('not JSON'); data = { raw: txt.slice(0, 300) }; } }
      return { status: r.status, ok: r.ok, data };
    } finally { clearTimeout(t); }
  }
  // -> { status, ok, data }. opt: { method, body, headers, text, timeoutMs, noRetry }
  async function call(path, opt = {}) {
    if (st.active !== 0 && clock() - st.at >= RETRY_PRIMARY_MS) st.active = 0;
    let last = null;
    for (let k = 0; k < urls.length; k++) {
      const i = (st.active + k) % urls.length;
      try {
        const r = await one(urls[i], path, opt);
        if (i !== st.active) { st.active = i; st.at = clock(); st.switches++; }
        if (k > 0) r.failedOver = true;                                    // an earlier URL failed: the request may have reached it
        return r;
      } catch (e) { last = e; if (opt.noRetry) break; }
    }
    throw Object.assign(new Error((chain.name || chain.id) + ': no endpoint answered' + (last && last.message ? ' (' + last.message + ')' : '')), { code: 'RPC', network: true });
  }
  // JSON-RPC 2.0 (Solana) over the same switcher
  let seq = 1;
  async function rpc(method, params) {
    const r = await call('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: seq++, method, params: params || [] }) });
    const j = r.data;
    if (!j || typeof j !== 'object') throw Object.assign(new Error('bad RPC answer'), { code: 'RPC', network: true });
    if (j.error) throw Object.assign(new Error(String(j.error.message || 'RPC error').slice(0, 300)), { rpcCode: j.error.code, data: j.error.data, failedOver: !!r.failedOver });
    return j.result;
  }
  return { state: st, call, rpc };
}
