// Tide Wallet side panel: create, import and unlock screens + the API adapter for wallet/wallet.js.
// No keys here: every action goes to the service worker (bg.js) over a port. User text is textContent only.
import qrcode from 'qrcode-generator';
import { initSea } from './tide.js';
import { validateMnemonic } from '@scure/bip39';
import { wordlist as bip39words } from '@scure/bip39/wordlists/english';
const WORDS = new Set(bip39words);

// ---------- port to the service worker ----------
let port = null, seq = 1;
const waiting = new Map(), listeners = {};
function connect() {
  port = chrome.runtime.connect({ name: 'tm-panel' });
  port.onMessage.addListener(m => {
    if (m && m.ev) { if (m.ev === 'state') cache.state = m.d; (listeners[m.ev] || []).slice().forEach(f => { try { f(m.d); } catch (e) { /* */ } }); return; }
    const w = waiting.get(m && m.id); if (w) { waiting.delete(m.id); w(m.r); }
  });
  port.onDisconnect.addListener(() => {                                   // the service worker went to sleep or restarted: reconnect
    port = null; waiting.forEach(w => w({ ok: false, code: 'BUSY', message: 'Reconnecting. Try again.' })); waiting.clear();
    setTimeout(() => { connect(); call('status').then(st => { cache.state = st; onState(st); }); }, 200);
  });
}
function call(method, ...args) {
  if (!port) connect();
  return new Promise(res => { const id = seq++; waiting.set(id, res); port.postMessage({ id, method, args }); });
}

// ---------- adapter: same shape as the mock (wallet/API.md); getState and listChains are synchronous from cache ----------
const cache = { state: null, chains: [] };
const api = new Proxy({
  demo: false,
  getState: () => cache.state,
  listChains: () => cache.chains,
  on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); }; }
}, { get(t, k) { return k in t ? t[k] : (typeof k === 'string' ? (...a) => call(k, ...a) : undefined); } });

// ---------- wallet chat: proxy requests are made by the service worker (bg.js); only the adapter lives here ----------
// onDelta: answer chunks while the model writes (stream from the server via the service worker); returns an unsubscribe function
const chat = { send: p => call('chat.send', p), history: () => call('chat.history'), clear: () => call('chat.clear'), dismiss: id => call('chat.dismiss', id),
  settings: () => call('chat.settings'), ackNotice: () => call('chat.ackNotice'), setOfflineOnly: on => call('chat.setOfflineOnly', on), rate: (id, v) => call('chat.rate', id, v), exportRatings: () => call('chat.exportRatings'),
  digest: d => call('chat.digest', d), digestState: p => call('chat.digestState', p),
  onDelta: fn => api.on('chat.delta', d => { if (d && typeof d.text === 'string') fn(d.text); }),
  onStage: fn => api.on('chat.stage', d => { if (d && typeof d.stage === 'string' && /^[a-z_]{2,20}$/.test(d.stage)) fn(d.stage); }) };

// ---------- Tide Hub: news, releases and the Tide Pass link (server calls are made by bg.js) ----------
const hub = { news: o => call('hub.news', o || {}), tide: () => call('tide.token'), link: () => call('hub.link'), unlink: () => call('hub.unlink'), vote: (poll, option) => call('hub.vote', poll, option),
  tgState: () => call('tg.state'), tgLink: () => call('tg.link'), tgUnlink: () => call('tg.unlink'),
  points: () => call('hub.points'), pointsLink: (walletId, invite) => call('hub.pointsLink', walletId || null, invite || null), pointsUnlink: () => call('hub.pointsUnlink'),
  seen: id => call('hub.seen', id), state: () => call('hub.state'), tideLiveSeen: () => call('tide.liveSeen') };

// ---------- where the wallet is open: side panel (default), popup or tab (?mode=popup|tab) ----------
// The wallet menu only gets what this Chrome actually supports (chrome.tabs / action / sidePanel); no API, no menu row.
const MODE = (() => { try { const m = new URLSearchParams(location.search).get('mode'); return m === 'popup' || m === 'tab' ? m : 'panel'; } catch (e) { return 'panel'; } })();
document.documentElement.classList.add('is-' + MODE);
const CAN_UI = typeof chrome !== 'undefined' && !!(chrome.tabs && chrome.tabs.create && chrome.action && chrome.action.setPopup && chrome.sidePanel && chrome.sidePanel.setPanelBehavior);
const POPUP = 'sidepanel.html?mode=popup';
async function switchMode(to) {
  try {
    if (to === 'popup') {
      await chrome.storage.local.set({ 'tm.uiMode': 'popup' });                // write first: bg.js applies the same value on start
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
      await chrome.action.setPopup({ popup: POPUP });
      try { await chrome.action.openPopup(); window.close(); return { ok: true }; } catch (e) { /* old Chrome or window without focus */ }
      return { ok: true, message: 'Popup is on. Click the Tide Wallet icon in the toolbar.' };
    }
    let opened = false;
    try { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.open({ windowId: w.id }); opened = true; } catch (e) { /* needs a user gesture */ }
    await chrome.storage.local.set({ 'tm.uiMode': 'panel' });
    await chrome.action.setPopup({ popup: '' });
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    if (opened) { window.close(); return { ok: true }; }
    return { ok: true, message: 'Side panel is on. Click the Tide Wallet icon in the toolbar.' };
  } catch (e) { return { ok: false, message: 'Chrome did not allow the switch. Nothing changed.' }; }
}
// "Connect this site": the active tab's address (if Chrome provides it: activeTab) and a Chrome permission request for exactly this site.
// permissions.request is called as the first action after the click (owner gesture required); bg.js checks the permission and installs the bridge.
const CAN_SITES = typeof chrome !== 'undefined' && !!(chrome.permissions && chrome.permissions.request && chrome.tabs && chrome.tabs.query);
function siteOriginOf(s) {
  s = String(s == null ? '' : s).trim(); if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(s) ? 'http://' : 'https://') + s;
  try { const u = new URL(s); if (u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'))) return u.origin; } catch (e) { /* not an address */ }
  return null;
}
async function activeOrigin() {
  try { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return t && t.url ? siteOriginOf(t.url) : null; } catch (e) { return null; }
}
async function connectSite(input) {
  const o = siteOriginOf(input);
  if (!o) return { ok: false, code: 'BAD_ORIGIN', message: 'Use an https address (or http://localhost for a local agent).' };
  let granted = false;
  try { granted = await chrome.permissions.request({ origins: [o + '/*'] }); } catch (e) { return { ok: false, code: 'NO_PERMISSION', message: 'Chrome did not ask for access: ' + (e && e.message ? e.message : 'unknown reason') + '. Nothing changed.' }; }
  if (!granted) return { ok: false, code: 'NO_PERMISSION', message: 'You did not give Tide Wallet access to ' + o + '. Nothing changed.' };
  return call('connectSite', o);
}
const ui = {
  mode: MODE,
  activeOrigin: CAN_SITES ? activeOrigin : undefined,
  connectSite: CAN_SITES ? connectSite : undefined,
  version: (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return ''; } })(),
  openFull: CAN_UI ? () => { chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html?mode=tab') }); if (MODE === 'popup') window.close(); } : undefined,
  switchMode: CAN_UI ? switchMode : undefined,
  // only the demo page (demo/shim.js) puts "Sample agents" here. The demo flag is set by the bundler (build.mjs: false; demo/build-demo.mjs: true): undefined in the extension package
  demoActions: __DEMO__ && Array.isArray(globalThis.TM_DEMO_ACTIONS) ? globalThis.TM_DEMO_ACTIONS : undefined
};

