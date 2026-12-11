// Tide Wallet service worker (MV3). The engine lives here: vault, signing, RPC, rails, approvals inbox.
// Accepts commands only from the extension's own pages (side panel), not from sites and not from content scripts.
// Also here: the badge with the pending count, lighthouse system notifications (panel closed) and the window.tide bridge,
// which is registered only on sites the owner allowed (chrome.scripting); there are no static content_scripts.
import { createEngine } from './core/engine.js';
import { PANEL_METHODS } from './core/methods.js';
import { createChat } from './chat/service.js';
import HUB_FALLBACK from '../../server/chat-proxy/hub/news.json';

const area = a => ({ get: ks => chrome.storage[a].get(ks), set: o => chrome.storage[a].set(o), remove: ks => chrome.storage[a].remove(ks) });
// session storage is available only to trusted extension contexts (not content scripts)
try { chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }); } catch (e) { /* old Chrome: already the default */ }
// onWipe: full wipe (Forgot password -> Erase / another phrase, Settings -> Remove): besides the engine keys it erases the chat,
// everything else in storage.local and session, system notifications; the icon mode returns to the side panel.
// The site bridge is removed by the 'sites' [] event (syncSites); the badge clears in the port handler.
// mainnet prices: DefiLlama (coins.llama.fi, in CSP connect-src and host_permissions); request without the wallet address, batched by registry (engine.llamaCoins)
const E = createEngine({ store: area('local'), session: area('session'), onWipe: wipeAll, timelockSec: 60, priceFetch: (...a) => fetch(...a),
  // 0.3.0: the dollar price of the official TIDE from our server (/token: Pons price x ETH from DefiLlama), only for the signed, verified address
  tidePrice: async () => { const v = tideCache && Date.now() - tideCache.at < 120000 ? tideCache.v : await HUB['tide.token']();   // reuses the Hub's answer for 2 min: the server allows 20 requests a minute per IP
    return v && v.ok && v.status === 'live' && v.priceUsd > 0 ? { token: v.token, usd: v.priceUsd, at: v.at || Date.now(), stale: !!v.stale } : null; } });
async function wipeAll() {
  try { await C.wipe(); } catch (e) { /* */ }
  try { await chrome.storage.local.clear(); } catch (e) { /* */ }
  try { await chrome.storage.session.clear(); } catch (e) { /* */ }
  try { const all = Object.keys(await chrome.notifications.getAll()); await Promise.all(all.map(id => chrome.notifications.clear(id))); } catch (e) { /* */ }
  await applyUiMode();
}
// chat: our proxy URL is a build constant (build.mjs, CHAT_PROXY); empty = offline mode. The model key lives only on the server.
const CHAT_PROXY = typeof __CHAT_PROXY__ === 'string' ? __CHAT_PROXY__ : '';
// v6: chat history is encrypted with a key derived from the unlocked session phrase (E.chatKey); locked = no history
const C = createChat({ store: area('local'), proxyUrl: CHAT_PROXY, key: () => E.chatKey(), passToken: () => hubChatToken(),
  // v9: no offline mode in the extension. Dev builds only: e2e suites of the on-device parser set tm.devChatLocal (stripped from release builds)
  modelFirst: __DEV__ ? async () => (await chrome.storage.local.get('tm.devChatLocal'))['tm.devChatLocal'] !== true : true });
