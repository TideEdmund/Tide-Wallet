// Tide Points on the chat server: points for actions the server can check itself (an address link, a roadmap vote) and for work the team
// awards by hand (bug reports, quests). Points unlock product features only. No payouts, no conversion promised.
// Identity: an opt-in signed plain-text message from one account (like the Tide Pass link). Chat messages are never tied to it.
// Ledger: DATA_DIR/points.log, one JSON line per entry { id, a: address, act, pts, at, src: 'auto'|'team', ref, note }. Append-only and auditable:
// totals are always summed from the lines, never stored. The award CLI (points-award.mjs) appends to the same file; the server notices new lines.
// Env: DATA_DIR (without it the ledger lives in memory and is lost on restart), PASS_SECRET (HMAC key for points tokens, shared with the pass).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { recoverMessageAddress, getAddress, isAddress } from './lib/evm.mjs';

// What the server awards by itself. once: one entry per address ever; per: one entry per address per ref (a poll id).
export const POINT_RULES = {
  link: { pts: 100, once: true, label: 'Linked an address' },
  vote: { pts: 10, per: 'ref', label: 'Voted in a roadmap poll' },
  invite: { pts: 50, per: 'ref', label: 'An invite counted' },          // ref = the invited address
  invited: { pts: 25, once: true, label: 'Joined with an invite' },
  agent_pay: { pts: 5, per: 'ref', label: 'An agent paid through the rails' }   // ref = chain:hash, checked on chain (ERC-8021 'tide' tag)
};
// ERC-8021 schema 0 suffix the wallet appends to agent payments and swaps (extension engine.js ERC8021_SUFFIX)
export const TIDE_TAG = '74696465' + '04' + '00' + '80218021802180218021802180218021';
export const CLAIM_DAYS = 14;
// An invite counts when the invited address really uses a wallet: at least INVITE_TX outgoing transactions in total on these networks
// (nonce growth since the link), within INVITE_DAYS. An inviter gets at most INVITE_MAX counted invites per 30 days.
export const INVITE_TX = 3, INVITE_DAYS = 30, INVITE_MAX = 10;
export const INVITE_RPCS = { ethereum: 'https://ethereum-rpc.publicnode.com', base: 'https://mainnet.base.org', arbitrum: 'https://arb1.arbitrum.io/rpc', optimism: 'https://mainnet.optimism.io', polygon: 'https://polygon-bor-rpc.publicnode.com' };
export const WEEK_CAP = 300;                                    // automatic points per address per 7 days; team awards are not capped
// Levels unlock the same perks as the Tide Pass tiers, without holding TIDE (pass.js POINT_LEVELS mirrors these numbers).
export const POINT_LEVELS = [
  { level: 1, min: 500, name: 'Ripple by points' },
  { level: 2, min: 2000, name: 'Early access' }
];
export const POINTS_TTL_MS = 30 * 24 * 3600000;
export const PROOF_MAX_AGE_MS = 10 * 60000;
export const levelOf = total => POINT_LEVELS.reduce((l, x) => (total >= x.min ? x.level : l), 0);
export const shortAddr = a => String(a).slice(0, 6) + '…' + String(a).slice(-4);

// The exact text built by the wallet (pass.js pointsMessage). Anything else is refused.
const PROOF_RE = /^Tide Points\nLink this address to Tide Points\.\nThis is not a transaction and costs nothing\.\nAddress: (0x[0-9a-fA-F]{40})\nTime: (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)\nNonce: ([0-9a-f]{8,64})$/;
export function parsePointsProof(message) {
  const m = PROOF_RE.exec(String(message || '')); if (!m) return null;
  const t = Date.parse(m[2]); return Number.isFinite(t) ? { address: m[1], time: t, nonce: m[3] } : null;
}
const b64u = b => Buffer.from(b).toString('base64url');
const ACT_RE = /^[a-z][a-z0-9_-]{1,23}$/;

