// Phone alerts through a Telegram bot. The owner links a wallet device with a one-time code (t.me/<bot>?start=<code>).
// When an agent asks above the line, the wallet sends a short alert; the owner can press Decline or Stop all agents on the phone.
// The phone can NEVER approve: those two actions only move to the safe side, so our server cannot make the wallet send anything.
// Env: TELEGRAM_BOT_TOKEN (from @BotFather; without it phone alerts are off), TELEGRAM_BOT_NAME (bot username, for the t.me link),
// DATA_DIR (telegram.json: device id -> key hash and chat id; no addresses, no wallet data).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CODE_TTL_MS = 15 * 60000;
export const NOTIFY_PER_MIN = 20;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').slice(0, n);

export function createTelegram(env = {}, opts = {}) {
  const now = opts.now || (() => Date.now()), fetchFn = opts.fetch || globalThis.fetch;
  const token = env.TELEGRAM_BOT_TOKEN ? String(env.TELEGRAM_BOT_TOKEN) : '', bot = String(env.TELEGRAM_BOT_NAME || '').replace(/^@/, '');
  const dataDir = opts.dataDir !== undefined ? opts.dataDir : env.DATA_DIR ? String(env.DATA_DIR) : null;
  const file = dataDir ? path.join(dataDir, 'telegram.json') : null;
  const live = !!(token && /^[A-Za-z0-9_]{3,40}$/.test(bot));
  let db = { devices: {} }; const queue = new Map(), alerts = new Map(), sent = new Map();
  if (file) { try { db = JSON.parse(fs.readFileSync(file, 'utf8')); if (!db.devices) db.devices = {}; } catch (e) { /* new */ } }
  const save = () => { if (!file) return; try { fs.mkdirSync(dataDir, { recursive: true }); const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, file); } catch (e) { /* memory only */ } };

  async function api(method, body) {
    const r = await fetchFn('https://api.telegram.org/bot' + token + '/' + method, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(35000) });
    const j = await r.json(); if (!j || !j.ok) throw new Error('telegram ' + method + ': ' + (j && j.description || r.status)); return j.result;
  }
  // x-tide-device: "<device id>.<device key>"; the server keeps only sha256(key)
  function auth(h) {
    const m = /^([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(String(h || '')); if (!m) return null;
    const d = db.devices[m[1]]; return d && d.keyHash === sha(m[2]) ? { id: m[1], d } : null;
  }
  const off = { status: 503, body: { error: 'not_configured', message: 'Phone alerts are not set up on this server.' } };
  const noDev = { status: 401, body: { error: 'no_device', message: 'Link this wallet to Telegram first.' } };

  // POST /tg/register { device, keyHash } -> { code, link } (also re-issues a code for a known device with the same key)
  function register(body) {
    if (!live) return off;
    const id = String(body && body.device || ''), kh = String(body && body.keyHash || '');
    if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(kh)) return { status: 400, body: { error: 'bad_device' } };
    const ex = db.devices[id]; if (ex && ex.keyHash !== kh) return { status: 409, body: { error: 'device_taken' } };
    const code = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x').slice(0, 12);
    db.devices[id] = { ...(ex || {}), keyHash: kh, code, codeExp: now() + CODE_TTL_MS, at: (ex && ex.at) || now() }; save();
    return { status: 200, body: { ok: true, code, link: 'https://t.me/' + bot + '?start=' + code, expiresAt: now() + CODE_TTL_MS } };
  }
  // GET /tg/status -> { linked }
  function status(h) { if (!live) return off; const a = auth(h); if (!a) return noDev; return { status: 200, body: { ok: true, linked: !!a.d.chat, bot } }; }
  // POST /tg/unlink: forget the chat (the device key stays, so it can link again)
  async function unlink(h) {
    if (!live) return off; const a = auth(h); if (!a) return noDev;
    const chat = a.d.chat; delete a.d.chat; save();
    if (chat) { try { await api('sendMessage', { chat_id: chat, text: 'This chat is no longer linked to your Tide Wallet.' }); } catch (e) { /* ignore */ } }
    return { status: 200, body: { ok: true } };
  }
  // POST /tg/notify { approvalId, agent, amount, asset, chain, kind, expiresAt } -> a message with Decline / Stop all buttons
  async function notify(h, b) {
    if (!live) return off; const a = auth(h); if (!a) return noDev; if (!a.d.chat) return { status: 409, body: { error: 'not_linked' } };
    const t = now(), w = (sent.get(a.id) || []).filter(x => t - x < 60000); if (w.length >= NOTIFY_PER_MIN) return { status: 429, body: { error: 'rate_limited' } };
    const apId = clean(b && b.approvalId, 60); if (!/^[\w.-]{1,60}$/.test(apId)) return { status: 400, body: { error: 'bad_request' } };
    const secs = Math.max(0, Math.round((Number(b.expiresAt) - t) / 1000));
    const what = b.kind === 'swap' ? 'swap ' + clean(b.amount, 20) + ' ' + clean(b.asset, 12) : 'pay ' + clean(b.amount, 20) + ' ' + clean(b.asset || 'USDC', 12);
    const text = clean(b.agent, 40) + ' asks to ' + what + (b.chain ? ' on ' + clean(b.chain, 30) : '') + '.\n' + (secs ? 'Answer within ' + secs + ' s. ' : '') + 'No answer = not sent.\nApproving is only in the wallet, in your browser.';
    const nid = crypto.randomBytes(6).toString('hex'); alerts.set(nid, { device: a.id, approvalId: apId, at: t });
    for (const [k, v] of alerts) if (t - v.at > 3600000) alerts.delete(k);
    try { await api('sendMessage', { chat_id: a.d.chat, text, reply_markup: { inline_keyboard: [[{ text: 'Decline', callback_data: 'd:' + nid }, { text: 'Stop all agents', callback_data: 's:' + nid }]] } }); }
    catch (e) { return { status: 502, body: { error: 'telegram_unreachable' } }; }
    w.push(t); sent.set(a.id, w);
    return { status: 200, body: { ok: true } };
  }
  // GET /tg/poll -> { actions: [{ type: 'decline', approvalId } | { type: 'stop_all' }] }, then cleared
  function poll(h) { if (!live) return off; const a = auth(h); if (!a) return noDev; const q = queue.get(a.id) || []; queue.delete(a.id); return { status: 200, body: { ok: true, actions: q } }; }

  // ---------- bot updates (long polling) ----------
  async function onUpdate(u) {
    if (u.message && typeof u.message.text === 'string') {
      const chat = u.message.chat && u.message.chat.id, m = /^\/start(?:\s+([A-Za-z0-9]{12}))?/.exec(u.message.text.trim());
      if (m && m[1]) {
        const id = Object.keys(db.devices).find(k => db.devices[k].code === m[1] && db.devices[k].codeExp > now());
        if (!id) return api('sendMessage', { chat_id: chat, text: 'This link has expired. Open Tide Wallet → Settings → Phone alerts and link again.' });
        const d = db.devices[id]; d.chat = chat; delete d.code; delete d.codeExp; save();
        return api('sendMessage', { chat_id: chat, text: 'Linked. When an agent asks above your line, you will see it here and can Decline it or Stop all agents. Approving stays in the wallet, in your browser.' });
      }
      if (m) return api('sendMessage', { chat_id: chat, text: 'Open Tide Wallet → Settings → Phone alerts to link this chat.' });
      return null;
    }
    const cq = u.callback_query; if (!cq) return null;
    const mm = /^([ds]):([0-9a-f]{12})$/.exec(String(cq.data || '')), al = mm && alerts.get(mm[2]);
    const fromChat = cq.message && cq.message.chat && cq.message.chat.id;
    if (!al || !db.devices[al.device] || db.devices[al.device].chat !== fromChat) return api('answerCallbackQuery', { callback_query_id: cq.id, text: 'This alert is no longer active.' });
    const q = queue.get(al.device) || []; q.push(mm[1] === 'd' ? { type: 'decline', approvalId: al.approvalId, at: now() } : { type: 'stop_all', at: now() }); queue.set(al.device, q.slice(-20));
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: mm[1] === 'd' ? 'Decline sent to your wallet.' : 'Stop all sent to your wallet.' });
    try { await api('editMessageReplyMarkup', { chat_id: fromChat, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (e) { /* old message */ }
    return null;
  }
  let offset = 0, running = false;
  async function loop() {
    if (!live || running) return; running = true;
    while (running) {
      try { const ups = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }); for (const u of ups) { offset = u.update_id + 1; try { await onUpdate(u); } catch (e) { /* one bad update */ } } }
      catch (e) { await new Promise(r => setTimeout(r, 5000)); }
    }
  }
  return { live, bot, register, status, unlink, notify, poll, onUpdate, start: () => { loop(); }, stop: () => { running = false; }, _db: () => db, _queue: queue };
}
