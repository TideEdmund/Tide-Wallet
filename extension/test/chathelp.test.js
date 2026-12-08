// Chat help v7 without a network: "Watch a test agent" (engine.simulateAgent: the real railCheck on a throwaway agent, nothing written),
// the help guide and local guide answers (EN + RU) with buttons, new views validated, local-only sends never reach the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, SIM_AGENT, SIM_PAYMENTS, RAIL_ORDER } from '../src/core/engine.js';
import { createChat } from '../src/chat/service.js';
import { routeLocal, localReply, checkView, checkViews, guideId, parseDemo, GUIDE_TOPICS, ACTION_IDS, LOCAL_CATEGORIES, categoryOf, viewTag } from '../src/chat/local.js';
import { FAQ } from '../src/chat/faq.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => { for (const k of ks) m.delete(k); } }; }
const noRpc = () => { throw new Error('the simulation must not touch the network'); };
const engine = (o = {}) => { const store = mem(), session = mem(); return { store, session, E: createEngine({ store, session, rpc: noRpc, now: () => 1_764_000_000_000, kdfIterations: 1000, ...o }) }; };
const ctx = { chain: 'base', holdings: [], mentions: [], agents: [], contacts: [] };

test('simulation: the Coffee bot scenario, each step with its verdict, rail and code (the engine\'s own railCheck)', async () => {
  const { E } = engine();
  const r = await E.simulateAgent();
  assert.equal(r.ok, true); assert.equal(r.simulation, true); assert.equal(r.sent, false);
  assert.deepEqual(r.agent, { name: 'Coffee bot', chain: 'base', chainName: 'Base', dailyLine: 20, perTxLimit: 10, approveAbove: 8, allowLabel: 'Café' });
  const got = r.steps.map(s => [s.amount, s.to, s.verdict, s.rail, s.code, s.result || null, s.spentBefore, s.spentAfter]);
  assert.deepEqual(got, [
    [3, 'allowed', 'allowed', null, null, null, 0, 3],                                          // $3 to Café: paid
    [9, 'allowed', 'needs_approval', 'lighthouse', 'NEEDS_APPROVAL', 'approved in simulation', 3, 12],   // $9: waits for you, approved in the simulation
    [5, 'unknown', 'refused', 'chart', 'UNKNOWN_ADDRESS', null, 12, 12],                         // unknown address: allowed list
    [12, 'allowed', 'refused', 'buoy', 'PER_TX_LIMIT', null, 12, 12],                             // $12 > $10 per payment
    [9, 'allowed', 'refused', 'buoy', 'LINE_REACHED', null, 12, 12]                               // 12 + 9 = 21 > $20 daily line
  ]);
  assert.deepEqual(r.steps.map(s => s.states.join(' ')), ['pass pass pass pass pass', 'pass pass pass pass wait', 'pass fail skip skip skip', 'pass pass pass fail skip', 'pass pass pass fail skip']);
  assert.match(r.steps[4].message, /12 \+ 9 = 21 would cross the line at 20/);
  assert.equal(r.payments.length, SIM_PAYMENTS.length); assert.deepEqual(RAIL_ORDER, ['switch', 'chart', 'sounding', 'buoy', 'lighthouse']);
  assert.equal(SIM_AGENT.dailyLine, 20);
  // a $15 payment would stop at the per-payment limit first: <buoy> checks one payment before the day
  const r15 = await E.simulateAgent(null, [{ amount: 3, to: 'allowed' }, { amount: 15, to: 'allowed' }]);
  assert.equal(r15.steps[1].code, 'PER_TX_LIMIT');
});

test('simulation: Cancel on the waiting step and own numbers rerun the rails; bad numbers are refused', async () => {
  const { E } = engine();
  const pays = SIM_PAYMENTS.map((p, i) => (i === 1 ? { ...p, approve: false } : p));
  const c = await E.simulateAgent(null, pays);
  assert.equal(c.steps[1].result, 'cancelled'); assert.equal(c.steps[1].spentAfter, 3, 'a cancelled payment is not spent');
  assert.equal(c.steps[4].verdict, 'needs_approval', 'with $3 spent, the last $9 fits the line and asks you instead');
  const own = await E.simulateAgent({ dailyLine: 50, perTxLimit: 20, approveAbove: 4 });
  assert.deepEqual(own.steps.map(s => s.verdict + ':' + (s.code || '')), ['allowed:', 'needs_approval:NEEDS_APPROVAL', 'refused:UNKNOWN_ADDRESS', 'needs_approval:NEEDS_APPROVAL', 'needs_approval:NEEDS_APPROVAL']);
  const off = await E.simulateAgent({ perTxLimit: null }); assert.equal(off.agent.perTxLimit, null); assert.equal(off.steps[3].code, 'LINE_REACHED', 'no per-payment cap: $12 crosses the line');
  for (const bad of [{ dailyLine: -1 }, { approveAbove: 0 }, { perTxLimit: 'x' }, { dailyLine: 1e9 }]) assert.equal((await E.simulateAgent(bad)).code, 'BAD_ARG', JSON.stringify(bad));
  assert.equal((await E.simulateAgent(null, [{ amount: 0 }])).code, 'BAD_ARG');
});

