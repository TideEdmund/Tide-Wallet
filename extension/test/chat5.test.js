// Chat v5: local-first routing (confidence threshold), answer stages, rails from chat (card only), dry run, Stop all,
// refusal breakdown, category words for approvals. No network.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChat } from '../src/chat/service.js';
import { routeLocal, LOCAL_THRESHOLD, LOCAL_CATEGORIES, localReply, checkAny, checkRailChange, railWeakens, parseRailChange, parseSimulation, checkView, checkViews,
  cleanRefusal, refusalReply, refusalSuggestion, cleanSummary, adviseLocal, RAIL_TEMPLATES, viewTag } from '../src/chat/local.js';
import { TEMPLATES } from '../src/core/engine.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const AG = [{ name: 'Courier', paused: false, killed: false, spentToday: 3, spentWeek: 30, spentMonth: 90, dailyLine: 50, weekLine: 200, monthLine: null, perTxLimit: 20, approveAbove: 10, hours: { from: '09:00', to: '18:00' }, template: 'custom', swapTokens: ['ETH'] },
  { name: 'Helper', paused: true, killed: false, spentToday: 0, dailyLine: 20, perTxLimit: 5, approveAbove: 10, weekLine: null, monthLine: null, hours: null, template: 'careful' },
  { name: 'Old', paused: true, killed: true, spentToday: 0, dailyLine: 10, perTxLimit: 5, approveAbove: 5 }];
const ctx = { chain: 'base-sepolia', holdings: [{ symbol: 'ETH', amount: 0.5 }, { symbol: 'USDC', amount: 250 }], mentions: [], agents: AG, contacts: [{ name: 'Bob', chain: 'base-sepolia' }], approvals: [] };
const ndjsonRes = lines => ({ ok: true, headers: { get: () => 'application/x-ndjson' }, body: { getReader() { let i = 0; const enc = new TextEncoder(); return { read: async () => i < lines.length ? { done: false, value: enc.encode(JSON.stringify(lines[i++]) + '\n') } : { done: true }, cancel() {} }; } } });