// ---------- Tide Hub (news, releases, Tide Pass link): the feed comes from the chat server (CHAT_PROXY/hub/news), cached in storage.local ----------
// Offline or without a server: the copy bundled at build time (early posts and polls stripped). The pass link is opt-in: E.passProof() signs a
// plain-text message with the holding account, the server checks it and the TIDE balance on Robinhood Chain and returns a pass token for 24 h.
// B10 (0.2.9): a feed entry with "below": "0.2.9" is for older versions only ("update before TIDE launches"); this version and newer drop it.
// "hidden": true keeps an entry on the server unpublished (the owner flips it once the store has the version). Older versions ignore both fields.
const verNum = v => String(v || '').split('.').slice(0, 3).map(x => Math.min(9999, parseInt(x, 10) || 0)).reduce((a, x) => a * 10000 + x, 0);
const MY_VER = (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return '0'; } })();
const forMe = x => x && x.hidden !== true && !(typeof x.below === 'string' && /^\d+\.\d+(\.\d+)?$/.test(x.below) && verNum(MY_VER) >= verNum(x.below));
const HUB_KEY = 'tm.hub';
let tideCache = null;
const fin = (x, max) => (typeof x === 'number' && isFinite(x) && x >= 0 && x <= max ? x : null);
function cleanTide(j) {
  if (!j || j.ok !== true) return null;
  if (j.status !== 'live') return { ok: true, status: 'soon' };
  if (typeof j.token !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(j.token)) return null;
  const sig = typeof j.sig === 'string' && /^[0-9a-f]{128}$/.test(j.sig) ? j.sig : null;
  const stage = ['curve', 'graduating', 'pool', 'token'].includes(j.stage) ? j.stage : 'token';
  const sym = typeof j.symbol === 'string' && /^[\w.$+-]{1,12}$/.test(j.symbol) ? j.symbol : 'TIDE';
  const quote = typeof j.quote === 'string' && /^[\w.$+-]{1,12}$/.test(j.quote) ? j.quote : 'ETH';
  const c = j.curve && typeof j.curve === 'object' ? { progress: fin(j.curve.progress, 1), raised: fin(j.curve.raised, 1e15), threshold: fin(j.curve.threshold, 1e15) } : null;
  const lo = j.token.toLowerCase();
  return { ok: true, status: 'live', token: j.token, sig, symbol: sym, stage, stack: j.stack === 'v2' || j.stack === 'v3' ? j.stack : null, quote,
    curve: stage === 'curve' && c && c.progress != null ? c : null, price: fin(j.price, 1e15), marketCap: fin(j.marketCap, 1e18), marketCapUsd: fin(j.marketCapUsd, 1e18), priceUsd: fin(j.priceUsd, 1e9),
    supply: fin(j.supply, 1e30), creatorTaxBps: Number.isInteger(j.creatorTaxBps) ? fin(j.creatorTaxBps, 10000) : null, stale: !!j.stale, at: fin(j.at, 1e15),
    links: { pons: 'https://ponsfamily.com/launchpad/' + lo, explorer: 'https://robinhoodchain.blockscout.com/token/' + j.token } };
}
// ---------- B9 (0.2.9): "TIDE is live", once. Set the first time the server gives a signed address that this wallet verified. ----------
// No price, no "buy": the Hub shows a banner until it is opened, the icon shows "NEW" (pending requests and trading sessions win).
const TIDE_LIVE_KEY = 'tm.tideLive', TIDE_WATCH_KEY = 'tm.tideWatchAt', TIDE_WATCH_MS = 15 * 60000;
const tideLiveGet = async () => { try { const o = (await chrome.storage.local.get(TIDE_LIVE_KEY))[TIDE_LIVE_KEY]; return o && typeof o === 'object' && typeof o.at === 'number' ? o : null; } catch (e) { return null; } };
async function tideLiveSeen(token) {
  const o = await tideLiveGet(); if (o && String(o.token).toLowerCase() === String(token).toLowerCase()) return;
  await chrome.storage.local.set({ [TIDE_LIVE_KEY]: { token, at: Date.now(), seen: false } }); badge();
}
// background check (minute alarm), at most every 15 min, only until the first verified "live"; the request carries nothing about the wallet
async function tideWatch() {
  if (!CHAT_PROXY || await tideLiveGet()) return;
  const last = (await chrome.storage.local.get(TIDE_WATCH_KEY))[TIDE_WATCH_KEY] || 0; if (Date.now() - last < TIDE_WATCH_MS) return;
  await chrome.storage.local.set({ [TIDE_WATCH_KEY]: Date.now() });
  try { await HUB['tide.token'](); } catch (e) { /* offline: next time */ }
}
const hubGet = async () => { try { const o = await chrome.storage.local.get(HUB_KEY); return o[HUB_KEY] && typeof o[HUB_KEY] === 'object' ? o[HUB_KEY] : {}; } catch (e) { return {}; } };
const hubSet = async v => { try { await chrome.storage.local.set({ [HUB_KEY]: v }); } catch (e) { /* storage full */ } };
async function hubLinkToken() { const h = await hubGet(); return h.link && h.link.expiresAt > Date.now() ? h.link.token : null; }
// the chat gets only the tier-only token (no address; the same for every holder of a tier that day). The pass token stays on the Hub routes.
async function hubChatToken() { const h = await hubGet(); return h.link && h.link.chat && h.link.chat.expiresAt > Date.now() ? h.link.chat.token : null; }
// Tide Points token (opt-in, one address, 30 days): sent only to the Hub routes (news, vote, points), never with chat messages
async function hubPointsToken() { const h = await hubGet(); return h.points && h.points.expiresAt > Date.now() ? h.points.token : null; }
const ptsHead = (pass, pts) => ({ ...(pass ? { 'x-tide-pass': pass } : {}), ...(pts ? { 'x-tide-points': pts } : {}) });
const FALLBACK_NEWS = { ...HUB_FALLBACK, banner: forMe(HUB_FALLBACK.banner) ? HUB_FALLBACK.banner : null, items: (HUB_FALLBACK.items || []).filter(x => !x.tier && forMe(x)), polls: (HUB_FALLBACK.polls || []).map(q => ({ id: q.id, question: q.question, options: q.options, until: q.until || null, tier: q.tier || 'tide' })), pass: { live: false, token: null, chain: 'robinhood', linked: null } };
// server points summary -> plain fields only (numbers clamped, notes cut)
function cleanPts(j) {
  const n = x => (Number.isFinite(Number(x)) ? Math.trunc(Number(x)) : 0), str = (x, m) => (typeof x === 'string' ? x.slice(0, m) : null);
  return { address: /^0x[0-9a-fA-F]{40}$/.test(String(j.address)) ? j.address : null, total: n(j.total), level: Math.max(0, Math.min(2, n(j.level))), rank: j.rank == null ? null : n(j.rank),
    next: j.next && typeof j.next === 'object' ? { level: n(j.next.level), min: n(j.next.min), left: Math.max(0, n(j.next.left)) } : null,
    recent: Array.isArray(j.recent) ? j.recent.slice(0, 10).map(x => ({ act: str(x && x.act, 24) || '', pts: n(x && x.pts), at: n(x && x.at), src: x && x.src === 'team' ? 'team' : 'auto', note: str(x && x.note, 140) })) : [],
    quests: Array.isArray(j.quests) ? j.quests.slice(0, 40).filter(x => typeof x === 'string' && /^[\w.-]{1,60}$/.test(x)) : [],
    invites: j.invites && typeof j.invites === 'object' && /^[A-Z2-9]{8}$/.test(String(j.invites.code)) ? { code: j.invites.code, pending: Math.max(0, n(j.invites.pending)), counted: Math.max(0, n(j.invites.counted)) } : null };
}
function cleanNews(n) {
  if (!n || typeof n !== 'object' || !Array.isArray(n.items)) return null;
  const str = (x, m) => typeof x === 'string' ? x.slice(0, m) : null, id = x => typeof x === 'string' && /^[\w.-]{1,60}$/.test(x) ? x : null;
  const items = n.items.filter(forMe).slice(0, 40).map(x => x && id(x.id) && str(x.title, 140) ? { id: x.id, kind: ['release', 'news', 'early'].includes(x.kind) ? x.kind : 'news', date: str(x.date, 10), title: str(x.title, 140), text: str(x.text, 600) || '',
    bullets: Array.isArray(x.bullets) ? x.bullets.slice(0, 10).map(b => str(b, 240)).filter(Boolean) : [], tier: id(x.tier) } : null).filter(Boolean);
  const polls = (Array.isArray(n.polls) ? n.polls : []).slice(0, 5).map(q => q && id(q.id) && str(q.question, 200) && Array.isArray(q.options) ? { id: q.id, question: str(q.question, 200), until: str(q.until, 30), tier: id(q.tier) || 'tide',
    options: q.options.slice(0, 8).map(o => o && id(o.id) && str(o.label, 80) ? { id: o.id, label: str(o.label, 80) } : null).filter(Boolean),
    tallies: q.tallies && typeof q.tallies === 'object' ? Object.fromEntries(Object.entries(q.tallies).filter(([k, v]) => id(k) && Number.isInteger(v) && v >= 0).slice(0, 8)) : null, yourVote: id(q.yourVote) } : null).filter(Boolean);
  const b = n.banner && typeof n.banner === 'object' && forMe(n.banner) && id(n.banner.id) ? { id: n.banner.id, kicker: str(n.banner.kicker, 40) || 'Tide Hub', title: str(n.banner.title, 80) || 'Tide Hub', text: str(n.banner.text, 160) || '' } : null;
  // banner slides: images shipped inside the package only (static/hub/…); the feed just picks which ones and their order
  const slides = (Array.isArray(n.slides) ? n.slides : []).slice(0, 6).map(x => x && id(x.id) && typeof x.img === 'string' && /^hub\/[\w-]{1,40}\.(webp|png)$/.test(x.img) ? { id: x.id, img: x.img, alt: str(x.alt, 200) || '' } : null).filter(Boolean);
  const p = n.pass && typeof n.pass === 'object' ? n.pass : {};
  const quests = (Array.isArray(n.quests) ? n.quests : []).slice(0, 10).map(q => q && id(q.id) && str(q.title, 80) && Number.isInteger(q.pts) ? { id: q.id, title: str(q.title, 80), text: str(q.text, 300) || '', how: str(q.how, 200), pts: Math.max(0, Math.min(100000, q.pts)), until: str(q.until, 30) } : null).filter(Boolean);
  const pts = n.points && typeof n.points === 'object' ? { level: Math.max(0, Math.min(2, Math.trunc(Number(n.points.level)) || 0)), canVote: n.points.canVote === true, early: n.points.early === true } : null;
  return { updated: str(n.updated, 10), banner: b, slides, items, polls, quests, points: pts, pass: { live: p.live === true, token: typeof p.token === 'string' && /^0x[0-9a-fA-F]{40}$/.test(p.token) ? p.token : null, sig: typeof p.sig === 'string' && /^[0-9a-f]{128}$/.test(p.sig) ? p.sig : null, linked: p.linked && typeof p.linked === 'object' && ['ripple', 'current', 'tide'].includes(p.linked.tier) ? { tier: p.linked.tier, expiresAt: Number(p.linked.expiresAt) || 0 } : null } };
}
async function hubPost(route, body, pass, pts) {
  const r = await fetch(CHAT_PROXY + route, { method: 'POST', headers: { 'content-type': 'application/json', ...ptsHead(pass, pts) }, body: JSON.stringify(body), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000) });
  let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ } return { status: r.status, j: j && typeof j === 'object' ? j : {} };
}
// ---------- phone alerts (Telegram, our server: telegram.mjs) ----------
// The wallet sends a short alert when an agent asks above the line; the phone can only Decline it or Stop all agents.
// Approving never comes from the phone. Device: a random id and key made here; the server keeps only the key's hash.
const TG_KEY = 'tm.tg';
const tgGet = async () => { try { const o = await chrome.storage.local.get(TG_KEY); return o[TG_KEY] && typeof o[TG_KEY] === 'object' ? o[TG_KEY] : {}; } catch (e) { return {}; } };
const tgSet = async v => { try { await chrome.storage.local.set({ [TG_KEY]: v }); } catch (e) { /* storage full */ } };
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function tgDevice() { const g = await tgGet(); if (g.device && g.key) return g; const d = { ...g, device: hex(crypto.getRandomValues(new Uint8Array(16))), key: hex(crypto.getRandomValues(new Uint8Array(32))) }; await tgSet(d); return d; }
async function tgFetch(route, o) {
  const g = await tgGet(); if (!g.device || !g.key) return { status: 401, j: {} };
  const r = await fetch(CHAT_PROXY + route, { method: o && o.body ? 'POST' : 'GET', headers: { 'x-tide-device': g.device + '.' + g.key, ...(o && o.body ? { 'content-type': 'application/json' } : {}) }, ...(o && o.body ? { body: JSON.stringify(o.body) } : {}), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  let j = null; try { j = await r.json(); } catch (e) { /* */ } return { status: r.status, j: j || {} };
}
let tgLoop = null;
async function tgPoll() {
  const g = await tgGet(); if (!CHAT_PROXY || !g.linked) return 0;
  let acts = []; try { const r = await tgFetch('/tg/poll'); if (r.status === 200 && Array.isArray(r.j.actions)) acts = r.j.actions; else if (r.status === 401) { await tgSet({ ...g, linked: false }); return 0; } } catch (e) { return 0; }
  for (const a of acts.slice(0, 20)) {
    if (a && a.type === 'stop_all') { try { await E.stopAllAgents(); note('tg-stop', { title: 'Stopped from your phone', message: 'Every agent is paused and waiting requests are cancelled.' }); } catch (e) { /* */ } }
    else if (a && a.type === 'decline' && typeof a.approvalId === 'string') { try { const r = await E.cancel(a.approvalId); if (r && r.ok) note('tg-dec-' + a.approvalId, { title: 'Declined from your phone', message: 'The request was cancelled. Nothing was sent.' }); } catch (e) { /* */ } }
  }
  return acts.length;
}
// while a request waits, check the phone every 5 s (at most 6 min); the minute alarm catches anything later
function tgWatch(id) { if (tgLoop) clearTimeout(tgLoop); const end = Date.now() + 6 * 60000; let after = 0; const step = async () => { await tgPoll(); const x = await E.peekRequest('approval', id).catch(() => null); if (!(x && x.status === 'pending') && !after) after = Date.now() + 30000; if (Date.now() < end && (!after || Date.now() < after)) tgLoop = setTimeout(step, 5000); else tgLoop = null; }; tgLoop = setTimeout(step, 5000); }
async function tgNotify(id) {
  const g = await tgGet(); if (!CHAT_PROXY || !g.linked) return;
  const x = await E.peekRequest('approval', id); if (!x || x.status !== 'pending') return;
  const a = x.action || {};
  try { await tgFetch('/tg/notify', { body: { approvalId: id, agent: x.agent, kind: a.type === 'swap' ? 'swap' : 'pay', amount: String(a.amount), asset: a.type === 'swap' ? a.from : a.asset || 'USDC', chain: CHAIN_NAME[a.chain] || a.chain || '', expiresAt: x.expiresAt } }); } catch (e) { /* phone alerts are best effort */ }
  tgWatch(id);
}
E.on('approval', d => { if (d && d.status === 'pending') tgNotify(d.id); });
const HUB = {
  async 'tg.state'() {
    if (!CHAT_PROXY) return { ok: true, server: false, linked: false };
    const g = await tgGet(); if (!g.device) return { ok: true, server: true, configured: null, linked: false };
    try { const r = await tgFetch('/tg/status'); if (r.status === 503) return { ok: true, server: true, configured: false, linked: false };
      const linked = r.status === 200 && r.j.linked === true; if (linked !== !!g.linked) await tgSet({ ...g, linked }); return { ok: true, server: true, configured: true, linked, bot: r.j.bot || null }; }
    catch (e) { return { ok: true, server: true, offline: true, linked: !!g.linked }; }
  },
  async 'tg.link'() {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE', message: 'This build has no assistant server.' };
    const d = await tgDevice(), kh = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(d.key))));
    try { const r = await fetch(CHAT_PROXY + '/tg/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: d.device, keyHash: kh }), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 503) return { ok: false, code: 'NOT_CONFIGURED', message: 'Phone alerts are not set up on the server yet.' };
      if (r.status !== 200 || typeof j.link !== 'string' || !/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9]{12}$/.test(j.link)) return { ok: false, code: 'ERR', message: 'Could not start the link. Try again.' };
      return { ok: true, link: j.link, expiresAt: j.expiresAt }; }
    catch (e) { return { ok: false, code: 'OFFLINE', message: 'The server is not reachable. Try again later.' }; }
  },
  async 'tg.unlink'() { try { await tgFetch('/tg/unlink', { body: {} }); } catch (e) { /* */ } const g = await tgGet(); await tgSet({ ...g, linked: false }); return { ok: true }; },
  // TIDE state for the Hub card: CHAT_PROXY/token (public chain data). Every field is checked; links are built here from the address.
  async 'tide.token'() {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE' };
    if (tideCache && Date.now() - tideCache.at < 30000) return tideCache.v;
    try {
      const r = await fetch(CHAT_PROXY + '/token', { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const v = cleanTide(await r.json()); if (!v) return { ok: false, code: 'ERR' };
      // 0.2.9: the address counts only with the owner's offline signature; otherwise the card says so and links nowhere
      if (v.token) { let s = null; try { s = await E._setPassToken(v.token, v.sig); } catch (e) { /* ignore */ } if (!s || !s.ok) { const u = { ok: true, status: 'unverified', token: v.token }; tideCache = { at: Date.now(), v: u }; return u; } }
      tideCache = { at: Date.now(), v }; if (v.status === 'live') await tideLiveSeen(v.token); return v;
    } catch (e) { return tideCache ? { ...tideCache.v, stale: true } : { ok: false, code: 'OFFLINE' }; }
  },
  async 'hub.news'(a) {
    const h = await hubGet(), fresh = h.news && Date.now() - (h.at || 0) < 10 * 60000 && !(a[0] && a[0].refresh);
    if (fresh) return { ok: true, news: h.news, at: h.at, cached: true, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY };
    let news = null;
    if (CHAT_PROXY) { try { const pt = await hubLinkToken(), pp = await hubPointsToken(); const r = await fetch(CHAT_PROXY + '/hub/news', { headers: ptsHead(pt, pp), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (r.ok) news = cleanNews(await r.json()); } catch (e) { /* offline */ } }
    if (news) { if (news.pass.token) { try { await E._setPassToken(news.pass.token, news.pass.sig); } catch (e) { /* ignore */ } } await hubSet({ ...h, news, at: Date.now() }); }
    const out = news || h.news || FALLBACK_NEWS, at = news ? Date.now() : h.at || null;
    // 0.3.0: the launch slide ("tide-live") shows only once this wallet has verified the signed TIDE address itself, so the feed may list it early
    const live = await tideLiveGet(), gated = out && Array.isArray(out.slides) ? { ...out, slides: out.slides.filter(x => x && (x.id !== 'tide-live' || live)) } : out;
    return { ok: true, news: gated, at, cached: !news, offline: !news, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY };
  },
  async 'hub.link'() {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE', message: 'This build has no assistant server.' };
    const pr = await E.passProof(); if (!pr || !pr.ok) return pr || { ok: false, code: 'ERR', message: 'Could not sign.' };
    try {
      const { status, j } = await hubPost('/pass/link', { message: pr.message, signature: pr.signature });
      if (status !== 200 || typeof j.token !== 'string') return { ok: false, code: String(j.error || 'ERR').toUpperCase(), message: j.message || 'The server did not accept the pass.' };
      const ct = typeof j.chatToken === 'string' && /^c1\.[A-Za-z0-9_-]{10,200}\.[A-Za-z0-9_-]{43}$/.test(j.chatToken) ? { token: j.chatToken, expiresAt: Number(j.chatExpiresAt) || Date.now() + 86400000 } : null;
      const h = await hubGet(); await hubSet({ ...h, at: 0, link: { token: j.token, tier: j.tier, expiresAt: Number(j.expiresAt) || Date.now() + 86400000, chat: ct } });
      return { ok: true, tier: j.tier, expiresAt: j.expiresAt };
    } catch (e) { return { ok: false, code: 'OFFLINE', message: 'The assistant server is not reachable. Try again later.' }; }
  },
  async 'hub.unlink'() { const h = await hubGet(); delete h.link; h.at = 0; await hubSet(h); return { ok: true }; },
  async 'hub.vote'(a) {
    const pt = await hubLinkToken(), pp = await hubPointsToken(); if (!pt && !pp) return { ok: false, code: 'NO_PASS', message: 'Link your Tide Pass or Tide Points first.' };
    const poll = String(a[0] || '').slice(0, 60), option = String(a[1] || '').slice(0, 60);
    try { const { status, j } = await hubPost('/hub/vote', { poll, option }, pt, pp); if (status !== 200) return { ok: false, code: String(j.error || 'ERR').toUpperCase(), message: j.message || 'The vote was not counted.' };
      const h = await hubGet(); h.at = 0; await hubSet(h); return { ok: true, tallies: j.tallies || null, option }; }
    catch (e) { return { ok: false, code: 'OFFLINE', message: 'The assistant server is not reachable. Try again later.' }; }
  },
  // ---------- Tide Points: link one address (signed message), read the total, level and the public board ----------
  async 'hub.points'() {
    if (!CHAT_PROXY) return { ok: true, server: false, linked: null, top: [] };
    const h = await hubGet(), pp = await hubPointsToken(); let linked = null, top = [];
    try {
      const get = async (route, head) => { const r = await fetch(CHAT_PROXY + route, { headers: head || {}, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) }); let j = null; try { j = await r.json(); } catch (e) { /* */ } return { status: r.status, j: j || {} }; };
      // agent payments through Tide from the linked address (ERC-8021 tag): the server checks each hash on chain; each hash is sent once
      if (pp && h.points && h.points.address) {
        const done = new Set(Array.isArray(h.claimed) ? h.claimed : []), mine = await E.pointsClaims(h.points.address, Date.now() - 14 * 86400000);
        for (const c of (Array.isArray(mine) ? mine : []).filter(x => !done.has(x.chain + ':' + x.hash)).slice(0, 10)) {
          try { const r = await hubPost('/points/claim', c, null, pp); if (r.status === 200 || r.status === 409 || r.status === 403 || r.status === 422) done.add(c.chain + ':' + c.hash); } catch (e) { break; }
        }
        h.claimed = [...done].slice(-300); await hubSet(h);
      }
      const [me, tb] = await Promise.all([pp ? get('/points/me', { 'x-tide-points': pp }) : Promise.resolve(null), get('/points/top')]);
      if (me && me.status === 200) { linked = cleanPts(me.j); await E._setPointsLevel(linked.level); }
      else if (me && me.status === 401) { delete h.points; await hubSet(h); await E._setPointsLevel(0); }
      top = Array.isArray(tb.j.top) ? tb.j.top.slice(0, 20).map(x => ({ rank: Number(x.rank) || 0, address: String(x.address || '').slice(0, 16), total: Number(x.total) || 0, level: Number(x.level) || 0 })) : [];
    } catch (e) { return { ok: true, server: true, offline: true, linked: h.points ? { address: h.points.address, total: h.points.total || 0, level: h.points.level || 0, expiresAt: h.points.expiresAt, cached: true } : null, top: [] }; }
    if (linked && h.points) { h.points = { ...h.points, total: linked.total, level: linked.level }; await hubSet(h); }
    return { ok: true, server: true, linked: linked ? { ...linked, expiresAt: h.points && h.points.expiresAt } : null, top };
  },
  async 'hub.pointsLink'(a) {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE', message: 'This build has no assistant server.' };
    const pr = await E.pointsProof(a[0] || null); if (!pr || !pr.ok) return pr || { ok: false, code: 'ERR', message: 'Could not sign.' };
    const invite = typeof a[1] === 'string' && /^[A-Za-z2-9]{8}$/.test(a[1].trim()) ? a[1].trim().toUpperCase() : null;
    try {
      const { status, j } = await hubPost('/points/link', { message: pr.message, signature: pr.signature, ...(invite ? { invite } : {}) });
      if (status !== 200 || typeof j.token !== 'string') return { ok: false, code: String(j.error || 'ERR').toUpperCase(), message: j.message || 'The server did not accept the link.' };
      const c = cleanPts(j), h = await hubGet(); await hubSet({ ...h, at: 0, points: { token: j.token, expiresAt: Number(j.expiresAt) || Date.now() + 30 * 86400000, address: c.address, total: c.total, level: c.level } });
      await E._setPointsLevel(c.level);
      return { ok: true, earned: Number(j.earned) || 0, invite: j.invite === 'pending' ? 'pending' : j.invite ? 'not_counted' : null, ...c };
    } catch (e) { return { ok: false, code: 'OFFLINE', message: 'The assistant server is not reachable. Try again later.' }; }
  },
  async 'hub.pointsUnlink'() { const h = await hubGet(); delete h.points; h.at = 0; await hubSet(h); await E._setPointsLevel(0); return { ok: true }; },
  async 'hub.seen'(a) { const h = await hubGet(); h.seen = String(a[0] || '').slice(0, 60); await hubSet(h); return { ok: true }; },
  // B9: the one-time "TIDE is live" (Hub banner + icon badge) is acknowledged here; the record stays (its time drives the "just launched" warning)
  async 'tide.liveSeen'() { const o = await tideLiveGet(); if (o && !o.seen) { await chrome.storage.local.set({ [TIDE_LIVE_KEY]: { ...o, seen: true } }); badge(); } return { ok: true }; },
  async 'hub.state'() { const h = await hubGet(), tl = await tideLiveGet(); return { ok: true, tideLive: tl ? { at: tl.at, seen: !!tl.seen } : null, seen: h.seen || null, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY }; }
};
// chat.send: the answer text goes to the panel in chunks (chat.delta event on the same port), the result as a normal reply
const CHAT = { 'chat.send': (a, port) => C.send(a[0], { onDelta: t => { try { port.postMessage({ ev: 'chat.delta', d: { text: t } }); } catch (e) { /* panel closed */ } }, onStage: st => { try { port.postMessage({ ev: 'chat.stage', d: { stage: st } }); } catch (e) { /* panel closed */ } } }), 'chat.history': () => C.history(), 'chat.clear': () => C.clear(), 'chat.dismiss': a => C.dismiss(a[0]),
  'chat.settings': () => C.settings(), 'chat.ackNotice': () => C.ackNotice(), 'chat.setOfflineOnly': a => C.setOfflineOnly(a[0] === true), 'chat.rate': a => C.rate(a[0], a[1] === undefined ? null : a[1]), 'chat.exportRatings': () => C.exportRatings(),
  'chat.digest': a => C.digest(a[0]), 'chat.digestState': a => C.digestState(a[0]) };

// the toolbar icon opens the side panel (default) or a popup; the owner chooses in the wallet menu (tm.uiMode)
async function applyUiMode() {
  try {
    const pop = (await chrome.storage.local.get('tm.uiMode'))['tm.uiMode'] === 'popup';
    await chrome.action.setPopup({ popup: pop ? 'sidepanel.html?mode=popup' : '' });
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !pop });
  } catch (e) { /* */ }
}
chrome.runtime.onInstalled.addListener(() => {
  applyUiMode();
  chrome.alarms.create('tm-tick', { periodInMinutes: 1 });
  syncSites();
});
chrome.runtime.onStartup.addListener(() => { applyUiMode(); syncSites(); });
// tm-tick once a minute: lighthouse timers, auto-lock and agent trading (plan steps, order price checks: E._tradeTick).
// Works only while the browser is open; a locked wallet executes nothing (no keys), steps wait and catch up once.
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tm-tick') { E.status(); E._tick().then(() => { badge(); sweepNotes(); return E._tradeTick(); }).catch(() => {}); tgPoll().catch(() => {}); tideWatch().catch(() => {}); } });
try { chrome.alarms.get('tm-tick').then(a => { if (!a) chrome.alarms.create('tm-tick', { periodInMinutes: 1 }); }, () => {}); } catch (e) { /* */ }
E.ready.then(() => E.status()).then(() => E._tick()).then(() => { badge(); syncSites(); }).catch(() => {});   // E.status(): also the trading session lease from session storage   // service worker start: stuck 'sending' -> 'unknown' on timeout; auto-lock and time-lock without the panel

