// Chat v6 tests without a network: encrypted history (key from the session phrase), stale cards, local-only ratings,
// "offline only" mode (not a single fetch), digest on chat open from local data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChat } from '../src/chat/service.js';
import { buildDigest } from '../src/chat/local.js';
import { subKey } from '../src/core/vault.js';
import { createEngine } from '../src/core/engine.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const PHRASE = 'test test test test test test test test test test test junk';
const HOLD = [{ symbol: 'ETH', amount: 0.5 }, { symbol: 'USDC', amount: 250 }];
const AG = [{ name: 'Courier', paused: false, spentToday: 3, dailyLine: 50 }];

async function keyed(o = {}) {
  const store = o.store || mem(); let k = await subKey(PHRASE, 'tide-chat-history-v1'); const ctl = { lock() { k = null; }, async unlock() { k = await subKey(PHRASE, 'tide-chat-history-v1'); } };
  const C = createChat({ store, key: async () => k, proxyUrl: o.proxyUrl || '', fetch: o.fetch, now: o.now });
  return { store, C, ctl };
}

test('v6 history is encrypted (AES-GCM): no message text in storage; locked -> no history, no send', async () => {
  const { store, C, ctl } = await keyed();
  await C.send({ text: 'secret question about Courier rails', chain: 'base-sepolia', holdings: HOLD, agents: AG });
  const raw = JSON.stringify([...store.m.entries()]);
  assert.ok(!/secret question|Courier|rails/.test(raw), 'no plaintext in storage');
  const blob = store.m.get('tm.chat'); assert.equal(blob.alg, 'aes-gcm'); assert.ok(blob.iv && blob.ct);
  assert.equal((await C.history()).messages.length, 2);
  ctl.lock();
  const h = await C.history(); assert.equal(h.code, 'LOCKED'); assert.deepEqual(h.messages, []);
  assert.equal((await C.send({ text: 'hi' })).code, 'LOCKED');
  await ctl.unlock(); assert.equal((await C.history()).messages.length, 2, 'same phrase -> same key -> readable');
  const other = createChat({ store, key: async () => subKey('other words', 'tide-chat-history-v1') });
  assert.deepEqual((await other.history()).messages, [], 'another key cannot read it');
});

test('v6 plaintext history from before v6 is re-encrypted on first read; old messages (30 days) are dropped', async () => {
  const store = mem(), t0 = Date.now();
  await store.set({ 'tm.chat': [{ id: 'a', role: 'user', text: 'old hello', ts: t0 - 40 * 86400000 }, { id: 'b', role: 'user', text: 'hello', ts: t0 }, { id: 'c', role: 'assistant', text: 'hi', ts: t0 }] });
  const { C } = await keyed({ store });
  const h = await C.history(); assert.deepEqual(h.messages.map(m => m.id), ['b', 'c']);
  assert.ok(!Array.isArray(store.m.get('tm.chat')) && !JSON.stringify(store.m.get('tm.chat')).includes('hello'));
});

test('v6 action cards: fresh in the session that proposed them, stale after a restore (new service) or after 15 min', async () => {
  const store = mem(); let t = Date.now(); const now = () => t;
  const { C } = await keyed({ store, now });
  const r = await C.send({ text: 'swap 0.1 @ETH to @USDC', chain: 'base-sepolia', holdings: HOLD });
  assert.ok(r.reply.proposal); assert.ok(!(await C.history()).messages[1].stale, 'fresh right after the proposal');
  const { C: C2 } = await keyed({ store, now });
  assert.equal((await C2.history()).messages[1].stale, true, 'restored from storage -> stale');
  t += 16 * 60000; assert.equal((await C.history()).messages[1].stale, true, 'older than 15 min -> stale');
  assert.equal((await C.history()).messages[0].stale, undefined, 'messages without a card are never marked');
});

