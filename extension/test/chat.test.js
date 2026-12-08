// Wallet chat tests without a network: offline parsing (RU + EN), the card, what goes to the server, history, phrase protection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChat, looksLikePhrase, looksLikeSecret, redact } from '../src/chat/service.js';
import { parseSwap, localReply, checkProposal } from '../src/chat/local.js';
import { FAQ } from '../src/chat/faq.js';
import { TOKENS } from '../src/core/chains.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const HOLD = [{ symbol: 'ETH', amount: 0.5 }, { symbol: 'USDC', amount: 250 }];
const ctx = { chain: 'base-sepolia', holdings: HOLD, mentions: [] };

test('offline parser: EN and RU phrasings give the same card', () => {
  for (const t of ['swap 0.1 @ETH to @USDC', 'свапни @ETH в @USDC 0.1', 'поменяй 0,1 ETH на USDC', 'exchange 0.1 eth for usdc', 'Swap 0.1 @ETH into @USDC on Base Sepolia']) {
    const r = parseSwap(t, ctx); assert.ok(r && r.proposal, t);
    assert.deepEqual({ ...r.proposal }, { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' }, t);
  }
  assert.equal(parseSwap('swap 10 @USDC to @ETH on sepolia', ctx).proposal.chain, 'sepolia');
  assert.equal(parseSwap('buy @USDC with 0.1 @ETH', ctx).proposal.from, 'ETH');
  assert.ok(parseSwap('swap @ETH to @USDC', ctx).ask, 'asks for the amount');
  assert.ok(parseSwap('swap 0.1', ctx).ask, 'asks for the coins');
  assert.equal(parseSwap('what are the rails?', ctx), null);
});

test('card errors: coin not held, not in the registry, more than the balance', () => {
  assert.match(checkProposal({ type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' }, []).error, /You have no ETH on Base Sepolia/);
  assert.match(checkProposal({ type: 'swap', chain: 'base-sepolia', from: 'DOGE', to: 'USDC', amount: '1' }, HOLD).error, /DOGE is not in the Tide Wallet token list/);
  assert.match(checkProposal({ type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '5' }, HOLD).error, /less than 5/);
  assert.equal(checkProposal({ type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' }, HOLD).error, undefined);
  assert.equal(checkProposal({ type: 'swap', chain: 'mainnet', from: 'ETH', to: 'USDC', amount: '1' }, HOLD), null);
  assert.equal(checkProposal({ type: 'swap', chain: 'sepolia', from: 'ETH', to: 'USDC', amount: '-1' }, HOLD), null);
  assert.equal(checkProposal({ type: 'send', chain: 'sepolia', from: 'ETH', to: 'USDC', amount: '1' }, HOLD), null);
});

test('offline answers come from the FAQ (5-40 items from the knowledge file, EN + RU); off-topic gets a polite scope reply', () => {
  assert.ok(FAQ.length >= 5 && FAQ.length <= 40); assert.ok(FAQ.every(f => f.a && f.ru && /[а-яё]/i.test(f.ru)), 'every FAQ item has a Russian answer');
  assert.match(localReply('What are the five rails?', ctx).text, /<switch>/);
  assert.match(localReply('как подключить агента?', ctx).text, /Connect this site/);
  assert.match(localReply('Tell me a joke about cats', ctx).text, /Tide Wallet only/);
  assert.match(localReply('расскажи анекдот', ctx).text, /только с Tide Wallet/);
});

test('send without a proxy: offline reply with the card, history kept (last 200), clear and dismiss', async () => {
  const store = mem(), C = createChat({ store, proxyUrl: '' });
  const r = await C.send({ text: 'swap 0.1 @ETH to @USDC', chain: 'base-sepolia', holdings: HOLD, mentions: [{ symbol: 'ETH', chain: 'base-sepolia' }] });
  assert.ok(r.ok); assert.equal(r.offline, true); assert.equal(r.reply.proposal.from, 'ETH'); assert.deepEqual(r.user.mentions, [{ symbol: 'ETH', chain: 'base-sepolia' }]);
  assert.ok((await C.dismiss(r.reply.id)).ok); assert.equal((await C.history()).messages[1].dismissed, true);
  for (let i = 0; i < 100; i++) await C.send({ text: 'rails ' + i, chain: 'base-sepolia', holdings: HOLD });
  const h = await C.history(); assert.equal(h.messages.length, 200); assert.equal(h.online, false);
  assert.equal((await C.send({ text: '   ' })).code, 'BAD_ARG');
  await C.clear(); assert.equal((await C.history()).messages.length, 0);
});

test('what goes to the server: text, mentions with token address, rounded holdings, chain. No wallet address, no phrase', async () => {
  const store = mem(); let sent = null;
  const fetch = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ text: 'Here you go.', proposal: { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' } }) }; };
  const C = createChat({ store, proxyUrl: 'http://localhost:8787', fetch });
  const ADDR = '0x' + 'ab'.repeat(20);
  const r = await C.send({ text: 'swap 0.1 @ETH to @USDC from ' + ADDR, chain: 'base-sepolia', holdings: [{ symbol: 'ETH', amount: 0.123456789 }, { symbol: 'FAKE', amount: 3 }], mentions: [{ symbol: 'USDC', chain: 'base-sepolia', address: '0xdead' }], address: ADDR, mnemonic: 'x' });
  assert.equal(sent.url, 'http://localhost:8787/chat');
  assert.deepEqual(Object.keys(sent.body).sort(), ['context', 'messages']);
  assert.deepEqual(Object.keys(sent.body.context).sort(), ['chain', 'holdings', 'mentions']);
  assert.deepEqual(sent.body.context.holdings, [{ symbol: 'ETH', amount: 0.1235 }]);
  assert.deepEqual(sent.body.context.mentions, [{ symbol: 'USDC', chain: 'base-sepolia', address: TOKENS['base-sepolia'][1].address }]);
  assert.ok(!JSON.stringify(sent.body).includes(ADDR), 'no wallet address');
  assert.equal(r.offline, false); assert.equal(r.reply.proposal.amount, '0.1');
  const r2 = await C.send({ text: 'and back?', chain: 'base-sepolia', holdings: HOLD });
  assert.ok(sent.body.messages.some(m => m.role === 'assistant' && /\[proposed swap: 0\.1 ETH → USDC on base-sepolia\]/.test(m.content)), 'past proposals go as text');
  assert.ok(r2.ok);
});

test('proxy down, slow or broken -> offline answer; bad proposal from the server is dropped', async () => {
  const down = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => { throw new Error('ECONNREFUSED'); } });
  assert.equal((await down.send({ text: 'swap 0.1 @ETH to @USDC', chain: 'base-sepolia', holdings: HOLD })).offline, true);
  const e503 = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }) });
  assert.equal((await e503.send({ text: 'hi', chain: 'base-sepolia' })).offline, true);
  const slow = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', timeoutMs: 50, fetch: (u, i) => new Promise((res, rej) => i.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  assert.equal((await slow.send({ text: 'hi', chain: 'base-sepolia' })).offline, true);
  const bad = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => ({ ok: true, json: async () => ({ text: 'ok', proposal: { type: 'swap', chain: 'evil', from: 'ETH', to: 'USDC', amount: '1' } }) }) });
  const b = await bad.send({ text: 'hi', chain: 'base-sepolia' }); assert.equal(b.offline, false); assert.equal(b.reply.proposal, undefined);
});

test('audit 07: proxy unreachable -> one request per message (stream, no second plain try), offline answer; the next message tries again', async () => {
  let t = 1_764_000_000_000, calls = 0;
  const C = createChat({ store: mem(), proxyUrl: 'https://offline.invalid', now: () => t, fetch: async () => { calls++; throw new TypeError('Failed to fetch'); } });
  const r1 = await C.send({ text: 'Why would an agent payment be refused at the buoy rail?', chain: 'base-sepolia' }, { onDelta: () => {} });
  assert.equal(r1.offline, true); assert.ok(r1.reply.text.length > 0); assert.equal(calls, 1, 'one request, not stream + plain');
  const r2 = await C.send({ text: 'Explain what happens if the time-lock runs out?', chain: 'base-sepolia' }, { onDelta: () => {} });
  assert.equal(r2.offline, true); assert.equal(calls, 2, 'one request for the second message too'); void t;
  // there was an answer, but unusable (HTTP 502): one normal retry, two requests in total
  let n = 0; const B = createChat({ store: mem(), proxyUrl: 'https://x.test', fetch: async () => { n++; return { ok: false, status: 502, json: async () => ({}) }; } });
  await B.send({ text: 'Explain the rails?', chain: 'base-sepolia' }, { onDelta: () => {} }); assert.equal(n, 2);
});

test('a recovery phrase is never sent or saved; keys and addresses are redacted', async () => {
  let calls = 0; const store = mem();
  const C = createChat({ store, proxyUrl: 'http://localhost:8787', fetch: async () => { calls++; return { ok: true, json: async () => ({ text: 'x' }) }; } });
  const phrase = 'test test test test test test test test test test test junk';
  assert.ok(looksLikePhrase(phrase)); assert.ok(!looksLikePhrase('swap 0.1 eth to usdc please'));
  const r = await C.send({ text: 'my words: ' + phrase, chain: 'base-sepolia' });
  assert.equal(calls, 0); assert.match(r.reply.text, /recovery phrase/);
  assert.ok(!JSON.stringify([...store.m.values()]).includes('junk'));
  assert.equal(redact('key 0x' + 'a'.repeat(64) + ' to 0x' + 'b'.repeat(40)), 'key [hidden key or hash] to [address]');
});

// ---------- v3: balance, agent spend, pause/resume, send to a contact, stream ----------
import { parseAgent, parseSend, checkAgentAction, checkSend, checkAny, balanceReply, agentSpendReply } from '../src/chat/local.js';
const AG = [{ name: 'Shopping bot', paused: false, killed: false, spentToday: 3.5, spentWeek: 12, spentMonth: 40, dailyLine: 10, weekLine: 50, monthLine: null }, { name: 'Night', paused: true, spentToday: 0, spentWeek: 1, spentMonth: 2, dailyLine: 20 }];
const CT = [{ name: 'Bob', chain: 'base-sepolia' }, { name: 'Alice', chain: 'sepolia' }];
const ctx3 = { ...ctx, agents: AG, contacts: CT };

test('offline: balance and agent spending answered from the context (RU + EN), no card', () => {
  for (const t of ["what's my balance", 'покажи баланс']) { const r = localReply(t, ctx3); assert.equal(r.proposal, null); assert.match(r.text, /0\.5 ETH, 250 USDC/, t); }
  assert.match(localReply('баланс', { ...ctx3, holdings: [] }).text, /Get test ETH/);
  assert.match(localReply('how much did Shopping bot spend today?', ctx3).text, /Shopping bot: 3\.5 of 10 USDC \(on\)/);
  assert.match(localReply('сколько потратил агент Shopping bot за неделю', ctx3).text, /за эту неделю.*Shopping bot: 12 из 50 USDC \(работает\)/);
  assert.match(localReply('how much did my agents spend this month?', ctx3).text, /Shopping bot: 40 USDC.*Night: 2 USDC \(paused\)/);
  assert.equal(balanceReply('what are the rails', ctx3), null); assert.equal(agentSpendReply('what are the rails', ctx3), null);
});
test('offline: pause / resume an agent -> agent card (RU + EN); stop all -> red stop-all card (v5)', () => {
  for (const [t, action, agent] of [['pause Shopping bot', 'pause', 'Shopping bot'], ['поставь shopping bot на паузу', 'pause', 'Shopping bot'], ['resume Night', 'resume', 'Night'], ['включи агента Night', 'resume', 'Night'], ['сними Night с паузы', 'resume', 'Night']]) {
    const r = localReply(t, ctx3); assert.deepEqual(r.proposal, { type: 'agent', agent, action }, t); assert.match(r.text, /(button|кнопку)/, t);
  }
  assert.match(localReply('pause Night', ctx3).proposal.error, /already paused/);
  assert.match(localReply('останови всех агентов', ctx3).text, /Stop all agents/); assert.deepEqual(localReply('stop all agents', ctx3).proposal, { type: 'stop_all' }); assert.deepEqual(localReply('стоп всё', ctx3).proposal, { type: 'stop_all' });
  assert.ok(parseAgent('pause the agent', { agents: AG }).ask, 'two agents, no name -> asks which');
  assert.equal(parseAgent('how do I start?', { agents: AG }), null);
  assert.equal(checkAgentAction({ type: 'agent', agent: 'Ghost', action: 'pause' }, AG).error, 'There is no agent named Ghost in this wallet.');
  assert.equal(checkAgentAction({ type: 'agent', agent: 'Bot', action: 'kill' }, AG), null);
});
test('offline: send to a contact by name -> send card with the name only (RU + EN); raw address -> Send screen hint', () => {
  for (const t of ['send 5 USDC @Bob', 'отправь 5 @USDC @Bob', 'переведи Bob 5 usdc', 'transfer 5 USDC to bob']) {
    const r = localReply(t, ctx3); assert.deepEqual(r.proposal, { type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '5', to: 'Bob' }, t);
  }
  const a = localReply('send 1 USDC @Alice', ctx3).proposal; assert.equal(a.chain, 'sepolia', 'contact saved only on Sepolia -> its network'); assert.equal(a.error, undefined);
  assert.match(localReply('send 1000 USDC @Bob', ctx3).proposal.error, /less than 1000/);
  assert.match(checkSend({ type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '1', to: 'Alice' }, ctx3).error, /saved for Sepolia, not for Base Sepolia/);
  assert.match(checkSend({ type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '1', to: 'Zed' }, ctx3).error, /no contact named Zed/);
  assert.match(localReply('send 5 USDC to [address]', ctx3).text, /Send screen/);
  assert.ok(parseSend('send 5 USDC', ctx3).ask); assert.equal(parseSend('how do agents pay?', ctx3), null);
  assert.equal(checkAny({ type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '1', to: '0x1234567890abcdef' }, ctx3), null, 'address-like contact name refused');
});
test('what goes to the server (v3): agents summary without allowlist/origins/addresses, contact names without addresses', async () => {
  let sent = null; const fetch = async (u, i) => { sent = JSON.parse(i.body); return { ok: true, json: async () => ({ text: 'ok', proposal: { type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '5', to: 'bob' } }) }; };
  const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch });
  const r = await C.send({ text: 'send 5 USDC @Bob', chain: 'base-sepolia', holdings: HOLD,
    agents: [{ ...AG[0], id: 'ag-1', allowlist: [{ address: '0x' + '11'.repeat(20) }], origins: ['https://bot.example'], walletId: 'w1' }],
    contacts: [{ id: 'ct-1', name: 'Bob', chain: 'base-sepolia', address: '0x' + '22'.repeat(20) }] });
  const s = JSON.stringify(sent);
  assert.deepEqual(Object.keys(sent.context.agents[0]).sort(), ['approveAbove', 'dailyLine', 'killed', 'monthLine', 'name', 'paused', 'perTxLimit', 'spentMonth', 'spentToday', 'spentWeek', 'weekLine']);
  assert.deepEqual(sent.context.contacts, [{ name: 'Bob', chain: 'base-sepolia' }]);
  assert.ok(!/0x1111|0x2222|bot\.example|ag-1|ct-1|w1/.test(s), s);
  assert.deepEqual(r.reply.proposal, { type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '5', to: 'Bob' }, 'server card checked against own contacts');
  await C.send({ text: 'ok?', chain: 'base-sepolia' });
  assert.ok(sent.messages.some(m => /\[proposed send: 5 USDC to Bob on base-sepolia\]/.test(m.content)));
});
const ndjsonRes = (lines, split = 7) => { const txt = lines.map(l => JSON.stringify(l) + '\n').join(''), enc = new TextEncoder(); const parts = []; for (let i = 0; i < txt.length; i += split) parts.push(enc.encode(txt.slice(i, i + split)));
  return { ok: true, headers: { get: k => (k === 'content-type' ? 'application/x-ndjson; charset=utf-8' : null) }, body: { getReader: () => { let k = 0; return { read: async () => (k < parts.length ? { done: false, value: parts[k++] } : { done: true }), cancel: () => {} }; } } }; };