// the extension's own page (side panel, or the same page in a tab). A content script's sender.url is the site address, so it does not pass.
const own = s => s && s.id === chrome.runtime.id && typeof s.url === 'string' && s.url.startsWith(chrome.runtime.getURL('')) && (!s.origin || s.origin === new URL(chrome.runtime.getURL('')).origin);

const ports = new Set();
const TRADE_KICK = new Set(['approvePlan', 'resumePlan', 'approveOrder', 'resumeOrder']);
const toPanels = (ev, d) => ports.forEach(p => { try { p.postMessage({ ev, d }); } catch (e) { /* panel closed */ } });
['state', 'activity', 'agent', 'approval', 'connect', 'rpc', 'sites', 'txstep', 'plan', 'order', 'session', 'balances'].forEach(ev => E.on(ev, d => toPanels(ev, d)));

// ---------- badge: how many requests wait for the owner (site connections + approvals above the threshold); red, 9+ ----------
// Trading session ("Run without me") with no pending requests: "▶" on teal and the tooltip "Agents trading until 18:40". Pending requests win: red number.
const hhmm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
// 0.3.0: one recount at a time, and a call during a recount runs one more after it. Before, two overlapping recounts could finish
// out of order: an older one (0 waiting) overwrote the newer "1" and the badge stayed empty while a request waited.
let badgeRun = null, badgeAgain = false;
function badge() {
  if (badgeRun) { badgeAgain = true; return badgeRun; }
  badgeRun = (async () => { try { do { badgeAgain = false; await badgeOnce(); } while (badgeAgain); } finally { badgeRun = null; } })();
  return badgeRun;
}
async function badgeOnce() {
  try {
    const n = await E.pendingCount(), ts = (E.getState() || {}).tradeSession || {};
    const run = !n && ts.active, tl = await tideLiveGet(), live = !n && !run && tl && !tl.seen;   // B9: "NEW" only when nothing else needs the badge
    await chrome.action.setBadgeText({ text: n ? (n > 9 ? '9+' : String(n)) : run ? '▶' : live ? 'NEW' : '' });
    await chrome.action.setBadgeBackgroundColor({ color: run || live ? '#1f9e8f' : '#e5484d' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setTitle({ title: ts.active ? 'Tide Wallet · agents trading until ' + hhmm(ts.until) : tl && !tl.seen ? 'Tide Wallet · TIDE is live: see Tide Hub' : 'Tide Wallet' });
  } catch (e) { /* */ }
}
['approval', 'connect', 'agent', 'plan', 'order', 'session', 'state'].forEach(ev => E.on(ev, () => badge()));

// ---------- lighthouse notifications: panel closed and an agent waits for a decision ----------
// Buttons go to the same E.approve / E.cancel (rails and lines are rechecked under guard); the notification body opens the panel on the inbox.
const NOTE = { ap: 'tm-ap-', cn: 'tm-cn-', msg: 'tm-msg-', pl: 'tm-pl-', od: 'tm-od-', dd: 'tm-dd-', ss: 'tm-ss-' };
const short = a => { a = String(a || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; };
const CHAIN_NAME = { 'base-sepolia': 'Base Sepolia', sepolia: 'Sepolia' };
const r2 = x => Math.round(Number(x) * 100) / 100;
const secText = s => (s >= 60 ? Math.round(s / 60) + ' min' : s + ' s');
async function note(id, o) {
  try { await chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), priority: 2, ...o }); } catch (e) { /* notifications disabled in the OS */ }
}
async function clearNote(id) { try { await chrome.notifications.clear(id); } catch (e) { /* */ } }
async function noteApproval(id) {
  const x = await E.peekRequest('approval', id); if (!x || x.status !== 'pending') return;
  const a = x.action || {}, net = CHAIN_NAME[a.chain] || a.chain || '';
  const what = a.type === 'swap' ? 'swap ' + a.amount + ' ' + a.from + ' → ' + a.to + ' (about $' + r2(a.usd) + ') on ' + net : 'pay ' + a.amount + ' ' + (a.asset || 'USDC') + ' to ' + short(a.to) + ' on ' + net;
  await note(NOTE.ap + id, { title: x.agent + ' asks for your approval', message: what + (a.what ? ' · ' + a.what : ''),
    contextMessage: (x.origin ? 'from ' + x.origin + ' · ' : '') + secText(x.timelockSec) + ' to answer, no answer = not sent',
    buttons: [{ title: 'Approve' }, { title: 'Cancel' }], requireInteraction: true });
  const left = x.expiresAt - Date.now(); if (left > 0 && left < 600000) setTimeout(() => sweepNotes(), left + 300);
}
async function noteConnect(id) {
  const x = await E.peekRequest('connect', id); if (!x) return;
  await note(NOTE.cn + id, { title: 'An agent site wants to connect', message: x.name + ' · ' + x.origin + (x.reason ? ' · “' + x.reason + '”' : ''),
    contextMessage: 'Approve = Careful rails (10 $ a day, ask above 5 $), access for 1 day, no addresses yet', buttons: [{ title: 'Approve · Careful' }, { title: 'Reject' }], requireInteraction: true });
}
E.on('approval', d => { if (!d) return; if (d.status === 'pending') { if (!ports.size) noteApproval(d.id); } else clearNote(NOTE.ap + d.id); });
E.on('connect', d => { if (!d) return; if (d.status === 'pending') { if (!ports.size) noteConnect(d.id); } else clearNote(NOTE.cn + d.id); });
// a plan or order waits for approval: only an "open the wallet" notification, no buttons; the plan breakdown is read in the panel
async function noteTrade(kind, id) {
  const x = await E.peekRequest(kind, id); if (!x || x.status !== 'pending') return;
  await note((kind === 'plan' ? NOTE.pl : NOTE.od) + id, { title: x.agent + (kind === 'plan' ? ' asks to approve a plan' : ' asks to approve an order'), message: x.text + (kind === 'plan' ? ' · budget ' + x.budget + ' USD' : ''),
    contextMessage: (x.origin ? 'from ' + x.origin + ' · ' : '') + 'open Tide Wallet to read and decide · no answer = nothing runs', requireInteraction: true });
}
E.on('plan', d => { if (!d) return; if (d.status === 'pending' && d.kind === 'plan') { if (!ports.size) noteTrade('plan', d.id); } else clearNote(NOTE.pl + d.id); });
E.on('order', d => { if (!d) return; if (d.status === 'pending' && d.kind === 'order') { if (!ports.size) noteTrade('order', d.id); } else clearNote(NOTE.od + d.id); });
E.on('agent', d => { if (d && d.event === 'drawdown') note(NOTE.dd + d.id, { title: 'Drawdown stop', message: 'An agent paused itself: the coins it trades fell ' + d.dropPct + ' % in 24 h.', contextMessage: 'Plans and orders wait until you turn the agent on in its card.' }); });
// trading session: every executed step and every new refusal of a covered plan / order, start and end, is a system notification.
// While the panel and the wallet are open, panel toasts are enough; wallet locked or no panel = notification.
const SS_END = { until: 'Time is up.', owner: 'You ended it.', stop_all: 'Stop all agents ended it.', done: 'No covered plan or order is running any more.', drawdown: 'A drawdown stop paused the agent.', refusals: 'A plan paused itself after 3 refusals in a row.', replaced: 'A new session replaced it.' };
let ssSeq = 0;
E.on('session', d => {
  if (!d || !d.event) return;
  const ctx = 'Trading session' + (d.until ? ' · until ' + hhmm(d.until) : '') + ' · each step goes through the rails';
  if (d.event === 'step' || d.event === 'refused') { if (d.locked || !ports.size) note(NOTE.ss + (++ssSeq), { title: d.title, message: d.message, contextMessage: ctx, priority: d.event === 'refused' ? 2 : 1 }); }
  else if (d.event === 'ended' && d.reason !== 'replaced') note(NOTE.ss + 'end', { title: 'Trading session ended', message: (SS_END[d.reason] || 'It ended.') + ' Keys are wiped; plans and orders wait until you unlock.', contextMessage: d.steps + ' step(s) ran · ' + d.refusals + ' refused', priority: 1 });
  else if (d.event === 'started') clearNote(NOTE.ss + 'end');
});
async function sweepNotes() {                                              // answered in the panel, timer expired, panic: the notification clears
  try {
    const all = Object.keys(await chrome.notifications.getAll());
    for (const nid of all) {
      if (nid.startsWith(NOTE.ap)) { const x = await E.peekRequest('approval', nid.slice(NOTE.ap.length)); if (!x || x.status !== 'pending' || Date.now() >= x.expiresAt) clearNote(nid); }
      else if (nid.startsWith(NOTE.cn)) { const x = await E.peekRequest('connect', nid.slice(NOTE.cn.length)); if (!x || Date.now() >= x.expiresAt) clearNote(nid); }
    }
  } catch (e) { /* */ }
}
E.on('agent', d => { if (d && (d.event === 'panic' || d.event === 'killed' || d.event === 'expired')) sweepNotes(); });
async function openPanel(view) {
  try { await chrome.storage.session.set({ 'tm.openView': { view, at: Date.now() } }); } catch (e) { /* */ }
  if (ports.size) { toPanels('open', { view }); return; }
  try { const w = await chrome.windows.getLastFocused(); await chrome.sidePanel.open({ windowId: w.id }); return; } catch (e) { /* needs a gesture or popup mode */ }
  try { await chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html?mode=tab') }); } catch (e) { /* */ }
}
async function onNoteButton(nid, i) {
  let r = null;
  if (nid.startsWith(NOTE.ap)) {
    const id = nid.slice(NOTE.ap.length);
    r = i === 0 ? await E.approve(id) : await E.cancel(id);
    await clearNote(nid);
    if (r && r.ok) { if (i === 0) await note(NOTE.msg + id, { title: 'Approved', message: 'Sent within the rails. Receipt in the agent card.' }); }
    else await note(NOTE.msg + id, { title: r && r.code === 'LOCKED' ? 'Unlock Tide Wallet to answer' : 'Not sent', message: (r && r.message) || 'Something went wrong. Nothing was sent.' });
    if (r && r.code === 'LOCKED') openPanel('inbox');
  } else if (nid.startsWith(NOTE.cn)) {
    const id = nid.slice(NOTE.cn.length), x = await E.peekRequest('connect', id);
    r = i === 0 ? await E.approveConnect(id, { create: { name: x ? x.name : undefined, template: 'careful', accessFor: '1d' } }) : await E.rejectConnect(id);
    await clearNote(nid);
    if (!r || !r.ok) await note(NOTE.msg + id, { title: r && r.code === 'LOCKED' ? 'Unlock Tide Wallet to answer' : 'Not connected', message: (r && r.message) || 'Something went wrong.' });
    if (r && r.code === 'LOCKED') openPanel('inbox');
  }
  badge();
  return r;
}
async function onNoteClick(nid) { await clearNote(nid); await openPanel(nid.startsWith(NOTE.cn) || nid.startsWith(NOTE.ss) ? 'home' : nid.startsWith(NOTE.dd) ? 'agents' : 'inbox'); }
try {
  chrome.notifications.onButtonClicked.addListener((nid, i) => { onNoteButton(nid, i); });
  chrome.notifications.onClicked.addListener(nid => { onNoteClick(nid); });
} catch (e) { /* no notifications API */ }
// e2e: a system notification cannot be clicked; the test calls the same handlers that sit on onButtonClicked / onClicked (extension contexts only)
self.tmNotes = { button: onNoteButton, click: onNoteClick };
// e2e: do not wait for the tm-tick alarm (once a minute); same E._tradeTick that chrome.alarms calls; service worker context only
self.tmTrade = { tick: () => E._tradeTick() };

// ---------- window.tide bridge: only on sites the owner allowed ("Connect this site") ----------
const SCRIPT_IDS = ['tm-inpage', 'tm-content'];
const REQUIRED_HP = new Set((chrome.runtime.getManifest().host_permissions || []));
let syncing = Promise.resolve();
function syncSites() { syncing = syncing.then(doSync, doSync); return syncing; }
async function doSync() {
  try {
    const sites = (await E.listSites()).map(s => s.origin), matches = sites.map(o => o + '/*');
    const have = await chrome.scripting.getRegisteredContentScripts({ ids: SCRIPT_IDS });
    if (!matches.length) { if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map(x => x.id) }); }
    else {
      const defs = [{ id: 'tm-inpage', js: ['inpage.js'], matches, runAt: 'document_start', world: 'MAIN', allFrames: false, persistAcrossSessions: true },
        { id: 'tm-content', js: ['content.js'], matches, runAt: 'document_start', allFrames: false, persistAcrossSessions: true }];
      if (have.length === SCRIPT_IDS.length) await chrome.scripting.updateContentScripts(defs);
      else { if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map(x => x.id) }); await chrome.scripting.registerContentScripts(defs); }
    }
    // Chrome permissions for sites no longer in the list are revoked (required ones from the manifest, RPC and dev localhost, are kept)
    const granted = ((await chrome.permissions.getAll()).origins || []).filter(p => !REQUIRED_HP.has(p) && !matches.includes(p));
    if (granted.length) await chrome.permissions.remove({ origins: granted }).catch(() => {});
  } catch (e) { /* scripting unavailable: sites will see window.tide after a restart */ }
}
E.on('sites', () => syncSites());
// panel: "Connect this site". The panel already requested the Chrome permission (owner gesture); here we check it, register the bridge
// and inject it into open tabs of this site right away (otherwise window.tide appears only after a page reload).
async function connectSite(origin) {
  let o; try { o = new URL(String(origin)).origin; } catch (e) { return { ok: false, code: 'BAD_ORIGIN', message: 'That is not a site address.' }; }
  let has = false; try { has = await chrome.permissions.contains({ origins: [o + '/*'] }); } catch (e) { /* */ }
  if (!has) return { ok: false, code: 'NO_PERMISSION', message: 'Chrome did not give Tide Wallet access to ' + o + '. Nothing changed.' };
  const r = await E.allowSite(o); if (!r.ok) return r;
  await syncSites();
  let injected = 0;
  try {
    const tabs = await chrome.tabs.query({ url: o + '/*' });
    for (const t of tabs) {
      try {
        // bridge first (content.js listens), then the provider: a page that calls window.tide right on tide#initialized does not lose the request
        await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js'], injectImmediately: true });
        await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['inpage.js'], world: 'MAIN', injectImmediately: true });
        injected++;
      } catch (e) { /* tab still loading or closed */ }
    }
  } catch (e) { /* */ }
  return { ok: true, origin: r.origin, injected };
}
const BG = { connectSite: a => connectSite(a[0]) };