test('simulation never touches real agents, storage, history, approvals or the network (works locked too)', async () => {
  const { E, store, session } = engine();
  assert.ok((await E.createVault('correct horse 1')).ok);
  const a = await E.createAgent({ name: 'Courier', dailyLine: 50, approveAbove: 10, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: '0x' + '34'.repeat(20), label: 'Depot' }] });
  assert.ok(a.id, JSON.stringify(a));
  const snap = () => JSON.stringify([[...store.m.entries()], [...session.m.entries()]]);
  const before = snap(), agentsBefore = JSON.stringify(await E.listAgents()), actsBefore = JSON.stringify(await E.getActivity());
  const r = await E.simulateAgent({ name: 'Courier', dailyLine: 5 });
  assert.ok(r.ok);
  assert.equal(snap(), before, 'storage and session untouched');
  assert.equal(JSON.stringify(await E.listAgents()), agentsBefore, 'real agents unchanged (even one with the same name)');
  assert.equal(JSON.stringify(await E.getActivity()), actsBefore, 'no history line');
  assert.deepEqual((await E.listApprovals()).filter(x => x.status === 'pending'), [], 'no approval request');
  await E.lock(); assert.equal((await E.simulateAgent()).ok, true, 'no keys needed: nothing is signed');
});

test('help phrases (EN + RU) open the guide on the device; topics follow the words', () => {
  for (const q of ['Help', 'help', '/help', 'what can you do?', 'how does this work?', 'How does it work', 'помощь', 'что ты умеешь', 'как начать?', 'с чего начать', 'how do I start?']) {
    const r = routeLocal(q, ctx); assert.equal(r.route, 'local', q); assert.equal(r.category, 'help', q); assert.deepEqual(r.reply.views, [{ type: 'show_guide', topic: 'start' }], q);
  }
  assert.match(routeLocal('помощь', ctx).reply.text, /гид/); assert.match(routeLocal('Help', ctx).reply.text, /guide/);
  assert.deepEqual(routeLocal('help with swaps', ctx).reply.views, [{ type: 'show_guide', topic: 'swaps' }]);
  assert.deepEqual(routeLocal('помощь по безопасности', ctx).reply.views, [{ type: 'show_guide', topic: 'safety' }]);
});

test('guide questions (EN + RU) get instant local answers with buttons or the guide card', () => {
  const cases = [
    ['How do I start an agent?', 'как правильно запустить агента?', 'start_agent', { type: 'show_guide', topic: 'agents' }],
    ['how do the rails work?', 'что делает каждая рельса?', 'rails', { type: 'show_guide', topic: 'rails' }],
    ['why was my payment refused?', 'почему платёж отклонён?', 'refused', { type: 'show_actions', actions: ['activity'] }],
    ['how do approvals work?', 'как работают одобрения?', 'approvals', { type: 'show_actions', actions: ['inbox', 'agents'] }],
    ['what is Run without me?', 'как работать без меня?', 'run_without_me', { type: 'show_guide', topic: 'trading' }],
    ['what are plans and orders?', 'что такое ордер?', 'plans', { type: 'show_guide', topic: 'trading' }],
    ['what is minimum received?', 'что такое слиппедж?', 'swap', { type: 'show_actions', actions: ['swap'] }],
    ['why no swaps on this network?', 'почему нельзя обменять?', 'no_swaps', { type: 'show_actions', actions: ['swap', 'networks'] }],
    ['what fees do I pay?', 'какие комиссии?', 'fees', { type: 'show_actions', actions: ['swap', 'send'] }],
    ['can I use Solana?', 'поддерживает ли кошелёк bitcoin?', 'nonevm', { type: 'show_actions', actions: ['receive', 'send'] }],
    ['where is the price chart?', 'где график цены?', 'token', { type: 'show_actions', actions: ['home'] }],
    ['how do I refresh my balance?', 'монеты не пришли, как обновить баланс?', 'refresh', { type: 'show_actions', actions: ['home', 'activity'] }],
    ['what is the status bar?', 'где детали транзакции?', 'txbar', { type: 'show_actions', actions: ['activity'] }],
    ['how do I hide my balance?', 'как скрыть баланс?', 'hide', { type: 'show_actions', actions: ['home'] }],
    ['how do I back up my recovery phrase?', 'забыл пароль, что делать?', 'backup', { type: 'show_actions', actions: ['backup', 'settings'] }],
    ['how does auto-lock work?', 'как настроить автоблокировку?', 'autolock', { type: 'show_actions', actions: ['settings'] }],
    ['what does the chat send to the server?', 'что уходит на сервер?', 'chat_privacy', { type: 'show_actions', actions: ['chat_settings'] }]
  ];
  for (const [en, ru, id, view] of cases) {
    for (const q of [en, ru]) {
      assert.equal(guideId(q), id, q);
      const r = routeLocal(q, ctx); assert.equal(r.route, 'local', q + ' ' + r.reason); assert.equal(r.category, 'guide', q); assert.deepEqual(r.reply.views, [view], q);
      const f = FAQ.find(x => x.id === id); assert.equal(r.reply.text, q === ru ? f.ru : f.a, q + ': answers in the language of the question');
      assert.deepEqual(localReply(q, ctx).views, [view], 'offline: same answer ' + q);
    }
  }
  // a number, an address or a card request goes the usual way; codes and named agents still go to the model
  for (const q of ['what fees do I pay to send 5 USDC @Bob', 'why was Courier refused?', 'what does OUTSIDE_HOURS mean?', 'explain the refusals of this week', 'swap 0.1 @ETH to @USDC', 'stop everything']) assert.notEqual(routeLocal(q, { ...ctx, agents: [{ name: 'Courier' }] }).category, 'guide', q);
  assert.equal(categoryOf('how do approvals work?'), 'guide'); assert.equal(categoryOf('watch a test agent'), 'demo');
  assert.ok(LOCAL_CATEGORIES.includes('guide') && LOCAL_CATEGORIES.includes('demo'));
});