test('stream: deltas reach onDelta in order, final text and card from done; JSON answer still works', async () => {
  const bodies = [], deltas = [];
  const fetch = async (u, i) => { bodies.push(JSON.parse(i.body)); return ndjsonRes([{ t: 'delta', text: 'Here ' }, { t: 'delta', text: 'is a card.' }, { t: 'done', text: 'Here is a card.', proposal: { type: 'agent', agent: 'night', action: 'resume' } }]); };
  const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch });
  const r = await C.send({ text: 'resume Night', chain: 'base-sepolia', agents: AG }, { onDelta: t => deltas.push(t) });
  assert.equal(bodies.length, 1); assert.equal(bodies[0].stream, true);
  assert.deepEqual(deltas, ['Here', 'Here is a card.']); assert.equal(r.reply.text, 'Here is a card.'); assert.equal(r.offline, false);
  assert.deepEqual(r.reply.proposal, { type: 'agent', agent: 'Night', action: 'resume' });
  const J = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ text: 'Plain.' }) }) });
  assert.equal((await J.send({ text: 'hi', chain: 'base-sepolia' }, { onDelta: () => {} })).reply.text, 'Plain.');
});
test('stream fails -> one normal request; stream times out -> offline (no second wait); no onDelta -> no stream flag', async () => {
  const calls = [];
  const F = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async (u, i) => { const b = JSON.parse(i.body); calls.push(!!b.stream); return b.stream ? ndjsonRes([{ t: 'delta', text: 'Hal' }, { t: 'error', error: 'upstream_error' }]) : { ok: true, json: async () => ({ text: 'Fallback answer.' }) }; } });
  const r = await F.send({ text: 'hi', chain: 'base-sepolia' }, { onDelta: () => {} });
  assert.deepEqual(calls, [true, false]); assert.equal(r.reply.text, 'Fallback answer.'); assert.equal(r.offline, false);
  const cut = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async (u, i) => JSON.parse(i.body).stream ? ndjsonRes([{ t: 'delta', text: 'no done line' }]) : { ok: true, json: async () => ({ text: 'B' }) } });
  assert.equal((await cut.send({ text: 'hi', chain: 'base-sepolia' }, { onDelta: () => {} })).reply.text, 'B', 'stream without done -> fallback');
  let n = 0; const slow = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', timeoutMs: 50, fetch: (u, i) => { n++; return new Promise((res, rej) => i.signal.addEventListener('abort', () => rej(new Error('aborted')))); } });
  const s = await slow.send({ text: 'hi', chain: 'base-sepolia' }, { onDelta: () => {} }); assert.equal(s.offline, true); assert.equal(n, 1);
  let flag = null; const P = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async (u, i) => { flag = JSON.parse(i.body).stream; return { ok: true, json: async () => ({ text: 'x' }) }; } });
  await P.send({ text: 'hi', chain: 'base-sepolia' }); assert.equal(flag, undefined);
});