test('local-first: simple RU + EN requests answer on the device with the right view; threshold is explicit', () => {
  assert.equal(LOCAL_THRESHOLD, 0.8);
  assert.deepEqual(LOCAL_CATEGORIES, ['balances', 'activity', 'agent_status', 'agents_overview', 'approvals', 'help', 'stop_all', 'guide', 'demo']);
  for (const [q, view] of [['What is my balance?', 'show_balances'], ['баланс', 'show_balances'], ['Show my activity', 'show_activity'], ['покажи историю', 'show_activity'], ['отказы Courier за неделю', 'show_activity'],
    ['status of Courier', 'show_agent_status'], ['что сейчас с Courier', 'show_agent_status'], ['Show my agents', 'show_agents_overview'], ['мои агенты', 'show_agents_overview'],
    ["What's pending?", 'show_approvals'], ['что ждёт одобрения', 'show_approvals'], ['Help', 'show_guide'], ['помощь по обменам', 'show_guide'], ['how do the rails work?', 'show_guide'], ['what are the rails?', 'show_guide']]) {
    const r = routeLocal(q, ctx); assert.equal(r.route, 'local', q + ' ' + r.reason); assert.ok(r.confidence >= LOCAL_THRESHOLD, q); assert.ok(r.reply.views.some(v => v.type === view), q + ' ' + JSON.stringify(r.reply.views));
  }
  for (const q of ['stop everything', 'стоп всё', 'останови всех агентов', 'stop all agents']) { const r = routeLocal(q, ctx); assert.equal(r.route, 'local', q); assert.equal(r.category, 'stop_all'); assert.deepEqual(r.reply.proposal, { type: 'stop_all' }); }
});
test('local-first: typos, mixed and complex requests, advice, actions and how-to go to the model', () => {
  for (const q of ['show my activty', 'балнс', 'histroy please']) { const r = routeLocal(q, ctx); assert.equal(r.route, 'model', q); assert.ok(r.confidence < LOCAL_THRESHOLD, q); }
  assert.equal(routeLocal('show my activty', ctx).reason, 'looks like a typo');
  for (const q of ['show my balance and pause Courier', 'покажи мои агенты и баланс', 'show my activity and also my balance', 'why was Courier refused?', 'should I approve it?', 'explain the rails?',
    'swap 0.1 @ETH to @USDC', 'send 5 USDC @Bob', 'pause Courier', 'what if Courier sends 30 USDC to an unknown address?', 'set Courier per-payment limit to 30 USDC', 'почему отказ?', 'что будет если Courier заплатит 30',
    'show activity for the last 3 days', 'show me everything about Courier with all the details and the limits and the approvals please', 'my address is 0x' + '12'.repeat(20)]) {
    const r = routeLocal(q, ctx); assert.equal(r.route, 'model', q + ' -> ' + JSON.stringify(r)); assert.ok(r.confidence < LOCAL_THRESHOLD, q);
  }
});
test('service: local-first answers without the network (local tag); model requests still go to the proxy with stages', async () => {
  let calls = 0; const fetch = async () => { calls++; return ndjsonRes([{ t: 'stage', stage: 'history' }, { t: 'stage', stage: 'writing' }, { t: 'delta', text: 'Here.' }, { t: 'done', text: 'Here.', proposal: null }]); };
  const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch });
  const r = await C.send({ text: 'Show my agents', chain: 'base-sepolia', agents: AG });
  assert.equal(calls, 0, 'no request'); assert.equal(r.local, true); assert.equal(r.offline, false); assert.equal(r.reply.local, true); assert.ok(!r.reply.offline); assert.deepEqual(r.reply.views, [{ type: 'show_agents_overview' }]);
  const stages = [];
  const r2 = await C.send({ text: 'explain why Courier was refused yesterday', chain: 'base-sepolia', agents: AG }, { onDelta: () => {}, onStage: s => stages.push(s) });
  assert.equal(calls, 1); assert.equal(r2.reply.text, 'Here.'); assert.deepEqual(stages, ['thinking', 'history', 'writing'], 'real stages: the wallet starts with thinking, the rest come from the stream');
  const off = createChat({ store: mem(), proxyUrl: '' });
  const r3 = await off.send({ text: 'Show my agents', chain: 'base-sepolia', agents: AG });
  assert.equal(r3.offline, true); assert.equal(r3.reply.offline, true, 'no proxy: offline tag as before');
});
test('rail change card: validation, before -> after from the context, loosening flagged, errors', () => {
  const ok = checkRailChange({ type: 'rail', agent: 'courier', rule: 'perTxLimit', value: 30 }, AG);
  assert.deepEqual(ok, { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 30, from: 20, weakens: true });
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 10 }, AG).weakens, false, 'lower limit tightens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: null }, AG).weakens, true, 'limit off loosens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'hours', value: null }, AG).weakens, true, 'any time loosens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'hours', value: { from: '10:00', to: '12:00' } }, AG).weakens, false);
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'swapTokens', value: ['ETH', 'WETH'] }, AG).weakens, true, 'new coin loosens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Helper', rule: 'paused', value: false }, AG).weakens, true, 'resume loosens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Helper', rule: 'template', value: 'open' }, AG).weakens, true, 'Open loosens');
  assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'template', value: 'careful' }, AG).weakens, false);
  assert.match(checkRailChange({ type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 20 }, AG).error, /already 20 USDC/);
  assert.match(checkRailChange({ type: 'rail', agent: 'Old', rule: 'dailyLine', value: 5 }, AG).error, /shut down/);
  assert.match(checkRailChange({ type: 'rail', agent: 'Ghost', rule: 'dailyLine', value: 5 }, AG).error, /no agent named Ghost/);
  for (const bad of [{ rule: 'perTxLimit', value: -1 }, { rule: 'dailyLine', value: null }, { rule: 'dailyLine', value: 1e9 }, { rule: 'hours', value: { from: '25:00', to: '10:00' } }, { rule: 'hours', value: { from: '10:00', to: '10:00' } },
    { rule: 'swapTokens', value: ['<b>'] }, { rule: 'paused', value: 'yes' }, { rule: 'template', value: 'yolo' }, { rule: 'allowlist', value: ['0x' + '1'.repeat(40)] }])
    assert.equal(checkRailChange({ type: 'rail', agent: 'Courier', ...bad }, AG), null, JSON.stringify(bad));
  assert.equal(checkRailChange({ type: 'rail', agent: '0x' + 'ab'.repeat(20), rule: 'dailyLine', value: 5 }, AG), null, 'no address as a name');
  assert.deepEqual(checkAny({ type: 'rail', agent: 'Courier', rule: 'weekLine', value: null }, { agents: AG }), { type: 'rail', agent: 'Courier', rule: 'weekLine', value: null, from: 200, weakens: true });
  assert.equal(railWeakens('approveAbove', 10, 15), true); assert.equal(railWeakens('dailyLine', 50, 40), false);
  assert.deepEqual(RAIL_TEMPLATES, Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, { dailyLine: t.dailyLine, approveAbove: t.approveAbove, perTxLimit: t.perTxLimit }])), 'same numbers as the engine templates');
});
test('rail change: offline phrases RU + EN -> card (propose only), history tag for the server', () => {
  assert.deepEqual(parseRailChange('set Courier per-payment limit to 30 USDC', ctx).proposal, { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 30, from: 20, weakens: true });
  assert.deepEqual(parseRailChange('поставь Courier лимит на платёж 10 USDC', ctx).proposal.value, 10);
  assert.equal(parseRailChange('сними недельную линию у Courier', ctx).proposal.value, null);
  assert.deepEqual(parseRailChange('set Courier working hours 08:00-20:00', ctx).proposal.value, { from: '08:00', to: '20:00' });
  assert.equal(parseRailChange('Courier hours: any time, set it', ctx).proposal.value, null);
  assert.equal(parseRailChange('switch Helper to the open template', ctx).proposal.value, 'open');
  assert.ok(parseRailChange('set the per-payment limit to 5', ctx).ask, 'no agent -> asks which');
  const r = localReply('raise Courier daily line to 80', ctx); assert.equal(r.proposal.rule, 'dailyLine'); assert.match(r.text, /Apply/); assert.match(r.text, /loosens/);
  assert.match(localReply('снизь Courier дневную линию до 30', ctx).text, /Apply/);
});
test('dry run view: offline phrases RU + EN; strict check of the view', () => {
  const v = parseSimulation('what if Courier sends 30 USDC to an unknown address?', ctx).views[0];
  assert.deepEqual(v, { type: 'show_rail_simulation', agent: 'Courier', kind: 'pay', amount: 30, hasSource: true, chain: 'base-sepolia', recipient: 'unknown' });
  assert.equal(parseSimulation('что будет, если Courier отправит 5 USDC @Bob', ctx).views[0].recipient, 'contact');
  assert.equal(parseSimulation('пройдёт ли платёж Courier 5 USDC на адрес из списка разрешённых', ctx).views[0].recipient, 'allow_list');
  const sw = parseSimulation('what if Courier swaps 10 USDC to ETH', ctx).views[0]; assert.equal(sw.kind, 'swap'); assert.equal(sw.from, 'USDC'); assert.equal(sw.to, 'ETH');
  assert.equal(checkView({ type: 'show_rail_simulation', agent: 'Courier', kind: 'pay', amount: -1 }), null);
  assert.equal(checkView({ type: 'show_rail_simulation', agent: 'Courier', kind: 'pay', amount: 5, recipient: 'contact' }), null, 'contact needs a name');
  assert.equal(checkView({ type: 'show_rail_simulation', agent: 'Courier', kind: 'swap', amount: 5, from: 'ETH', to: 'ETH' }), null);
  assert.equal(viewTag(v), '[shown: dry run for Courier pay 30]');
});
test('stop all from the chat: a red card only; nothing stops until the owner presses and confirms', () => {
  for (const q of ['стоп всё', 'stop everything', 'emergency stop', 'останови всех']) assert.deepEqual(localReply(q, ctx).proposal, { type: 'stop_all' }, q);
  assert.match(localReply('stop everything', ctx).text, /confirm/); assert.match(localReply('стоп всё', ctx).text, /подтвердите/);
  assert.equal(checkAny({ type: 'stop_all' }, { agents: [{ name: 'X', killed: true }] }).error, 'Every agent is already shut down.');
});
test('refusal explained: clean input (no addresses), explanation view and a fitting rail card', async () => {
  assert.equal(cleanRefusal({ code: 'HACK' }), null);
  assert.deepEqual(cleanRefusal({ agent: 'Courier', code: 'PER_TX_LIMIT', amount: 35, asset: 'USDC', actId: 'act-12', to: '0x' + '9'.repeat(40) }), { code: 'PER_TX_LIMIT', agent: 'Courier', amount: 35, asset: 'USDC', actId: 'act-12' });
  assert.equal(cleanRefusal({ code: 'PER_TX_LIMIT', actId: '0x' + '9'.repeat(40) }).actId, undefined);
  const r = refusalReply({ agent: 'Courier', code: 'PER_TX_LIMIT', amount: 35 }, ctx, false);
  assert.deepEqual(r.views, [{ type: 'show_refusal_explain', code: 'PER_TX_LIMIT', agent: 'Courier', amount: 35 }]);
  assert.deepEqual(r.proposal, { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 35, from: 20, weakens: true }); assert.match(r.text, /<buoy>/);
  assert.equal(refusalSuggestion({ agent: 'Courier', code: 'LINE_REACHED', amount: 50 }, AG).value, 53, 'spent today + amount');
  assert.equal(refusalSuggestion({ agent: 'Courier', code: 'OUTSIDE_HOURS' }, AG).value, null);
  assert.equal(refusalSuggestion({ agent: 'Courier', code: 'UNKNOWN_ADDRESS', amount: 5 }, AG), null, 'the chat never adds addresses');
  assert.equal(refusalSuggestion({ agent: 'Courier', code: 'TOKEN_NOT_ALLOWED', token: 'WETH' }, AG).value.join(), 'ETH,WETH');
  assert.equal(refusalSuggestion({ agent: 'Old', code: 'PER_TX_LIMIT', amount: 9 }, AG), null);
  let calls = 0; const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => { calls++; return { ok: false }; } });
  const s = await C.send({ refusal: { agent: 'Courier', code: 'PER_TX_LIMIT', amount: 35, asset: 'USDC', actId: 'act-1' }, chain: 'base-sepolia', agents: AG });
  assert.equal(calls, 0, 'answered on the device'); assert.match(s.user.text, /Why was Courier refused \(PER_TX_LIMIT, 35 USDC\)\?/); assert.equal(s.reply.proposal.rule, 'perTxLimit'); assert.equal(s.reply.views[0].actId, 'act-1');
  await C.send({ text: 'привет, это я', chain: 'base-sepolia' });
  const s2 = await C.send({ refusal: { agent: 'Courier', code: 'OUTSIDE_HOURS' }, chain: 'base-sepolia', agents: AG });
  assert.match(s2.user.text, /^Почему Courier отказали/, 'question in the language of the last user message');
});
test('approvals: kind and first time travel only as words; local advice reacts to them', () => {
  const sum = cleanSummary({ approvals: [{ id: 'ap-1', agent: 'Courier', type: 'pay', amount: 5, asset: 'USDC', recipient: 'on allow-list', kind: 'approve_unlimited', firstTime: true, to: '0x' + '1'.repeat(40) }, { id: 'ap-2', agent: 'Courier', type: 'swap', from: 'USDC', to: 'ETH', amount: 5, kind: 'weird' }] });
  assert.equal(sum.approvals[0].kind, 'approve_unlimited'); assert.equal(sum.approvals[0].firstTime, true); assert.equal(sum.approvals[1].kind, 'swap'); assert.ok(!JSON.stringify(sum).includes('1111111111'));
  assert.equal(adviseLocal({ ...sum.approvals[0], sharePct: 5 }, false).recommendation, 'cancel');
  assert.match(adviseLocal({ ...sum.approvals[0], sharePct: 5 }, false).reasons[0], /UNLIMITED/);
  const ft = adviseLocal({ id: 'ap-3', type: 'pay', recipient: 'on allow-list', sharePct: 5, kind: 'transfer', firstTime: true }, true);
  assert.equal(ft.recommendation, 'review'); assert.ok(ft.reasons.some(x => /впервые/.test(x)));
  assert.equal(adviseLocal({ id: 'ap-4', type: 'pay', recipient: 'on allow-list', sharePct: 5, kind: 'contract_call' }, false).recommendation, 'review');
  assert.equal(adviseLocal({ id: 'ap-5', type: 'pay', recipient: 'on allow-list', sharePct: 5, kind: 'transfer', firstTime: false }, false).recommendation, 'approve');
});
test('new views are checked on the client too; refusal view keeps only known codes and act ids', () => {
  assert.deepEqual(checkViews([{ type: 'show_refusal_explain', code: 'OUTSIDE_HOURS', agent: 'Courier', actId: 'act-9' }, { type: 'show_refusal_explain', code: 'NOPE' }, { type: 'show_refusal_explain', code: 'FUNDS', actId: 'x' }]),
    [{ type: 'show_refusal_explain', code: 'OUTSIDE_HOURS', agent: 'Courier', actId: 'act-9' }]);
});