test('"watch a test agent" (EN + RU, with or without own numbers) -> the simulation view, on the device', () => {
  for (const q of ['watch a test agent', 'Watch a test agent', 'show me how an agent works', 'how does an agent work?', 'run a sample agent', 'покажи тестового агента', 'как работает агент?', 'симуляция агента']) {
    const r = routeLocal(q, ctx); assert.equal(r.route, 'local', q); assert.equal(r.category, 'demo', q); assert.deepEqual(r.reply.views, [{ type: 'show_agent_demo' }], q);
    assert.match(r.reply.text, /[Nn]othing is sent|[Нн]ичего не отправляется/, q);
  }
  assert.deepEqual(parseDemo('watch a test agent with daily line 50, per payment 20, ask above 5').views, [{ type: 'show_agent_demo', dailyLine: 50, perTxLimit: 20, approveAbove: 5 }]);
  assert.deepEqual(parseDemo('покажи тестового агента: дневная линия 30, на платёж 12, порог 6').views, [{ type: 'show_agent_demo', dailyLine: 30, perTxLimit: 12, approveAbove: 6 }]);
  assert.equal(parseDemo('what if Courier sends 30 USDC to an unknown address?'), null, 'a dry run of a real agent is not the test agent');
});

test('new views are validated again: show_guide, show_agent_demo, show_actions', () => {
  for (const t of GUIDE_TOPICS) assert.deepEqual(checkView({ type: 'show_guide', topic: t }), { type: 'show_guide', topic: t });
  assert.deepEqual(checkView({ type: 'show_guide' }), { type: 'show_guide', topic: 'start' });
  assert.equal(checkView({ type: 'show_guide', topic: 'casino' }), null);
  assert.deepEqual(checkView({ type: 'show_agent_demo', dailyLine: 50, evil: 1 }), { type: 'show_agent_demo', dailyLine: 50 });
  assert.equal(checkView({ type: 'show_agent_demo', dailyLine: -1 }), null); assert.equal(checkView({ type: 'show_agent_demo', approveAbove: 1e9 }), null);
  assert.deepEqual(checkView({ type: 'show_actions', actions: ['swap', 'swap', 'rm -rf', 'receive', 'docs', 'faucet', 'home'] }), { type: 'show_actions', actions: ['swap', 'receive', 'docs', 'faucet'] });
  assert.equal(checkView({ type: 'show_actions', actions: ['javascript:alert(1)'] }), null);
  assert.ok(FAQ.every(f => f.actions.every(a => ACTION_IDS.includes(a))), 'FAQ buttons are known action ids');
  assert.equal(checkViews([{ type: 'show_guide', topic: 'rails' }, { type: 'show_agent_demo' }]).length, 2);
  assert.match(viewTag({ type: 'show_agent_demo' }), /nothing sent/);
});

test('service: Help, the guide and the test agent never reach the server; localOnly is local even for other questions', async () => {
  let calls = 0; const fetch = async () => { calls++; return { ok: true, json: async () => ({ text: 'from the model' }) }; };
  const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch });
  for (const text of ['Help', 'помощь', 'How do I start an agent?', 'watch a test agent']) {
    const r = await C.send({ text, chain: 'base-sepolia' }); assert.equal(r.local, true, text); assert.equal(r.reply.route, 'local', text);
  }
  const lo = await C.send({ text: 'tell me about the wallet design philosophy', chain: 'base-sepolia', localOnly: true });
  assert.equal(lo.local, true); assert.equal(calls, 0, 'not a single request');
  const m = await C.send({ text: 'tell me about the wallet design philosophy', chain: 'base-sepolia' });
  assert.equal(calls, 1, 'without localOnly a model question still goes to the server'); assert.equal(m.reply.text, 'from the model');
  const off = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => { throw new Error('no'); } });
  await off.setOfflineOnly(true);
  const o = await off.send({ text: 'Watch a test agent', chain: 'base' }); assert.deepEqual(o.reply.views, [{ type: 'show_agent_demo' }]); assert.equal(o.reply.offlineOnly, true);
});