// ---------- v4: views (tables, cards): offline parsing RU + EN, view validation, rule-based advice, what goes to the server ----------
import { parseViews, checkView, checkViews, adviseLocal, cleanSummary } from '../src/chat/local.js';
const AP = [{ id: 'ap-1', agent: 'Shopping bot', type: 'pay', amount: 45, asset: 'USDC', usd: 45, sharePct: 38, lineSpentPct: 13, avgUsd: 9, recipient: 'on allow-list', expiresInSec: 240 },
  { id: 'ap-2', agent: 'Night', type: 'pay', amount: 9, asset: 'USDC', usd: 9, sharePct: 36, lineSpentPct: 48, recipient: 'contact Bob', expiresInSec: 200 }];
const ctx4 = { ...ctx3, approvals: AP };
const V = (t, c = ctx4) => (localReply(t, c).views || []);
test('offline views: RU + EN phrases -> the same views', () => {
  const cases = [
    [['show activity of Shopping bot for the week', 'покажи активность агента Shopping bot за неделю', 'история Shopping bot за неделю'], { type: 'show_activity', scope: 'agent', agent: 'Shopping bot', kind: 'all', period: 'week', limit: 20 }],
    [['show refusals today', 'покажи отказы за сегодня'], { type: 'show_activity', scope: 'all', kind: 'refusals', period: 'today', limit: 20 }],
    [['Show my activity', 'моя активность'], { type: 'show_activity', scope: 'all', kind: 'all', period: 'all', limit: 20 }],
    [['what is Shopping bot doing?', 'что сейчас с агентом Shopping bot', 'на каком этапе Shopping bot?', 'status of Shopping bot'], { type: 'show_agent_status', agent: 'Shopping bot' }],
    [['Show my agents', 'мои агенты', 'список агентов'], { type: 'show_agents_overview' }],
    [['report for Night', 'отчёт по Night', 'Night chart'], { type: 'show_agent_report', agent: 'Night', period: 'week' }],
    [['Night report for the month', 'отчет по Night за месяц'], { type: 'show_agent_report', agent: 'Night', period: 'month' }],
    [["What's pending?", 'что ждёт одобрения', 'ожидающие запросы'], { type: 'show_approvals' }],
    [['Help', 'помощь', 'what can you do?', 'что ты умеешь'], { type: 'show_guide', topic: 'start' }],
    [['how do I connect a site?', 'как подключить сайт агента?'], { type: 'show_guide', topic: 'agents' }],
    [['how do the rails work?', 'как работают рельсы?'], { type: 'show_guide', topic: 'rails' }],
    [['how do I back up my recovery phrase?', 'как сохранить фразу восстановления?'], { type: 'show_actions', actions: ['backup', 'settings'] }],
    [['how do I add an account?'], { type: 'show_help', topic: 'accounts' }]
  ];
  for (const [phrases, view] of cases) for (const t of phrases) assert.deepEqual(V(t), [view], t);
  for (const t of ["what's my balance", 'покажи баланс']) { const r = localReply(t, ctx4); assert.match(r.text, /0\.5 ETH/); assert.deepEqual(r.views, [{ type: 'show_balances', chain: 'base-sepolia' }], t); }
  assert.deepEqual(V('should I approve it?').map(v => v.type), ['advise_approval', 'advise_approval']);
  assert.deepEqual(V('апрувать или нет?').map(v => v.approvalId), ['ap-1', 'ap-2']);
  assert.deepEqual(V('should I approve Night?').map(v => v.approvalId), ['ap-2'], 'one agent named');
  assert.match(localReply('should I approve?', { ...ctx3, approvals: [] }).text, /Nothing waits/);
  // old answers still in place: FAQ, spend, cards
  assert.match(localReply('What are the five rails?', ctx4).text, /<switch>/); assert.deepEqual(localReply('What are the five rails?', ctx4).views, [{ type: 'show_guide', topic: 'rails' }]);
  assert.match(localReply('how much did Shopping bot spend today?', ctx4).text, /3\.5 of 10/);
  assert.equal(localReply('pause Night', ctx4).proposal.type, 'agent');
  assert.equal(parseViews('swap 0.1 @ETH to @USDC', ctx4), null);
});
test('offline advice: only the wallet rules (unknown recipient or > 50 % -> review; crosses the line -> cancel; known and small -> approve)', () => {
  assert.equal(adviseLocal(AP[1], false).recommendation, 'approve');
  assert.equal(adviseLocal({ ...AP[1], recipient: 'unknown address' }, false).recommendation, 'review');
  assert.equal(adviseLocal({ ...AP[1], sharePct: 60 }, false).recommendation, 'review');
  assert.equal(adviseLocal({ ...AP[1], crossesLine: true }, false).recommendation, 'cancel');
  assert.equal(adviseLocal(AP[0], false).recommendation, 'review', '45 USD vs usual 9 USD');
  const a = adviseLocal({ ...AP[1], recipient: 'unknown address' }, true);
  assert.ok(a.reasons.length >= 2 && a.reasons.length <= 4); assert.match(a.reasons.join(' '), /неизвестный адрес/);
  assert.ok(!/price|buy|sell|invest|цена|купи/i.test(JSON.stringify([adviseLocal(AP[0], false), adviseLocal(AP[1], true)])), 'no price / investing talk');
});
test('views are validated again on the client: unknown types ignored, bad args dropped, reasons cleaned', () => {
  assert.equal(checkView({ type: 'show_secrets' }), null);
  assert.equal(checkView({ type: 'show_activity', scope: 'agent' }), null);
  assert.equal(checkView({ type: 'show_activity', scope: 'all', limit: 999 }), null);
  assert.equal(checkView({ type: 'show_help', topic: 'casino' }), null);
  assert.equal(checkView({ type: 'show_balances', chain: 'mainnet' }), null);
  assert.equal(checkView({ type: 'show_agent_status', agent: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' }), null);
  assert.equal(checkView({ type: 'advise_approval', approvalId: 'x y', recommendation: 'approve', reasons: ['ok ok'] }), null);
  assert.deepEqual(checkView({ type: 'advise_approval', approvalId: 'ap-1', recommendation: 'review', reasons: ['to 0x' + 'ab'.repeat(20) + ' <b>now</b>', 7] }).reasons, ['to [address] bnow/b']);
  assert.deepEqual(checkView({ type: 'show_agents_overview', evil: 1 }), { type: 'show_agents_overview' });
  assert.equal(checkViews([{ type: 'show_approvals' }, { type: 'show_approvals' }, { type: 'x' }, { type: 'show_help', topic: 'swap' }, { type: 'show_balances' }, { type: 'show_agents_overview' }, { type: 'show_help', topic: 'send' }]).length, 4);
});
test('server views reach the reply (JSON and stream), invalid dropped; context v4 without addresses; history says what was shown', async () => {
  let body = null;
  const fetch = async (u, i) => { body = JSON.parse(i.body); return { ok: true, json: async () => ({ text: 'Here.', proposal: null, views: [{ type: 'show_approvals' }, { type: 'show_hack' }, { type: 'advise_approval', approvalId: 'ap-1', recommendation: 'review', reasons: ['Unknown address'] }] }) }; };
  const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch });
  const ADDR = '0x' + '77'.repeat(20);
  const r = await C.send({ text: 'explain what is pending', chain: 'base-sepolia', agents: AG,
    approvals: [{ ...AP[0], to: ADDR, recipient: ADDR }, { id: 'bad id', agent: 'X' }], activity: [{ type: 'refusal', agent: 'Night', amount: 15, asset: 'USDC', verdict: 'refused', code: 'PER_TX_LIMIT', agoMin: 3, to: ADDR, hash: '0x' + 'cd'.repeat(32) }],
    accounts: [{ name: 'Main', active: true, address: ADDR }] });
  assert.deepEqual(r.reply.views, [{ type: 'show_approvals' }, { type: 'advise_approval', approvalId: 'ap-1', recommendation: 'review', reasons: ['Unknown address'] }]);
  const s = JSON.stringify(body);
  assert.ok(!s.includes(ADDR.slice(2, 12)) && !s.includes('cdcdcdcd'), 'no addresses or hashes in the request');
  assert.equal(body.context.approvals.length, 1); assert.equal(body.context.approvals[0].recipient, 'unknown address'); assert.equal(body.context.approvals[0].to, null);
  assert.deepEqual(body.context.activity[0], { type: 'refusal', agent: 'Night', amount: 15, asset: 'USDC', verdict: 'refused', code: 'PER_TX_LIMIT', agoMin: 3 });
  assert.deepEqual(body.context.accounts, [{ name: 'Main', active: true }]);
  await C.send({ text: 'and now?', chain: 'base-sepolia' });
  assert.ok(body.messages.some(m => m.role === 'assistant' && /\[shown: waiting approvals\] \[shown: advice \(review\)\]/.test(m.content)), JSON.stringify(body.messages));
  const S2 = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch: async () => ndjsonRes([{ t: 'delta', text: 'Table:' }, { t: 'view', view: { type: 'show_activity', scope: 'all', kind: 'refusals', period: 'week', limit: 10 } }, { t: 'view', view: { type: 'nope' } }, { t: 'done', text: 'Table:', proposal: null }]) });
  const r2 = await S2.send({ text: 'explain the refusals this week', chain: 'base-sepolia' }, { onDelta: () => {} });
  assert.deepEqual(r2.reply.views, [{ type: 'show_activity', scope: 'all', kind: 'refusals', period: 'week', limit: 10 }]);
  const off = createChat({ store: mem(), proxyUrl: '' });
  const r3 = await off.send({ text: 'мои агенты', chain: 'base-sepolia', agents: AG });
  assert.deepEqual(r3.reply.views, [{ type: 'show_agents_overview' }]); assert.equal(r3.offline, true);
  assert.equal(cleanSummary({ approvals: [{ id: 'ap-9', agent: 'A', type: 'swap', from: 'USDC', to: 'ETH', amount: 5, recipient: 'contact Bob' }] }).approvals[0].recipient, null, 'swap has no recipient');
});

