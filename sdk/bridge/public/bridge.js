// Bridge tab: long-polls the local tide-bridge server for agent requests and runs them through window.tide with the SDK.
// Everything the wallet answers goes back as is: the wallet decides, this tab only relays. No inline scripts (CSP 'self').
(function () {
  'use strict';
  var SDK = window.TideAgentSDK, TideAgent = SDK.TideAgent;
  var $ = function (s) { return document.querySelector(s); };
  var key = (location.hash.match(/[#&]k=([A-Za-z0-9_-]+)/) || [])[1] || null;
  try { if (key) sessionStorage.setItem('tide-bridge.key', key); else key = sessionStorage.getItem('tide-bridge.key'); } catch (e) { /* storage blocked: key only from the link */ }
  if (location.hash) history.replaceState(null, '', location.pathname);   // the key leaves the address bar
  var T = null, stopped = false, info = null, n = 0;
  $('#origin').textContent = location.origin;

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function step(name, cls, text) { var el = document.querySelector('[data-b=' + name + ']'); el.classList.remove('is-ok', 'is-wait', 'is-bad'); if (cls) el.classList.add(cls); $('[data-t=' + name + ']').textContent = text; }
  async function post(path, body) {
    var r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-key': key || '' }, body: JSON.stringify(body || {}), cache: 'no-store', credentials: 'omit' });
    var j = await r.json().catch(function () { return {}; });
    if (r.status === 401) { var e = new Error('bad key'); e.code = 'UNAUTHORIZED'; throw e; }
    return j;
  }

  async function tide() {
    if (T) return T;
    var p = await SDK.waitForTide({ timeout: 1500 });
    T = new TideAgent(p, { onStatus: null });
    T.on('status', function (e) { if (e.phase === 'pending' || e.phase === 'connected' || e.phase === 'rejected' || e.phase === 'expired') refresh(); });
    return T;
  }
  function state() { return { tide: !!T || !!window.tide, connected: !!(info && info.connected), pending: !!(info && info.pending), origin: location.origin, agent: info && info.agent ? info.agent.name : '' }; }

  async function refresh() {
    if (stopped) return;
    try { await tide(); } catch (e) {
      step('tide', 'is-wait', 'No window.tide here yet. In Tide Wallet: Menu → Connected sites → Connect this site for ' + location.origin + ' (reload this page if it does not appear).');
      step('agent', null, 'not connected'); $('#connect').disabled = true; return;
    }
    step('tide', 'is-ok', 'window.tide is here: this site (' + location.origin + ') is connected in the wallet.');
    try { info = await T.info(); } catch (e) { step('agent', 'is-bad', (e.code || 'ERR') + ': ' + e.message); return; }
    if (info.locked) step('agent', 'is-wait', 'Tide Wallet is locked. Unlock it; agent requests answer LOCKED until then.');
    else if (info.connected) step('agent', 'is-ok', 'Connected as "' + info.agent.name + '". Requests from your agent go through its rails.');
    else if (info.pending) step('agent', 'is-wait', 'Waiting for the owner to approve the connection in Tide Wallet…');
    else step('agent', null, 'Not connected. Press Connect agent, then approve it in the wallet.');
    $('#connect').disabled = !!(info.connected || info.pending);
    $('#connect').textContent = info.connected ? 'Connected' : info.pending ? 'Waiting…' : 'Connect agent';
    showLimits();
  }
  function showLimits() {
    var box = $('#limits');
    if (!info || !info.connected) { box.hidden = true; return; }
    var L = SDK.toLimits(info.agent), cells = [['today left', L.remaining.today + ' USDC'], ['ask above', L.approveAbove + ' USDC'], ['per payment', L.perTxLimit == null ? 'off' : L.perTxLimit + ' USDC'],
      ['week left', L.remaining.week == null ? 'off' : L.remaining.week + ' USDC'], ['networks', L.chains.join(', ') || '—'], ['swaps', L.canSwap ? 'on' : 'off']];
    box.textContent = ''; var g = document.createElement('div'); g.className = 'lim';
    cells.forEach(function (c) { var d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = c[1]; s.textContent = c[0]; d.append(b, s); g.append(d); });
    box.append(g); box.hidden = false;
  }

  function what(j) {
    var p = j.params || {}, s = j.op;
    if (p.amount != null) s += ' ' + p.amount + ' ' + (j.op === 'swap' ? (p.from || '') + '→' + (p.to || '') : 'USDC');
    if (j.op === 'pay' && p.to) s += ' to ' + String(p.to).slice(0, 6) + '…' + String(p.to).slice(-4);
    if (p.chain) s += ' · ' + p.chain;
    if (p.approvalId) s += ' ' + p.approvalId;
    return s;
  }
  function row(j) {
    var li = document.createElement('li'), t = document.createElement('span'), w = document.createElement('span'), v = document.createElement('span');
    t.className = 't'; w.className = 'w'; v.className = 'v is-wait';
    t.textContent = new Date().toTimeString().slice(0, 8); w.textContent = (j.who || 'agent') + ' · ' + what(j); v.textContent = '…';
    li.append(t, w, v); $('#journal').prepend(li); $('#empty').hidden = true;
    n++; $('#count').textContent = n + (n === 1 ? ' request' : ' requests');
    while ($('#journal').children.length > 200) $('#journal').lastChild.remove();
    return v;
  }
  function verdict(v, res) {
    var r = res.result || {}, txt, cls = '';
    if (!res.ok) { txt = res.error.code; cls = 'is-bad'; }
    else if (r.status === 'refused' || r.verdict === 'refused') { txt = 'refused <' + (r.rail || '?') + '> ' + r.code; cls = 'is-bad'; }
    else if (r.status === 'pending' || r.verdict === 'needs_approval') { txt = 'waits for owner'; cls = 'is-wait'; }
    else txt = r.status || r.verdict || 'ok';
    v.textContent = txt; v.className = 'v ' + cls;
  }

  async function exec(j) {
    var t = await tide(), p = j.params || {};
    switch (j.op) {
      case 'connect':
        await t.requestConnect({ name: p.name || $('#name').value.trim() || undefined, reason: p.reason || 'server agent via tide-bridge', wait: p.wait !== false });
        return t.connection.status === 'connected' ? { status: 'connected', agent: t.agent } : { status: t.connection.status, requestId: t.connection.requestId, expiresAt: t.connection.expiresAt };
      case 'info': return t.info();
      case 'limits': return t.limits();
      case 'check': return t.check(p);
      case 'pay': return t.pay(p);
      case 'swap': return t.swap(p);
      case 'x402': return t.x402(p);
      case 'status': return t.status(p.approvalId);
      case 'wait': return t.waitApproval(p.approvalId, { expiresAt: p.expiresAt });
      case 'plan': { var pl = await t.plan(p); delete pl.wait; return pl; }
      case 'plans': return { plans: await t.plans() };
      case 'plan_cancel': return t.cancelPlan(p.planId);
      case 'order': { var od = await t.order(p); delete od.wait; return od; }
      case 'orders': return { orders: await t.orders() };
      case 'order_cancel': return t.cancelOrder(p.orderId);
      case 'report': return t.report({ days: p.days });
      default: { var e = new Error('Unknown bridge operation.'); e.code = 'BAD_ARG'; throw e; }
    }
  }
  async function run(j) {
    var v = row(j), res;
    try { var out = await exec(j); res = { ok: true, result: JSON.parse(JSON.stringify(out)) }; }
    catch (e) { res = { ok: false, error: { code: e.code || 'ERR', message: String(e.message || e), hash: e.data && e.data.hash ? String(e.data.hash) : undefined } }; }
    verdict(v, res);
    try { await post('/page/result', Object.assign({ id: j.id }, res)); } catch (e) { /* server gone: the agent gets BRIDGE_LOST */ }
    if (j.op === 'connect' || j.op === 'pay' || j.op === 'swap' || j.op === 'x402' || j.op === 'wait' || j.op === 'plan' || j.op === 'order') refresh();
  }

  async function loop() {
    var first = true;
    while (!stopped) {
      try {
        var r = await post('/page/poll', { state: state(), hello: first });
        step('server', 'is-ok', 'Online at ' + location.origin + '. Agents call it with the token printed in the terminal.');
        if (first && r.defaultName && !$('#name').value) $('#name').value = r.defaultName; first = false;
        if (r.bye) { stop('The bridge server stopped.'); return; }
        (r.jobs || []).forEach(run);
      } catch (e) {
        if (e.code === 'UNAUTHORIZED') { $('#keybox').hidden = false; step('server', 'is-bad', 'Wrong or missing bridge key: open the link printed by tide-bridge.'); return; }
        step('server', 'is-bad', 'Bridge server is not answering. Is tide-bridge running?'); await sleep(2000);
      }
    }
  }
  function stop(msg) {
    stopped = true; $('#connect').disabled = true; $('#disconnect').disabled = true; $('#disconnect').textContent = 'Disconnected';
    step('server', 'is-bad', msg + ' Reload this page to start again.'); step('agent', null, 'disconnected');
  }

  $('#connect').addEventListener('click', async function () {
    var b = $('#connect'); b.disabled = true;
    try { var t = await tide(); await t.requestConnect({ name: $('#name').value.trim() || undefined, reason: 'server agent via tide-bridge', wait: false }); }
    catch (e) { step('agent', 'is-bad', (e.code || 'ERR') + ': ' + (e.message || e)); b.disabled = false; return; }
    refresh();
  });
  $('#disconnect').addEventListener('click', async function () {
    if (stopped) return;
    try { if (T) await T.disconnect(); } catch (e) { /* the wallet may already have dropped the site */ }
    try { await post('/page/bye', {}); } catch (e) { /* */ }
    stop('Disconnected by the owner. The agent gets BRIDGE_OFFLINE.');
  });
  window.addEventListener('tide#initialized', function () { refresh(); });

  if (!key) { $('#keybox').hidden = false; step('server', 'is-bad', 'No bridge key: open the link printed by tide-bridge.'); }
  else { loop(); }
  refresh(); setInterval(function () { if (!stopped) refresh(); }, 5000);
})();
