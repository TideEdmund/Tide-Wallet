// Tide Pass on the chat server: news feed for the wallet's Hub tab, opt-in pass link (signed message -> short-lived pass token),
// roadmap votes for the top tier, and the chat boost. No npm dependencies: signature recovery comes from lib/evm.mjs (bundled from viem).
// Env: PASS_TOKEN (TIDE on Robinhood Chain; empty = pass not live), PASS_RPC (default Robinhood Chain RPC), PASS_SECRET (HMAC key for pass tokens;
// without it a random key per process: tokens die on restart), DATA_DIR (writable folder for votes.json; without it votes live in memory only).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recoverMessageAddress, getAddress, isAddress } from './lib/evm.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Same thresholds as extension/src/core/pass.js (test-proxy.mjs checks they match). boost: chat perk level.
export const PASS_TIERS = [
  { id: 'ripple', minPct: 0.01, boost: 1, vote: false, early: false },
  { id: 'current', minPct: 0.1, boost: 2, vote: false, early: false },
  { id: 'tide', minPct: 0.5, boost: 3, vote: true, early: true }
];
export const passTier = id => PASS_TIERS.find(t => t.id === id) || null;
export const PASS_TTL_MS = 24 * 3600000;                       // a link is re-checked against the chain once a day
export const PROOF_MAX_AGE_MS = 10 * 60000;

export function tierFor(balance, supply) {
  if (typeof balance !== 'bigint' || typeof supply !== 'bigint' || supply <= 0n || balance <= 0n) return { pct: 0, tier: null };
  const pct = Number((balance * 100000000n) / supply) / 1e6; let tier = null;
  for (const t of PASS_TIERS) if (pct + 1e-12 >= t.minPct) tier = t.id;
  return { pct, tier };
}
// The exact text built by the wallet (pass.js proofMessage). Anything else is refused.
const PROOF_RE = /^Tide Pass\nLink this address to the Tide Wallet assistant\.\nThis is not a transaction and costs nothing\.\nAddress: (0x[0-9a-fA-F]{40})\nChain: Robinhood Chain\nTime: (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)\nNonce: ([0-9a-f]{8,64})$/;
export function parseProof(message) {
  const m = PROOF_RE.exec(String(message || '')); if (!m) return null;
  const t = Date.parse(m[2]); return Number.isFinite(t) ? { address: m[1], time: t, nonce: m[3] } : null;
}
const b64u = b => Buffer.from(b).toString('base64url');