test('non-EVM addresses are redacted; private keys of any network are never sent or saved', async () => {
  const btc = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', sol = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
    trx = 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', xlm = 'GB3JDWCQJCWMJ3IILWIGDTQJJC5567PGVEVXSCVPEQOTDN64VJBDQBYX', legacy = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
  assert.equal(redact('send to ' + btc + ' and ' + sol), 'send to [address] and [address]');
  assert.equal(redact(trx + ' ' + xlm + ' ' + legacy), '[address] [address] [address]');
  assert.equal(redact('hash ' + 'c'.repeat(64)), 'hash [hidden key or hash]');
  assert.equal(redact('swap 0.1 ETH to USDC on Base, how do rails work?'), 'swap 0.1 ETH to USDC on Base, how do rails work?');
  assert.equal(redact('Arbitrum Optimism zkSync HyperEVM'), 'Arbitrum Optimism zkSync HyperEVM');
  for (const k of ['SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN', '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ', 'a'.repeat(64)])
    assert.equal(looksLikeSecret('my key ' + k), true, k.slice(0, 6));
  assert.equal(looksLikeSecret('send 5 USDC to ' + btc), false);
  const m = new Map(), store = { get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, m.get(k)])), set: async o => { for (const k in o) m.set(k, o[k]); }, remove: async ks => ks.forEach(k => m.delete(k)) };
  const K = await (await import('../src/core/vault.js')).subKey('test test test test test test test test test test test junk', 'tide-chat-history-v1'); let calls = 0; const C = createChat({ store, key: async () => K, proxyUrl: 'https://x.test', fetch: async () => { calls++; throw new Error('no'); } });
  const r = await C.send({ text: 'is this ok SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN', chain: 'base' });
  assert.equal(calls, 0, 'nothing went to the server'); assert.equal(r.user.hidden, true);
  assert.ok(!JSON.stringify([...m.values()]).includes('SBGWSG6B'), 'not saved');
});