export function createPoints(env = {}, opts = {}) {
  const now = opts.now || (() => Date.now()), fetchFn = opts.fetch || globalThis.fetch;
  const inviteRpcs = opts.inviteRpcs || INVITE_RPCS;
  const secret = opts.secret || (env.PASS_SECRET ? String(env.PASS_SECRET) : crypto.randomBytes(32).toString('hex'));
  const dataDir = opts.dataDir !== undefined ? opts.dataDir : env.DATA_DIR ? String(env.DATA_DIR) : null;
  const file = dataDir ? path.join(dataDir, 'points.log') : null, invFile = dataDir ? path.join(dataDir, 'invites.json') : null;
  const usedNonces = new Map();
  let entries = [], size = -1, persist = false;

  if (file) { try { fs.mkdirSync(dataDir, { recursive: true }); if (!fs.existsSync(file)) fs.writeFileSync(file, ''); persist = true; } catch (e) { persist = false; } }
  // re-read the log when it grew (the CLI appended); a torn last line is skipped, never fatal
  function sync() {
    if (!persist) return;
    let st; try { st = fs.statSync(file); } catch (e) { return; }
    if (st.size === size) return;
    const out = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) { if (!line.trim()) continue; try { const x = JSON.parse(line); if (x && isAddress(String(x.a)) && Number.isInteger(x.pts)) out.push({ ...x, a: String(x.a).toLowerCase() }); } catch (e) { /* torn line */ } }
    entries = out; size = st.size;
  }
  function append(x) {
    const e = { id: crypto.randomBytes(6).toString('hex'), a: String(x.a).toLowerCase(), act: x.act, pts: x.pts, at: x.at || now(), src: x.src || 'auto', ...(x.ref ? { ref: String(x.ref).slice(0, 120) } : {}), ...(x.note ? { note: String(x.note).slice(0, 140) } : {}) };
    if (persist) { try { fs.appendFileSync(file, JSON.stringify(e) + '\n'); sync(); return e; } catch (err) { persist = false; } }
    entries.push(e); return e;
  }
  const of = a => { sync(); const k = String(a).toLowerCase(); return entries.filter(x => x.a === k); };
  const totalOf = list => list.reduce((s, x) => s + x.pts, 0);

  // automatic award by rule; refuses repeats and the weekly cap. Returns the entry or null.
  function earn(address, act, ref) {
    const r = POINT_RULES[act]; if (!r || !isAddress(String(address))) return null;
    const mine = of(address);
    if (r.once && mine.some(x => x.act === act)) return null;
    if (r.per === 'ref' && (!ref || mine.some(x => x.act === act && x.ref === String(ref)))) return null;
    const week = totalOf(mine.filter(x => x.src === 'auto' && now() - x.at < 7 * 86400000));
    const pts = Math.min(r.pts, Math.max(0, WEEK_CAP - week)); if (pts <= 0) return null;
    return append({ a: address, act, pts, ref, src: 'auto' });
  }
  // team award (CLI): any act name, positive or negative points (a correction), a note that is shown to the owner.
  // ref: e.g. a quest id; the same (act, ref) is awarded to one address once (a correction with negative points is always allowed).
  function award(address, pts, act, note, ref) {
    if (!isAddress(String(address))) throw new Error('bad address');
    if (!Number.isInteger(pts) || pts === 0 || Math.abs(pts) > 100000) throw new Error('points: a whole number, not zero');
    if (!ACT_RE.test(String(act))) throw new Error('act: lowercase word, e.g. bug, quest, guide');
    if (ref != null && !/^[\w.-]{1,60}$/.test(String(ref))) throw new Error('ref: letters, digits, . _ -');
    if (act === 'quest' && !ref) throw new Error('a quest award needs --ref <quest id>');
    if (ref && pts > 0 && of(address).some(x => x.act === act && x.ref === String(ref) && x.pts > 0)) throw new Error('already awarded: ' + act + ' ' + ref);
    return append({ a: getAddress(String(address)), act: String(act), pts, src: 'team', ref: ref || null, note: note ? String(note) : null });
  }

  // tokens: p1.<payload>.<hmac>; payload { a, e }. Only the address and an expiry; the level is read from the ledger each time.
  const mac = s => crypto.createHmac('sha256', secret).update('points:' + s).digest('base64url');
  function issue(address) { const e = now() + POINTS_TTL_MS, p = b64u(JSON.stringify({ a: getAddress(address), e })); return { token: 'p1.' + p + '.' + mac('p1.' + p), expiresAt: e }; }
  function check(str) {
    const m = /^p1\.([A-Za-z0-9_-]{10,300})\.([A-Za-z0-9_-]{43})$/.exec(String(str || '')); if (!m) return null;
    const want = Buffer.from(mac('p1.' + m[1])), got = Buffer.from(m[2]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    let p; try { p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch (e) { return null; }
    if (!p || !isAddress(String(p.a)) || !(p.e > now())) return null;
    return { address: getAddress(String(p.a)), expiresAt: p.e };
  }

  function summary(address) {
    const mine = of(address), total = totalOf(mine), level = levelOf(total), nx = POINT_LEVELS.find(x => x.min > total) || null;
    const ranked = leaders(1e9), rank = ranked.findIndex(x => x.key === String(address).toLowerCase());
    const quests = [...new Set(mine.filter(x => x.act === 'quest' && x.ref && x.pts > 0).map(x => x.ref))];
    return { address: getAddress(String(address)), total, level, next: nx ? { level: nx.level, min: nx.min, left: nx.min - total } : null, rank: rank >= 0 ? rank + 1 : null, quests,
      recent: mine.slice(-10).reverse().map(x => ({ act: x.act, pts: x.pts, at: x.at, src: x.src, note: x.note || (POINT_RULES[x.act] ? POINT_RULES[x.act].label : null) })) };
  }
  function leaders(n) {
    sync(); const t = new Map();
    for (const x of entries) t.set(x.a, (t.get(x.a) || 0) + x.pts);
    return [...t.entries()].filter(e => e[1] > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([key, total]) => ({ key, total }));
  }
  // public board: shortened addresses only
  const top = (n = 20) => leaders(n).map((x, i) => ({ rank: i + 1, address: shortAddr(getAddress(x.key)), total: x.total, level: levelOf(x.total) }));

  // POST /points/link { message, signature } -> { ok, token, expiresAt, ...summary }
  async function link(body) {
    const pr = parsePointsProof(body && body.message), sig = String(body && body.signature || '');
    if (!pr || !/^0x[0-9a-fA-F]{130}$/.test(sig)) return { status: 400, body: { error: 'bad_proof', message: 'This is not a Tide Points message.' } };
    const t = now(); if (Math.abs(t - pr.time) > PROOF_MAX_AGE_MS) return { status: 400, body: { error: 'expired', message: 'The signed message is too old. Try again.' } };
    for (const [k, at] of usedNonces) if (t - at > PROOF_MAX_AGE_MS * 2) usedNonces.delete(k);
    if (usedNonces.has(pr.nonce)) return { status: 400, body: { error: 'replay', message: 'This message was already used. Try again.' } };
    let signer; try { signer = await recoverMessageAddress({ message: body.message, signature: sig }); } catch (e) { signer = null; }
    if (!signer || signer.toLowerCase() !== pr.address.toLowerCase()) return { status: 401, body: { error: 'bad_signature', message: 'The signature does not match the address.' } };
    usedNonces.set(pr.nonce, t); if (usedNonces.size > 10000) usedNonces.clear();
    const wasLinked = of(signer).some(x => x.act === 'link');
    const first = earn(signer, 'link');
    const invited = body && body.invite ? await addInvite(String(body.invite).trim().toUpperCase(), signer, wasLinked) : false;
    const tk = issue(signer);
    return { status: 200, body: { ok: true, token: tk.token, expiresAt: tk.expiresAt, earned: first ? first.pts : 0, invite: body && body.invite ? (invited ? 'pending' : 'not_counted') : null, ...summary(signer), invites: inviteStats(signer) } };
  }
  // GET /points/me + x-tide-points
  async function me(str) {
    const p = check(str); if (!p) return { status: 401, body: { error: 'no_points', message: 'Link an address to Tide Points first.' } };
    try { await checkInvites(p.address); } catch (e) { /* a node did not answer: try next time */ }
    return { status: 200, body: { ok: true, expiresAt: p.expiresAt, ...summary(p.address), invites: inviteStats(p.address) } };
  }

  // ---------- invites ----------
  // code: 8 characters from an HMAC of the address (no list of codes is needed: the server recomputes them for linked addresses)
  const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function inviteCode(address) { const h = crypto.createHmac('sha256', secret).update('invite:' + String(address).toLowerCase()).digest(); let s = ''; for (let i = 0; i < 8; i++) s += ALPH[h[i] % ALPH.length]; return s; }
  function inviterOf(code) {
    if (!/^[A-Z2-9]{8}$/.test(String(code || ''))) return null; sync();
    for (const a of new Set(entries.filter(x => x.act === 'link').map(x => x.a))) if (inviteCode(a) === code) return a;
    return null;
  }
  let inv = { pending: [], done: [] };
  if (invFile) { try { inv = JSON.parse(fs.readFileSync(invFile, 'utf8')); if (!Array.isArray(inv.pending)) inv.pending = []; if (!Array.isArray(inv.done)) inv.done = []; } catch (e) { /* new file */ } }
  function saveInv() { if (!invFile || !persist) return; try { const tmp = invFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(inv)); fs.renameSync(tmp, invFile); } catch (e) { /* keep in memory */ } }
  async function nonceSum(address) {
    const vals = await Promise.all(Object.values(inviteRpcs).map(async url => {
      try { const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionCount', params: [address, 'latest'] }), signal: AbortSignal.timeout(10000) });
        const j = await r.json(); return typeof j.result === 'string' && /^0x[0-9a-f]+$/i.test(j.result) ? Number(BigInt(j.result)) : null; } catch (e) { return null; }
    }));
    return vals.every(v => v == null) ? null : vals.map(v => v || 0);
  }
  // a new link with someone's code: the invited address must be new to Tide Points and not the inviter
  async function addInvite(code, invitee, wasLinked) {
    const inviter = inviterOf(code); if (!inviter || wasLinked || inviter === invitee.toLowerCase()) return false;
    if (inv.pending.some(x => x.invitee === invitee.toLowerCase()) || inv.done.some(x => x.invitee === invitee.toLowerCase())) return false;
    inv.pending.push({ inviter, invitee: invitee.toLowerCase(), at: now(), base: await nonceSum(invitee), checked: 0 }); saveInv(); return true;
  }
  // count invites that reached real use; checked at most once an hour per invite, dropped after INVITE_DAYS
  async function checkInvites(address) {
    const k = String(address).toLowerCase(), t = now(); let ch = false;
    for (const x of inv.pending.slice()) {
      if (x.inviter !== k && x.invitee !== k) continue;
      if (t - x.at > INVITE_DAYS * 86400000) { inv.pending = inv.pending.filter(y => y !== x); ch = true; continue; }
      if (t - (x.checked || 0) < 3600000) continue;
      x.checked = t; ch = true;
      const cur = await nonceSum(x.invitee); if (!cur) continue;
      if (!x.base) { x.base = cur; continue; }
      const grown = cur.reduce((s, v, i) => s + Math.max(0, v - (x.base[i] || 0)), 0);
      if (grown < INVITE_TX) continue;
      const recent = of(x.inviter).filter(e => e.act === 'invite' && t - e.at < 30 * 86400000).length;
      if (recent < INVITE_MAX) earn(x.inviter, 'invite', x.invitee);
      earn(x.invitee, 'invited');
      inv.pending = inv.pending.filter(y => y !== x); inv.done.push({ inviter: x.inviter, invitee: x.invitee, at: x.at, counted: t });
    }
    if (ch) saveInv();
  }
  // POST /points/claim { chain, hash } + x-tide-points: an agent payment or swap through Tide, verified on chain:
  // sent from the linked address, carries the ERC-8021 tag, succeeded, not older than CLAIM_DAYS, not claimed before by anyone.
  async function rpc(url, method, params) {
    const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10000) });
    const j = await r.json(); if (!j || j.error) throw new Error('rpc'); return j.result;
  }
  async function claim(str, body) {
    const p = check(str); if (!p) return { status: 401, body: { error: 'no_points', message: 'Link an address to Tide Points first.' } };
    const chain = String(body && body.chain || ''), hash = String(body && body.hash || '').toLowerCase(), url = inviteRpcs[chain];
    if (!url || !/^0x[0-9a-f]{64}$/.test(hash)) return { status: 400, body: { error: 'bad_claim', message: 'Unknown network or transaction.' } };
    const ref = chain + ':' + hash; sync();
    if (entries.some(x => x.act === 'agent_pay' && x.ref === ref)) return { status: 409, body: { error: 'claimed', message: 'Already counted.' } };
    let tx, rc, blk;
    try { [tx, rc] = await Promise.all([rpc(url, 'eth_getTransactionByHash', [hash]), rpc(url, 'eth_getTransactionReceipt', [hash])]); if (tx && tx.blockNumber) blk = await rpc(url, 'eth_getBlockByNumber', [tx.blockNumber, false]); }
    catch (e) { return { status: 502, body: { error: 'chain_unreachable', message: 'The network did not answer. Try again later.' } }; }
    if (!tx || !rc || !blk) return { status: 404, body: { error: 'not_found', message: 'Transaction not found (yet).' } };
    if (String(tx.from).toLowerCase() !== p.address.toLowerCase()) return { status: 403, body: { error: 'not_yours', message: 'This transaction was not sent from the linked address.' } };
    if (!String(tx.input || '').toLowerCase().endsWith(TIDE_TAG)) return { status: 422, body: { error: 'no_tag', message: 'Not an agent payment through Tide.' } };
    if (rc.status !== '0x1') return { status: 422, body: { error: 'failed_tx', message: 'The transaction failed on chain.' } };
    if (now() - Number(BigInt(blk.timestamp)) * 1000 > CLAIM_DAYS * 86400000) return { status: 422, body: { error: 'too_old', message: 'Older than ' + CLAIM_DAYS + ' days.' } };
    const e = earn(p.address, 'agent_pay', ref);
    return { status: 200, body: { ok: true, earned: e ? e.pts : 0, ...summary(p.address) } };
  }
  const inviteStats = a => { const k = String(a).toLowerCase(); return { code: inviteCode(k), pending: inv.pending.filter(x => x.inviter === k).length, counted: inv.done.filter(x => x.inviter === k).length }; };

  sync();
  return { link, me, claim, check, earn, award, summary, top, levelOf, persisted: () => persist, file, issue, inviteCode, checkInvites };
}
