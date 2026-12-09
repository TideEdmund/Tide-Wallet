// Tide Points on the chat server: signed link, ledger, rules, weekly cap, levels, team awards, CLI, votes and early posts, routes. Run: node test-points.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { privateKeyToAccount } from '../../extension/node_modules/viem/_esm/accounts/index.js';
import { createPoints, POINT_RULES, POINT_LEVELS, WEEK_CAP, levelOf, parsePointsProof, TIDE_TAG } from './points.mjs';
import { createPass } from './pass.mjs';
import { POINT_LEVELS as EXT_LEVELS, pointsMessage, perksFor, pointsLevelOf } from '../../extension/src/core/pass.js';
import { createServer } from './server.mjs';

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n ', e && e.message); } };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const acc = privateKeyToAccount('0x' + '11'.repeat(32)), other = privateKeyToAccount('0x' + '22'.repeat(32));
let T0 = Date.parse('2026-12-09T12:00:00Z'); const now = () => T0;
const newDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tide-points-'));
const mk = (dir, env = {}) => createPoints({ PASS_SECRET: 's'.repeat(32), DATA_DIR: dir, ...env }, { now });
const proof = async (a = acc, ts = T0, nonce = 'a1b2c3d4e5f6') => { const message = pointsMessage(a.address, ts, nonce); return { message, signature: await a.signMessage({ message }) }; };

await t('levels and the message match the extension (pass.js)', () => {
  assert.deepEqual(POINT_LEVELS.map(x => [x.level, x.min]), EXT_LEVELS.map(x => [x.level, x.min]));
  for (const n of [0, 499, 500, 1999, 2000, 99999]) assert.equal(levelOf(n), pointsLevelOf(n));
  assert.ok(parsePointsProof(pointsMessage(acc.address, T0, 'abcdef12')));
  assert.equal(parsePointsProof(pointsMessage(acc.address, T0, 'abcdef12') + ' '), null);
  const p1 = perksFor(null, 1), p2 = perksFor(null, 2), base = perksFor(null, 0);
  assert.equal(base.badge, false); assert.equal(p1.badge, true); assert.equal(p1.chatBoost, 0, 'points never boost the chat'); assert.equal(p1.vote, true); assert.equal(p1.early, false); assert.equal(p2.early, true);
  assert.equal(perksFor('tide', 1).openPerAgent, 60, 'a TIDE tier keeps its own perks'); assert.equal(perksFor('tide', 1).chatBoost, 3);
});

await t('link: signed message -> 100 points once, a token, a summary; replays, old and foreign messages refused', async () => {
  const P = mk(newDir());
  const r = await P.link(await proof()); assert.equal(r.status, 200); assert.equal(r.body.earned, POINT_RULES.link.pts); assert.equal(r.body.total, 100); assert.equal(r.body.level, 0);
  assert.equal(r.body.next.left, 400); assert.match(r.body.token, /^p1\./);
  assert.equal((await P.link(await proof())).body.error, 'replay');
  const again = await P.link(await proof(acc, T0, 'ffff0000aaaa')); assert.equal(again.status, 200); assert.equal(again.body.earned, 0, 'link pays once'); assert.equal(again.body.total, 100);
  assert.equal((await P.link(await proof(acc, T0 - 11 * 60000, 'bbbb1111cccc'))).body.error, 'expired');
  const pr = await proof(acc, T0, 'cccc2222dddd'); assert.equal((await P.link({ message: pr.message, signature: (await proof(other, T0, 'cccc2222dddd')).signature })).body.error, 'bad_signature');
  assert.equal((await P.link({ message: 'Tide Pass\nhello', signature: pr.signature })).body.error, 'bad_proof');
  const m = await P.me(r.body.token); assert.equal(m.status, 200); assert.equal(m.body.address, acc.address);
  assert.equal((await P.me('p1.garbage.x')).status, 401);
  T0 += 31 * 86400000; assert.equal((await P.me(r.body.token)).status, 401, 'token expires after 30 days'); T0 -= 31 * 86400000;
});

