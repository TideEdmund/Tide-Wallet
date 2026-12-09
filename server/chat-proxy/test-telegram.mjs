// Phone alerts (telegram.mjs): link by code, alert with Decline / Stop all only (never Approve), callbacks queued for the device,
// foreign chats and wrong keys refused, unlink, off without a bot token, HTTP routes. Run: node test-telegram.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createTelegram } from './telegram.mjs';
import { createServer } from './server.mjs';

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n ', e && e.message); } };
let T0 = Date.parse('2026-12-09T12:00:00Z'); const now = () => T0;
const calls = []; let nextId = 1;
const fakeTg = async (url, init) => { const m = /\/bot[^/]+\/(\w+)$/.exec(url)[1], body = JSON.parse(init.body); calls.push({ m, body }); return { json: async () => ({ ok: true, result: m === 'getUpdates' ? [] : { message_id: nextId++ } }) }; };
const env = { TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_BOT_NAME: 'tide_test_bot' };
const dev = () => { const id = crypto.randomBytes(16).toString('hex'), key = crypto.randomBytes(32).toString('hex'); return { id, key, h: id + '.' + key, keyHash: crypto.createHash('sha256').update(key).digest('hex') }; };
const mk = dir => createTelegram(env, { now, fetch: fakeTg, dataDir: dir || fs.mkdtempSync(path.join(os.tmpdir(), 'tide-tg-')) });

await t('off without a bot token: every route says not configured', async () => {
  const T = createTelegram({}, { now, fetch: fakeTg }); assert.equal(T.live, false);
  assert.equal(T.register({}).status, 503); assert.equal(T.status('x').status, 503); assert.equal((await T.notify('x', {})).status, 503);
});
await t('link: register -> one-time code and t.me link; /start <code> links the chat; the code works once and expires', async () => {
  const T = mk(), d = dev();
  const r = T.register({ device: d.id, keyHash: d.keyHash }); assert.equal(r.status, 200); assert.match(r.body.link, /^https:\/\/t\.me\/tide_test_bot\?start=[A-Za-z0-9]{12}$/);
  assert.equal(T.status(d.h).body.linked, false);
  await T.onUpdate({ message: { chat: { id: 777 }, text: '/start ' + r.body.code } }); assert.equal(T.status(d.h).body.linked, true);
  assert.match(calls.at(-1).body.text, /Approving stays in the wallet/);
  await T.onUpdate({ message: { chat: { id: 888 }, text: '/start ' + r.body.code } }); assert.match(calls.at(-1).body.text, /expired/, 'a used code does not link another chat');
  const d2 = dev(), r2 = T.register({ device: d2.id, keyHash: d2.keyHash }); T0 += 16 * 60000;
  await T.onUpdate({ message: { chat: { id: 999 }, text: '/start ' + r2.body.code } }); assert.equal(T.status(d2.h).body.linked, false, 'expired code'); T0 -= 16 * 60000;
  assert.equal(T.register({ device: d.id, keyHash: dev().keyHash }).status, 409, 'another key cannot take a device');
  assert.equal(T.status(d.id + '.' + '0'.repeat(64)).status, 401, 'wrong key');
});
await t('alert: Decline and Stop all buttons only, no Approve; no addresses; callbacks reach the device queue once', async () => {
  const T = mk(), d = dev(); const { code } = T.register({ device: d.id, keyHash: d.keyHash }).body;
  await T.onUpdate({ message: { chat: { id: 4242 }, text: '/start ' + code } });
  const n = await T.notify(d.h, { approvalId: 'ap-1', agent: 'Proof agent', amount: '0.21', asset: 'USDC', chain: 'Ethereum', expiresAt: T0 + 60000, to: '0x' + 'ab'.repeat(20) });
  assert.equal(n.status, 200);
  const msg = calls.filter(c => c.m === 'sendMessage').at(-1);
  assert.equal(msg.body.chat_id, 4242); assert.match(msg.body.text, /Proof agent asks to pay 0\.21 USDC on Ethereum/); assert.match(msg.body.text, /Answer within 60 s/);
  assert.ok(!/0x[0-9a-f]{40}/i.test(msg.body.text), 'no address in the alert');
  const btns = msg.body.reply_markup.inline_keyboard.flat(); assert.deepEqual(btns.map(b => b.text), ['Decline', 'Stop all agents']); assert.ok(!btns.some(b => /approve/i.test(b.text)));
  const dec = btns[0].callback_data, stop = btns[1].callback_data;
  await T.onUpdate({ callback_query: { id: 'c0', data: dec, message: { chat: { id: 5555 }, message_id: 1 } } }); assert.deepEqual(T.poll(d.h).body.actions, [], 'a foreign chat is ignored');
  await T.onUpdate({ callback_query: { id: 'c1', data: dec, message: { chat: { id: 4242 }, message_id: 1 } } });
  await T.onUpdate({ callback_query: { id: 'c2', data: stop, message: { chat: { id: 4242 }, message_id: 1 } } });
  const acts = T.poll(d.h).body.actions; assert.deepEqual(acts.map(a => a.type), ['decline', 'stop_all']); assert.equal(acts[0].approvalId, 'ap-1');
  assert.deepEqual(T.poll(d.h).body.actions, [], 'cleared after poll');
  await T.onUpdate({ callback_query: { id: 'c3', data: 'a:' + dec.slice(2), message: { chat: { id: 4242 }, message_id: 1 } } }); assert.deepEqual(T.poll(d.h).body.actions, [], 'no other action exists');
  assert.equal((await T.notify(d.h, { approvalId: 'bad id!' })).status, 400);
});
await t('unlink, rate limit, and the device list survives a restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-tg-')), T = mk(dir), d = dev(); const { code } = T.register({ device: d.id, keyHash: d.keyHash }).body;
  await T.onUpdate({ message: { chat: { id: 31 }, text: '/start ' + code } });
  assert.equal(mk(dir).status(d.h).body.linked, true, 'kept on disk');
  assert.ok(!fs.readFileSync(path.join(dir, 'telegram.json'), 'utf8').includes(d.key), 'only the key hash is stored');
  for (let i = 0; i < 20; i++) assert.equal((await T.notify(d.h, { approvalId: 'a' + i, agent: 'x', amount: '1' })).status, 200);
  assert.equal((await T.notify(d.h, { approvalId: 'a21', agent: 'x', amount: '1' })).status, 429);
  assert.equal((await T.unlink(d.h)).status, 200); assert.equal(T.status(d.h).body.linked, false);
  assert.equal((await T.notify(d.h, { approvalId: 'a', agent: 'x' })).body.error, 'not_linked');
});
await t('routes: /tg/* need the allowed origin; CORS allows x-tide-device; logs carry no device id', async () => {
  const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop', logs = [], T = mk(), d = dev();
  const srv = createServer({ env: { ALLOWED_ORIGINS: ORIGIN }, telegram: T, now, log: (...a) => logs.push(a.join(' ')) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    let r = await fetch(base + '/tg/status', { method: 'OPTIONS', headers: { origin: ORIGIN } }); assert.match(r.headers.get('access-control-allow-headers'), /x-tide-device/);
    r = await fetch(base + '/tg/register', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ device: d.id, keyHash: d.keyHash }) }); assert.equal(r.status, 200);
    r = await fetch(base + '/tg/status', { headers: { origin: ORIGIN, 'x-tide-device': d.h } }); assert.equal((await r.json()).linked, false);
    r = await fetch(base + '/tg/register', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }); assert.equal(r.status, 403);
    assert.ok(!logs.join('\n').includes(d.id), 'no device id in logs');
  } finally { srv.close(); }
});
console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
