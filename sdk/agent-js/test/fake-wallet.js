// A fake window.tide for tests: the same envelope as the extension ({ok, verdict, code, ...}), simplified rails, no money.
// Used by the SDK unit tests and by the bridge tests (a Node "page" that drives the real bridge).
export const PEER = '0x' + 'ab'.repeat(20), PEER2 = '0x' + 'cd'.repeat(20);

export function fakeWallet(o = {}) {
  const st = {
    connected: !!o.connected, pending: false, locked: false, allowed: o.allowed !== false, noCheck: !!o.noCheck,
    agent: { name: 'Test bot', dailyLine: 50, spentToday: 0, approveAbove: 20, chains: ['base-sepolia'], requireSource: true, paused: false, asset: 'USDC',
      allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }], canSwap: false, swapTokens: { 'base-sepolia': ['USDC', 'ETH'] }, swapSlippageBps: 50,
      perTxLimit: 30, weekLine: null, spentWeek: 0, monthLine: null, spentMonth: 0, hours: null, accessUntil: null, timelockSec: o.timelockSec || 1, ...(o.agent || {}) },
    approvals: new Map(), plans: new Map(), orders: new Map(), sent: [], calls: [], busy: 0, rpc: 0, unavailable: 0, uncertain: 0, pendingUnknown: 0, rateMax: o.rateMax || 30, hits: [], funds: o.funds == null ? 1e9 : o.funds, n: 0, delayMs: o.delayMs || 0
  };
  const ok = x => ({ ok: true, ...x }), bad = (code, message, x) => ({ ok: false, code, message: message || code, ...(x || {}) });
  const view = () => { const a = st.agent; return { ...a, remaining: Math.max(0, a.dailyLine - a.spentToday), allowlist: a.allowlist.map(x => ({ ...x })) }; };
  const rate = () => { const t = Date.now(); st.hits = st.hits.filter(x => t - x < 60000); if (st.hits.length >= st.rateMax) return false; st.hits.push(t); return true; };
  function rails(p, swap) {
    const a = st.agent;
    if (a.paused) return { rail: 'switch', code: 'PAUSED' };
    if (!a.chains.includes(p.chain)) return { rail: 'chart', code: 'NOT_ALLOWED' };
    if (swap) { if (!a.canSwap) return { rail: 'chart', code: 'NOT_ALLOWED' }; }
    else if (!a.allowlist.some(x => x.chain === p.chain && x.address.toLowerCase() === String(p.to || '').toLowerCase())) return { rail: 'chart', code: 'UNKNOWN_ADDRESS' };
    if (!p.source) return { rail: 'sounding', code: 'NO_SOURCE' };
    const amt = Number(p.amount);
    if (a.perTxLimit != null && amt > a.perTxLimit) return { rail: 'buoy', code: 'PER_TX_LIMIT' };
    if (amt > a.dailyLine - a.spentToday) return { rail: 'buoy', code: 'LINE_REACHED' };
    if (amt > a.approveAbove) return { rail: 'lighthouse', code: 'NEEDS_APPROVAL', wait: true };
    return null;
  }
  function send(p, apId) {
    if (Number(p.amount) > st.funds) return null;
    st.agent.spentToday += Number(p.amount); const rc = { id: 'rc-' + (++st.n), hash: '0x' + String(st.n).padStart(64, '0'), amount: Number(p.amount), chain: p.chain, to: p.to, approvalId: apId || null };
    st.sent.push(rc); return rc;
  }
  async function request({ method, params }) {
    params = params || {}; st.calls.push({ method, params });
    if (st.delayMs) await new Promise(r => setTimeout(r, st.delayMs));
    const limited = ['tide_connect', 'tide_propose', 'tide_swap', 'tide_status', 'tide_check', 'tide_plan', 'tide_plans', 'tide_plan_cancel', 'tide_order', 'tide_orders', 'tide_order_cancel', 'tide_report'].includes(method);
    if (limited && !rate()) return bad('RATE_LIMIT', 'Too many requests. Wait a minute.');
    if (st.unavailable > 0) { st.unavailable--; return bad('UNAVAILABLE', 'Tide Wallet restarted. Try again.'); }
    switch (method) {
      case 'tide_connect':
        if (st.connected) return ok({ status: 'connected', agent: view() });
        if (!st.allowed) return bad('SITE_NOT_ALLOWED', 'The owner has not allowed this site.');
        st.pending = true; st.agent.name = params.name || st.agent.name; st.connectExp = Date.now() + (o.connectMs || 5 * 60000);
        return ok({ status: 'pending', requestId: 'cn-1', expiresAt: st.connectExp });
      case 'tide_info':
        if (st.pending && Date.now() > st.connectExp) st.pending = false;
        return st.connected ? ok({ connected: true, locked: st.locked, agent: view() }) : ok({ connected: false, pending: st.pending, allowed: st.allowed, locked: st.locked });
      case 'tide_x402': {                                                    // x402: allowed unless the agent turned it off; no real signature
        if (st.agent.canX402 === false) return { ok: false, verdict: 'refused', rail: 'chart', code: 'X402_OFF', message: 'API payments are off.' };
        if (!params.url || (!params.header && !params.body)) return bad('BAD_ARG', 'Give the URL and the 402 answer.');
        const payment = { header: 'PAYMENT-SIGNATURE', value: 'cGFpZA==' };
        return ok({ verdict: 'allowed', receipt: { id: 'rc-x' + (++st.n), kind: 'x402', payment }, payment });
      }
      case 'tide_propose': case 'tide_swap': {
        if (!st.connected) return bad('NOT_CONNECTED');
        if (st.locked) return bad('LOCKED', 'Tide Wallet is locked.');
        if (st.busy > 0) { st.busy--; return bad('BUSY', 'The wallet is busy.'); }
        if (st.rpc > 0) { st.rpc--; return bad('RPC', 'The network did not answer.'); }
        if (st.pendingUnknown > 0) { st.pendingUnknown--; return bad('PENDING_UNKNOWN', 'An earlier transaction from this account on this network has an unknown status. Nothing new was signed.', { hash: '0x' + 'ee'.repeat(32) }); }
        if (st.uncertain > 0) { st.uncertain--; st.agent.spentToday += Number(params.amount); return bad('UNCERTAIN', 'The network did not confirm whether it was sent. Check the activity before trying again.', { hash: '0x' + 'ff'.repeat(32), receiptId: 'rc-u' }); }
        if (!(Number(params.amount) > 0)) return bad('BAD_ARG', 'Amount must be above zero.');
        const v = rails(params, method === 'tide_swap');
        if (v && !v.wait) return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: 'Refused: ' + v.code };
        if (v && v.wait) {
          const id = 'ap-' + (++st.n), exp = Date.now() + st.agent.timelockSec * 1000;
          st.approvals.set(id, { id, status: 'pending', expiresAt: exp, params }); return ok({ verdict: 'needs_approval', rail: 'lighthouse', approvalId: id, expiresAt: exp, message: 'waits' });
        }
        const rc = send(params); if (!rc) return { ok: false, verdict: 'refused', rail: 'funds', code: 'FUNDS', message: 'Not enough USDC. Nothing was paid.' };
        return ok({ verdict: 'allowed', receiptId: rc.id, receipt: rc });
      }
      case 'tide_check': {
        if (st.noCheck) return bad('BAD_METHOD', 'Unknown method.');
        if (!st.connected) return bad('NOT_CONNECTED');
        const v = rails(params, params.type === 'swap');
        return v ? ok({ check: true, verdict: v.wait ? 'needs_approval' : 'refused', rail: v.rail, code: v.code, message: v.code }) : ok({ check: true, verdict: 'allowed', message: 'Passes the rails now.' });
      }
      case 'tide_status': {
        if (!st.connected) return bad('NOT_CONNECTED');
        const ap = st.approvals.get(params.approvalId); if (!ap) return bad('BAD_ARG', 'Unknown request.');
        if (ap.status === 'pending' && Date.now() >= ap.expiresAt) ap.status = 'expired';
        const rc = st.sent.find(r => r.approvalId === ap.id);
        return ok({ status: ap.status, expiresAt: ap.expiresAt, receipt: rc || null });
      }
      case 'tide_disconnect': st.connected = false; st.pending = false; return ok({});
      // trading (simplified): plan and order wait for the owner; a rail refusal works like a swap's
      case 'tide_plan': case 'tide_order': {
        if (!st.connected) return bad('NOT_CONNECTED');
        const plan = method === 'tide_plan', P = plan ? (params.params || {}) : params;
        if (plan && !(Number(params.budget) > 0)) return bad('BAD_ARG', 'Budget: the total cap of the plan in USD, above zero.');
        if (!plan && !(Number(params.triggerPrice) > 0)) return bad('BAD_ARG', 'Trigger price above zero.');
        const kindPay = plan && params.type === 'recurring_payment';
        const v = rails({ chain: P.chain, to: P.to, amount: Math.min(Number(P.amount) || 0, st.agent.approveAbove), source: params.source }, !kindPay);
        if (v && !v.wait) return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: 'Refused: ' + v.code };
        const id = (plan ? 'pl-' : 'od-') + (++st.n), exp = Date.now() + (o.tradeTtlMs || 15 * 60000);
        const x = { id, type: params.type, status: (!plan && st.agent.orderAutoUsd != null && Number(params.amount) <= st.agent.orderAutoUsd) ? 'active' : 'pending', expiresAt: exp, params };
        (plan ? st.plans : st.orders).set(id, x);
        if (x.status === 'active') return ok({ verdict: 'allowed', orderId: id, status: 'active', expiresAt: Number(params.expiresAt) || exp });
        return ok({ verdict: 'needs_approval', rail: 'lighthouse', [plan ? 'planId' : 'orderId']: id, expiresAt: exp, message: 'waits for the owner' });
      }
      case 'tide_plans': case 'tide_orders': {
        if (!st.connected) return bad('NOT_CONNECTED');
        const m = method === 'tide_plans' ? st.plans : st.orders, t = Date.now();
        m.forEach(x => { if (x.status === 'pending' && t >= x.expiresAt) x.status = 'expired'; });
        return ok({ [method === 'tide_plans' ? 'plans' : 'orders']: [...m.values()].map(x => ({ id: x.id, type: x.type, status: x.status, expiresAt: x.expiresAt })) });
      }
      case 'tide_plan_cancel': case 'tide_order_cancel': {
        if (!st.connected) return bad('NOT_CONNECTED');
        const m = method === 'tide_plan_cancel' ? st.plans : st.orders, x = m.get(method === 'tide_plan_cancel' ? params.planId : params.orderId);
        if (!x) return bad('BAD_ARG', 'Unknown.'); if (!['pending', 'active', 'paused'].includes(x.status)) return bad('NOT_PENDING', 'Already ' + x.status + '.');
        x.status = 'cancelled'; return ok({ status: 'cancelled' });
      }
      case 'tide_report': {
        if (!st.connected) return bad('NOT_CONNECTED');
        const days = params.days === 30 ? 30 : 7;
        return ok({ days, method: 'FIFO', paidUsd: st.sent.reduce((s, r) => s + r.amount, 0), swapVolumeUsd: 0, realizedUsd: 0, unrealizedUsd: 0, positions: [], best: [], worst: [], trades: 0,
          refusals: { byRail: {}, byCode: {}, total: 0 }, series: Array.from({ length: days }, (_, i) => ({ day: 'd' + i, paid: 0, swaps: 0, realized: 0, cum: 0 })) });
      }
      default: return bad('BAD_METHOD', 'Unknown method.');
    }
  }
  return {
    st, isTide: true, version: 'fake', request,
    approveConnect() { st.pending = false; st.connected = true; },
    rejectConnect() { st.pending = false; },
    approve(id) { const ap = st.approvals.get(id); if (ap && ap.status === 'pending') { ap.status = 'approved'; send(ap.params, id); } },
    cancel(id) { const ap = st.approvals.get(id); if (ap && ap.status === 'pending') ap.status = 'cancelled'; },
    approvePlan(id) { const x = st.plans.get(id); if (x && x.status === 'pending') x.status = 'active'; },
    approveOrder(id) { const x = st.orders.get(id); if (x && x.status === 'pending') x.status = 'active'; },
    rejectPlan(id) { const x = st.plans.get(id); if (x && x.status === 'pending') x.status = 'rejected'; },
    count(m) { return st.calls.filter(c => c.method === m).length; }
  };
}
