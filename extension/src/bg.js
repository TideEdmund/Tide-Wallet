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
const E = createEngine({ store: area('local'), session: area('session'), onWipe: wipeAll, timelockSec: 60, priceFetch: (...a) => fetch(...a) });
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
const C = createChat({ store: area('local'), proxyUrl: CHAT_PROXY, key: () => E.chatKey(), passToken: () => hubLinkToken(),
  // v9: no offline mode in the extension. Dev builds only: e2e suites of the on-device parser set tm.devChatLocal (stripped from release builds)
  modelFirst: __DEV__ ? async () => (await chrome.storage.local.get('tm.devChatLocal'))['tm.devChatLocal'] !== true : true });
// ---------- Tide Hub (news, releases, Tide Pass link): the feed comes from the chat server (CHAT_PROXY/hub/news), cached in storage.local ----------
// Offline or without a server: the copy bundled at build time (early posts and polls stripped). The pass link is opt-in: E.passProof() signs a
// plain-text message with the holding account, the server checks it and the TIDE balance on Robinhood Chain and returns a pass token for 24 h.
const HUB_KEY = 'tm.hub';
const hubGet = async () => { try { const o = await chrome.storage.local.get(HUB_KEY); return o[HUB_KEY] && typeof o[HUB_KEY] === 'object' ? o[HUB_KEY] : {}; } catch (e) { return {}; } };
const hubSet = async v => { try { await chrome.storage.local.set({ [HUB_KEY]: v }); } catch (e) { /* storage full */ } };
async function hubLinkToken() { const h = await hubGet(); return h.link && h.link.expiresAt > Date.now() ? h.link.token : null; }
const FALLBACK_NEWS = { ...HUB_FALLBACK, items: (HUB_FALLBACK.items || []).filter(x => !x.tier), polls: (HUB_FALLBACK.polls || []).map(q => ({ id: q.id, question: q.question, options: q.options, until: q.until || null, tier: q.tier || 'tide' })), pass: { live: false, token: null, chain: 'robinhood', linked: null } };
function cleanNews(n) {
  if (!n || typeof n !== 'object' || !Array.isArray(n.items)) return null;
  const str = (x, m) => typeof x === 'string' ? x.slice(0, m) : null, id = x => typeof x === 'string' && /^[\w.-]{1,60}$/.test(x) ? x : null;
  const items = n.items.slice(0, 40).map(x => x && id(x.id) && str(x.title, 140) ? { id: x.id, kind: ['release', 'news', 'early'].includes(x.kind) ? x.kind : 'news', date: str(x.date, 10), title: str(x.title, 140), text: str(x.text, 600) || '',
    bullets: Array.isArray(x.bullets) ? x.bullets.slice(0, 10).map(b => str(b, 240)).filter(Boolean) : [], tier: id(x.tier) } : null).filter(Boolean);
  const polls = (Array.isArray(n.polls) ? n.polls : []).slice(0, 5).map(q => q && id(q.id) && str(q.question, 200) && Array.isArray(q.options) ? { id: q.id, question: str(q.question, 200), until: str(q.until, 30), tier: id(q.tier) || 'tide',
    options: q.options.slice(0, 8).map(o => o && id(o.id) && str(o.label, 80) ? { id: o.id, label: str(o.label, 80) } : null).filter(Boolean),
    tallies: q.tallies && typeof q.tallies === 'object' ? Object.fromEntries(Object.entries(q.tallies).filter(([k, v]) => id(k) && Number.isInteger(v) && v >= 0).slice(0, 8)) : null, yourVote: id(q.yourVote) } : null).filter(Boolean);
  const b = n.banner && typeof n.banner === 'object' && id(n.banner.id) ? { id: n.banner.id, kicker: str(n.banner.kicker, 40) || 'Tide Hub', title: str(n.banner.title, 80) || 'Tide Hub', text: str(n.banner.text, 160) || '' } : null;
  // banner slides: images shipped inside the package only (static/hub/…); the feed just picks which ones and their order
  const slides = (Array.isArray(n.slides) ? n.slides : []).slice(0, 6).map(x => x && id(x.id) && typeof x.img === 'string' && /^hub\/[\w-]{1,40}\.(webp|png)$/.test(x.img) ? { id: x.id, img: x.img, alt: str(x.alt, 200) || '' } : null).filter(Boolean);
  const p = n.pass && typeof n.pass === 'object' ? n.pass : {};
  return { updated: str(n.updated, 10), banner: b, slides, items, polls, pass: { live: p.live === true, token: typeof p.token === 'string' && /^0x[0-9a-fA-F]{40}$/.test(p.token) ? p.token : null, linked: p.linked && typeof p.linked === 'object' && ['ripple', 'current', 'tide'].includes(p.linked.tier) ? { tier: p.linked.tier, expiresAt: Number(p.linked.expiresAt) || 0 } : null } };
}
async function hubPost(route, body, pass) {
  const r = await fetch(CHAT_PROXY + route, { method: 'POST', headers: { 'content-type': 'application/json', ...(pass ? { 'x-tide-pass': pass } : {}) }, body: JSON.stringify(body), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000) });
  let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ } return { status: r.status, j: j && typeof j === 'object' ? j : {} };
}
const HUB = {
  async 'hub.news'(a) {
    const h = await hubGet(), fresh = h.news && Date.now() - (h.at || 0) < 10 * 60000 && !(a[0] && a[0].refresh);
    if (fresh) return { ok: true, news: h.news, at: h.at, cached: true, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY };
    let news = null;
    if (CHAT_PROXY) { try { const pt = await hubLinkToken(); const r = await fetch(CHAT_PROXY + '/hub/news', { headers: pt ? { 'x-tide-pass': pt } : {}, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (r.ok) news = cleanNews(await r.json()); } catch (e) { /* offline */ } }
    if (news) { if (news.pass.token) { try { await E._setPassToken(news.pass.token); } catch (e) { /* ignore */ } } await hubSet({ ...h, news, at: Date.now() }); }
    const out = news || h.news || FALLBACK_NEWS, at = news ? Date.now() : h.at || null;
    return { ok: true, news: out, at, cached: !news, offline: !news, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY };
  },
  async 'hub.link'() {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE', message: 'This build has no assistant server.' };
    const pr = await E.passProof(); if (!pr || !pr.ok) return pr || { ok: false, code: 'ERR', message: 'Could not sign.' };
    try {
      const { status, j } = await hubPost('/pass/link', { message: pr.message, signature: pr.signature });
      if (status !== 200 || typeof j.token !== 'string') return { ok: false, code: String(j.error || 'ERR').toUpperCase(), message: j.message || 'The server did not accept the pass.' };
      const h = await hubGet(); await hubSet({ ...h, at: 0, link: { token: j.token, tier: j.tier, expiresAt: Number(j.expiresAt) || Date.now() + 86400000 } });
      return { ok: true, tier: j.tier, expiresAt: j.expiresAt };
    } catch (e) { return { ok: false, code: 'OFFLINE', message: 'The assistant server is not reachable. Try again later.' }; }
  },
  async 'hub.unlink'() { const h = await hubGet(); delete h.link; h.at = 0; await hubSet(h); return { ok: true }; },
  async 'hub.vote'(a) {
    const pt = await hubLinkToken(); if (!pt) return { ok: false, code: 'NO_PASS', message: 'Link your Tide Pass first.' };
    const poll = String(a[0] || '').slice(0, 60), option = String(a[1] || '').slice(0, 60);
    try { const { status, j } = await hubPost('/hub/vote', { poll, option }, pt); if (status !== 200) return { ok: false, code: String(j.error || 'ERR').toUpperCase(), message: j.message || 'The vote was not counted.' };
      const h = await hubGet(); h.at = 0; await hubSet(h); return { ok: true, tallies: j.tallies || null, option }; }
    catch (e) { return { ok: false, code: 'OFFLINE', message: 'The assistant server is not reachable. Try again later.' }; }
  },
  async 'hub.seen'(a) { const h = await hubGet(); h.seen = String(a[0] || '').slice(0, 60); await hubSet(h); return { ok: true }; },
  async 'hub.state'() { const h = await hubGet(); return { ok: true, seen: h.seen || null, link: h.link && h.link.expiresAt > Date.now() ? { tier: h.link.tier, expiresAt: h.link.expiresAt } : null, server: !!CHAT_PROXY }; }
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
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tm-tick') { E.status(); E._tick().then(() => { badge(); sweepNotes(); return E._tradeTick(); }).catch(() => {}); } });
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
async function badge() {
  try {
    const n = await E.pendingCount(), ts = (E.getState() || {}).tradeSession || {};
    const run = !n && ts.active;
    await chrome.action.setBadgeText({ text: n ? (n > 9 ? '9+' : String(n)) : run ? '▶' : '' });
    await chrome.action.setBadgeBackgroundColor({ color: run ? '#1f9e8f' : '#e5484d' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setTitle({ title: ts.active ? 'Tide Wallet · agents trading until ' + hhmm(ts.until) : 'Tide Wallet' });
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
  tide_plan: 'sitePlan', tide_plans: 'sitePlans', tide_plan_cancel: 'sitePlanCancel', tide_order: 'siteOrder', tide_orders: 'siteOrders', tide_order_cancel: 'siteOrderCancel', tide_report: 'siteReport' };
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