// ---------- QR for the Receive screen (real, scannable) ----------
window.TidemarkQR = function (text) {
  const q = qrcode(0, 'M'); q.addData(String(text)); q.make();
  const n = q.getModuleCount(), NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  let d = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
  s.setAttribute('viewBox', '0 0 ' + n + ' ' + n); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR code of your address'); s.setAttribute('shape-rendering', 'crispEdges');
  p.setAttribute('d', d); p.setAttribute('fill', '#05070a'); s.appendChild(p); return s;
};

// ---------- tiny DOM kit ----------
function h(tag, a, kids) {
  const el = document.createElement(tag);
  for (const k in a || {}) { const v = a[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = String(v); else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : String(v)); }
  (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(c => c != null && el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return el;
}
const host = document.getElementById('app');
try { initSea(host); } catch (e) { document.documentElement.classList.add('no-gl'); }   // the sea is decoration only: an error there must not bring the wallet down
// ui6: the TESTNET pill and the bottom bar "Testnet build · no real funds" are gone; networks name themselves Base Sepolia / Sepolia
const tag = () => null;
function mark() { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'tw-logo'); s.setAttribute('aria-hidden', 'true'); return s; }
function screen(title, sub, body, shore) {
  TidemarkWallet.unmount();
  const win = h('div', { class: 'tw-win is-locked', role: 'region', 'aria-label': 'Tide Wallet' }, [
    h('main', { class: 'tw-body' }, h('section', { class: 'tw-lock tw-view tm-onb' + (shore ? ' tm-shore' : '') }, [tag(), mark(), h('h1', { text: title }), sub ? h('p', { class: 'tw-muted tm-sub', text: sub }) : null].concat(body)))
  ]);
  host.replaceChildren(h('div', { class: 'tw-root' }, win));
  const f = win.querySelector('input,textarea') || win.querySelector('button'); if (f) requestAnimationFrame(() => { if (!win.contains(document.activeElement)) f.focus(); });
}
function field(label, input) { return h('label', { class: 'tw-field tm-left' }, [h('span', { class: 'tw-k', text: label }), input]); }
function pw(ph, ac) { return h('input', { class: 'tw-in', type: 'password', autocomplete: ac || 'new-password', placeholder: ph || '', minlength: '8' }); }
function hint() { return h('div', { class: 'tw-hint tm-left', role: 'alert' }); }
function bad(el, t) { el.textContent = t; el.className = 'tw-hint is-bad tm-left'; }
function busy(b, fn) { return async () => { if (b.disabled) return; b.disabled = true; b.classList.add('is-busy'); try { await fn(); } finally { b.disabled = false; b.classList.remove('is-busy'); } }; }
function main(label, fn) { const b = h('button', { type: 'button', class: 'tw-btn is-main is-wide', text: label }); b.addEventListener('click', busy(b, fn)); return b; }
function plain(label, fn) { return h('button', { type: 'button', class: 'tw-btn is-wide', text: label, onclick: fn }); }
function enter(inputs, b) { inputs.forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter' && i.tagName !== 'TEXTAREA') { e.preventDefault(); b.click(); } })); }

// ---------- screens ----------
function welcome() {
  screen('Tide Wallet', 'A wallet with rails for your AI agents.', [
    main('Create a new wallet', async () => createPw()),
    plain('I have a recovery phrase', () => importPhrase()),
    __DEV__ ? skipBtn() : null,                                          // dev/demo build only: in --release esbuild strips the button
    h('p', { class: 'tw-nfa', text: 'Your keys stay in this browser, encrypted with your password.' })
  ], true);
}
// TEMPORARY, until release: "Skip this step" creates a test wallet without the password screen and without the phrase check.
// The password is fixed (SKIP_PASSWORD) and shown to the owner; the phrase is not verified, so the "Save your recovery phrase" banner stays.
// It does not exist in the release build: __DEV__ = false (build.mjs --release), the branch and functions below are dead code (check: tools/check-release.mjs).
function skipBtn() {
  const SKIP_PASSWORD = 'tidewallet';
  const b = h('button', { type: 'button', class: 'tm-forgot tm-skip', 'data-tw': 'onb-skip', text: 'Skip this step (testing)' });
  b.addEventListener('click', busy(b, async () => {
    inSetup = true; view = 'setup';                                       // like createPw: the state event must not jump to the wallet before the password screen
    const r = await call('createVault', SKIP_PASSWORD);
    if (!r.ok) { inSetup = false; view = 'welcome'; b.textContent = r.message || 'Could not create the wallet'; return; }
    skipDone(SKIP_PASSWORD);
  }));
  return b;
}
function skipDone(SKIP_PASSWORD) {
  inSetup = true; view = 'setup';
  const go = main('Open the wallet', async () => { inSetup = false; start(); });
  screen('Test wallet created', 'Onboarding skipped for testing. Use this password to unlock the wallet. Your recovery phrase is not saved yet: the wallet will remind you to write it down.', [
    h('p', { class: 'tw-k tm-left', text: 'Password' }),
    h('p', { class: 'tw-mono tm-left', 'data-tw': 'skip-password', text: SKIP_PASSWORD }),
    go]);
}
function createPw() {
  inSetup = true; view = 'setup';
  const a = pw('8 or more characters'), b = pw('Type it again'), x = hint();
  const go = main('Continue', async () => {
    if (a.value.length < 8) return bad(x, 'Use a password of 8 or more characters.');
    if (a.value !== b.value) return bad(x, 'The two passwords do not match.');
    const r = await call('createVault', a.value); a.value = b.value = '';
    if (!r.ok) return bad(x, r.message);
    backup(r.mnemonic);
  });
  enter([a, b], go);
  screen('Set a password', 'It unlocks the wallet on this device. It cannot recover the wallet: the recovery phrase does.', [field('Password', a), field('Password again', b), x, go, plain('Back', back)]);
}
function back() { inSetup = false; view = 'welcome'; welcome(); }
function backup(m) {
  const words = m.split(' ');
  const grid = h('ol', { class: 'tm-words', 'aria-label': 'Your recovery phrase' }, words.map(w => h('li', {}, h('b', { text: w }))));
  const ok = h('input', { type: 'checkbox' }), x = hint();
  const go = main('I wrote it down', async () => { if (!ok.checked) return bad(x, 'Tick the box once the twelve words are written down.'); quiz(words); });
  screen('Your recovery phrase', 'Write these twelve words on paper, in this order. Anyone with them controls the wallet. Tide Wallet will never ask for them.', [
    grid, h('label', { class: 'tw-cbx tm-left' }, [ok, h('span', { text: 'I wrote the twelve words down and keep them offline.' })]), x, go]);
}
function quiz(words) {
  const pick = []; while (pick.length < 3) { const i = crypto.getRandomValues(new Uint32Array(1))[0] % 12; if (!pick.includes(i)) pick.push(i); }
  pick.sort((a, b) => a - b);
  const ins = pick.map(i => h('input', { class: 'tw-in tw-mono', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none' }));
  const x = hint();
  const go = main('Check and open the wallet', async () => {
    if (pick.some((i, k) => ins[k].value.trim().toLowerCase() !== words[i])) return bad(x, 'One of the words does not match. Look at your paper and try again.');
    await call('confirmBackup');                                          // verified: the "Save your recovery phrase" banner is not needed
    words.length = 0; start();
  });
  enter(ins, go);
  // back to the words: the wallet is already created, the phrase is still in this screen's memory; without this button someone who did not write the words down loses them
  screen('Check your copy', 'Type the words from your paper.', pick.map((i, k) => field('Word ' + (i + 1), ins[k])).concat([x, go, plain('Back to the words', () => backup(words.join(' ')))]));
}
function importPhrase() {
  inSetup = true; view = 'setup';
  const t = h('textarea', { class: 'tw-in tw-mono tm-phrase', rows: '4', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none', placeholder: 'twelve or twenty-four words, separated by spaces' });
  const a = pw('8 or more characters'), b = pw('Type it again'), x = hint();
  const go = main('Import', async () => {
    if (a.value.length < 8) return bad(x, 'Use a password of 8 or more characters.');
    if (a.value !== b.value) return bad(x, 'The two passwords do not match.');
    const r = await call('importVault', t.value, a.value); t.value = a.value = b.value = '';
    if (!r.ok) return bad(x, r.message);
    start();
  });
  enter([a, b], go);
  screen('Import a wallet', 'Type your recovery phrase. It is checked here and stored only encrypted with your new password.', [field('Recovery phrase', t), field('New password', a), field('Password again', b), x, go, plain('Back', back)]);
}
// Unlock. The engine checks the password; after 5 wrong in a row it pauses on its own (TOO_MANY / retryAt); here only the countdown.
function unlockScreen() {
  inSetup = false; view = 'unlock'; escBack = null;
  const a = pw('', 'current-password'), x = hint();
  let waitUntil = 0, tick = null;
  const go = main('Unlock', async () => {
    if (waitUntil > Date.now()) return;
    const r = await call('unlock', a.value); a.value = '';
    if (!r.ok) { bad(x, r.message); if (r.retryAt) hold(r.retryAt); }
  });
  go.setAttribute('data-tw', 'unlock');
  function hold(until) {
    waitUntil = until; clearInterval(tick);
    const step = () => {
      if (!go.isConnected) { clearInterval(tick); return; }
      const left = Math.ceil((waitUntil - Date.now()) / 1000);
      if (left <= 0) { clearInterval(tick); go.removeAttribute('aria-disabled'); go.classList.remove('is-wait'); x.className = 'tw-hint tm-left'; x.textContent = 'You can try again.'; return; }
      go.setAttribute('aria-disabled', 'true'); go.classList.add('is-wait');
      x.className = 'tw-hint is-bad tm-left'; x.textContent = 'Too many wrong passwords. Try again in ' + (left >= 60 ? Math.ceil(left / 60) + ' min' : left + ' s') + '.';
    };
    step(); tick = setInterval(step, 1000);
  }
  enter([a], go);
  const forgot = h('button', { type: 'button', class: 'tm-forgot', 'data-tw': 'forgot', 'aria-haspopup': 'dialog', text: 'Forgot password?' });
  forgot.addEventListener('click', () => forgotSheet(forgot));
  screen('Welcome back', 'Enter your password to unlock.', [lockSession(), field('Password', a), x, go, forgot], true);
}
// trading session on the lock screen: "Agents trading until 18:40 · End". Ending the session does not ask for the password (a step toward safety).
let sessBox = null;
const hhmm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function lockSession() { sessBox = h('div', { class: 'tm-left', 'data-tw': 'lock-session' }); drawLockSession(cache.state); return sessBox; }
function drawLockSession(st) {
  if (!sessBox) return;
  const ts = st && st.tradeSession;
  if (!ts || !ts.active) { sessBox.replaceChildren(); return; }
  const end = h('button', { type: 'button', class: 'tw-btn is-small', 'data-tw': 'session-end', text: 'End' });
  end.addEventListener('click', busy(end, async () => { const r = await call('stopTradeSession'); if (r && r.ok) drawLockSession({ tradeSession: { active: false } }); }));
  sessBox.replaceChildren(h('div', { class: 'tw-banner tw-sess-banner', role: 'region', 'aria-label': 'Trading session', 'data-tw': 'session-banner' }, [
    h('i', { class: 'tw-banner-ic', 'aria-hidden': 'true' }, h('i', { class: 'tw-sess-dot' })),
    h('div', { class: 'tw-banner-txt' }, [h('b', { text: 'Agents trading until ' + hhmm(ts.until) }), h('small', { text: ts.items + (ts.items === 1 ? ' plan or order runs' : ' plans and orders run') + ' while locked, through the rails. All else needs the password.' })]),
    end]));
}

// ---------- Forgot password? The password cannot be recovered: either the phrase (new password) or erase the wallet ----------
let escBack = null, sheetOpen = false, sheetSeq = 0;                                   // Esc on recovery screens = Back
document.addEventListener('keydown', e => { if (e.key === 'Escape' && escBack && !sheetOpen && !e.defaultPrevented) { e.preventDefault(); escBack(); } });
function sheetOver(title, body, opener, cls) {                           // sheet over the screen: Esc and the backdrop close it, focus stays inside and returns
  const id = 'tm-sh-' + (++sheetSeq);
  const closeBtn = h('button', { type: 'button', class: 'tw-ibtn', 'aria-label': 'Close', 'data-tw': 'sheet-close', text: '✕' });
  const panelEl = h('div', { class: 'tw-sheet ' + (cls || ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, [h('div', { class: 'tw-sheet-head' }, [h('h3', { id, text: title }), closeBtn])].concat(body));
  const scrim = h('div', { class: 'tw-scrim' });
  const wrap = h('div', { class: 'tw-sheet-wrap' }, [scrim, panelEl]);
  const close = (refocus = true) => { if (!wrap.isConnected) return; wrap.remove(); sheetOpen = false; if (refocus && opener && opener.isConnected) opener.focus(); };
  closeBtn.addEventListener('click', () => close()); scrim.addEventListener('click', () => close());
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...panelEl.querySelectorAll('button,input,select,textarea')].filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  (host.querySelector('.tw-win') || host).appendChild(wrap); sheetOpen = true;
  requestAnimationFrame(() => { const f = panelEl.querySelector('[data-autofocus]') || closeBtn; f.focus(); });
  return { close };
}
function forgotSheet(opener) {
  const opt = (tw, title, sub, danger, fn) => h('button', { type: 'button', class: 'tm-opt' + (danger ? ' is-danger' : ''), 'data-tw': tw, onclick: fn }, [h('b', { text: title }), h('span', { text: sub })]);
  let s = null;
  const restore = opt('forgot-restore', 'Restore with recovery phrase', 'Type your 12 or 24 words and set a new password. If the phrase is this wallet’s, your accounts, agents and settings stay.', false, () => { s.close(false); restoreScreen(); });
  restore.setAttribute('data-autofocus', '');
  const erase = opt('forgot-erase', 'Erase this wallet', 'Start over on this device. Without the recovery phrase, the funds on this wallet are lost for good.', true, () => { s.close(false); eraseScreen(); });
  s = sheetOver('Forgot password?', [
    h('p', { class: 'tw-muted tm-small tm-sheet-sub', text: 'Tide Wallet cannot show or reset your password: it never leaves this device. Choose one:' }),
    h('div', { class: 'tm-opts' }, [restore, erase])
  ], opener, 'tm-forgot-sheet');
}

// phrase entry: 12 or 24 fields, words hidden by default (not type=password: a password manager must not save them)
function wordsBox(prefill) {
  let n = prefill && prefill.length === 24 ? 24 : 12, shown = false;
  const vals = Array.from({ length: 24 }, (_, i) => (prefill && prefill[i]) || '');
  const grid = h('ol', { class: 'tm-wgrid', 'aria-label': 'Recovery phrase words' });
  const status = h('p', { class: 'tw-hint tm-left tm-wstat', 'aria-live': 'polite', 'data-tw': 'words-status' });
  const lenBox = h('div', { class: 'tm-len', role: 'radiogroup', 'aria-label': 'Number of words' });
  const eye = h('button', { type: 'button', class: 'tm-eye', 'aria-pressed': 'false', 'data-tw': 'words-show', text: 'Show words' });
  let ins = [];
  const clean = v => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
  function fill(from, words) {
    if (words.length === 24 || (from + words.length > 12 && n === 12)) setLen(24);
    if (words.length === 12 && from === 0 && n === 24) setLen(12);
    words.forEach((w, k) => { const i = from + k; if (i < n) { vals[i] = clean(w); ins[i].value = vals[i]; } });
    const next = Math.min(n - 1, from + words.length); ins[next].focus(); check();
  }
  function draw() {
    ins = []; grid.replaceChildren(...Array.from({ length: n }, (_, i) => {
      const inp = h('input', { class: 'tw-in tw-mono tm-w' + (shown ? '' : ' is-masked'), type: 'text', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none', autocorrect: 'off', 'aria-label': 'Word ' + (i + 1), 'data-tw': 'word', 'data-i': String(i) });
      inp.value = vals[i]; ins.push(inp);
      inp.addEventListener('paste', e => { const t = (e.clipboardData || window.clipboardData).getData('text') || ''; const w = t.trim().split(/\s+/).filter(Boolean); if (w.length > 1) { e.preventDefault(); fill(w.length === 12 || w.length === 24 ? 0 : i, w); } });
      inp.addEventListener('input', () => { const w = inp.value.trim().split(/\s+/).filter(Boolean); if (w.length > 1 || /\s$/.test(inp.value)) { inp.value = clean(w[0]); vals[i] = inp.value; if (w.length > 1) fill(i + 1 < n ? i + 1 : i, w.slice(1)); else if (i + 1 < n) ins[i + 1].focus(); } else { vals[i] = clean(inp.value); if (inp.value !== vals[i]) inp.value = vals[i]; } check(); });
      inp.addEventListener('keydown', e => { if (e.key === 'Backspace' && !inp.value && i > 0) { e.preventDefault(); ins[i - 1].focus(); } });
      inp.addEventListener('blur', () => check());
      return h('li', { class: 'tm-wcell' }, [h('span', { class: 'tm-wn', 'aria-hidden': 'true', text: String(i + 1) }), inp]);
    }));
    lenBox.replaceChildren(...[12, 24].map(k => h('button', { type: 'button', role: 'radio', class: 'tm-lenb', 'aria-checked': n === k ? 'true' : 'false', 'data-tw': 'len-' + k, text: k + ' words', onclick: () => { setLen(k); ins[0].focus(); } })));
    check();
  }
  function setLen(k) { if (n === k) return; n = k; draw(); }
  function check() {
    const words = vals.slice(0, n), filled = words.filter(Boolean).length;
    let badAt = -1;
    ins.forEach((inp, i) => { const w = words[i], wrong = !!w && document.activeElement !== inp && !WORDS.has(w); inp.classList.toggle('is-bad', wrong); inp.setAttribute('aria-invalid', wrong ? 'true' : 'false'); if (wrong && badAt < 0) badAt = i; });
    if (badAt >= 0) { status.className = 'tw-hint is-bad tm-left tm-wstat'; status.textContent = 'Word ' + (badAt + 1) + ' is not a recovery phrase word. Check its spelling.'; }
    else { status.className = 'tw-hint tm-left tm-wstat'; status.textContent = filled + ' of ' + n + ' words'; }
  }
  eye.addEventListener('click', () => { shown = !shown; eye.setAttribute('aria-pressed', String(shown)); eye.textContent = shown ? 'Hide words' : 'Show words'; ins.forEach(i => i.classList.toggle('is-masked', !shown)); });
  draw();
  return {
    el: h('div', { class: 'tm-wbox tm-left' }, [h('div', { class: 'tm-wtools' }, [lenBox, eye]), grid, status]),
    first: () => ins[0],
    words: () => vals.slice(0, n),
    // check before submitting: word count, words from the BIP-39 list, checksum
    problem() {
      const w = vals.slice(0, n), miss = w.findIndex(x => !x);
      if (miss >= 0) return 'Word ' + (miss + 1) + ' is empty. A recovery phrase has ' + n + ' words.';
      const unk = w.findIndex(x => !WORDS.has(x)); if (unk >= 0) return 'Word ' + (unk + 1) + ' is not a recovery phrase word. Check its spelling.';
      if (!validateMnemonic(w.join(' '), bip39words)) return 'The words do not add up (checksum). One word is wrong or out of order.';
      return null;
    },
    wipe() { vals.fill(''); ins.forEach(i => { i.value = ''; }); }
  };
}
function restoreScreen(prefill) {
  inSetup = true; view = 'forgot';
  const wb = wordsBox(prefill), a = pw('8 or more characters'), b = pw('Type it again'), x = hint();
  a.setAttribute('data-tw', 'new-pw'); b.setAttribute('data-tw', 'new-pw2');
  const leave = () => { wb.wipe(); a.value = b.value = ''; unlockScreen(); };
  const go = main('Restore wallet', async () => {
    const p = wb.problem(); if (p) return bad(x, p);
    if (a.value.length < 8) return bad(x, 'Use a password of 8 or more characters.');
    if (a.value !== b.value) return bad(x, 'The two passwords do not match.');
    const words = wb.words(), pass = a.value;
    const r = await call('recoverVault', words.join(' '), pass);
    if (r.ok) { wb.wipe(); a.value = b.value = ''; escBack = null; start(); return; }
    if (r.code === 'OTHER_WALLET') { wb.wipe(); a.value = b.value = ''; otherScreen(words, pass, r); return; }
    bad(x, r.message);
  });
  go.setAttribute('data-tw', 'restore-go');
  enter([a, b], go);
  [a, b].forEach(i => i.addEventListener('input', () => { if (x.classList.contains('is-bad')) { x.textContent = ''; x.className = 'tw-hint tm-left'; } }));
  screen('Restore wallet', 'Type or paste your recovery phrase, word by word in order. The words are checked here and stored only encrypted with your new password.', [
    wb.el, field('New password', a), field('New password again', b), x, go, plain('Back', leave)]);
  escBack = leave;
  wb.first().focus();
}
const shortAddr = a => (a ? a.slice(0, 6) + '…' + a.slice(-4) : 'unknown');
function otherScreen(words, pass, r) {
  inSetup = true; view = 'forgot';
  const ok = h('input', { type: 'checkbox', 'data-tw': 'other-ack' }), x = hint();
  const forget = () => { words.fill(''); words.length = 0; pass = ''; };
  const back = () => { const w = words.slice(); forget(); restoreScreen(w); };
  const go = h('button', { type: 'button', class: 'tw-btn is-main is-danger is-wide', 'data-tw': 'other-replace', text: 'Replace the wallet' });
  go.addEventListener('click', busy(go, async () => {
    if (!ok.checked) return bad(x, 'Tick the box to confirm the replacement.');
    const res = await call('recoverVault', words.join(' '), pass, { replace: true });
    if (!res.ok) return bad(x, res.message);
    forget(); escBack = null; start();
  }));
  screen('A different wallet', null, [
    h('div', { class: 'tm-danger tm-left', role: 'alert', 'data-tw': 'other-warn' }, [
      h('b', { text: 'This phrase belongs to a different wallet. The current wallet and its settings on this device will be replaced.' }),
      h('dl', { class: 'tm-addrs' }, [h('dt', { text: 'On this device' }), h('dd', { class: 'tw-mono', text: shortAddr(r.current) }), h('dt', { text: 'This phrase' }), h('dd', { class: 'tw-mono', text: shortAddr(r.address) })]),
      h('p', { text: 'Replaced: accounts, agents and their rails, connected sites, contacts, history, chat and settings. Funds of the current wallet stay on its address, reachable only with its own recovery phrase.' })
    ]),
    h('label', { class: 'tw-cbx tm-left' }, [ok, h('span', { text: 'I understand. Replace the current wallet on this device.' })]),
    x, go, plain('Back', back)]);
  escBack = back;
}
function eraseScreen() {
  inSetup = true; view = 'forgot';
  const word = h('input', { class: 'tw-in tw-mono', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters', 'data-tw': 'erase-word', 'aria-describedby': 'tm-erase-warn' });
  const x = hint();
  const go = h('button', { type: 'button', class: 'tw-btn is-main is-danger is-wide', 'data-tw': 'erase-go', text: 'Erase this wallet', disabled: true });
  word.addEventListener('input', () => { go.disabled = word.value.trim() !== 'ERASE'; });
  word.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!go.disabled) go.click(); } });
  go.addEventListener('click', busy(go, async () => {
    if (word.value.trim() !== 'ERASE') return bad(x, 'Type ERASE in capital letters to confirm.');
    const r = await call('eraseWallet', 'ERASE');
    if (!r.ok) { go.disabled = word.value.trim() !== 'ERASE'; return bad(x, r.message); }
    escBack = null; start();
  }));
  const leave = () => unlockScreen();
  screen('Erase this wallet', null, [
    h('div', { class: 'tm-danger tm-left', role: 'alert', id: 'tm-erase-warn', 'data-tw': 'erase-warn' }, [
      h('b', { text: 'Without the recovery phrase, the funds on this wallet are lost forever.' }),
      h('p', { text: 'Tide Wallet cannot recover them or reset the password. If you have the phrase, go back and restore with it instead.' }),
      h('ul', {}, ['Accounts and the encrypted keys', 'Agents, their rails and site access', 'Contacts, history and chat', 'Settings and notifications'].map(t => h('li', { text: t })))
    ]),
    field('Type ERASE to confirm', word), x, go, plain('Back', leave)]);
  escBack = leave;
  word.focus();
}

// ---------- agent site connection request: the owner's decision ----------
let connShown = null;
async function checkConnects() {
  if (view !== 'wallet' || connShown) return;
  const L = await call('listConnects'); if (!Array.isArray(L) || !L.length || view !== 'wallet' || connShown) return;
  connectSheet(L[0]);
}
function connectSheet(rq) {
  connShown = rq.id;
  const chains = cache.chains, agents = [];
  const sel = (opts, v) => { const s = h('select', { class: 'tw-in' }, opts.map(o => h('option', { value: o[0], text: o[1] }))); if (v) s.value = v; return s; };
  const name = h('input', { class: 'tw-in', maxlength: '24', 'aria-label': 'Agent name' }); name.value = rq.name;
  const line = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', 'aria-label': 'Daily line, USDC' }); line.value = '50';
  const ask = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', 'aria-label': 'Ask me above, USDC' }); ask.value = '20';
  const ptx = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', 'aria-label': 'Per payment, USDC' }); ptx.value = '20';
  // rail templates: chips fill the fields; manual edits -> Custom is highlighted. Open turns swaps on (USDC and the native coin).
  const TPL = { careful: { label: 'Careful', dailyLine: 10, approveAbove: 5, perTxLimit: 5, canSwap: false }, standard: { label: 'Standard', dailyLine: 50, approveAbove: 20, perTxLimit: 20, canSwap: false }, open: { label: 'Open', dailyLine: 200, approveAbove: 100, perTxLimit: 100, canSwap: true } };
  call('listTemplates').then(l => { if (Array.isArray(l)) l.forEach(t => { TPL[t.id] = t; }); syncTpl(); });
  const tplBox = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Rails template' });
  function tplNow() { for (const k in TPL) { const t = TPL[k]; if (Number(line.value) === t.dailyLine && Number(ask.value) === t.approveAbove && Number(ptx.value) === t.perTxLimit) return k; } return 'custom'; }
  function syncTpl() {
    const cur = tplNow();
    tplBox.replaceChildren(...Object.keys(TPL).map(k => h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'tpl-' + k, 'aria-checked': cur === k ? 'true' : 'false', text: TPL[k].label, onclick: () => { line.value = TPL[k].dailyLine; ask.value = TPL[k].approveAbove; ptx.value = TPL[k].perTxLimit; syncTpl(); } })),
      h('span', { class: 'tw-chip is-static', 'data-tw': 'tpl-custom', 'aria-checked': cur === 'custom' ? 'true' : 'false', role: 'radio', 'aria-disabled': 'true', text: 'Custom' }));
  }
  [line, ask, ptx].forEach(i => i.addEventListener('input', syncTpl)); syncTpl();
  const ACC = [['1h', '1 hour'], ['1d', '1 day'], ['7d', '7 days'], ['forever', 'until I stop']]; let acc = 'forever';
  const accBox = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Access for' });
  function drawAcc() { accBox.replaceChildren(...ACC.map(([k, t]) => h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'acc-' + k, 'aria-checked': acc === k ? 'true' : 'false', text: t, onclick: () => { acc = k; drawAcc(); } }))); }
  drawAcc();
  // v0.2.2: every EVM network where agents can pay (official USDC in the registry: chains.js agentChainOk), grouped Test networks /
  // Mainnets (real funds); default: the first test network. A mainnet needs the explicit "real USDC" switch (checked again in approveConnect).
  const agentNets = chains.filter(c => c.enabled && !c.nonEvm && (c.agentOk != null ? c.agentOk : !!c.usdc));
  const testNets = agentNets.filter(c => c.testnet), mainNets = agentNets.filter(c => !c.testnet);
  const net = h('select', { class: 'tw-in', 'aria-label': 'Network', 'data-tw': 'conn-net' }, [
    h('optgroup', { label: 'Test networks' }, testNets.map(c => h('option', { value: c.id, text: c.name }))),
    mainNets.length ? h('optgroup', { label: 'Mainnets (real funds)' }, mainNets.map(c => h('option', { value: c.id, text: c.name + ' · real funds' }))) : null]);
  if (testNets[0]) net.value = testNets[0].id;
  const isMainNet = () => mainNets.some(c => c.id === net.value);
  const realOk = h('input', { type: 'checkbox', 'data-tw': 'conn-real-ok' });
  const realTxt = h('b', { 'data-tw': 'conn-real-text' });
  const realBox = h('div', { class: 'tm-conn-real tm-left', role: 'alert', 'data-tw': 'conn-real', hidden: true }, [
    h('div', { class: 'tm-conn-real-top' }, [h('span', { class: 'tm-conn-real-ic', 'aria-hidden': 'true', text: '!' }), realTxt]),
    h('label', { class: 'tw-cbx' }, [realOk, h('span', { text: 'I understand this agent can spend real USDC inside its limits' })])]);
  function drawReal() {
    const m = isMainNet(), c = chains.find(x => x.id === net.value);
    realBox.hidden = !m; net.classList.toggle('is-real', m); if (!m) realOk.checked = false;
    if (m && c) realTxt.textContent = 'Real funds · ' + c.name + (c.chainId ? ' (chain ' + c.chainId + ')' : '') + '. Payments move real USDC and cannot be undone.';
  }
  net.addEventListener('change', drawReal); drawReal();
  // the account the agent will pay from (current by default); the field is shown when there is more than one account
  const accSel = h('select', { class: 'tw-in', 'aria-label': 'Account for this agent', 'data-tw': 'conn-account' }), accField = field('Account (the agent pays from it)', accSel); accField.hidden = true;
  call('listWallets').then(l => { if (!Array.isArray(l)) return; l.forEach(w => accSel.appendChild(h('option', { value: w.id, text: w.name + ' · ' + w.address.slice(0, 6) + '…' + w.address.slice(-4) }))); accSel.value = (cache.state && cache.state.activeWalletId) || (l[0] && l[0].id) || ''; accField.hidden = l.length < 2; });
  const addr = h('input', { class: 'tw-in tw-mono', placeholder: '0x… (optional, add later in the agent card)', spellcheck: 'false', 'aria-label': 'Allowed address' });
  const lab = h('input', { class: 'tw-in', maxlength: '30', placeholder: 'Label for the address', 'aria-label': 'Address label' });
  const mNew = h('input', { type: 'radio', name: 'tm-cm', checked: true }), mOld = h('input', { type: 'radio', name: 'tm-cm' });
  const old = h('select', { class: 'tw-in', 'aria-label': 'Existing agent' });
  const boxNew = h('div', { class: 'tm-grid' }, [field('Agent name', name), h('div', { class: 'tw-field tm-left' }, [h('span', { class: 'tw-k', text: 'Rails template' }), tplBox]),
    field('Daily line, USDC', line), field('Ask me above, USDC', ask), field('Per payment, USDC', ptx), h('div', { class: 'tw-field tm-left' }, [h('span', { class: 'tw-k', text: 'Access for' }), accBox]),
    accField, field('Network', net), realBox, field('It may pay (address)', addr), field('Label', lab)]);
  const boxOld = h('div', { hidden: true }, [field('Agent', old)]);
  const x = hint();
  function mode() { boxNew.hidden = !mNew.checked; boxOld.hidden = !mOld.checked; }
  mNew.addEventListener('change', mode); mOld.addEventListener('change', mode);
  call('listAgents').then(l => { (Array.isArray(l) ? l : []).filter(a => !a.killed).forEach(a => { agents.push(a); old.appendChild(h('option', { value: a.id, text: a.name + ' · line ' + a.dailyLine + ' USDC' })); }); if (!agents.length) { mOld.disabled = true; mOld.parentElement.classList.add('is-off'); } });
  // after closing, focus returns to the wallet (otherwise it is on <body> and Esc/Tab inside the wallet do not work)
  // ring: request timer (5 minutes); two half-discs rotate (transform), the last 10 s are red
  const ring = h('span', { class: 'tw-ring tm-ring', 'aria-hidden': 'true' }, [h('span', { class: 'tw-ring-c is-r' }, h('i')), h('span', { class: 'tw-ring-c is-l' }, h('i'))]);
  const ringSet = f => { const p = 360 * Math.max(0, Math.min(1, 1 - f)), a = ring.querySelector('.is-r i'), b = ring.querySelector('.is-l i'); a.style.transform = 'rotate(' + p.toFixed(1) + 'deg)'; b.style.transform = 'rotate(' + Math.max(0, p - 180).toFixed(1) + 'deg)'; ring.classList.toggle('is-low', f * (rq.expiresAt - (rq.createdAt || (rq.expiresAt - 300000))) <= 10000); };
  const ringT = rq.expiresAt ? setInterval(() => { if (!wrap.isConnected) { clearInterval(ringT); return; } ringSet(Math.max(0, (rq.expiresAt - Date.now()) / Math.max(1, rq.expiresAt - (rq.createdAt || (rq.expiresAt - 300000))))); }, 250) : 0;
  const close = () => { clearInterval(ringT); const had = panelEl.contains(document.activeElement); wrap.remove(); connShown = null; if (had) { const v = host.querySelector('.tw-view'); if (v) { v.setAttribute('tabindex', '-1'); v.focus({ preventScroll: true }); } } setTimeout(checkConnects, 50); };
  const ok = main('Connect', async () => {
    let choice;
    if (mOld.checked) { if (!old.value) return bad(x, 'Pick an agent.'); choice = { agentId: old.value }; }
    else {
      const allow = addr.value.trim() ? [{ chain: net.value, address: addr.value.trim(), label: lab.value }] : [];
      if (allow.length && !/^0x[0-9a-fA-F]{40}$/.test(allow[0].address)) return bad(x, 'That is not a valid address (0x and 40 letters or digits).');
      const t = tplNow(), real = isMainNet();
      if (real && !realOk.checked) { bad(x, 'This is a mainnet: tick “I understand this agent can spend real USDC inside its limits”, or pick a test network.'); realOk.focus(); return; }
      choice = { walletId: accSel.value || undefined, create: { name: name.value.trim() || rq.name, ...(t !== 'custom' ? { template: t } : {}), dailyLine: Number(line.value), approveAbove: Number(ask.value), perTxLimit: ptx.value.trim() === '' ? null : Number(ptx.value), accessFor: acc, chains: [net.value], allowlist: allow, ...(real ? { realFunds: true } : {}) } };
    }
    const r = await call('approveConnect', rq.id, choice);
    if (!r.ok) return bad(x, r.message);
    // confirmation: lighthouse beam and a check mark, screen readers read 'Connected'; then the sheet closes
    const nm = (choice.create && choice.create.name) || rq.name;
    const okEl = h('div', { class: 'tm-conn-ok', role: 'status', 'data-tw': 'conn-ok' }, [h('span', { class: 'tm-conn-beam', 'aria-hidden': 'true' }), h('i', { class: 'tm-conn-check', 'aria-hidden': 'true' }), h('b', { text: 'Connected · ' + nm }), h('small', { text: 'It is in your Agents list now' })]);
    panelEl.replaceChildren(okEl); panelEl.classList.add('is-ok');
    setTimeout(close, window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 400 : 1000);
  });
  const no = plain('Reject', async () => { await call('rejectConnect', rq.id); close(); });
  const panelEl = h('div', { class: 'tw-sheet tm-conn', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tm-conn-h' }, [
    h('div', { class: 'tw-sheet-head' }, [ring, h('h3', { id: 'tm-conn-h', text: 'An agent site wants to connect' }), tag()]),
    h('p', { class: 'tm-origin', text: rq.origin }),
    h('p', { class: 'tw-muted tm-small', text: 'Calls itself “' + rq.name + '”' + (rq.reason ? '. It says: “' + rq.reason + '”' : '') + '. Connect only sites you trust.' }),
    h('div', { class: 'tm-modes' }, [h('label', { class: 'tw-cbx' }, [mNew, h('span', { text: 'New agent for this site' })]), h('label', { class: 'tw-cbx' }, [mOld, h('span', { text: 'Use an existing agent' })])]),
    boxNew, boxOld,
    h('p', { class: 'tw-nfa', title: 'USDC payments only; swaps only if Can swap is on. Each one passes the rails. Disconnect any time in the agent card.', text: 'It can only propose. You approve big payments.' }),
    x, h('div', { class: 'tw-row-btns' }, [no, ok])
  ]);
  const wrap = h('div', { class: 'tw-sheet-wrap tm-conn-wrap' }, [h('div', { class: 'tw-scrim' }), panelEl]);
  (host.querySelector('.tw-win') || host).appendChild(wrap);
  // autofocus does not steal a field the person already started typing in (otherwise input goes to the wrong field)
  requestAnimationFrame(() => { if (!panelEl.contains(document.activeElement)) name.focus(); });
}

// ---------- switching by state ----------
// view: 'welcome' | 'setup' (create/import in progress) | 'unlock' | 'wallet'
let view = null, inSetup = false, lastView = null;            // lastView: the wallet screen before locking; after unlocking we return there
function onState(st) {
  if (!st || inSetup) return;                                            // until the phrase is verified, the wallet is not opened
  if (!st.initialized) { if (view !== 'welcome') { view = 'welcome'; welcome(); } return; }
  if (st.locked) { if (view !== 'unlock') { if (view === 'wallet' && wh && typeof wh.where === 'function') { try { lastView = wh.where(); } catch (e) { lastView = null; } } view = 'unlock'; unlockScreen(); } else drawLockSession(st); return; }
  if (view !== 'wallet') { view = 'wallet'; connShown = null; host.replaceChildren(); wh = TidemarkWallet.mount(host, Object.assign({ api, chat, hub, host: ui }, lastView || {})); lastView = null; setTimeout(checkConnects, 100); openAsked(); }
}
let wh = null;
// the person clicked a notification: the panel opens on the inbox. If the panel is already open and the person is busy (typing, a sheet is open),
// the wallet does not pull them away but shows an "Open" chip. The request from session storage is honoured only right after opening (10 s), not on every mount.
const VIEWS_OK = new Set(['inbox', 'home', 'agents']);
function goView(v) { if (wh && view === 'wallet' && VIEWS_OK.has(v)) { if (typeof wh.nudge === 'function') wh.nudge(v); else wh.go(v); } }
async function openAsked() {
  try { const k = 'tm.openView', o = (await chrome.storage.session.get(k))[k]; if (o) { await chrome.storage.session.remove(k); if (Date.now() - o.at < 10000) goView(o.view); } } catch (e) { /* */ }
}
api.on('state', onState);
api.on('connect', () => checkConnects());
api.on('open', d => { if (d && d.view) { try { chrome.storage.session.remove('tm.openView'); } catch (e) { /* */ } goView(d.view); } });
async function start() { inSetup = false; view = null; const st = await call('status'); cache.state = st; onState(st); }
(async () => {
  connect();
  cache.chains = await call('listChains');
  const st = await call('status'); cache.state = st;
  onState(st);
})();