test('v6 ratings: stored only locally and encrypted, with category and tool, no text/addresses/amounts; export JSON; nothing is fetched', async () => {
  let calls = 0; const fetch = async () => { calls++; return { ok: true, json: async () => ({ text: 'x' }) }; };
  const { store, C } = await keyed({ fetch, proxyUrl: '' });
  const r = await C.send({ text: 'show my agents', chain: 'base-sepolia', agents: AG });
  assert.equal((await C.rate(r.reply.id, 'up')).ok, true);
  const r2 = await C.send({ text: 'swap 0.1 @ETH to @USDC', chain: 'base-sepolia', holdings: HOLD });
  await C.rate(r2.reply.id, 'down'); await C.rate(r2.reply.id, 'up'); await C.rate(r2.reply.id, 'down');
  assert.equal((await C.rate('nope', 'up')).code, 'BAD_ARG'); assert.equal((await C.rate(r.reply.id, 'meh')).code, 'BAD_ARG');
  assert.equal((await C.history()).messages.find(m => m.id === r.reply.id).rating, 'up');
  const ex = await C.exportRatings(); const j = JSON.parse(ex.json);
  assert.equal(j.count, 2); assert.deepEqual(j.items.map(x => x.rating), ['up', 'down']);
  assert.equal(j.items[0].category, 'agents_overview'); assert.deepEqual(j.items[1].tools, ['card_swap']); assert.equal(j.items[1].category, 'swap');
  assert.ok(!/0\.1|ETH|show my agents|Courier/.test(ex.json), 'no text, amounts or names');
  assert.ok(!JSON.stringify([...store.m.values()]).includes('agents_overview'), 'ratings encrypted too');
  await C.clear(); assert.equal(JSON.parse((await C.exportRatings()).json).count, 2, 'Clear history keeps the ratings');
  await C.wipe(); assert.equal(store.m.size, 0, 'wipe removes history, ratings, settings, digest state');
  assert.equal(calls, 0);
});

test('v6 offline-only: zero requests; local answers and cards work; a model question gets the polite offline reply', async () => {
  let calls = 0; const fetch = async () => { calls++; return { ok: true, json: async () => ({ text: 'from server' }) }; };
  const { C } = await keyed({ fetch, proxyUrl: 'http://localhost:8787' });
  assert.equal((await C.history()).online, true);
  await C.setOfflineOnly(true);
  const h = await C.history(); assert.equal(h.offlineOnly, true); assert.equal(h.online, false);
  const a = await C.send({ text: 'show my agents', chain: 'base-sepolia', agents: AG }, { onDelta: () => {}, onStage: () => {} });
  assert.ok(a.reply.local && a.reply.offlineOnly && a.reply.views.length);
  const b = await C.send({ text: 'swap 0.1 @ETH to @USDC', chain: 'base-sepolia', holdings: HOLD });
  assert.equal(b.reply.proposal.type, 'swap'); assert.equal(b.reply.offlineOnly, true);
  const c = await C.send({ text: 'What will the weather be in Paris tomorrow?', chain: 'base-sepolia', agents: AG });
  assert.equal(c.reply.needsModel, true); assert.match(c.reply.text, /Offline-only mode is on/);
  const d = await C.send({ text: 'какая погода будет завтра в Париже', chain: 'base-sepolia', agents: AG }); assert.match(d.reply.text, /только офлайн/);
  assert.equal(calls, 0, 'no request in offline-only mode');
  await C.setOfflineOnly(false); await C.send({ text: 'Write me a short poem about rails', chain: 'base-sepolia' }); assert.equal(calls, 1, 'mode off -> server again');
});

