// DEMO ONLY. Replaces what a normal web page lacks: chrome.* (port to the service worker, storage) and the network.
// The engine is the real src/core/engine.js; instead of bg.js there is a thin copy of it here: the same ALLOWED list, the same port events.
// Imported FIRST in demo/entry.js, before src/panel.js (the panel calls chrome.runtime.connect right on load).
import { createEngine } from '../src/core/engine.js';
import { PANEL_METHODS } from '../src/core/methods.js';
import { createFakeNet, addDemoTokens, DEMO_PRICES, DEMO_MAINNET_SEED, createFakeLlama } from './fake-rpc.js';
import { createChat } from '../src/chat/service.js';
import { createNonEvmFake } from '../test/fakes/fake-nonevm.js';
import { makeAdapters } from '../src/core/nonevm/adapters.js';
import { NONEVM, TOKENS } from '../src/core/chains.js';

// ---------- chrome.storage.local / session: page memory only (no localStorage) ----------
function memArea() {
  const m = new Map(), copy = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  return {
    get: async ks => { const keys = ks == null ? [...m.keys()] : Array.isArray(ks) ? ks : [ks]; const o = {}; keys.forEach(k => { if (m.has(k)) o[k] = copy(m.get(k)); }); return o; },
    set: async o => { for (const k in o) m.set(k, copy(o[k])); },
    remove: async ks => { (Array.isArray(ks) ? ks : [ks]).forEach(k => m.delete(k)); },
    clear: async () => m.clear(),
    setAccessLevel: async () => {}
  };
}
const RUNTIME_ID = 'tidemark-demo';
const listeners = [];
const chromeShim = {
  runtime: {
    id: RUNTIME_ID,
    getURL: p => 'chrome-extension://' + RUNTIME_ID + '/' + String(p || '').replace(/^\//, ''),
    connect: info => connectPort(info && info.name),
    onConnect: { addListener: f => listeners.push(f) },
    lastError: undefined
  },
  storage: { local: memArea(), session: memArea() }
};
globalThis.chrome = chromeShim;

// ---------- engine: in-memory storage, fake network ----------
addDemoTokens();
const area = a => ({ get: ks => chrome.storage[a].get(ks), set: o => chrome.storage[a].set(o), remove: ks => chrome.storage[a].remove(ks) });
const QS = String(globalThis.location && globalThis.location.search || '');
// DEMO: Tide Pass. ?pass=ripple|current|tide|none|soon (default current). No TIDE contract exists: the engine's demo hook sets the tier.
import DEMO_NEWS from '../../server/chat-proxy/hub/news.json';
const DEMO_PASS = (/[?&]pass=(ripple|current|tide|none|soon)/.exec(QS) || [])[1] || 'current';
const DEMO_PASS_TOKEN = DEMO_PASS === 'soon' ? null : '0x' + '7e'.repeat(20);
const demoVotes = {}; let demoLink = null;
const HUB = {
  'hub.news': () => {
    const tier = demoLink && demoLink.tier, top = tier === 'tide';
    const items = DEMO_NEWS.items.filter(x => !x.tier || top);
    const polls = DEMO_NEWS.polls.map(q => ({ ...q, ...(top ? { tallies: Object.fromEntries(q.options.map((o, i) => [o.id, [41, 27, 18, 9][i] + (demoVotes[q.id] === o.id ? 1 : 0)])), yourVote: demoVotes[q.id] || null } : {}) }));
    return { ok: true, news: { ...DEMO_NEWS, items, polls, pass: { live: !!DEMO_PASS_TOKEN, token: DEMO_PASS_TOKEN, linked: demoLink } }, at: Date.now(), link: demoLink, server: !!DEMO_PASS_TOKEN };
  },
  'hub.link': async () => { const p = await E.getPass(); if (!p.tier) return { ok: false, code: 'NO_PASS', message: 'No Tide Pass tier on this wallet yet.' }; demoLink = { tier: p.tier, expiresAt: Date.now() + 86400000 }; return { ok: true, ...demoLink }; },
  'hub.unlink': () => { demoLink = null; return { ok: true }; },
  'hub.vote': a => { if (!demoLink || demoLink.tier !== 'tide') return { ok: false, code: 'TIER', message: 'Voting is for the Tide tier.' }; demoVotes[a[0]] = a[1]; return { ok: true }; },
  'hub.seen': () => ({ ok: true }), 'hub.state': () => ({ ok: true, link: demoLink, server: true })
};
let passSet = null;   // which engine got the demo tier (seedDemo swaps E)
async function demoPassOn() { if (passSet === E || DEMO_PASS === 'soon') return; passSet = E; await E._demoPass(DEMO_PASS === 'none' ? null : DEMO_PASS); }
const MAINNET_DEMO = /[?&]mainnet=1/.test(QS);   // sample balance on Base (mainnet send screen)
// ?chain=base: sample agents, plans and orders live on that mainnet instead of Base Sepolia (screenshots for the docs), with a larger sample balance
const DEMO_CHAIN = (QS.match(/[?&]chain=([a-z0-9-]{2,24})/) || [])[1] || 'base-sepolia';
const SEED = DEMO_CHAIN !== 'base-sepolia' ? { [DEMO_CHAIN]: { native: '0.5', USDC: '250' } } : MAINNET_DEMO ? DEMO_MAINNET_SEED : null;
const { rpc, nets: FAKE_NETS, fundMainnet, setPrice: setDemoPrice, receive: demoReceive } = createFakeNet(SEED ? { mainnetSeed: SEED } : {});
globalThis.tmDemoFundMainnet = fundMainnet;
globalThis.tmDemoReceive = demoReceive;            // DEMO ONLY: tmDemoReceive('base-sepolia', 'USDC', address, '12.5'): coins arrive from outside
// DEMO ONLY (tools/store-assets.cjs): zero the testnet sample coins so the "All networks" frame shows mainnets only
globalThis.tmDemoEmptyTestnets = () => Object.keys(FAKE_NETS).filter(id => /sepolia/.test(id)).forEach(id => FAKE_NETS[id].bal.clear());
// DEMO ONLY: DefiLlama mainnet prices come from local samples (createFakeLlama); the demo never calls coins.llama.fi
const LLAMA = createFakeLlama(); globalThis.tmDemoLlama = LLAMA.stats;
// DEMO ONLY: Bitcoin / Solana / Tron / Stellar nodes in memory (test/fakes/fake-nonevm.js): any address gets a sample balance, sends are really signed and verified
const NXF = createNonEvmFake({ seedAll: 'first' }), NX = makeAdapters(NONEVM, id => TOKENS[id], { fetch: NXF.fetch }); globalThis.tmDemoNonEvm = NXF.state;                                   // DEMO ONLY: sample mainnet balance (check-demo)
// DEMO ONLY: 20,000 PBKDF2 iterations instead of 600,000 so the demo password is accepted instantly. The extension uses 600,000 (vault.js).
// onWipe, like wipeAll in bg.js: chat, the rest of storage and notification toasts are erased together with the wallet
// DEMO: E is let, not const: the "Sample agents" button builds demo data "in the past" with a separate engine with shifted clocks and swaps E (see seedDemo below)
const onWipe = async () => { try { await C.wipe(); } catch (e) { /* */ } await chrome.storage.local.clear(); await chrome.storage.session.clear(); [...NOTES.keys()].forEach(dropNote); };
let E = createEngine({ store: area('local'), session: area('session'), rpc, nonevm: NX, kdfIterations: 20000, refPrices: DEMO_PRICES, priceFetch: LLAMA.fetch, demoHooks: true, timelockSec: 60, passToken: DEMO_PASS_TOKEN,
  onWipe: async () => { try { await C.wipe(); } catch (e) { /* */ } await chrome.storage.local.clear(); await chrome.storage.session.clear(); [...NOTES.keys()].forEach(dropNote); } });
// DEMO: chat without a server (proxyUrl empty), always offline mode, no network
// ?chat=online (screenshots of the first-message notice): the chat believes a server is configured, but its fetch always fails, so every answer is still offline and nothing leaves the page
const CHAT_ONLINE = /[?&]chat=online/.test(QS);
const C = createChat({ store: area('local'), proxyUrl: CHAT_ONLINE ? 'https://chat.invalid' : '', key: () => E.chatKey(), fetch: CHAT_ONLINE ? () => Promise.reject(new TypeError('offline preview')) : undefined });
// chat.send: the answer text goes to the panel in chunks (chat.delta event on the same port), the result as a normal reply
const CHAT = { 'chat.send': (a, port) => C.send(a[0], { onDelta: t => { try { port.postMessage({ ev: 'chat.delta', d: { text: t } }); } catch (e) { /* panel closed */ } }, onStage: st => { try { port.postMessage({ ev: 'chat.stage', d: { stage: st } }); } catch (e) { /* panel closed */ } } }), 'chat.history': () => C.history(), 'chat.clear': () => C.clear(), 'chat.dismiss': a => C.dismiss(a[0]),
  'chat.settings': () => C.settings(), 'chat.setOfflineOnly': a => C.setOfflineOnly(a[0] === true), 'chat.rate': a => C.rate(a[0], a[1] === undefined ? null : a[1]), 'chat.exportRatings': () => C.exportRatings(),
  'chat.digest': a => C.digest(a[0]), 'chat.digestState': a => C.digestState(a[0]) };

// ---------- tm-panel port: like chrome.runtime.connect, messages are serialized (JSON), answers are async ----------
function ev() { const fs = []; return { addListener: f => fs.push(f), removeListener: f => { const i = fs.indexOf(f); if (i >= 0) fs.splice(i, 1); }, fire: x => fs.slice().forEach(f => { try { f(x); } catch (e) { setTimeout(() => { throw e; }); } }) }; }
const wire = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
function connectPort(name) {
  const a = { name, onMessage: ev(), onDisconnect: ev() }, b = { name, onMessage: ev(), onDisconnect: ev(), sender: { id: RUNTIME_ID, url: chrome.runtime.getURL('sidepanel.html'), origin: 'chrome-extension://' + RUNTIME_ID } };
  let open = true;
  a.postMessage = m => { if (!open) throw new Error('Attempting to use a disconnected port object'); const x = wire(m); setTimeout(() => b.onMessage.fire(x), 0); };
  b.postMessage = m => { if (!open) throw new Error('Attempting to use a disconnected port object'); const x = wire(m); setTimeout(() => a.onMessage.fire(x), 0); };
  a.disconnect = () => { if (open) { open = false; b.onDisconnect.fire(b); } };
  b.disconnect = () => { if (open) { open = false; a.onDisconnect.fire(a); } };
  setTimeout(() => listeners.forEach(f => f(b)), 0);
  return a;
}

// ---------- copy of the handler from src/bg.js (panel port only); the method list is shared: src/core/methods.js ----------
const ALLOWED = PANEL_METHODS;
const own = s => s && s.id === chrome.runtime.id && typeof s.url === 'string' && s.url.startsWith(chrome.runtime.getURL(''));
const ports = new Set();
const toPorts = (e, d) => ports.forEach(p => { try { p.postMessage({ ev: e, d }); } catch (x) { /* panel closed */ } });
function wireEngine(eng) {                                                       // engine events -> panel port and demo notifications
  ['state', 'activity', 'agent', 'approval', 'connect', 'rpc', 'sites', 'txstep', 'plan', 'order', 'session', 'balances'].forEach(e => eng.on(e, d => toPorts(e, d)));
  eng.on('approval', onApproval);
  eng.on('session', onSession);
  eng.on('agent', d => { if (d && d.event === 'panic') [...NOTES.keys()].forEach(k => { if (k.startsWith('ap-')) dropNote(k); }); });
}

// ---------- DEMO: lighthouse system notification as a toast inside the page ----------
// In the extension bg.js shows chrome.notifications when the panel is closed. In the demo the panel is always open, so the same text
// and the same buttons are drawn as a card in the page corner; the buttons call E.approve / E.cancel, like the onButtonClicked handler in bg.js.
const NOTES = new Map();
function noteBox() {
  let b = document.getElementById('tmd-notes');
  if (!b) { b = document.createElement('div'); b.id = 'tmd-notes'; b.className = 'tmd-notes'; b.setAttribute('aria-live', 'polite'); b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'System notifications (demo)'); document.body.appendChild(b); }
  return b;
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function demoNote(id, o) {
  dropNote(id);
  const n = el('div', 'tmd-note'); n.setAttribute('data-tw', 'demo-note'); n.setAttribute('data-id', id);
  const head = el('div', 'tmd-note-h'); head.append(el('span', 'tmd-note-app', 'Tide Wallet'), el('span', 'tmd-note-tag', 'system notification · demo'));
  n.append(head, el('b', 'tmd-note-t', o.title), el('p', 'tmd-note-m', o.message), el('small', 'tmd-note-c', o.context || ''));
  if (o.buttons) {
    const row = el('div', 'tmd-note-btns');
    o.buttons.forEach((t, i) => { const b = el('button', 'tmd-note-b' + (i === 0 ? ' is-main' : ''), t); b.type = 'button'; b.setAttribute('data-tw', i === 0 ? 'demo-note-ok' : 'demo-note-no'); b.addEventListener('click', () => { o.onButton(i); }); row.append(b); });
    n.append(row);
  }
  noteBox().append(n); NOTES.set(id, n);
  if (o.ttl) setTimeout(() => dropNote(id), o.ttl);
}
function dropNote(id) { const n = NOTES.get(id); if (n) { n.remove(); NOTES.delete(id); } }
const short = a => { a = String(a || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; };
async function onApproval(d) {
  if (!d) return;
  if (d.status !== 'pending') { dropNote('ap-' + d.id); return; }
  const x = await E.peekRequest('approval', d.id); if (!x) return;
  const a = x.action || {}, net = a.chain === 'sepolia' ? 'Sepolia' : 'Base Sepolia';
  demoNote('ap-' + d.id, { title: x.agent + ' asks for your approval', message: a.type === 'swap' ? 'swap ' + a.amount + ' ' + a.from + ' → ' + a.to + ' on ' + net : 'pay ' + a.amount + ' USDC to ' + short(a.to) + ' on ' + net,
    context: x.timelockSec + ' s to answer, no answer = not sent', buttons: ['Approve', 'Cancel'],
    onButton: async i => { dropNote('ap-' + d.id); const r = i === 0 ? await E.approve(d.id) : await E.cancel(d.id); if (!r || !r.ok) demoNote('msg-' + d.id, { title: 'Not sent', message: (r && r.message) || 'Something went wrong.', ttl: 5000 }); else if (i === 0) demoNote('msg-' + d.id, { title: 'Approved', message: 'Sent within the rails. Receipt in the agent card.', ttl: 4000 }); } });
  const left = x.expiresAt - Date.now(); if (left > 0) setTimeout(() => dropNote('ap-' + d.id), left + 200);
}
// trading session: as in bg.js, every step and every new refusal of a covered plan / order and the session end give a system notification
const SS_END = { until: 'Time is up.', owner: 'You ended it.', stop_all: 'Stop all agents ended it.', done: 'No covered plan or order is running any more.', drawdown: 'A drawdown stop paused the agent.', refusals: 'A plan paused itself after 3 refusals in a row.' };
let ssSeq = 0;
const hhmm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function onSession(d) {
  if (!d || !d.event) return;
  if (d.event === 'step' || d.event === 'refused') demoNote('ss-' + (++ssSeq), { title: d.title, message: d.message, context: 'Trading session' + (d.until ? ' · until ' + hhmm(d.until) : '') + ' · wallet ' + (d.locked ? 'locked' : 'open'), ttl: 7000 });
  else if (d.event === 'ended' && d.reason !== 'replaced') demoNote('ss-end', { title: 'Trading session ended', message: (SS_END[d.reason] || 'It ended.') + ' Keys are wiped; plans and orders wait until you unlock.', context: d.steps + ' step(s) ran · ' + d.refusals + ' refused', ttl: 6000 });
}
wireEngine(E);
E.ready.then(() => E._tick()).catch(() => {});
setInterval(() => { E.status(); E._tick().then(() => E._tradeTick()).catch(() => {}); }, 60000);   // like chrome.alarms 'tm-tick' in bg.js (and agent trading)
const TRADE_KICK = new Set(['approvePlan', 'resumePlan', 'approveOrder', 'resumeOrder']);           // as in bg.js: approved = first step right away
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'tm-panel' || !own(port.sender)) { port.disconnect(); return; }
  ports.add(port);
  port.onDisconnect.addListener(() => ports.delete(port));
  port.onMessage.addListener(async m => {
    if (gate) await gate;                                                  // DEMO: while demo data is being built, the panel waits (the old engine must not write to storage)
    const isChat = m && Object.hasOwn(CHAT, m.method), isHub = m && Object.hasOwn(HUB, m.method);
    if (m && (m.method === 'getPass' || isHub)) await demoPassOn();
    if (!m || typeof m.id !== 'number' || (!isChat && !isHub && (!ALLOWED.has(m.method) || typeof E[m.method] !== 'function'))) { port.postMessage({ id: m && m.id, r: { ok: false, code: 'BAD_ARG', message: 'Unknown method.' } }); return; }
    let r; const args = Array.isArray(m.args) ? m.args : [];
    try { r = isChat ? await CHAT[m.method](args, port) : isHub ? await HUB[m.method](args) : await E[m.method].apply(null, args); } catch (e) { r = { ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }; }
    if (r && r.ok && TRADE_KICK.has(m.method)) E._tradeTick().catch(() => {});
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* panel closed */ }
  });
});

