// Audit 06: the non-EVM node response size limit is counted in BYTES and checked while reading the stream (also without Content-Length);
// a Content-Length above the limit is refused at once. Audit 01/02 for non-EVM: a drop while sending -> UNCERTAIN with the id computed before sending.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRest, readCapped, MAX_BODY } from '../src/core/nonevm/net.js';
import { makeAdapters, keysFor } from '../src/core/nonevm/adapters.js';
import { NONEVM, TOKENS } from '../src/core/chains.js';
import { createEngine } from '../src/core/engine.js';
import { createNonEvmFake } from './fakes/fake-nonevm.js';

const CH = { id: 'bitcoin', name: 'Bitcoin', rpc: 'https://a.example', rpcFallback: ['https://b.example'] };
// a stream of `chunks` pieces of `size` bytes; pulled = how many pieces were actually read
function stream(chunks, size, byte = 0x61) {
  const s = { pulled: 0, cancelled: false };
  s.body = new ReadableStream({ pull(c) { if (s.pulled >= chunks) { c.close(); return; } s.pulled++; c.enqueue(new Uint8Array(size).fill(byte)); }, cancel() { s.cancelled = true; } });
  return s;
}

test('readCapped: no Content-Length, oversized stream -> aborted after the limit, not read to the end', async () => {
  const s = stream(1000, 1024), ctl = new AbortController();
  await assert.rejects(readCapped(new Response(s.body), 10 * 1024, ctl), e => e.tooLarge === true);
  assert.ok(s.pulled <= 12, 'stopped right after crossing the limit (read ' + s.pulled + ' of 1000 chunks)');
  assert.equal(ctl.signal.aborted, true, 'the request is aborted');
  assert.equal(s.cancelled, true, 'the stream is cancelled');
});

test('readCapped: multibyte text is counted in bytes, decoded once; Content-Length over the limit is refused before reading', async () => {
  const txt = 'я'.repeat(600);                                               // 600 characters, 1200 bytes
  await assert.rejects(readCapped(new Response(txt), 1000), e => e.tooLarge);
  assert.equal(await readCapped(new Response(txt), 1200), txt);
  const split = new TextEncoder().encode('ёж'), body = new ReadableStream({ start(c) { c.enqueue(split.slice(0, 1)); c.enqueue(split.slice(1)); c.close(); } });
  assert.equal(await readCapped(new Response(body), 100), 'ёж', 'a character split across chunks decodes once at the end');
  const s = stream(5, 10);
  const r = new Response(s.body, { headers: { 'content-length': String(MAX_BODY + 1) } });
  await assert.rejects(readCapped(r, MAX_BODY), e => e.tooLarge); assert.equal(s.pulled, 0, 'body not read at all');
  // mock without a stream: arrayBuffer(), same limit
  await assert.rejects(readCapped({ arrayBuffer: async () => new TextEncoder().encode(txt).buffer }, 1000), e => e.tooLarge);
  assert.equal(await readCapped({ text: async () => 'ok' }, 10), 'ok');
});

test('makeRest: an oversized answer is an error (and does not fall over to the backup as success); normal JSON passes', async () => {
  const calls = [];
  const fetchFn = async url => { calls.push(new URL(url).host); return url.includes('big') ? new Response(stream(4000, 1024).body) : new Response(JSON.stringify({ ok: 1 })); };
  const R = makeRest(CH, { fetch: fetchFn });
  assert.deepEqual((await R.call('/x')).data, { ok: 1 });
  await assert.rejects(R.call('/big'), /response too large/);
});

test('makeRest: a node that refuses this client (403 / 401 / 429 / 5xx) falls over to the backup; 404 stays an answer', async () => {
  for (const code of [403, 401, 429, 503]) {
    const calls = [];
    const fetchFn = async url => { calls.push(new URL(url).host); return new URL(url).host === new URL(CH.rpc).host ? new Response('{"error":"forbidden"}', { status: code }) : new Response(JSON.stringify({ ok: 1 })); };
    const R = makeRest(CH, { fetch: fetchFn });
    const r = await R.call('/x');
    assert.deepEqual(r.data, { ok: 1 }, 'HTTP ' + code + ': the backup answers'); assert.equal(r.failedOver, true);
    assert.equal(calls.length, 2, 'HTTP ' + code + ': primary once, then the backup');
    await R.call('/y'); assert.equal(calls.length, 3, 'HTTP ' + code + ': later calls go straight to the backup (primary retried after a minute)');
  }
  const calls404 = [];
  const R404 = makeRest(CH, { fetch: async url => { calls404.push(url); return new Response('{"detail":"not found"}', { status: 404 }); } });
  const r404 = await R404.call('/missing'); assert.equal(r404.status, 404); assert.equal(calls404.length, 1, '404 is an answer: no switching');
});

test('non-EVM send: network error during broadcast -> UNCERTAIN with the txid computed before sending; activity "unknown", later resolved by status', async () => {
  const fake = createNonEvmFake(), store = new Map(), mem = { get: async ks => Object.fromEntries(ks.filter(k => store.has(k)).map(k => [k, structuredClone(store.get(k))])), set: async o => { for (const k in o) store.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => store.delete(k)) };
  const sess = new Map(), smem = { get: async ks => Object.fromEntries(ks.filter(k => sess.has(k)).map(k => [k, sess.get(k)])), set: async o => { for (const k in o) sess.set(k, o[k]); }, remove: async ks => ks.forEach(k => sess.delete(k)) };
  let cut = false;                                                          // the node accepts the transaction, but the answer is lost
  const fetchFn = async (url, opt) => { const r = await fake.fetch(url, opt); if (cut && opt && opt.method === 'POST' && /\/tx$/.test(new URL(url).pathname)) throw new TypeError('fetch failed'); return r; };
  const t = 1764000000000, rpc = () => ({ getBalance: async () => 0n, readContract: async () => 0n, multicall: async ({ contracts }) => contracts.map(() => ({ status: 'success', result: 0n })) });
  const E = createEngine({ store: mem, session: smem, rpc, now: () => t, kdfIterations: 1000, nonevm: makeAdapters(NONEVM, id => TOKENS[id], { fetch: fetchFn, now: () => t }) });
  await E.importVault('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about', 'correct horse 1');
  const w = (await E.listWallets())[0]; fake.fundBtc(w.addresses.bitcoin, 0.01);
  const q = await E.transferQuote({ chain: 'bitcoin', asset: 'BTC', to: '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', amount: 0.004, feeLevel: 'slow' });
  cut = true; const r = await E.transferExecute(q.id); cut = false;
  assert.equal(r.code, 'UNCERTAIN'); assert.doesNotMatch(r.message, /Nothing was sent/); assert.match(r.message, /explorer/);
  assert.equal(r.hash, fake.state.log[0].hash, 'the id computed locally is the one the node got'); assert.match(r.explorer, /mempool\.space\/tx\//);
  let a = (await E.getActivity(5)).find(x => x.hash === r.hash); assert.equal(a.status, 'unknown');
  await E.getActivity(5); await new Promise(res => setTimeout(res, 50));    // refreshPending: status by id
  a = (await E.getActivity(5)).find(x => x.hash === r.hash); assert.equal(a.status, 'done');
});