test('v6 digest: lines >= 75 %, approvals with a timer, refusals since the last open grouped by code, pause / Stop all, low gas; nothing -> empty', () => {
  const now = Date.now();
  const d = { agents: [{ name: 'Courier', spentToday: 16, dailyLine: 20, spentWeek: 30, weekLine: 100, chains: ['base-sepolia'] }, { name: 'Night', paused: true, pausedBy: 'owner', spentToday: 0, dailyLine: 10 },
    { name: 'Ferry', paused: true, pausedBy: 'panic', dailyLine: 10, spentToday: 1 }, { name: 'Dead', killed: true, spentToday: 10, dailyLine: 10 }],
  approvals: [{ id: 'ap-1', agent: 'Courier', expiresAt: now + 40000 }, { id: 'ap-0', agent: 'Courier', expiresAt: now - 1 }],
  refusals: [{ actId: 'act-1', agent: 'Courier', code: 'PER_TX_LIMIT', ts: now - 1000, amount: 35, asset: 'USDC' }, { actId: 'act-2', agent: 'Courier', code: 'PER_TX_LIMIT', ts: now - 500 }, { actId: 'act-3', agent: 'Courier', code: 'UNKNOWN_ADDRESS', ts: now - 900 }, { actId: 'act-0', agent: 'Courier', code: 'PAUSED', ts: now - 99999999 }],
  gas: [{ chain: 'base-sepolia', symbol: 'ETH', amount: 0.0004 }, { chain: 'sepolia', symbol: 'ETH', amount: 0 }] };
  const it = buildDigest(d, { now, since: now - 60000 }), k = it.map(x => x.kind);
  assert.deepEqual(k, ['line', 'approval', 'refusal', 'refusal', 'stopall', 'paused', 'gas']);
  assert.match(it[0].text, /Courier: \$16\.00 of \$20\.00 today \(80%\)/); assert.equal(it[1].id, 'ap-1');
  assert.equal(it[2].code, 'PER_TX_LIMIT'); assert.equal(it[2].count, 2); assert.equal(it[2].refusal.actId, 'act-2');
  assert.match(it[4].text, /Stop all is on: 1 agent/); assert.match(it[5].text, /Paused: Night/); assert.match(it[6].text, /Low gas on Base Sepolia/);
  assert.ok(!it.some(x => /Dead/.test(x.text)), 'shut-down agents are not listed'); assert.ok(!it.some(x => x.kind === 'gas' && x.chain === 'sepolia'), 'gas only where an agent works');
  assert.match(buildDigest(d, { now, since: now - 60000, ru: true })[0].text, /из \$20\.00 за сегодня/);
  assert.deepEqual(buildDigest({ agents: [{ name: 'Calm', spentToday: 1, dailyLine: 20, chains: ['base-sepolia'] }], approvals: [], refusals: [], gas: [{ chain: 'base-sepolia', amount: 0.5 }] }, { now }), [], 'nothing to say -> empty');
});

test('v6 digest via the service: dismissal remembered until something new appears; the window moves at most every 10 min', async () => {
  let t = Date.now(); const now = () => t;
  const { C } = await keyed({ now });
  const base = { agents: [{ name: 'Courier', spentToday: 16, dailyLine: 20, chains: ['base-sepolia'] }], approvals: [], refusals: [], gas: [] };
  let g = await C.digest(base); assert.equal(g.show, true); assert.equal(g.items.length, 1);
  await C.digestState({ dismissed: g.items.map(x => x.key) });
  assert.equal((await C.digest(base)).show, false, 'closed -> not shown again for the same events');
  base.refusals = [{ actId: 'act-9', agent: 'Courier', code: 'LINE_REACHED', ts: t - 1000 }];
  g = await C.digest(base); assert.equal(g.show, true, 'new refusal -> shown again'); assert.equal(g.items.length, 2);
  await C.digestState({ collapsed: true }); assert.equal((await C.digest(base)).collapsed, true);
  t += 11 * 60000; g = await C.digest(base); assert.ok(!g.items.some(x => x.kind === 'refusal'), 'refusal before the previous open is not "since last open" any more');
  assert.equal((await C.digest({ agents: [], approvals: [], refusals: [], gas: [] })).show, false, 'empty data -> no card');
  await C.send({ text: 'покажи агентов', chain: 'base-sepolia', agents: [] }); assert.equal((await C.digest(base)).ru, true, 'language from the last message');
});

test('v6 engine.chatKey: null while locked, the same key for the same phrase, cleared by lock()', async () => {
  const m = () => mem(), E = createEngine({ store: m(), session: m(), kdfIterations: 1000, rpc: () => ({}) });
  assert.equal(await E.chatKey(), null);
  await E.importVault(PHRASE, 'harbour light 42');
  const k1 = await E.chatKey(); assert.ok(k1 && k1.type === 'secret');
  assert.equal(await E.chatKey(), k1, 'cached while open');
  await E.lock(); assert.equal(await E.chatKey(), null);
  await E.unlock('harbour light 42'); assert.ok(await E.chatKey());
});

test('chat notice: not acknowledged at first; ackNotice is remembered in settings and history; wipe resets it', async () => {
  const { C } = await keyed();
  assert.equal((await C.settings()).noticeOk, false);
  assert.equal((await C.history()).noticeOk, false);
  assert.equal((await C.ackNotice()).ok, true);
  assert.equal((await C.settings()).noticeOk, true);
  assert.equal((await C.history()).noticeOk, true);
  await C.wipe();
  assert.equal((await C.settings()).noticeOk, false, 'erasing the wallet asks again');
});