// ---------- DEMO: demo data for the chat and cards (the "Sample agents" row in the wallet menu, Demo group) ----------
// Three agents with sites and rails, a week of payments and refusals, two approval requests (5 minutes to answer).
// The past is built by the real engine with shifted clocks (now = Date.now() + skew) on the same storage; then its session
// gets a fresh expiry and it becomes the panel engine. Demo only: the extension has nothing like this.
let gate = null, skew = 0;
const DAY = 864e5, BOB = '0x8ba1f109551bD432803012645Ac136ddd64DBA72', DESK = '0x' + 'd47a'.repeat(10), GPU = '0x' + '6c9e'.repeat(10), PRESS = '0x' + '3f1b'.repeat(10), STRANGER = '0x' + '9b07'.repeat(10);
async function seedDemo() {
  if (gate) return { ok: false, code: 'BUSY', message: 'Sample data is loading.' };
  const st = await E.status(); if (!st.initialized || st.locked) return { ok: false, code: 'LOCKED', message: 'Create or unlock the demo wallet first.' };
  const have = await E.listAgents(); if (Array.isArray(have) && have.some(a => a.name === 'Shopping bot')) return { ok: false, code: 'DONE', message: 'Sample agents are already here.' };
  let open; gate = new Promise(r => { open = r; });
  try {
    const X = createEngine({ store: area('local'), session: area('session'), rpc, nonevm: NX, kdfIterations: 20000, refPrices: DEMO_PRICES, priceFetch: LLAMA.fetch, now: () => Date.now() + skew, onWipe, demoHooks: true, timelockSec: 60, passToken: DEMO_PASS_TOKEN });
    await X.ready;
    // session: the clock jumps forward, so the demo engine's session expiry is extended by "its" time (otherwise it would lock itself)
    const ses0 = await chrome.storage.session.get(null);
    const fresh = async () => { await X.lock(); for (const k in ses0) if (ses0[k] && typeof ses0[k] === 'object' && typeof ses0[k].until === 'number') ses0[k].until = Date.now() + skew + 15 * 60000; await chrome.storage.session.set(ses0); };
    // the agent day resets at 00:00 UTC: "today's" payments (ago) are always inside today's UTC day, "yesterday and earlier" (at) before its start,
    // so demo data (e.g. "$16.00 / $120.00 today") does not depend on the time of day, including around UTC midnight
    const midUtc = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
    const at = async (daysAgo, hour, min) => { const t = new Date(Date.now() - daysAgo * DAY); t.setHours(hour, min || 0, 0, 0); let ts = t.getTime(); if (daysAgo >= 1) ts = Math.min(ts, midUtc() - (daysAgo - 1) * DAY - 2 * 3600000); skew = Math.min(ts - Date.now(), -60000); await fresh(); };
    const ago = async mins => { const since = (Date.now() - midUtc()) / 60000, f = since > 100 ? 1 : Math.max(0, since - 1) / 100; skew = -mins * f * 60000; await fresh(); };
    const pay = (id, amount, to, o) => X.agentPropose({ agentId: id, type: 'pay', chain: DEMO_CHAIN, asset: 'USDC', amount, to, source: o && o.nosrc ? null : 'price feed', what: (o && o.what) || 'data feed' });
    const site = async (origin, create) => { await X.allowSite(origin); const r = await X.siteConnect(origin, { name: create.name }); const c = await X.approveConnect(r.requestId, { create: { ...create, realFunds: true } }); return c.agentId; };   // sample data: ?chain= may be a mainnet (simulated network)
    await at(7, 10);
    await X.saveContact({ name: 'Bob', address: BOB, chain: DEMO_CHAIN });
    const shop = await site('https://market.example', { name: 'Shopping bot', dailyLine: 120, approveAbove: 25, chains: [DEMO_CHAIN], allowlist: [{ chain: DEMO_CHAIN, address: DESK, label: 'Data desk' }, { chain: DEMO_CHAIN, address: GPU, label: 'Cloud GPU' }] });
    await X.updateAgent(shop, { perTxLimit: 60, weekLine: 400, timelockSec: 300 });
    const night = await site('https://watch.example', { name: 'Night watch', dailyLine: 25, approveAbove: 6, chains: [DEMO_CHAIN], allowlist: [{ chain: DEMO_CHAIN, address: BOB, label: 'Bob' }, { chain: DEMO_CHAIN, address: PRESS, label: 'News feed' }] });
    await X.updateAgent(night, { perTxLimit: 12, timelockSec: 300 });
    const res = (await X.createAgent({ name: 'Research', template: 'open', chains: [DEMO_CHAIN], allowlist: [{ chain: DEMO_CHAIN, address: DESK, label: 'Data desk' }] })).id;
    await X.updateAgent(res, { timelockSec: 60 });
    await at(6, 11); await pay(shop, 6, DESK);
    await at(5, 14); await pay(shop, 12, GPU, { what: 'GPU hour' });
    await at(4, 9); await pay(shop, 8, DESK); await pay(night, 3, PRESS, { what: 'news digest' });
    await at(3, 16); await pay(shop, 10, DESK); await pay(shop, 30, STRANGER, { what: 'new vendor' });
    await at(2, 10); await pay(shop, 40, DESK, { what: 'bulk data' }); await pay(night, 5, PRESS, { what: 'news digest' }); await pay(res, 30, DESK, { what: 'paper archive' });
    await at(1, 12); await X._tick(); await pay(shop, 9, DESK); await pay(shop, 70, GPU, { what: 'GPU day' }); await pay(night, 4, BOB, { what: 'tip' });
    await pay(res, 12, DESK, { what: 'dataset' }); await pay(res, 8, DESK, { what: 'dataset', nosrc: true });
    await X.pauseAgent(res);
    await ago(95); await pay(shop, 7, DESK); await pay(night, 5, PRESS, { what: 'news digest' });
    await ago(60); await pay(night, 4, BOB, { what: 'tip' }); await pay(night, 15, PRESS, { what: 'archive' });
    await ago(35); await pay(shop, 9, GPU, { what: 'GPU hour' }); await pay(night, 3, PRESS, { what: 'news digest' });
    await ago(20); await pay(shop, 5, DESK, { nosrc: true });
    await X.updateAgent(night, { accessFor: '7d' });
    // the demo engine's session gets a fresh expiry; from now on it is the panel engine (real time)
    skew = 0; await fresh();
    // two approval requests now: 45 USDC from Shopping bot (Cloud GPU, on the list but larger than usual) and 9 USDC from Night watch to contact Bob
    const r1 = await X.agentPropose({ agentId: shop, type: 'pay', chain: DEMO_CHAIN, asset: 'USDC', amount: 45, to: GPU, source: 'price feed', what: 'GPU burst' });
    const r2 = await X.agentPropose({ agentId: night, type: 'pay', chain: DEMO_CHAIN, asset: 'USDC', amount: 9, to: BOB, source: 'price feed', what: 'weekly tip' });
    E = X; wireEngine(E);
    return { ok: true, agents: [shop, night, res], approvals: [r1.approvalId, r2.approvalId].filter(Boolean) };
  } catch (e) { return { ok: false, code: 'ERR', message: 'Sample data did not load: ' + (e && e.message) }; }
  finally {
    skew = 0; const g = open; gate = null; g();
    ['agent', 'activity', 'approval', 'sites'].forEach(ev => toPorts(ev, { event: 'demo-seed' }));
    E.status().then(s => toPorts('state', s)).catch(() => {});
  }
}
globalThis.tmDemoSeed = seedDemo;
// ui6: the top bar "DEMO: simulated network" is gone; "Sample agents" is a row in the wallet menu (gear → Demo group).
// panel.js passes this array to wallet.js as host.demoActions; the result is a wallet toast and a demo system notification.
globalThis.TM_DEMO_ACTIONS = [{
  tw: 'demo-seed', label: 'Sample agents', sub: '3 agents, a week of history', done: 'Sample agents loaded',
  run: async () => {
    const r = await seedDemo();
    demoNote('seed', { title: r.ok ? 'Sample agents loaded' : 'Not loaded', message: r.ok ? 'Three agents, a week of payments and refusals, two requests waiting for you. Ask the chat: what\'s pending?' : r.message, ttl: 5000 });
    return r;
  }
}, {
  tw: 'demo-story', label: 'Play agent story', sub: 'Connect, pay, approve · 30 s', done: 'Agent story is playing',
  run: async () => { const g = globalThis.tmDemoStory(); await new Promise(r => setTimeout(r, 120)); return { ok: true, started: !!g }; }
}, {
  tw: 'demo-trading', label: 'Play trading story', sub: 'Plan, order, report · 60 s', done: 'Trading story is playing',
  run: async () => { const g = globalThis.tmDemoTrading(); await new Promise(r => setTimeout(r, 120)); return { ok: true, started: !!g }; }
}];