await t('ledger: one JSON line per entry on disk, totals summed, a restart keeps everything, a torn line is skipped', async () => {
  const dir = newDir(); const P = mk(dir);
  await P.link(await proof()); P.award(acc.address, 250, 'bug', 'Reported the rounding issue');
  const lines = fs.readFileSync(path.join(dir, 'points.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.length, 2); assert.deepEqual(lines.map(x => [x.act, x.pts, x.src]), [['link', 100, 'auto'], ['bug', 250, 'team']]);
  assert.ok(lines.every(x => x.id && x.at && x.a === acc.address.toLowerCase()));
  fs.appendFileSync(path.join(dir, 'points.log'), '{"a":"0x');
  const P2 = mk(dir); assert.equal(P2.summary(acc.address).total, 350); assert.equal(P2.summary(acc.address).recent[0].note, 'Reported the rounding issue');
});

await t('rules: a vote pays once per poll; automatic points stop at the weekly cap; team awards are not capped', async () => {
  const P = mk(newDir());
  assert.ok(P.earn(acc.address, 'vote', 'poll-a')); assert.equal(P.earn(acc.address, 'vote', 'poll-a'), null); assert.ok(P.earn(acc.address, 'vote', 'poll-b'));
  assert.equal(P.earn(acc.address, 'vote'), null, 'a vote needs a poll'); assert.equal(P.earn(acc.address, 'magic', 'x'), null, 'unknown act');
  for (let i = 0; i < 40; i++) P.earn(acc.address, 'vote', 'p' + i);
  const auto = P.summary(acc.address).total; assert.equal(auto, WEEK_CAP, 'capped at ' + WEEK_CAP);
  P.award(acc.address, 1000, 'guide', 'Guide'); assert.equal(P.summary(acc.address).total, WEEK_CAP + 1000);
  T0 += 8 * 86400000; assert.ok(P.earn(acc.address, 'vote', 'new-week')); T0 -= 8 * 86400000;
  assert.throws(() => P.award(acc.address, 1.5, 'bug', 'x')); assert.throws(() => P.award('0x12', 5, 'bug', 'x')); assert.throws(() => P.award(acc.address, 5, 'Bad Act', 'x'));
});

await t('levels and the board: 500 -> level 1, 2000 -> level 2; the board shows shortened addresses only', async () => {
  const P = mk(newDir());
  P.award(acc.address, 520, 'guide', 'a'); P.award(other.address, 2100, 'bug', 'b');
  assert.equal(P.summary(acc.address).level, 1); assert.equal(P.summary(other.address).level, 2); assert.equal(P.summary(other.address).next, null);
  const top = P.top(); assert.deepEqual(top.map(x => [x.rank, x.total, x.level]), [[1, 2100, 2], [2, 520, 1]]);
  assert.match(top[0].address, /^0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}$/); assert.ok(!JSON.stringify(top).includes(other.address.slice(10, 30)));
  assert.equal(P.summary(other.address).rank, 1);
});

await t('CLI: award, show and top write to the same ledger; refuses bad input and a missing DATA_DIR', () => {
  const dir = newDir(), run = a => execFileSync(process.execPath, [path.join(HERE, 'points-award.mjs'), ...a], { env: { ...process.env, DATA_DIR: dir, PASS_SECRET: 'x' }, encoding: 'utf8' });
  assert.match(run([acc.address, '250', 'bug', 'Reported', 'it']), /\+250 bug · total 250 · level 0/);
  assert.match(run(['--top']), /250\s+level 0/);
  assert.equal(JSON.parse(run(['--show', acc.address])).recent[0].note, 'Reported it');
  assert.throws(() => run([acc.address, 'abc', 'bug', 'x']));
  assert.throws(() => execFileSync(process.execPath, [path.join(HERE, 'points-award.mjs'), acc.address, '5', 'bug', 'x'], { env: { ...process.env, DATA_DIR: '' }, stdio: 'pipe' }));
});

await t('votes and early posts: level 1 votes and earns 10 points once per poll; level 2 sees early posts; below that, no', async () => {
  const dir = newDir(), P = mk(dir), news = path.join(dir, 'news.json');
  fs.writeFileSync(news, JSON.stringify({ v: 1, items: [{ id: 'a', kind: 'news', title: 'A' }, { id: 'e', kind: 'early', title: 'Early', tier: 'tide' }], polls: [{ id: 'q1', question: 'Next?', options: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }] }] }));
  const S = createPass({ PASS_SECRET: 's'.repeat(32), DATA_DIR: dir }, { now, newsFile: news });
  const pts = a => ({ address: a, level: P.levelOf(P.summary(a).total) });
  assert.equal((await S.vote('', { poll: 'q1', option: 'x' }, pts(acc.address))).body.error, 'no_pass', 'level 0 cannot vote');
  P.award(acc.address, 500, 'guide', 'q');
  const v = await S.vote('', { poll: 'q1', option: 'x' }, pts(acc.address)); assert.equal(v.status, 200); assert.equal(v.voter, acc.address);
  assert.ok(P.earn(v.voter, 'vote', 'q1')); assert.equal(P.earn(v.voter, 'vote', 'q1'), null);
  const n1 = S.news('', pts(acc.address)); assert.ok(n1.polls[0].tallies); assert.equal(n1.polls[0].yourVote, 'x'); assert.ok(!n1.items.some(x => x.id === 'e'), 'level 1: no early posts');
  P.award(acc.address, 1500, 'guide', 'q'); assert.ok(S.news('', pts(acc.address)).items.some(x => x.id === 'e'), 'level 2: early posts');
  assert.ok(!S.news('', null).items.some(x => x.id === 'e'));
});

