// Chat v9 "model first" (the extension): no offline mode. The model answers; the device answers only exact quick questions,
// the Help / test-agent chips, refusal clicks and the swap draft. No server / no answer -> "did not answer" + Try again, never a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChat } from '../src/chat/service.js';
import { isCanned, cannedLocal, CANNED_QUESTIONS } from '../src/chat/local.js';
import { FAQ } from '../src/chat/faq.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const CTX = { chain: 'base-sepolia', holdings: [{ symbol: 'ETH', amount: 0.5, priceUsd: 3000 }, { symbol: 'USDC', amount: 250 }], agents: [{ name: 'Courier', paused: false, spentToday: 3, dailyLine: 50 }] };
function chat(o = {}) {
  const calls = [];
  const fetch = o.fetch || (async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ text: 'Model answer.', proposal: null }) }; });
  const C = createChat({ store: mem(), proxyUrl: o.proxyUrl === undefined ? 'http://localhost:8787' : o.proxyUrl, fetch, modelFirst: true });
  return { C, calls };
}
const ask = (C, text, extra) => C.send({ text, ...CTX, ...(extra || {}) });

test('model first: free questions, balances, swaps and how-to in own words all go to the model', async () => {
  const { C, calls } = chat(); await C.ackNotice();
  for (const q of ['show my balance', 'how do I start an agent so it can pay for data?', 'swap 0.1 ETH to USDC', 'какой у меня баланс?', 'explain the rails to me', 'почему отказ?']) {
    const n = calls.length, r = await ask(C, q);
    assert.equal(r.ok, true, q); assert.equal(calls.length, n + 1, 'sent to the model: ' + q);
    assert.equal(r.reply.text, 'Model answer.'); assert.ok(!r.reply.offline && !r.reply.local, q);
  }
});

test('model first: the exact quick questions and the chips stay on the device (no request)', async () => {
  const { C, calls } = chat(); await C.ackNotice();
  for (const q of ["What's pending?", 'Show my agents', 'Show my activity', 'what’s pending']) {
    const r = await ask(C, q); assert.equal(r.reply.local, true, q); assert.ok(!r.reply.offline, 'no "offline" tag: ' + q);
  }
  const h = await ask(C, 'Help', { localOnly: true }); assert.equal(h.reply.local, true);
  const d = await ask(C, 'Watch a test agent', { localOnly: true }); assert.equal(d.reply.local, true);
  assert.equal(calls.length, 0, 'not a single request');
  // FAQ questions exactly as written (the guide shows them) are canned; the same topic in other words is not
  const f = FAQ.find(x => x.id === 'tide_pass') || FAQ[0];
  assert.equal(isCanned(f.q), true); assert.equal(isCanned('tell me about ' + f.q), false);
  assert.ok(cannedLocal(f.q, CTX), 'an FAQ title has an on-device answer');
  assert.ok(CANNED_QUESTIONS.every(q => isCanned(q)));
});

test('model first: server down -> honest "did not answer" with Try again, no stand-in answer', async () => {
  const { C } = chat({ fetch: async () => { throw new TypeError('Failed to fetch'); } }); await C.ackNotice();
  const r = await ask(C, 'swap 0.1 ETH to USDC');
  assert.equal(r.failed, true); assert.equal(r.reply.failed, true); assert.equal(r.reply.retryText, 'swap 0.1 ETH to USDC');
  assert.equal(r.reply.proposal, undefined, 'no card from a local stand-in'); assert.match(r.reply.text, /did not answer/);
  const ru = await ask(C, 'покажи баланс'); assert.match(ru.reply.text, /Не смог получить ответ/);
});

test('model first: a build without a server answers only the canned questions', async () => {
  const { C, calls } = chat({ proxyUrl: '' });
  const r = await ask(C, 'how do agents pay?'); assert.equal(r.reply.failed, true); assert.match(r.reply.text, /no server/); assert.equal(calls.length, 0);
  const q = await ask(C, "What's pending?"); assert.equal(q.reply.local, true);
});

test('model first: there is no offline-only mode', async () => {
  const { C } = chat();
  assert.equal((await C.setOfflineOnly(true)).offlineOnly, false);
  const s = await C.settings(); assert.equal(s.offlineOnly, false); assert.equal(s.modelFirst, true);
  const h = await C.history(); assert.equal(h.offlineOnly, false); assert.equal(h.modelFirst, true);
});

test('without modelFirst (the demo without a server) the old local answers stay', async () => {
  const C = createChat({ store: mem(), proxyUrl: '' });
  const r = await C.send({ text: 'swap 0.1 ETH to USDC', ...CTX });
  assert.equal(r.ok, true); assert.ok(r.reply.proposal, 'local swap card'); assert.ok(!r.reply.failed);
});

test('Tide Pass in the chat: only the tier-only token goes, as x-tide-tier; an address-bearing pass token never travels with a message', async () => {
  for (const [tok, want] of [['c1.' + 'eyJ0IjoidGlkZSIsImUiOjF9' + '.' + 'A'.repeat(43), true], ['v1.' + 'eyJhIjoiMHgxMjM0NTYifQ' + '.' + 'B'.repeat(43), false], [null, false]]) {
    const heads = [];
    const fetch = async (url, init) => { heads.push(init.headers || {}); return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ text: 'Model answer.', proposal: null }) }; };
    const C = createChat({ store: mem(), proxyUrl: 'http://localhost:8787', fetch, modelFirst: true, passToken: () => tok });
    await C.ackNotice(); await ask(C, 'explain the rails to me');
    const h = heads[0]; assert.equal(h['x-tide-pass'], undefined, 'no x-tide-pass header with chat');
    assert.equal(h['x-tide-tier'], want ? tok : undefined, String(tok).slice(0, 3));
  }
});