// ---------- agent pages: window.tide -> content.js -> here ----------
// origin comes from Chrome (sender.origin / sender.url), not from the page's message.
const SITE = { tide_connect: 'siteConnect', tide_info: 'siteInfo', tide_propose: 'sitePropose', tide_status: 'siteStatus', tide_disconnect: 'siteDisconnect', tide_swap: 'siteSwap', tide_check: 'siteCheck',
  tide_plan: 'sitePlan', tide_plans: 'sitePlans', tide_plan_cancel: 'sitePlanCancel', tide_order: 'siteOrder', tide_orders: 'siteOrders', tide_order_cancel: 'siteOrderCancel', tide_report: 'siteReport', tide_x402: 'siteX402' };
function siteOrigin(s) {
  if (!s || s.id !== chrome.runtime.id || !s.tab || s.frameId !== 0) return null;          // top frame of the tab only
  try { return s.origin || new URL(s.url).origin; } catch (e) { return null; }
}
function onPage(port) {
  const origin = siteOrigin(port.sender);
  if (!origin) { port.disconnect(); return; }
  port.onMessage.addListener(async m => {
    if (!m || typeof m.id !== 'number') return;
    const fn = SITE[m.method]; let r;
    if (!fn) r = { ok: false, code: 'BAD_METHOD', message: 'Unknown method.' };
    else { try { r = await E[fn](origin, m.params && typeof m.params === 'object' ? m.params : {}); } catch (e) { r = { ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }; } }
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* tab closed */ }
  });
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name === 'tm-page') { onPage(port); return; }
  if (port.name !== 'tm-panel' || !own(port.sender)) { port.disconnect(); return; }
  ports.add(port);
  port.onDisconnect.addListener(() => ports.delete(port));
  port.onMessage.addListener(async m => {
    const kind = !m || typeof m.id !== 'number' ? null : Object.hasOwn(CHAT, m.method) ? 'chat' : Object.hasOwn(HUB, m.method) ? 'hub' : Object.hasOwn(BG, m.method) ? 'bg' : PANEL_METHODS.has(m.method) ? 'engine' : null;
    if (!kind) { port.postMessage({ id: m && m.id, r: { ok: false, code: 'BAD_ARG', message: 'Unknown method.' } }); return; }
    let r; const args = Array.isArray(m.args) ? m.args : [];
    try { r = kind === 'chat' ? await CHAT[m.method](args, port) : kind === 'hub' ? await HUB[m.method](args) : kind === 'bg' ? await BG[m.method](args) : await E[m.method].apply(null, args); } catch (e) { r = { ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }; }
    if (r && r.ok && (m.method === 'resetWallet' || m.method === 'eraseWallet' || (m.method === 'recoverVault' && r.replaced))) { await syncSites(); await badge(); }   // wallet erased: bridge removed, badge cleared
    if (m.method === 'stopAllAgents' && r && r.ok) { sweepNotes(); badge(); }
    if (r && r.ok && TRADE_KICK.has(m.method)) E._tradeTick().catch(() => {});   // plan / order approved: first step and price check right away, not in a minute
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* panel closed */ }
  });
});