// ---------- DEMO: the "Story playing · Stop" bar: the story is visible and stops on any human press ----------
// The story switches screens by itself; so it does not look like "the UI moves on its own", a bar hangs on top, and any real press
// (not on the story itself) stops it: further steps do not touch the UI.
let storyCtl = null;
function storyBar(label) {
  if (storyCtl) storyCtl.stop('replaced');
  const ctl = { stopped: false, el: null, stop: null };
  const el = document.createElement('div'); el.className = 'tmd-story'; el.setAttribute('role', 'status'); el.setAttribute('data-tw', 'story-bar');
  el.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:999px;background:rgba(13,17,23,.96);border:1px solid rgba(127,227,255,.55);color:#e8edf2;font:600 12.5px/1.2 "Hanken Grotesk",Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45);max-width:calc(100vw - 16px)';
  const dot = document.createElement('i'); dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#7fe3ff;flex:none';
  const t = document.createElement('span'); t.textContent = label + ' playing'; t.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Stop'; b.setAttribute('data-tw', 'story-stop');
  b.style.cssText = 'min-height:30px;padding:0 12px;border-radius:999px;border:0;background:#fff;color:#05070a;font:inherit;cursor:pointer';
  el.append(dot, t, b);
  const onUser = e => { if (e.isTrusted) ctl.stop('user'); };
  ctl.stop = why => { if (ctl.stopped) return; ctl.stopped = why || 'user'; document.removeEventListener('pointerdown', onUser, true); document.removeEventListener('keydown', onUser, true); el.remove(); if (storyCtl === ctl) storyCtl = null; };
  setTimeout(() => { if (!ctl.stopped) { document.addEventListener('pointerdown', onUser, true); document.addEventListener('keydown', onUser, true); } }, 300);
  b.addEventListener('click', () => ctl.stop('user'));
  (document.body || document.documentElement).appendChild(el); ctl.el = el; storyCtl = ctl;
  return ctl;
}
class StoryStopped extends Error { constructor() { super('Story stopped'); this.code = 'STOPPED'; } }