export function createPass(env = {}, opts = {}) {
  const now = opts.now || (() => Date.now()), fetchFn = opts.fetch || globalThis.fetch;
  const token = isAddress(String(env.PASS_TOKEN || '')) ? getAddress(String(env.PASS_TOKEN)) : null;
  const rpc = String(env.PASS_RPC || 'https://rpc.mainnet.chain.robinhood.com');
  const secret = env.PASS_SECRET ? String(env.PASS_SECRET) : crypto.randomBytes(32).toString('hex');
  const dataDir = env.DATA_DIR ? String(env.DATA_DIR) : null;
  const newsFile = opts.newsFile || path.join(HERE, 'hub', 'news.json');
  const usedNonces = new Map();                                 // nonce -> time (replay guard for the 10-minute proof window)

  // ---------- chain reads (raw JSON-RPC eth_call, no library) ----------
  async function ethCall(data) {
    const r = await fetchFn(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: token, data }, 'latest'] }), signal: AbortSignal.timeout(10000) });
    const j = await r.json(); if (!j || typeof j.result !== 'string' || !/^0x[0-9a-f]*$/i.test(j.result)) throw new Error('rpc');
    return BigInt(j.result === '0x' ? 0 : j.result);
  }
  async function holding(address) {
    const pad = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
    const [bal, supply] = await Promise.all([ethCall('0x70a08231' + pad), ethCall('0x18160ddd')]);
    return tierFor(bal, supply);
  }

  // ---------- pass tokens: v1.<payload>.<hmac>; payload { a: address, t: tier, e: expiry } ----------
  const mac = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
  function issue(address, tier) { const e = now() + PASS_TTL_MS, p = b64u(JSON.stringify({ a: address, t: tier, e })); return { token: 'v1.' + p + '.' + mac('v1.' + p), expiresAt: e }; }
  function check(str) {
    const m = /^v1\.([A-Za-z0-9_-]{10,400})\.([A-Za-z0-9_-]{43})$/.exec(String(str || '')); if (!m) return null;
    const want = Buffer.from(mac('v1.' + m[1])), got = Buffer.from(m[2]);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    let p; try { p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch (e) { return null; }
    if (!p || !isAddress(String(p.a)) || !passTier(p.t) || !(p.e > now())) return null;
    return { address: p.a, tier: p.t, expiresAt: p.e };
  }

  // POST /pass/link { message, signature } -> { ok, tier, pct, token, expiresAt } | { error, message }
  async function link(body) {
    if (!token) return { status: 409, body: { error: 'not_live', message: 'The TIDE token is not live yet.' } };
    const pr = parseProof(body && body.message), sig = String(body && body.signature || '');
    if (!pr || !/^0x[0-9a-fA-F]{130}$/.test(sig)) return { status: 400, body: { error: 'bad_proof', message: 'This is not a Tide Pass message.' } };
    const t = now(); if (Math.abs(t - pr.time) > PROOF_MAX_AGE_MS) return { status: 400, body: { error: 'expired', message: 'The signed message is too old. Try again.' } };
    for (const [n, at] of usedNonces) if (t - at > PROOF_MAX_AGE_MS * 2) usedNonces.delete(n);
    if (usedNonces.has(pr.nonce)) return { status: 400, body: { error: 'replay', message: 'This message was already used. Try again.' } };
    let signer; try { signer = await recoverMessageAddress({ message: body.message, signature: sig }); } catch (e) { signer = null; }
    if (!signer || signer.toLowerCase() !== pr.address.toLowerCase()) return { status: 401, body: { error: 'bad_signature', message: 'The signature does not match the address.' } };
    usedNonces.set(pr.nonce, t); if (usedNonces.size > 10000) usedNonces.clear();
    let h; try { h = await holding(signer); } catch (e) { return { status: 502, body: { error: 'chain_unreachable', message: 'Robinhood Chain did not answer. Try again later.' } }; }
    if (!h.tier) return { status: 403, body: { error: 'no_tier', message: 'This address holds less than ' + PASS_TIERS[0].minPct + '% of TIDE.', pct: h.pct } };
    const out = issue(getAddress(signer), h.tier);
    return { status: 200, body: { ok: true, tier: h.tier, pct: h.pct, token: out.token, expiresAt: out.expiresAt } };
  }

  // ---------- votes: one per address per poll, top tier only ----------
  const votesFile = dataDir ? path.join(dataDir, 'votes.json') : null;
  let votes = {}; let persist = false;
  if (votesFile) { try { votes = JSON.parse(fs.readFileSync(votesFile, 'utf8')) || {}; persist = true; } catch (e) { try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(votesFile, '{}'); persist = true; } catch (e2) { persist = false; } } }
  function saveVotes() { if (!persist) return; try { const tmp = votesFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(votes)); fs.renameSync(tmp, votesFile); } catch (e) { /* read-only disk: keep in memory */ } }

  // ---------- news feed (hub/news.json, re-read at most every 30 s) ----------
  let newsCache = null, newsAt = 0;
  function readNews() {
    if (newsCache && now() - newsAt < 30000) return newsCache;
    try { newsCache = JSON.parse(fs.readFileSync(newsFile, 'utf8')); newsAt = now(); } catch (e) { newsCache = newsCache || { v: 1, items: [], polls: [] }; }
    return newsCache;
  }
  function tallies(poll) { const c = {}; for (const o of poll.options) c[o.id] = 0; for (const v of Object.values(votes[poll.id] || {})) if (c[v] != null) c[v]++; return c; }
  // GET /hub/news -> the feed; early posts and poll results only with a valid top-tier pass
  function news(passStr) {
    const n = readNews(), p = check(passStr), T = p ? passTier(p.tier) : null;
    const items = (Array.isArray(n.items) ? n.items : []).filter(x => x && (!x.tier || (T && PASS_TIERS.findIndex(t => t.id === T.id) >= PASS_TIERS.findIndex(t => t.id === x.tier))));
    const polls = (Array.isArray(n.polls) ? n.polls : []).map(q => ({ id: q.id, question: q.question, options: q.options, until: q.until || null, tier: q.tier || 'tide',
      ...(T && T.vote ? { tallies: tallies(q), yourVote: (votes[q.id] || {})[p.address.toLowerCase()] || null } : {}) }));
    return { v: 1, updated: n.updated || null, banner: n.banner || null, slides: Array.isArray(n.slides) ? n.slides.slice(0, 6) : [], items, polls, pass: { live: !!token, token, chain: 'robinhood', linked: p ? { tier: p.tier, expiresAt: p.expiresAt } : null } };
  }
  // POST /hub/vote { poll, option } + x-tide-pass
  function vote(passStr, body) {
    const p = check(passStr); if (!p) return { status: 401, body: { error: 'no_pass', message: 'Link your Tide Pass first.' } };
    if (!passTier(p.tier).vote) return { status: 403, body: { error: 'tier', message: 'Voting is for the Tide tier.' } };
    const q = (readNews().polls || []).find(x => x && x.id === (body && body.poll)); if (!q) return { status: 404, body: { error: 'no_poll', message: 'No such poll.' } };
    if (q.until && Date.parse(q.until) < now()) return { status: 409, body: { error: 'closed', message: 'This poll is closed.' } };
    if (!q.options.some(o => o.id === (body && body.option))) return { status: 400, body: { error: 'bad_option', message: 'No such option.' } };
    (votes[q.id] = votes[q.id] || {})[p.address.toLowerCase()] = body.option; saveVotes();
    return { status: 200, body: { ok: true, poll: q.id, option: body.option, tallies: tallies(q), persisted: persist } };
  }
  return { live: !!token, token, check, link, news, vote, issue, boostOf: s => { const p = check(s); return p ? passTier(p.tier).boost : 0; } };
}