await t('routes: link, me, top, vote with x-tide-points over HTTP; CORS allows the header; logs never carry an address', async () => {
  const dir = newDir(), ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop', logs = [];
  const P = mk(dir), S = createPass({ PASS_SECRET: 's'.repeat(32), DATA_DIR: dir }, { now });
  const srv = createServer({ env: { ALLOWED_ORIGINS: ORIGIN }, points: P, pass: S, now, log: (...a) => logs.push(a.join(' ')) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const pre = await fetch(base + '/points/me', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-headers': 'x-tide-points' } });
    assert.match(pre.headers.get('access-control-allow-headers'), /x-tide-points/);
    let r = await fetch(base + '/points/link', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(await proof(acc, T0, 'dddd3333eeee')) });
    const j = await r.json(); assert.equal(r.status, 200); assert.equal(j.total, 100);
    r = await fetch(base + '/points/me', { headers: { origin: ORIGIN, 'x-tide-points': j.token } }); assert.equal((await r.json()).total, 100);
    r = await fetch(base + '/points/top', { headers: { origin: ORIGIN } }); assert.equal((await r.json()).top[0].total, 100);
    P.award(acc.address, 500, 'guide', 'q');
    const polls = (await (await fetch(base + '/hub/news', { headers: { origin: ORIGIN, 'x-tide-points': j.token } })).json()).polls;
    if (polls.length) {
      r = await fetch(base + '/hub/vote', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-tide-points': j.token }, body: JSON.stringify({ poll: polls[0].id, option: polls[0].options[0].id }) });
      const v = await r.json(); assert.equal(r.status, 200, JSON.stringify(v)); assert.equal(v.earned, 10); assert.equal(v.voter, undefined, 'the voter address is not echoed');
    }
    r = await fetch(base + '/points/link', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }); assert.equal(r.status, 403);
    assert.ok(!logs.join('\n').toLowerCase().includes(acc.address.toLowerCase().slice(2, 20)), 'no address in logs');
  } finally { srv.close(); }
});

await t('quests: a team award with --ref, once per address; the summary lists done quests; the feed shows live quests only', async () => {
  const dir = newDir(), P = mk(dir), run = a => execFileSync(process.execPath, [path.join(HERE, 'points-award.mjs'), ...a], { env: { ...process.env, DATA_DIR: dir, PASS_SECRET: 'x' }, encoding: 'utf8', stdio: 'pipe' });
  assert.match(run([acc.address, '150', 'quest', 'Re-ran the proof', '--ref', 'proof-dry-run']), /\+150 quest/);
  assert.throws(() => run([acc.address, '150', 'quest', 'again', '--ref', 'proof-dry-run']), 'the same quest twice');
  assert.throws(() => run([acc.address, '150', 'quest', 'no ref']), 'a quest needs --ref');
  assert.match(run([acc.address, '-150', 'quest', 'Correction', '--ref', 'proof-dry-run']), /-150/, 'a correction is allowed');
  assert.deepEqual(mk(dir).summary(acc.address).quests, ['proof-dry-run']);
  const news = path.join(dir, 'news.json');
  fs.writeFileSync(news, JSON.stringify({ v: 1, items: [], polls: [], quests: [{ id: 'live', title: 'Live', pts: 100 }, { id: 'old', title: 'Old', pts: 100, until: '2026-01-01T00:00:00Z' }, { id: 'bad', title: 'Bad', pts: 'x' }] }));
  const S = createPass({ PASS_SECRET: 's'.repeat(32) }, { now, newsFile: news });
  assert.deepEqual(S.news('', null).quests.map(q => q.id), ['live']);
});
await t('invites: a code per linked address; counted only after real use (3+ transactions), for new addresses, capped; kept on disk', async () => {
  const dir = newDir(); let nonces = {};
  const fakeRpc = async (url, init) => { const b = JSON.parse(init.body); const n = nonces[url + '|' + b.params[0].toLowerCase()] || 0; return { json: async () => ({ result: '0x' + n.toString(16) }) }; };
  const rpcs = { a: 'https://a.example', b: 'https://b.example' };
  const P = createPoints({ PASS_SECRET: 's'.repeat(32), DATA_DIR: dir }, { now, fetch: fakeRpc, inviteRpcs: rpcs });
  const l1 = await P.link(await proof(acc, T0, '0a0a0a0a')); const code = l1.body.invites.code; assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal(P.inviteCode(acc.address), code, 'stable');
  const self = await P.link({ ...(await proof(acc, T0, '0b0b0b0b')), invite: code }); assert.equal(self.body.invite, 'not_counted', 'own code does not count');
  const l2 = await P.link({ ...(await proof(other, T0, '0c0c0c0c')), invite: code }); assert.equal(l2.body.invite, 'pending'); assert.equal(l2.body.total, 100, 'invitee: link points only, for now');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'invites.json'), 'utf8')).pending.length, 1);
  nonces['https://a.example|' + other.address.toLowerCase()] = 2; T0 += 2 * 3600000;
  assert.equal((await P.me(l1.body.token)).body.invites.counted, 0, '2 transactions: not yet');
  nonces['https://b.example|' + other.address.toLowerCase()] = 1; T0 += 2 * 3600000;
  const me1 = (await P.me(l1.body.token)).body; assert.equal(me1.invites.counted, 1); assert.equal(me1.total, 150, 'inviter +50');
  assert.equal(P.summary(other.address).total, 125, 'invitee +25');
  const again = await P.link({ ...(await proof(other, T0, '0d0d0d0d')), invite: code }); assert.equal(again.body.invite, 'not_counted', 'an address is invited once');
  const third = privateKeyToAccount('0x' + '33'.repeat(32));
  const l3 = await P.link({ ...(await proof(third, T0, '0e0e0e0e')), invite: 'ZZZZZZZZ' }); assert.equal(l3.body.invite, 'not_counted', 'unknown code');
  T0 -= 4 * 3600000;
});
await t('claims: an agent payment through Tide counts once, checked on chain (sender, tag, success, age); nothing else counts', async () => {
  const H = n => '0x' + String(n).repeat(64).slice(0, 64), txs = {};
  const put = (hash, o) => { txs[hash] = { from: acc.address, input: '0xa9059cbb' + '00'.repeat(64) + TIDE_TAG, blockNumber: '0x10', status: '0x1', ts: Math.floor(T0 / 1000) - 3600, ...o }; };
  put(H(1)); put(H(2), { from: other.address }); put(H(3), { input: '0xa9059cbb' + '00'.repeat(64) }); put(H(4), { status: '0x0' }); put(H(5), { ts: Math.floor(T0 / 1000) - 20 * 86400 });
  const fakeRpc = async (url, init) => { const b = JSON.parse(init.body), x = txs[String(b.params[0]).toLowerCase()];
    const res = b.method === 'eth_getTransactionByHash' ? (x ? { from: x.from, input: x.input, blockNumber: x.blockNumber } : null) : b.method === 'eth_getTransactionReceipt' ? (x ? { status: x.status } : null)
      : b.method === 'eth_getBlockByNumber' ? { timestamp: '0x' + (Object.values(txs)[0].ts).toString(16) } : null;
    if (b.method === 'eth_getBlockByNumber') { const tx = Object.values(txs).find(y => y.blockNumber === b.params[0] && y.cur); return { json: async () => ({ result: { timestamp: '0x' + (tx ? tx.ts : txs[H(1)].ts).toString(16) } }) }; }
    return { json: async () => ({ result: res }) }; };
  const P = createPoints({ PASS_SECRET: 's'.repeat(32), DATA_DIR: newDir() }, { now, fetch: fakeRpc, inviteRpcs: { base: 'https://base.example' } });
  const tok = (await P.link(await proof(acc, T0, '1f1f1f1f'))).body.token;
  const c = async (hash, chain = 'base') => { for (const k in txs) txs[k].cur = k === hash; txs[hash] && (txs[hash].blockNumber = '0x' + (Object.keys(txs).indexOf(hash) + 16).toString(16)); return P.claim(tok, { chain, hash }); };
  let r = await c(H(1)); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.earned, 5); assert.equal(r.body.total, 105);
  { const r2 = await c(H(1)); assert.equal(r2.body.error, 'claimed', 'once ' + JSON.stringify(r2)); }
  assert.equal((await c(H(2))).body.error, 'not_yours'); assert.equal((await c(H(3))).body.error, 'no_tag'); assert.equal((await c(H(4))).body.error, 'failed_tx'); assert.equal((await c(H(5))).body.error, 'too_old');
  assert.equal((await c(H(6))).body.error, 'not_found'); assert.equal((await c(H(1), 'solana')).body.error, 'bad_claim');
  assert.equal((await P.claim('p1.x.y', { chain: 'base', hash: H(1) })).status, 401);
});
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