// ---------- DEMO: "Play trading story" (Demo menu): the agent places a DCA plan -> the owner approves once -> a plan step through the rails ->
// limit order -> approval -> price (demo "DefiLlama" sample) falls to the trigger -> order executed -> price falls more (−14 % over 24 h)
// -> drawdown stop: the agent pauses itself -> Report tab. Prices are SAMPLES (fake-rpc setPrice); the demo makes no network calls. Not in the extension.
globalThis.tmDemoTradeLog = [];
async function playTrading() {
  const ctl = storyBar('Trading story');
  try { return await playTrading0(ctl); } catch (e) { if (e && e.code === 'STOPPED') return { ok: false, code: 'STOPPED', message: 'Stopped by you.' }; throw e; } finally { ctl.stop('done'); }
}
async function playTrading0(ctl) {
  const speed = Number(globalThis.TM_STORY_SPEED) || 1, log = s => { globalThis.tmDemoTradeLog.push(s); };
  const sleep = ms => new Promise((r, j) => setTimeout(() => ctl.stopped && ctl.stopped !== 'done' ? j(new StoryStopped()) : r(), Math.max(30, ms * speed)));
  const $ = s => document.querySelector(s), until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 80)); } return null; };
  const nav = async v => { if (ctl.stopped) throw new StoryStopped(); const b = $('[data-tw=nav-' + v + ']'); if (b) { b.click(); await sleep(500); } };
  const tickNow = async () => { for (let i = 0; i < 20; i++) { const r = await E._tradeTick(); if (!r || !r.busy) return r; await new Promise(q => setTimeout(q, 250)); } return null; };
  const price = (usd, ch24) => { setDemoPrice('ETH', usd, ch24); E._dropPriceCache(); };
  const st = await E.status(); if (!st.initialized || st.locked) return { ok: false, code: 'LOCKED', message: 'Create or unlock the demo wallet first.' };
  if (gate) return { ok: false, code: 'BUSY', message: 'Sample data is loading.' };
  globalThis.tmDemoTradeLog = [];
  price(3100, 1.72);
  const origin = DEMO_CHAIN !== 'base-sepolia' ? 'http://localhost:7417' : 'https://trader-' + Date.now().toString(36) + '.example';   // mainnet screenshots: the agent runs through the SDK bridge
  log('connect'); await E.allowSite(origin);
  const rq = await E.siteConnect(origin, { name: 'Trading agent', reason: 'DCA, a limit order, a drawdown stop' });
  const c = rq && rq.requestId ? await E.approveConnect(rq.requestId, { create: { name: 'Trading agent', template: 'open', realFunds: true, chains: [DEMO_CHAIN], allowlist: [{ chain: DEMO_CHAIN, address: DESK, label: 'Data desk' }] } }) : null;
  if (!c || !c.ok) return { ok: false, code: 'ERR', message: (c && c.message) || 'The trading agent was not connected.' };
  const id = c.agentId;
  await E.updateAgent(id, { drawdownPct: 8, cooldownSec: null, positionLimitPct: null, tradeDailyUsd: 200, deviationPct: 2, orderAutoUsd: null, timelockSec: 60 });
  await nav('agents'); await sleep(1400);
  const approveIn = async (sel, fallback) => {                             // the real card button in the inbox; no card, via the engine
    if (ctl.stopped) throw new StoryStopped(); const ib = $('[data-tw=top-inbox]') || $('.tw-top .tw-ibtn.is-line'); if (ib) ib.click();
    const card = await until(() => $(sel), 5000);
    if (card) { card.scrollIntoView({ block: 'center' }); await sleep(2600); const b = card.querySelector('[data-tw=trade-approve]'); if (b) { b.focus(); b.click(); return 'ui'; } }
    await fallback(); return 'engine';
  };
  // 1. DCA: the plan waits for the owner, approval once, the first step right away, through all rails
  log('plan-proposed');
  const pl = await E.sitePlan(origin, { type: 'dca', params: { chain: DEMO_CHAIN, from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 60 }, maxRuns: 3, budget: 15, source: 'DefiLlama', what: 'DCA into ETH' });
  if (!pl || !pl.planId) return { ok: false, code: 'ERR', message: (pl && pl.message) || 'The plan was not proposed.' };
  const how1 = await approveIn('[data-tw=tcard][data-id="' + pl.planId + '"]', () => E.approvePlan(pl.planId));
  log('plan-approved');
  if (how1 === 'engine') await tickNow();
  const dca = await until(async () => { const l = await E.listPlans(); const x = Array.isArray(l) && l.find(p => p.id === pl.planId); return x && x.history.some(h => h.status === 'done') ? x : null; }, 20000);
  log(dca ? 'dca-step' : 'dca-missing'); await sleep(2600);
  // 2. limit order: buy ETH for 10 USDC when ETH ≤ 3000
  log('order-proposed');
  const od = await E.siteOrder(origin, { type: 'limit_buy', chain: DEMO_CHAIN, pair: 'ETH/USDC', amount: 10, triggerPrice: 3000, expiresAt: Date.now() + 3600e3, source: 'DefiLlama', what: 'buy the dip' });
  if (!od || !od.orderId) return { ok: false, code: 'ERR', message: (od && od.message) || 'The order was not placed.' };
  await approveIn('[data-tw=tcard][data-id="' + od.orderId + '"]', () => E.approveOrder(od.orderId));
  log('order-watching'); await until(async () => { const l = await E.listOrders(); const x = Array.isArray(l) && l.find(o => o.id === od.orderId); return x && x.status === 'active' && x.lastPrice; }, 6000) || await tickNow();
  await nav('agents'); const pr = $('[data-tw=open-plans]'); if (pr) { pr.click(); await sleep(1800); }
  log('price-dip'); price(2990, -3.5); await tickNow();
  const filled = await until(async () => { const l = await E.listOrders(); const x = Array.isArray(l) && l.find(o => o.id === od.orderId); return x && x.status === 'filled' ? x : null; }, 15000);
  log(filled ? 'order-filled' : 'order-not-filled'); await sleep(3000);
  // 3. "Run without me": a second limit order -> session sheet (duration, password) -> session -> auto-lock -> price to the trigger,
  // the order executes with the wallet locked using the lease key -> End on the lock screen -> unlocked again. DEMO: no password is typed in the story
  // (the sheet is shown, the start is _demoStartSession from the unlocked demo wallet phrase), auto-lock is sped up (_demoLock / _demoUnlock).
  log('session-order');
  const od2 = await E.siteOrder(origin, { type: 'limit_buy', chain: DEMO_CHAIN, pair: 'ETH/USDC', amount: 10, triggerPrice: 2950, expiresAt: Date.now() + 3600e3, source: 'DefiLlama', what: 'buy a deeper dip' });
  if (od2 && od2.orderId) { await E.approveOrder(od2.orderId); await tickNow(); }
  await nav('agents'); { const b = $('[data-tw=open-plans]'); if (b) { b.click(); await sleep(1200); } }
  const sb = await until(() => $('[data-tw=tcard][data-id="' + (od2 && od2.orderId) + '"] [data-tw=session-start]') || $('[data-tw=session-start]'), 5000);
  if (sb) { sb.scrollIntoView({ block: 'center' }); await sleep(900); sb.click(); const one = await until(() => $('[data-tw=session-len-1]'), 3000); if (one) { await sleep(900); one.click(); } await sleep(2600); }
  log('session-sheet');
  demoNote('ss-demo', { title: 'Demo: password step skipped', message: 'In the wallet you type your password here. The story starts the session for you.', ttl: 4000 });
  { const x = $('[data-tw=session-sheet] .tw-sheet-head .tw-ibtn'); if (x) x.click(); }
  const ss = await E._demoStartSession({ hours: 1 });
  log(ss && ss.ok ? 'session-start' : 'session-not-started'); await sleep(2200);
  await E._demoLock(); log('auto-lock');
  demoNote('ss-lock', { title: 'Auto-lock (sped up for the demo)', message: 'The wallet locked itself. The recovery phrase is wiped from memory; the session keeps only the key of the trading account.', ttl: 5000 });
  await until(() => $('[data-tw=lock-session] [data-tw=session-banner]'), 5000); await sleep(2600);
  price(2940, -5.2); await tickNow();
  const filled2 = await until(async () => { const v = await E.tradeSessionStatus(); return v && v.steps >= 1 ? v : null; }, 15000);
  log(filled2 ? 'locked-fill' : 'locked-miss'); await sleep(3200);
  { const end = $('[data-tw=lock-session] [data-tw=session-end]'); if (end) end.click(); else await E.stopTradeSession(); }
  await until(async () => !(await E.tradeSessionStatus()).active, 5000); log('session-end'); await sleep(2200);
  await E._demoUnlock(); log('unlock'); await sleep(1400);
  // 4. drawdown stop: ETH −14 % over 24 h, the agent's coins lose more than 8 %, the agent pauses itself
  await nav('agents'); const row = $('.tw-agent[data-id="' + id + '"] [data-tw=agent-open]'); if (row) { row.click(); await sleep(1200); }
  log('price-crash'); price(2700, -14); await tickNow();
  const dd = await until(async () => { const l = await E.listAgents(); const a = Array.isArray(l) && l.find(x => x.id === id); return a && a.pausedBy === 'drawdown' ? a : null; }, 8000);
  log(dd ? 'drawdown-stop' : 'no-drawdown'); await sleep(3200);
  // 5. agent report
  const rep = $('[data-tw=agent-tab-report]'); if (rep) { rep.click(); log('report'); await sleep(3500); }
  price(3100, 1.72);                                                       // sample prices back: the rest of the demo as before
  log('done');
  const R = await E.agentPnl(id, { days: 7 });
  return { ok: true, agentId: id, planId: pl.planId, orderId: od.orderId, order2Id: od2 && od2.orderId, session: !!(ss && ss.ok), lockedFill: !!filled2, planApproved: !!dca, dcaRan: !!dca, orderFilled: !!filled, drawdown: !!dd, report: R && R.ok ? { trades: R.trades, swapVolumeUsd: R.swapVolumeUsd } : null, steps: globalThis.tmDemoTradeLog.slice() };
}
globalThis.tmDemoTrading = () => (globalThis.tmDemoTradingDone = playTrading().catch(e => ({ ok: false, code: 'ERR', message: String(e && e.message || e) })));

