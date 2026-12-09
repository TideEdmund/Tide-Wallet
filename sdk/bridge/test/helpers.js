// Test helpers: raw HTTP (to set any Host/Origin), and a Node "bridge tab" that runs jobs with the real SDK over a fake window.tide.
import http from 'node:http';
import { TideAgent } from '../../agent-js/src/tide-agent.js';

export function req(port, method, path, o = {}) {
  return new Promise((resolve, reject) => {
    const body = o.raw != null ? o.raw : o.body !== undefined ? JSON.stringify(o.body) : null;
    const headers = { host: '127.0.0.1:' + port, ...(body != null ? { 'content-type': 'application/json' } : {}), ...(o.token ? { authorization: 'Bearer ' + o.token } : {}), ...(o.headers || {}) };
    for (const k of Object.keys(headers)) if (headers[k] == null) delete headers[k];
    const r = http.request({ host: o.connectHost || '127.0.0.1', port, method, path, headers, agent: false }, res => {
      let d = ''; res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { /* html */ } resolve({ status: res.statusCode, headers: res.headers, json: j, text: d }); });
    });
    r.on('error', reject); if (o.onReq) o.onReq(r);
    if (body != null) r.write(body);
    r.end();
  });
}

// Same job loop as public/bridge.js, minus the DOM.
export function fakePage(b, wallet, opt = {}) {
  const t = new TideAgent(wallet, { pollMs: 20, retry: { baseMs: 5, maxMs: 20 }, rateLimit: { max: 1000 } });
  let stop = false, live = new Set(), cur = null;
  const post = (path, body) => req(b.port, 'POST', path, { body, headers: { 'x-bridge-key': opt.key || b.pageKey, origin: 'http://localhost:' + b.port }, onReq: path === '/page/poll' ? (r => { cur = r; }) : null });
  async function exec(j) {
    const p = j.params || {};
    switch (j.op) {
      case 'connect': await t.requestConnect({ name: p.name, reason: p.reason, wait: p.wait !== false }); return t.connection.status === 'connected' ? { status: 'connected', agent: t.agent } : { status: t.connection.status, requestId: t.connection.requestId, expiresAt: t.connection.expiresAt };
      case 'info': return t.info();
      case 'limits': return t.limits();
      case 'check': return t.check(p);
      case 'pay': return t.pay(p);
      case 'swap': return t.swap(p);
      case 'x402': return t.x402(p);
      case 'status': return t.status(p.approvalId);
      case 'wait': return t.waitApproval(p.approvalId, { expiresAt: p.expiresAt, pollMs: 20 });
      case 'plan': { const x = await t.plan(p); delete x.wait; return x; }        // the same operations as bridge/public/bridge.js
      case 'plans': return { plans: await t.plans() };
      case 'plan_cancel': return t.cancelPlan(p.planId);
      case 'order': { const x = await t.order(p); delete x.wait; return x; }
      case 'orders': return { orders: await t.orders() };
      case 'order_cancel': return t.cancelOrder(p.orderId);
      case 'report': return t.report({ days: p.days });
      default: throw Object.assign(new Error('bad op'), { code: 'BAD_ARG' });
    }
  }
  async function run(j) {
    if (opt.onJob) opt.onJob(j);
    if (opt.swallow && opt.swallow(j)) return;               // simulate a tab that dies mid-request
    let res; try { res = { ok: true, result: JSON.parse(JSON.stringify(await exec(j))) }; } catch (e) { res = { ok: false, error: { code: e.code || 'ERR', message: e.message, hash: e.data && e.data.hash ? String(e.data.hash) : undefined } }; }
    await post('/page/result', { id: j.id, ...res });
  }
  const loop = (async () => {
    while (!stop) {
      let r; try { r = await post('/page/poll', { state: { tide: true, connected: wallet.st.connected, origin: 'http://localhost:' + b.port } }); } catch (e) { await new Promise(x => setTimeout(x, 50)); continue; }
      if (r.status !== 200 || (r.json && r.json.bye)) break;
      for (const j of r.json.jobs || []) { const p = run(j); live.add(p); p.finally(() => live.delete(p)); }
    }
  })();
  return { t, async close() { stop = true; await post('/page/bye', {}); await loop; }, kill() { stop = true; if (cur) cur.destroy(); } };
}

export async function until(fn, ms = 3000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, 20)); } return false; }
