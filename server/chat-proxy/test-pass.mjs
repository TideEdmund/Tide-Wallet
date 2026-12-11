// Tide Pass on the chat server: tiers, signed link, pass tokens, news filter, votes, routes. Run: node test-pass.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { privateKeyToAccount } from '../../extension/node_modules/viem/_esm/accounts/index.js';
import { createPass, tierFor, parseProof, PASS_TIERS } from './pass.mjs';
import { TIERS, proofMessage } from '../../extension/src/core/pass.js';
import { createServer } from './server.mjs';

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n ', e && e.message); } };
const TOKEN = '0x' + '7'.repeat(40);
const acc = privateKeyToAccount('0x' + '11'.repeat(32)), other = privateKeyToAccount('0x' + '22'.repeat(32));
let T0 = Date.parse('2026-12-08T12:00:00Z');
const now = () => T0;
// fake Robinhood Chain: balanceOf(acc) = bal, totalSupply = 1e9 tokens (18 decimals)
let bal = 8000000n * 10n ** 18n; const SUPPLY = 1000000000n * 10n ** 18n;
// head = the latest block; balAt[block] = a past balance (snapshot tests); a URL with "down" fails like a dead node
let head = 100; const balAt = {}; const seen = [];
const fakeFetch = async (url, init) => {
  seen.push(url); if (/down/.test(url)) throw new Error('fetch failed');
  const b = JSON.parse(init.body);
  if (b.method === 'eth_blockNumber') return { json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x' + head.toString(16) }) };
  const data = b.params[0].data, tagb = b.params[1], blk = tagb === 'latest' ? null : parseInt(tagb, 16);
  const v = data.startsWith('0x70a08231') ? (blk != null && balAt[blk] != null ? balAt[blk] : bal) : SUPPLY;
  return { json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x' + v.toString(16) }) };
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-pass-'));
const mk = (env = {}) => createPass({ PASS_TOKEN: TOKEN, PASS_SECRET: 's'.repeat(32), DATA_DIR: dir, ...env }, { now, fetch: fakeFetch });
const proof = async (a = acc, ts = T0, nonce = 'a1b2c3d4e5f6') => { const message = proofMessage(a.address, ts, nonce); return { message, signature: await a.signMessage({ message }) }; };

await t('tiers match the extension (pass.js)', () => {
  assert.deepEqual(PASS_TIERS.map(x => [x.id, x.minPct]), TIERS.map(x => [x.id, x.minPct]));
  assert.deepEqual(PASS_TIERS.map(x => x.vote), TIERS.map(x => x.perks.vote));
});
await t('tierFor: thresholds by share of supply', () => {
  const S = 1000n;
  assert.equal(tierFor(0n, S).tier, null); assert.equal(tierFor(1n, 10000n).tier, ripple()); assert.equal(tierFor(1n, 100000n).tier, null);
  assert.equal(tierFor(1n, S).tier, 'current'); assert.equal(tierFor(5n, S).tier, 'tide'); assert.equal(tierFor(8n, S).tier, 'tide'); assert.equal(tierFor(8n, S).pct, 0.8);
  assert.equal(tierFor(99n, 1000000n).tier, null, '0.0099% is below Ripple');
  function ripple() { return 'ripple'; }
});
await t('parseProof reads exactly the wallet text', async () => {
  const p = parseProof(proofMessage(acc.address, T0, 'abcdef12')); assert.equal(p.address, acc.address); assert.equal(p.time, T0);
  assert.equal(parseProof('Tide Pass\nsomething else'), null); assert.equal(parseProof(proofMessage(acc.address, T0, 'abcdef12') + '\nextra'), null);
});
await t('link: valid signature -> pass token with the tier; never stores the address beyond the token', async () => {
  const P = mk(), r = await P.link(await proof());
  assert.equal(r.status, 200); assert.equal(r.body.tier, 'tide'); assert.equal(r.body.pct, 0.8);
  const c = P.check(r.body.token); assert.equal(c.tier, 'tide'); assert.equal(c.address, acc.address);
  assert.equal(P.boostOf(r.body.token), 0, 'the address-bearing pass token gives no chat boost');
  assert.equal(P.boostOf(r.body.chatToken), 3, 'the tier-only chat token does');
});
await t('chat token: tier and expiry only, the same string for every holder of a tier that day, expires, cannot be forged', async () => {
  const P = mk(), r1 = await P.link(await proof(acc, T0, 'aaaa1111bbbb')), r2 = await P.link(await proof(other, T0, 'cccc2222dddd'));
  if (r2.status === 200) { assert.equal(r1.body.chatToken, r2.body.chatToken, 'two holders of one tier get the same token'); }
  const payload = JSON.parse(Buffer.from(r1.body.chatToken.split('.')[1], 'base64url').toString('utf8'));
  assert.deepEqual(Object.keys(payload).sort(), ['e', 't']); assert.ok(!r1.body.chatToken.toLowerCase().includes(acc.address.slice(2, 12).toLowerCase()));
  assert.equal(P.checkChat(r1.body.chatToken).tier, 'tide');
  const forged = 'c1.' + Buffer.from(JSON.stringify({ t: 'tide', e: T0 + 864e5 })).toString('base64url') + '.' + 'A'.repeat(43); assert.equal(P.checkChat(forged), null);
  const keep = T0; T0 += 3 * 864e5; assert.equal(P.checkChat(r1.body.chatToken), null, 'expired after the next UTC day'); T0 = keep;
});
await t('link refuses: wrong signer, old message, replay, not live, no tier', async () => {
  const P = mk();
  const pr = await proof(); const forged = { message: pr.message, signature: (await proof(other)).signature };
  assert.equal((await P.link(forged)).status, 401);
  assert.equal((await P.link(await proof(acc, T0 - 11 * 60000, 'aaaa1111'))).body.error, 'expired');
  const once = await proof(acc, T0, 'bbbb2222'); assert.equal((await P.link(once)).status, 200); assert.equal((await P.link(once)).body.error, 'replay');
  assert.equal((await createPass({}, { now, fetch: fakeFetch }).link(await proof())).status, 409);
  bal = 10n ** 18n; assert.equal((await P.link(await proof(acc, T0, 'cccc3333'))).body.error, 'no_tier'); bal = 8000000n * 10n ** 18n;
});
await t('pass tokens: tampered or expired are refused', async () => {
  const P = mk(), tok = (await P.link(await proof(acc, T0, 'dddd4444'))).body.token;
  const [v, p, m] = tok.split('.'); const p2 = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), t: 'tide', e: T0 + 9e12 })).toString('base64url');
  assert.equal(P.check(v + '.' + p2 + '.' + m), null);
  assert.equal(mk({ PASS_SECRET: 'x'.repeat(32) }).check(tok), null, 'another server key');
  T0 += 25 * 3600000; assert.equal(P.check(tok), null, 'expired after 24 h'); T0 -= 25 * 3600000;
});
await t('news: early posts and poll results only with a Tide pass', async () => {
  const P = mk(), n0 = P.news('');
  assert.ok(n0.items.length >= 3); assert.ok(!n0.items.some(x => x.kind === 'early')); assert.ok(n0.polls.every(q => !q.tallies)); assert.equal(n0.pass.live, true);
  const tok = (await P.link(await proof(acc, T0, 'eeee5555'))).body.token, n1 = P.news(tok);
  assert.ok(n1.items.some(x => x.kind === 'early')); assert.ok(n1.polls[0].tallies); assert.equal(n1.pass.linked.tier, 'tide');
  assert.ok(![...n0.items, ...n1.items].some(x => x.hidden === true || x.id === 'update-0.2.9'), 'hidden entries are never served (older wallets would show them)');
});
await t('votes: Tide tier only, one per address (a new vote replaces), saved to DATA_DIR', async () => {
  const P = mk(), tok = (await P.link(await proof(acc, T0, 'ffff6666'))).body.token;
  assert.equal((await P.vote('', { poll: 'next-2026-12', option: 'bridge' })).status, 401);
  bal = 2n * 10n ** 24n; const cur = (await P.link(await proof(acc, T0, 'abab7777'))).body; bal = 8000000n * 10n ** 18n;
  assert.equal(cur.tier, 'current'); assert.equal((await P.vote(cur.token, { poll: 'next-2026-12', option: 'bridge' })).status, 403);
  assert.equal((await P.vote(tok, { poll: 'next-2026-12', option: 'nope' })).status, 400);
  let r = await P.vote(tok, { poll: 'next-2026-12', option: 'bridge' }); assert.equal(r.status, 200); assert.equal(r.body.tallies.bridge, 1);
  r = await P.vote(tok, { poll: 'next-2026-12', option: 'hw' }); assert.equal(r.body.tallies.bridge, 0); assert.equal(r.body.tallies.hw, 1); assert.equal(r.body.persisted, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'votes.json'), 'utf8'))['next-2026-12'][acc.address.toLowerCase()], 'hw');
  assert.equal(mk().news(tok).polls[0].yourVote, 'hw', 'a restart reads the votes back');
});
await t('routes: GET /hub/news, CORS preflight allows x-tide-pass, POST /pass/link, chat boost', async () => {
  const P = mk(), ORIGIN = 'chrome-extension://abc';
  const srv = createServer({ env: { ALLOWED_ORIGINS: ORIGIN, CHAT_GLOBAL_PER_DAY: '1', CHAT_PASS_RESERVE: '3' }, pass: P, log: () => {}, now, create: async () => ({ choices: [{ message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }] }) });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    let r = await fetch(base + '/hub/news', { headers: { origin: ORIGIN } }); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN); assert.ok((await r.json()).items.length);
    r = await fetch(base + '/hub/news', { method: 'OPTIONS', headers: { origin: ORIGIN } }); assert.match(r.headers.get('access-control-allow-headers'), /x-tide-pass/);
    r = await fetch(base + '/chat', { method: 'OPTIONS', headers: { origin: ORIGIN } }); assert.match(r.headers.get('access-control-allow-headers'), /x-tide-tier/); assert.doesNotMatch(r.headers.get('access-control-allow-headers'), /x-tide-pass/);
    r = await fetch(base + '/pass/link', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }); assert.equal(r.status, 403);
    r = await fetch(base + '/pass/link', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(await proof(acc, T0, '1234abcd')) });
    const j = await r.json(); assert.equal(r.status, 200); assert.equal(j.tier, 'tide');
    const chat = h => fetch(base + '/chat', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', ...h }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }) });
    assert.equal((await chat({})).status, 200, 'the one shared message of the day');
    assert.equal((await chat({})).status, 429, 'shared daily budget spent');
    assert.equal((await chat({ 'x-tide-pass': j.token })).status, 429, 'the address-bearing pass token is ignored by the chat');
    assert.equal((await chat({ 'x-tide-tier': j.chatToken })).status, 200, 'the tier-only chat token keeps going from the reserve');
    assert.equal((await chat({ 'x-tide-tier': 'c1.bad.token' })).status, 429, 'a fake one does not');
  } finally { srv.close(); }
});
await t('snapshot: a pass vote counts only if the address held the Tide tier at the poll snapshot; the block is fixed once and kept', async () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-snap-'));
  const P = createPass({ PASS_TOKEN: TOKEN, PASS_SECRET: 's'.repeat(32), DATA_DIR: d2 }, { now, fetch: fakeFetch });
  const tokA = (await P.link(await proof(acc, T0, '5a5a5a5a'))).body.token;
  head = 200; balAt[200] = 0n;                                   // at the snapshot block this address held nothing (tokens arrived later)
  const r1 = await P.vote(tokA, { poll: 'next-2026-12', option: 'bridge' }); assert.equal(r1.status, 403); assert.equal(r1.body.error, 'snapshot');
  assert.equal(JSON.parse(fs.readFileSync(path.join(d2, 'votes.json'), 'utf8'))._snap['next-2026-12'], 200, 'snapshot block kept on disk');
  head = 300; balAt[200] = 8000000n * 10n ** 18n;                  // a fresh process reads the kept block, not the new head
  const P2 = createPass({ PASS_TOKEN: TOKEN, PASS_SECRET: 's'.repeat(32), DATA_DIR: d2 }, { now, fetch: fakeFetch });
  assert.equal(await P2.snapshotOf({ id: 'next-2026-12' }), 200);
  assert.equal((await P2.vote(tokA, { poll: 'next-2026-12', option: 'bridge' })).status, 200);
  assert.equal(await P2.snapshotOf({ id: 'x', snapshotBlock: 42 }), 42, 'a block set in news.json wins');
  delete balAt[200]; head = 100;
});
await t('RPC fallback: the first node is down, the second answers', async () => {
  seen.length = 0;
  const P = createPass({ PASS_TOKEN: TOKEN, PASS_SECRET: 's'.repeat(32), PASS_RPC: 'https://down.example, https://ok.example' }, { now, fetch: fakeFetch });
  const r = await P.link(await proof(acc, T0, '7c7c7c7c')); assert.equal(r.status, 200);
  assert.ok(seen.some(u => /down/.test(u)) && seen.some(u => /ok\.example/.test(u)));
  const all = createPass({ PASS_TOKEN: TOKEN, PASS_RPC: 'https://down.example' }, { now, fetch: fakeFetch });
  assert.equal((await all.link(await proof(acc, T0, '8d8d8d8d'))).body.error, 'chain_unreachable');
});
console.log(pass + ' passed, ' + fail + ' failed'); if (fail) process.exit(1);
