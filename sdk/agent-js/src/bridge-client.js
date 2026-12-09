// @tidewallet/agent/bridge — Node client for tide-bridge (server-side agents). Node >= 20, no dependencies.
//   const tide = new TideBridgeClient({ name: 'credits-bot' });   // token: option, TIDE_BRIDGE_TOKEN or ~/.tide-bridge/token
//   const r = await tide.pay({ chain: 'base-sepolia', amount: 2, to, source, what });
// Same answer shapes as the browser SDK. A refusal is a normal answer; errors throw TideError with code and retryable.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TideError, explainRefusal } from './tide-agent.js';

export class TideBridgeClient {
  constructor(opt = {}) {
    this.url = String(opt.url || process.env.TIDE_BRIDGE_URL || 'http://127.0.0.1:7417').replace(/\/+$/, '');
    this._token = opt.token || process.env.TIDE_BRIDGE_TOKEN || null;
    this._tokenFile = opt.tokenFile || process.env.TIDE_BRIDGE_TOKEN_FILE || path.join(os.homedir(), '.tide-bridge', 'token');
    this.name = opt.name || 'agent';
    this.timeoutMs = opt.timeoutMs || 120000;
    this.retries = opt.retries == null ? 2 : opt.retries;
  }
  token() {
    if (this._token) return this._token;
    try { return fs.readFileSync(this._tokenFile, 'utf8').trim(); } catch (e) { throw new TideError('UNAUTHORIZED', 'No bridge token: start tide-bridge (it writes ' + this._tokenFile + ') or set TIDE_BRIDGE_TOKEN.', { retryable: false }); }
  }
  async request(method, p, body, opt = {}) {
    const money = /\/v1\/(pay|swap|x402|plan|order)$/.test(p);   // money and proposals (plan, order): no blind retry
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opt.timeoutMs || this.timeoutMs);
      if (opt.signal) opt.signal.addEventListener('abort', () => ctl.abort(), { once: true });
      let res, j;
      try {
        res = await fetch(this.url + p, { method, signal: ctl.signal, headers: { authorization: 'Bearer ' + this.token(), 'x-agent-name': this.name, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
        j = await res.json().catch(() => null);
      } catch (e) {
        clearTimeout(tm);
        if (e instanceof TideError) throw e;
        const aborted = opt.signal && opt.signal.aborted;
        // a connection error before the bridge answered: for payments the bridge may have dispatched it, so no blind retry
        if (!aborted && !money && attempt < this.retries) { await new Promise(r => setTimeout(r, 500 * 2 ** attempt)); continue; }
        throw new TideError(aborted ? 'ABORTED' : e.name === 'AbortError' ? 'TIMEOUT' : 'BRIDGE_OFFLINE', aborted ? 'Cancelled by the caller.' : 'tide-bridge is not reachable at ' + this.url + '. Is it running? (node sdk/bridge/bridge.mjs)');
      }
      clearTimeout(tm);
      if (res.ok && j) { delete j.ok; return j; }
      const er = (j && j.error) || { code: 'HTTP_' + res.status, message: 'Bridge answered HTTP ' + res.status };
      // UNCERTAIN / PENDING_UNKNOWN are never retried (the first may have gone out; the second signs nothing until the wallet resolves it)
      if (!money && ['BUSY', 'RPC', 'UNAVAILABLE'].includes(er.code) && attempt < this.retries) { await new Promise(r => setTimeout(r, 500 * 2 ** attempt)); continue; }
      throw new TideError(er.code, er.message || explainRefusal(er.code), { retryable: er.retryable, status: res.status, rail: er.rail });
    }
  }
  health() { return this.request('GET', '/v1/health'); }
  connect(p = {}) { return this.request('POST', '/v1/connect', { name: p.name || this.name, reason: p.reason, wait: p.wait !== false }, { timeoutMs: 330000 }); }
  info() { return this.request('GET', '/v1/info'); }
  limits() { return this.request('GET', '/v1/limits'); }
  check(p) { return this.request('POST', '/v1/check', p); }
  async pay(p) { return this._wrap(await this.request('POST', '/v1/pay', p, { timeoutMs: p && p.waitForApproval ? 400000 : undefined })); }
  async swap(p) { return this._wrap(await this.request('POST', '/v1/swap', p, { timeoutMs: p && p.waitForApproval ? 400000 : undefined })); }
  // x402: pay an API that answered 402 ({ url, header?, body? }); sent results carry payment { header, value }
  async x402(p) { return this._wrap(await this.request('POST', '/v1/x402', p, { timeoutMs: p && p.waitForApproval ? 400000 : undefined })); }
  // fetchPaid(url, init?, opt?): fetch; on 402 the wallet pays through its rails (waiting for the owner if needed), then one retry with the header
  async fetchPaid(url, init, opt = {}) {
    const f = opt.fetch || globalThis.fetch.bind(globalThis);
    const first = await f(url, init); if (first.status !== 402) return first;
    const header = first.headers.get('PAYMENT-REQUIRED'); let body; if (!header) { try { body = await first.clone().json(); } catch (e) { body = undefined; } }
    const out = await this.x402({ url: String(url), header: header || undefined, body, what: opt.what, waitForApproval: opt.waitForApproval !== false });
    const pay = out && out.status === 'sent' && (out.payment || (out.receipt && out.receipt.payment));
    if (!pay) { const e = new Error((out && out.message) || 'The wallet did not pay this API.'); e.code = (out && out.code) || 'NOT_PAID'; e.data = out; throw e; }
    const h = new Headers((init && init.headers) || {}); h.set(pay.header, pay.value);
    return f(url, { ...(init || {}), headers: h });
  }
  status(approvalId) { return this.request('GET', '/v1/status/' + encodeURIComponent(approvalId)); }
  wait(approvalId, expiresAt) { return this.request('POST', '/v1/wait/' + encodeURIComponent(approvalId) + (expiresAt ? '?expiresAt=' + Number(expiresAt) : ''), {}, { timeoutMs: 400000 }); }
  // trading: the owner approves a plan or order once in the wallet; each step still goes through the rails
  async plan(p) { const r = await this.request('POST', '/v1/plan', p); if (r && r.status === 'pending') { const self = this; r.wait = o => self._waitTrade('plans', r.planId, r.expiresAt, o); } return r; }
  async plans() { return (await this.request('GET', '/v1/plans')).plans || []; }
  cancelPlan(planId) { return this.request('POST', '/v1/plan/cancel', { planId }); }
  async order(p) { const r = await this.request('POST', '/v1/order', p); if (r && r.status === 'pending') { const self = this; r.wait = o => self._waitTrade('orders', r.orderId, r.expiresAt, o); } return r; }
  async orders() { return (await this.request('GET', '/v1/orders')).orders || []; }
  cancelOrder(orderId) { return this.request('POST', '/v1/order/cancel', { orderId }); }
  report(p = {}) { return this.request('GET', '/v1/report' + (p.days === 30 ? '?days=30' : '')); }
  async _waitTrade(kind, id, expiresAt, o = {}) {
    const exp = expiresAt || Date.now() + 15 * 60000;
    for (;;) {
      const x = (kind === 'plans' ? await this.plans() : await this.orders()).find(y => y.id === id);
      if (!x) return { status: 'unknown', id };
      if (x.status !== 'pending') return { status: x.status, id, [kind === 'plans' ? 'plan' : 'order']: x };
      if (Date.now() > exp + 15000) return { status: 'expired', id };
      await new Promise(r => setTimeout(r, o.pollMs || 5000));
    }
  }
  _wrap(r) { if (r && r.status === 'pending') { const self = this; r.wait = () => self.wait(r.approvalId, r.expiresAt); } return r; }
}
export { TideError, explainRefusal };
export default TideBridgeClient;