// ---------- DEMO: "Play agent story" (Demo menu item): connection request -> approval -> payment within rails -> request above the threshold ->
// Approve -> send -> confirmed -> rail refusal -> Stop all. Everything goes through the real panel UI (button presses);
// the engine and the fake network are real in shape: confirmation arrives with the fake-rpc delay (2-3 s). Demo only; not in the extension.
// TM_STORY_SPEED (default 1) speeds up pauses between steps; demo checks set it below 1.
globalThis.tmDemoStoryLog = [];
async function playStory() {
  const ctl = storyBar('Agent story');
  try { return await playStory0(ctl); } catch (e) { if (e && e.code === 'STOPPED') return { ok: false, code: 'STOPPED', message: 'Stopped by you.' }; throw e; } finally { ctl.stop('done'); }
}
async function playStory0(ctl) {
  const speed = Number(globalThis.TM_STORY_SPEED) || 1, log = s => { globalThis.tmDemoStoryLog.push(s); };
  const sleep = ms => new Promise((r, j) => setTimeout(() => ctl.stopped && ctl.stopped !== 'done' ? j(new StoryStopped()) : r(), Math.max(30, ms * speed)));
  const $ = s => document.querySelector(s), until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 60)); } return null; };
  const nav = async v => { if (ctl.stopped) throw new StoryStopped(); const b = $('[data-tw=nav-' + v + ']'); if (b) { b.click(); await sleep(500); } };
  const st = await E.status(); if (!st.initialized || st.locked) return { ok: false, code: 'LOCKED', message: 'Create or unlock the demo wallet first.' };
  if (gate) return { ok: false, code: 'BUSY', message: 'Sample data is loading.' };
  const origin = 'https://story-' + Date.now().toString(36) + '.example';
  await nav('home'); await nav('activity');
  // 1. connection request: sheet with the waiting ring and the lighthouse pulse
  log('connect-request'); await E.allowSite(origin);
  const rq = await E.siteConnect(origin, { name: 'Story agent', reason: 'Plays the demo story: asks, pays, gets stopped' }); if (!rq || !rq.ok) return { ok: false, code: 'ERR', message: (rq && rq.message) || 'Could not start the story.' };
  const sheet = await until(() => $('.tm-conn'), 4000); await sleep(3000);
  // 2. connection approval: the real Connect button (fields: threshold 10, Data desk address); without the sheet, via the engine
  log('connect-approve');
  if (sheet) {
    const set = (label, v) => { const i = sheet.querySelector('[aria-label="' + label + '"]'); if (i) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } };
    set('Ask me above, USDC', '10'); set('Allowed address', DESK); set('Address label', 'Data desk');
    const go = [...sheet.querySelectorAll('.tw-row-btns button')].find(b => b.textContent.trim() === 'Connect'); if (go) go.click();
  }
  let ag = null;
  const find = async () => { const l = await E.listAgents(); return Array.isArray(l) ? l.find(a => (a.origins || []).includes(origin)) : null; };
  for (let i = 0; i < 30 && !ag; i++) { ag = await find(); if (!ag) await new Promise(r => setTimeout(r, 100)); }
  if (!ag) { const c = await E.approveConnect(rq.requestId, { create: { name: 'Story agent', realFunds: true, dailyLine: 50, approveAbove: 10, perTxLimit: 20, chains: [DEMO_CHAIN], allowlist: [{ chain: DEMO_CHAIN, address: DESK, label: 'Data desk' }] } }); ag = c && c.ok ? await find() : null; }
  if (!ag) return { ok: false, code: 'ERR', message: 'The story agent was not connected.' };
  await E.updateAgent(ag.id, { timelockSec: 60 }); const chain = (ag.chains && ag.chains[0]) || DEMO_CHAIN;
  await nav('agents'); await sleep(2200); await nav('activity');
  // 3. payment within the rails: a toast and a highlighted Activity row
  log('paid-in-rails');
  const p1 = await E.agentPropose({ agentId: ag.id, type: 'pay', chain, asset: 'USDC', amount: 4, to: DESK, source: 'price feed', what: 'data feed' });
  await sleep(2600);
  // 4. above the threshold: card at the lighthouse, ring, Approve, send steps up to confirmation
  log('lighthouse');
  const p2 = await E.agentPropose({ agentId: ag.id, type: 'pay', chain, asset: 'USDC', amount: 15, to: DESK, source: 'price feed', what: 'GPU burst' });
  let confirmed = false;
  if (p2 && p2.approvalId) {
    if (ctl.stopped) throw new StoryStopped(); const inbox = $('[data-tw=top-inbox]') || $('.tw-top .tw-ibtn.is-line'); if (inbox) inbox.click();
    const card = await until(() => $('[data-tw=req][data-id="' + p2.approvalId + '"]'), 4000);
    if (card) card.scrollIntoView({ block: 'center' });
    await sleep(3500);
    log('approve'); const ab = card && card.querySelector('[data-tw=approve]');
    if (ab) { ab.focus(); ab.click(); } else await E.approve(p2.approvalId);
    confirmed = !!(await until(() => { const c = $('[data-tw=req][data-id="' + p2.approvalId + '"] .tw-tx.is-final'); return c; }, 20000));
    log(confirmed ? 'confirmed' : 'not-confirmed'); await sleep(2200);
  }
  // 5. rail refusal: address off the list, the buoy/chart rocks on its label
  await nav('activity'); log('refused');
  const p3 = await E.agentPropose({ agentId: ag.id, type: 'pay', chain, asset: 'USDC', amount: 6, to: STRANGER, source: 'price feed', what: 'new vendor' });
  await sleep(2800);
  // 6. Stop all: a wave across the agent cards
  await nav('agents'); await sleep(900); log('stop-all');
  const sa = await E.stopAllAgents(); await sleep(1800);
  log('done');
  return { ok: true, confirmed, steps: globalThis.tmDemoStoryLog.slice(), verdicts: [p1 && p1.verdict, p2 && p2.verdict, p3 && p3.verdict], stopped: sa && sa.ok };
}
globalThis.tmDemoStory = () => (globalThis.tmDemoStoryDone = playStory().catch(e => ({ ok: false, code: 'ERR', message: String(e && e.message || e) })));

// ---------- logos: the panel sets <img src="logos/..."> (a path inside the package); in the demo we swap in embedded data: URIs ----------
// No embedded logo -> an empty data: (the image does not load, wallet.js keeps the letter circle). No network requests.
const LOGOS = globalThis.TM_DEMO_LOGOS || {};
const setAttr = Element.prototype.setAttribute;
Element.prototype.setAttribute = function (k, v) {
  if (this instanceof HTMLImageElement && String(k).toLowerCase() === 'src' && /^(logos|hub)\//.test(String(v))) v = LOGOS[String(v)] || 'data:,';
  return setAttr.call(this, k, v);
};
