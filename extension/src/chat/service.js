// Wallet chat in the service worker: history (chrome.storage.local, last 50), request to our proxy server, offline mode.
// The model lives behind the proxy (OpenAI-compatible provider); the API key is only on the server. Chat only proposes: a card opens the swap screen,
// the person signs and confirms. Sent to the server: message text, mentions {symbol, chain, token address},
// coin symbols on the balance with rounded amounts, the current network, an agent summary (name, pause, spend and lines; no allowlist addresses or sites)
// and contact names with network (no addresses). v4: pending approvals in brief (request id, agent, amount/pair, share of the line, recipient in words:
// "contact Bob" / "on allow-list" / "unknown address", seconds left), recent events in brief (type, agent, amount, coin, verdict/code,
// minutes ago) and account names. Never: wallet, recipient or contact addresses, hashes, sites, the phrase, keys.
// Answer: { text, proposal|null, views?:[{type,…}] }; views (tables, cards) are drawn by the wallet from its own data.
// Stream: with hooks.onDelta we ask the server for stream:true (NDJSON) and pass text along as it is generated; if the stream fails, a normal request.
import { CHAINS, TOKENS, cleanText } from '../core/chains.js';
import { wordlist as bip39en } from '@scure/bip39/wordlists/english';
import { checkAny, localReply, isRu, regSymbol, proposalText, cleanName, checkViews, viewTag, cleanSummary, routeLocal, cleanRefusal, refusalQuestion, refusalReply, railText, railLabel,
  localAnswer, offlineOnlyText, categoryOf, buildDigest, cleanDraft, cannedLocal, unreachableText } from './local.js';
import { sealWith, openWith } from '../core/vault.js';
// v5: local-first: a simple unambiguous request (balances, history, agent status and overview, approvals, help, stop all) is answered on the device right away,
// without the server (routeLocal, threshold LOCAL_THRESHOLD in local.js). Answer stages: the server sends {t:'stage'} on stream events, the wallet shows them (hooks.onStage).
// Click on a refusal in history: p.refusal { agent, code, amount, asset, token, actId } (no addresses) -> explanation and, where relevant, a rail change card, locally.

// v6: history is encrypted (AES-GCM, HKDF key from the unlocked session phrase, engine.chatKey(); wallet locked = no history),
// last KEEP messages and no older than KEEP_DAYS. Action cards from a previous session come with stale:true (the wallet draws "stale",
// buttons disabled). Answer ratings are local only (encrypted, no text, addresses or amounts), JSON export for the developer.
// "Offline only" mode (tm.chatOffline): not a single request to the server. The digest on chat open comes from local data (buildDigest).
const KEY = 'tm.chat', RKEY = 'tm.chatRatings', OKEY = 'tm.chatOffline', DKEY = 'tm.chatDigest', NKEY = 'tm.chatNotice';   // NKEY: the user has read what goes to the server (once)
const KEEP = 200, KEEP_DAYS = 30, RATE_KEEP = 500, CARD_TTL = 15 * 60000, DIGEST_EVERY = 10 * 60000, SEND_HISTORY = 20, MAX_TEXT = 2000;
const LOCKED = { ok: false, code: 'LOCKED', message: 'Unlock the wallet to use the chat.' };
const keyOk = k => typeof k === 'string' && k.length <= 160 && !/0x[0-9a-fA-F]{6,}/.test(k);
const WORDS = new Set(bip39en);
const round = x => Number(Number(x).toPrecision(4));
const priceN = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e9 ? Number(n.toPrecision(6)) : null; };
const vTags = vs => (vs || []).map(viewTag).join(' ');
const pTag = p => p.type === 'stop_all' ? '[proposed: stop all agents]' : p.type === 'rail' ? '[proposed rail change: ' + p.agent + ' ' + railLabel(p.rule) + ' → ' + railText(p.rule, p.value) + ']' : p.type === 'agent' ? '[proposed agent action: ' + p.action + ' ' + p.agent + ']' : p.type === 'send' ? '[proposed send: ' + p.amount + ' ' + p.asset + ' to ' + p.to + ' on ' + p.chain + ']'
  : '[proposed swap: ' + p.amount + ' ' + p.from + ' → ' + p.to + ' on ' + p.chain + ']';
const usdN = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : null; };
const cleanReply = t => String(t).replace(/\r/g, '').split('\n').map(s => cleanText(s, 4000)).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);

// looks like a recovery phrase: 12+ consecutive BIP-39 words -> not sent and not saved
export function looksLikePhrase(t) {
  const w = String(t || '').toLowerCase().split(/[^a-z]+/).filter(Boolean); let run = 0, best = 0;
  for (const x of w) { run = WORDS.has(x) ? run + 1 : 0; if (run > best) best = run; }
  return best >= 12;
}
// addresses (the wallet's and any other) and 64-char hex (key or hash) never go to the server
// non-EVM private keys and bare 64-hex: like the phrase, not sent and not saved
const B58 = '1-9A-HJ-NP-Za-km-z';
const SECRET_RES = [
  /\bS[A-Z2-7]{55}\b/,                                    // Stellar secret seed (StrKey S…)
  new RegExp('\\b[5KL][' + B58 + ']{50,51}\\b'),           // Bitcoin WIF
  new RegExp('\\b[' + B58 + ']{86,90}\\b'),                // Solana 64-byte secret (base58)
  /(^|[^0-9a-fA-Fx])[0-9a-fA-F]{64}(?![0-9a-fA-F])/,       // 64-hex without 0x (EVM / Tron key)
  /\b[xyzt]prv[1-9A-HJ-NP-Za-km-z]{100,}\b/                 // BIP32 extended private key
];
export function looksLikeSecret(t) { const s = String(t); return SECRET_RES.some(r => r.test(s)); }
const hasDigitAndLetter = w => /\d/.test(w) && /[A-Za-z]/.test(w);
export function redact(t) {
  return String(t)
    .replace(/0x[0-9a-fA-F]{64}\b/g, '[hidden key or hash]')
    .replace(/0x[0-9a-fA-F]{40}\b/g, '[address]')
    .replace(/\b[0-9a-fA-F]{64}\b/g, '[hidden key or hash]')
    .replace(/\b(?:bc1|tb1)[ac-hj-np-z02-9]{25,87}\b/gi, '[address]')                 // Bitcoin bech32
    .replace(/\b[GM][A-Z2-7]{55}(?:[A-Z2-7]{13})?\b/g, '[address]')                    // Stellar G… / muxed M…
    .replace(new RegExp('\\bT[' + B58 + ']{33}\\b', 'g'), '[address]')                 // Tron
    .replace(new RegExp('\\b[13][' + B58 + ']{25,34}\\b', 'g'), w => hasDigitAndLetter(w) ? '[address]' : w)  // Bitcoin legacy / P2SH
    .replace(new RegExp('\\b[' + B58 + ']{32,44}\\b', 'g'), w => hasDigitAndLetter(w) ? '[address]' : w);     // Solana and other base58
}

export function createChat(o = {}) {
  const store = o.store, now = o.now || (() => Date.now()), fetchFn = o.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const proxy = typeof o.proxyUrl === 'string' && /^https?:\/\/[^\s/]+$/.test(o.proxyUrl.replace(/\/$/, '')) ? o.proxyUrl.replace(/\/$/, '') : '';
  const timeoutMs = o.timeoutMs || 60000;   // the model provider answers in 10–27 s
  // v9 modelFirst (the extension, bg.js): no offline mode. The model answers; the device answers only the quick chips, the guide and FAQ
  // questions as written, refusal clicks and the swap draft. No server or no answer -> an honest "did not answer" with Try again, never a stand-in.
  // Without modelFirst (the demo without a server, unit tests) the old local-first behaviour stays.
  // o.modelFirst: true, or an async function (bg.js dev builds: e2e suites of the on-device parser may switch it off; release: always on)
  const isModelFirst = async () => { try { return typeof o.modelFirst === 'function' ? (await o.modelFirst()) === true : o.modelFirst === true; } catch (e) { return true; } };
  let busy = false, idc = 1;
  const uid = () => 'm-' + now().toString(36) + '-' + (idc++);
  // key: o.key() -> CryptoKey | null (locked). Without o.key (unit tests) history lives only in memory and is not written to storage.
  const keyFn = typeof o.key === 'function' ? o.key : null, mem = { [KEY]: [], [RKEY]: [] }, fresh = new Set();
  async function getKey() { if (!keyFn) return 'mem'; try { return (await keyFn()) || null; } catch (e) { return null; } }
  const okMsg = m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string';
  const trim = l => { const old = now() - KEEP_DAYS * 86400000; return l.filter(m => okMsg(m) && !(m.ts < old)).slice(-KEEP); };
  async function readEnc(k, key) {                                      // -> array; an old plain array (before v6) is rewritten encrypted
    if (key === 'mem') return mem[k].slice();
    const v = (await store.get([k]))[k];
    if (Array.isArray(v)) { await writeEnc(k, key, v); return v; }
    if (!v) return [];
    try { const l = JSON.parse(await openWith(key, v)); return Array.isArray(l) ? l : []; } catch (e) { return []; }   // unreadable (another key): start fresh
  }
  async function writeEnc(k, key, l) { if (key === 'mem') { mem[k] = l.slice(); return; } await store.set({ [k]: await sealWith(key, JSON.stringify(l)) }); }
  async function load(key) { key = key || await getKey(); if (!key) return null; return trim(await readEnc(KEY, key)); }
  async function save(l, key) { key = key || await getKey(); if (!key) return; await writeEnc(KEY, key, trim(l)); }
  async function noticeOk() { return (await store.get([NKEY]))[NKEY] === true; }
  async function offlineOnly() { if (await isModelFirst()) return false; return (await store.get([OKEY]))[OKEY] === true; }
  async function meta() { const v = (await store.get([DKEY]))[DKEY]; return v && typeof v === 'object' ? v : {}; }
  // an action card is alive only in the session where it was proposed and no longer than CARD_TTL; otherwise "stale", a fresh one is needed
  const staleOf = m => !!m.proposal && (!fresh.has(m.id) || !(now() - m.ts < CARD_TTL));
  const tools = a => (a.views || []).map(v => v.type).concat(a.proposal ? ['card_' + a.proposal.type] : []).slice(0, 6);

  function cleanCtx(p) {
    const chain = CHAINS.some(c => c.id === p.chain) ? p.chain : CHAINS[0].id;
    // v8: priceUsd per holding (public price, no address) so "swap $5 of ETH" can be turned into a coin amount on the device
    const holdings = (Array.isArray(p.holdings) ? p.holdings : []).map(h => ({ symbol: regSymbol(chain, h && h.symbol), amount: Number(h && h.amount), priceUsd: priceN(h && h.priceUsd) }))
      .filter(h => h.symbol && h.amount > 0 && Number.isFinite(h.amount)).slice(0, 40).map(h => h.priceUsd ? { symbol: h.symbol, amount: round(h.amount), priceUsd: h.priceUsd } : { symbol: h.symbol, amount: round(h.amount) });
    const prices = {}; if (p.prices && typeof p.prices === 'object' && !Array.isArray(p.prices)) {
      for (const k of Object.keys(p.prices).slice(0, 20)) { const s = regSymbol(chain, k), v = priceN(p.prices[k]); if (s && v) prices[s] = v; }
    }
    const mentions = []; for (const m of (Array.isArray(p.mentions) ? p.mentions : [])) {
      const c = m && CHAINS.some(x => x.id === m.chain) ? m.chain : chain, sym = regSymbol(c, m && m.symbol); if (!sym || mentions.some(x => x.symbol === sym && x.chain === c)) continue;
      const t = TOKENS[c].find(x => x.symbol === sym); mentions.push({ symbol: sym, chain: c, address: t.native ? null : t.address }); if (mentions.length >= 10) break;
    }
    // agent summary: only name, state, spend and lines; allowlist, sites and addresses never go here
    const agents = []; for (const a of (Array.isArray(p.agents) ? p.agents : [])) {
      const name = a && cleanName(a.name); if (!name || agents.some(x => x.name === name)) continue;
      agents.push({ name, paused: !!a.paused, killed: !!a.killed, spentToday: usdN(a.spentToday) || 0, spentWeek: usdN(a.spentWeek) || 0, spentMonth: usdN(a.spentMonth) || 0,
        dailyLine: usdN(a.dailyLine), weekLine: usdN(a.weekLine), monthLine: usdN(a.monthLine), perTxLimit: usdN(a.perTxLimit), approveAbove: usdN(a.approveAbove) });
      const last = agents[agents.length - 1];                              // v5: hours, template and swap coins for the "before → after" card (no addresses)
      if (a.hours && /^dd:dd$/.test(a.hours.from) && /^dd:dd$/.test(a.hours.to)) last.hours = { from: a.hours.from, to: a.hours.to }; else if (a.hours === null) last.hours = null;
      if (['careful', 'standard', 'open', 'custom'].includes(a.template)) last.template = a.template;
      if (Array.isArray(a.swapTokens)) last.swapTokens = a.swapTokens.filter(x => /^[w.$+-]{1,12}$/.test(String(x))).slice(0, 20).map(String);
      if (agents.length >= 20) break;
    }
    // contacts: name and network. The contact address stays in the wallet; the Send screen fills it in
    const contacts = []; for (const c of (Array.isArray(p.contacts) ? p.contacts : [])) {
      const name = c && cleanName(c.name), ch = c && CHAINS.some(x => x.id === c.chain) ? c.chain : null;
      if (!name || contacts.some(x => x.name === name && x.chain === ch)) continue; contacts.push({ name, chain: ch }); if (contacts.length >= 50) break;
    }
    const out = { chain, holdings, mentions };
    if (Object.keys(prices).length) out.prices = prices;
    if (agents.length) out.agents = agents;
    if (contacts.length) out.contacts = contacts;
    const sum = cleanSummary(p);                                          // approvals, events, accounts: no addresses
    if (sum.approvals.length) out.approvals = sum.approvals;
    if (sum.activity.length) out.activity = sum.activity;
    if (sum.accounts.length) out.accounts = sum.accounts;
    return out;
  }
  // server answer: plain JSON { text, proposal } or an NDJSON stream { t:'delta', text } … { t:'done', text, proposal } | { t:'error' }
  function finish(j, ctx, streamed) {
    if (!j || typeof j.text !== 'string') return null;
    const txt = cleanReply(j.text), views = checkViews(Array.isArray(j.views) ? j.views : streamed || []);   // every view is validated again, unknown ones are dropped
    if (!txt && !j.proposal && !views.length) return null;
    return { text: txt, proposal: j.proposal ? checkAny(j.proposal, ctx) : null, views };
  }
  async function readStream(r, onDelta, onStage) {
    let buf = '', acc = '', done = null; const dec = new TextDecoder(), views = [];
    const eat = chunk => {
      buf += chunk; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const ln = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!ln) continue;
        let o; try { o = JSON.parse(ln); } catch (e) { continue; }
        if (o && o.t === 'delta' && typeof o.text === 'string') { acc = (acc + o.text).slice(0, 8000); try { onDelta(cleanReply(acc)); } catch (e) { /* panel closed */ } }
        else if (o && o.t === 'view' && o.view && views.length < 8) views.push(o.view);
        else if (o && o.t === 'stage' && typeof o.stage === 'string' && onStage) { try { onStage(o.stage); } catch (e) { /* panel closed */ } }
        else if (o && o.t === 'done') done = o;
        else if (o && o.t === 'error') throw new Error('stream error');
      }
    };
    const b = r.body;
    if (b && typeof b.getReader === 'function') { const rd = b.getReader(); for (;;) { const x = await rd.read(); if (x.done) break; eat(typeof x.value === 'string' ? x.value : dec.decode(x.value, { stream: true })); if (done) { try { rd.cancel(); } catch (e) { /* */ } break; } } }
    else if (b && typeof b[Symbol.asyncIterator] === 'function') { for await (const x of b) { eat(typeof x === 'string' ? x : dec.decode(x, { stream: true })); if (done) break; } }
    else eat(await r.text());
    if (!done && buf.trim()) eat('\n');
    if (!done) throw new Error('stream ended early');
    done.streamViews = views;
    return done;
  }
  async function askProxy(list, ctx, onDelta, onStage) {
    if (!proxy || !fetchFn) return null;
    const msgs = list.slice(-SEND_HISTORY).map(m => ({ role: m.role, content: (m.text + (m.proposal ? '\n' + pTag(m.proposal) : '') + (m.views && m.views.length ? '\n' + vTags(m.views) : '')).slice(0, MAX_TEXT) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    const one = async stream => {
      const body = JSON.stringify(stream ? { messages: msgs, context: ctx, stream: true } : { messages: msgs, context: ctx });
      let ac = null, tm = null;
      try {
        ac = new AbortController(); tm = setTimeout(() => ac.abort(), timeoutMs);
        let r;
        const pt = typeof o.passToken === 'function' ? await Promise.resolve(o.passToken()).catch(() => null) : null;   // Tide Pass (opt-in): a tier-only token, no address, for a bigger budget
        try { r = await fetchFn(proxy + '/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...(typeof pt === 'string' && /^c1\.[A-Za-z0-9_-]{10,200}\.[A-Za-z0-9_-]{43}$/.test(pt) ? { 'x-tide-tier': pt } : {}) }, body, signal: ac.signal, credentials: 'omit', cache: 'no-store' }); }
        catch (e) { return { fail: true, timeout: !!(ac && ac.signal.aborted), net: true }; }   // no answer at all: a retry without streaming will not help
        if (!r || !r.ok) return { fail: true };
        const ct = String((r.headers && typeof r.headers.get === 'function' && r.headers.get('content-type')) || '');
        if (stream && /ndjson/i.test(ct)) { const d = await readStream(r, onDelta, onStage); return { res: finish(d, ctx, d.streamViews) }; }
        return { res: finish(await r.json(), ctx) };
      } catch (e) { return { fail: true, timeout: !!(ac && ac.signal.aborted) }; } finally { clearTimeout(tm); }
    };
    // at most two requests per message: the stream; if the answer failed (HTTP error, not a stream, drop mid-stream), one normal request.
    // No network (DNS, drop, CORS) / timeout: an offline answer right away, no second request. The next message tries the proxy again (it may be back).
    if (onDelta) {
      const s1 = await one(true);
      if (s1.res) return s1.res;
      if (s1.timeout || s1.net) return null;
    }
    const s2 = await one(false);
    return s2.res || null;
  }


  // assistant message: question category and view/tool, for local rating (no text, addresses or amounts)
  function bot(fields, u, route, ctx, ru) {
    const a = { id: uid(), role: 'assistant', ts: now(), ...fields };
    a.cat = u.refusalAsk ? 'refusal' : categoryOf(u.text, ctx); a.route = route; a.lang = ru ? 'ru' : 'en'; a.tools = tools(a);
    if (a.proposal) fresh.add(a.id);
    return a;
  }
  return {
    online: !!proxy,
    async history() {
      const key = await getKey(), off = await offlineOnly();
      if (!key) return { ...LOCKED, messages: [], online: !!proxy && !off, offlineOnly: off, noticeOk: await noticeOk() };
      const l = await load(key);
      return { ok: true, messages: l.map(m => staleOf(m) ? { ...m, stale: true } : m), online: !!proxy && !off, offlineOnly: off, modelFirst: await isModelFirst(), noticeOk: await noticeOk() };
    },
    async clear() { fresh.clear(); mem[KEY] = []; await store.remove([KEY]); return { ok: true }; },
    // full wipe (erase wallet): history, ratings, settings and digest state
    async wipe() { fresh.clear(); mem[KEY] = []; mem[RKEY] = []; await store.remove([KEY, RKEY, OKEY, DKEY, NKEY]); return { ok: true }; },
    async dismiss(id) { const key = await getKey(); if (!key) return LOCKED; const l = await load(key); const m = l.find(x => x.id === id); if (!m || !m.proposal) return { ok: false, code: 'BAD_ARG', message: 'Unknown card.' }; m.dismissed = true; await save(l, key); return { ok: true }; },
    async settings() { return { ok: true, offlineOnly: await offlineOnly(), online: !!proxy, modelFirst: await isModelFirst(), noticeOk: await noticeOk() }; },
    async ackNotice() { await store.set({ [NKEY]: true }); return { ok: true, noticeOk: true }; },
    async setOfflineOnly(on) { if (await isModelFirst()) { await store.remove([OKEY]); return { ok: true, offlineOnly: false }; } if (on === true) await store.set({ [OKEY]: true }); else await store.remove([OKEY]); return { ok: true, offlineOnly: on === true }; },
    // answer rating: 'up' | 'down' | null (clear). Stored only here, encrypted; never sent to the server
    async rate(id, v) {
      if (!(v === 'up' || v === 'down' || v === null)) return { ok: false, code: 'BAD_ARG', message: 'Unknown rating.' };
      const key = await getKey(); if (!key) return LOCKED;
      const l = await load(key), m = l.find(x => x.id === id && x.role === 'assistant'); if (!m) return { ok: false, code: 'BAD_ARG', message: 'Unknown message.' };
      if (v) m.rating = v; else delete m.rating; await save(l, key);
      const rs = (await readEnc(RKEY, key)).filter(r => r && r.id !== id);
      if (v) rs.push({ id, rating: v, category: m.cat || 'other', route: m.route || (m.local ? 'local' : m.offline ? 'offline' : 'model'), tools: Array.isArray(m.tools) ? m.tools : tools(m), lang: m.lang || 'en', day: new Date(m.ts).toISOString().slice(0, 10) });
      await writeEnc(RKEY, key, rs.slice(-RATE_KEEP)); return { ok: true, rating: v };
    },
    // rating export for the developer: JSON without message text, addresses or amounts
    async exportRatings() {
      const key = await getKey(); if (!key) return LOCKED;
      const rs = await readEnc(RKEY, key), by = {};
      rs.forEach(r => { const b = by[r.category] || (by[r.category] = { up: 0, down: 0 }); b[r.rating]++; });
      return { ok: true, count: rs.length, json: JSON.stringify({ kind: 'tide-wallet-chat-ratings', v: 1, exported: new Date(now()).toISOString().slice(0, 10), count: rs.length, byCategory: by,
        items: rs.map(r => ({ rating: r.rating, category: r.category, route: r.route, tools: r.tools, lang: r.lang, day: r.day })) }, null, 2) };
    },
    // digest on chat open: only from what the panel sent (local data), the server is not involved
    async digest(d) {
      const t = now(), m = await meta(), key = await getKey();
      if (!(t - (m.openedAt || 0) < DIGEST_EVERY)) { m.since = m.openedAt || t - 86400000; m.openedAt = t; await store.set({ [DKEY]: m }); }   // "since last open" window, moves at most once per DIGEST_EVERY
      let ru = !!(d && d.ru);
      if (key) { const prev = ((await load(key)) || []).filter(x => x.role === 'user' && !x.hidden).pop(); if (prev) ru = isRu(prev.text); }
      const items = buildDigest(d, { now: t, since: m.since, ru }), dis = Array.isArray(m.dismissed) ? m.dismissed : [];
      return { ok: true, items, ru, collapsed: !!m.collapsed, show: items.some(i => !dis.includes(i.key)) };
    },
    async digestState(p) {
      const m = await meta(); p = p || {};
      if (Array.isArray(p.dismissed)) m.dismissed = p.dismissed.filter(keyOk).slice(0, 60);
      if (typeof p.collapsed === 'boolean') m.collapsed = p.collapsed;
      await store.set({ [DKEY]: m }); return { ok: true };
    },
    async send(p, hooks) {
      p = p || {}; const onDelta = hooks && typeof hooks.onDelta === 'function' ? hooks.onDelta : null, onStage = hooks && typeof hooks.onStage === 'function' ? hooks.onStage : null;
      const refusal = cleanRefusal(p.refusal);
      const key = await getKey(); if (!key) return LOCKED;
      if (refusal && (p.text == null || p.text === '')) { const prev = ((await load(key)) || []).filter(m => m.role === 'user' && !m.hidden).pop(); p = { ...p, text: refusalQuestion(refusal, prev ? isRu(prev.text) : false) }; }
      const raw = String(p.text == null ? '' : p.text).replace(/\r/g, '');
      const text = raw.split('\n').map(s => cleanText(s, MAX_TEXT)).join('\n').trim().slice(0, MAX_TEXT);
      if (!text) return { ok: false, code: 'BAD_ARG', message: 'Type a message first.' };
      if (busy) return { ok: false, code: 'BUSY', message: 'The assistant is still answering.' };
      busy = true;
      try {
        // v7: localOnly (the Help and "Watch a test agent" chips, guide example questions): answered on the device, never sent, even before the first-message notice
        const lo = p.localOnly === true, modelFirst = await isModelFirst();
        const ctx = cleanCtx(p), list = await load(key), ru = isRu(text), off = await offlineOnly(), useProxy = !!(proxy && fetchFn) && !off && !lo;
        if (!looksLikePhrase(text) && looksLikeSecret(text)) {
          const u = { id: uid(), role: 'user', text: ru ? '[скрыто: похоже на приватный ключ]' : '[hidden: this looked like a private key]', ts: now(), hidden: true };
          const a = { id: uid(), role: 'assistant', text: ru ? 'Это похоже на приватный ключ. Я его не отправил и не сохранил. Никому его не показывайте: Tide Wallet никогда его не попросит.' : 'This looks like a private key. I did not send or save it. Never share it: Tide Wallet will never ask for it.', ts: now(), offline: true };
          list.push(u, a); await save(list, key); return { ok: true, user: u, reply: a, offline: true };
        }
        if (looksLikePhrase(text)) {
          const u = { id: uid(), role: 'user', text: ru ? '[скрыто: похоже на фразу восстановления]' : '[hidden: this looked like a recovery phrase]', ts: now(), hidden: true };
          const a = { id: uid(), role: 'assistant', text: ru ? 'Это похоже на фразу восстановления. Я её не отправил и не сохранил. Никому её не показывайте: Tide Wallet никогда её не попросит.' : 'This looks like a recovery phrase. It was not sent and not saved. Never share it: Tide Wallet will never ask for it.', ts: now(), offline: true, cat: 'other', route: 'guard', lang: ru ? 'ru' : 'en', tools: [] };
          list.push(u, a); await save(list, key); return { ok: true, user: u, reply: a, offline: true };
        }
        const u = { id: uid(), role: 'user', text: redact(text), ts: now() }; if (ctx.mentions.length) u.mentions = ctx.mentions.map(m => ({ symbol: m.symbol, chain: m.chain }));
        if (refusal) u.refusalAsk = true;
        // v8: the swap draft of the previous answer ("Swap ETH to which coin?"): the on-device parser fills only the missing piece. Never sent to the server.
        const prevA = list.filter(m => m.role === 'assistant').pop(), dr = prevA && prevA.draft && now() - prevA.ts < CARD_TTL ? cleanDraft(prevA.draft) : null;
        const lctx = dr ? { ...ctx, draft: dr } : ctx;
        const withDraft = (f, l) => { const d = l && cleanDraft(l.draft); if (d) f.draft = d; return f; };
        list.push(u);
        // v5: refusal breakdown on click and simple requests are handled on the device, without the server; v6: in "offline only" mode too
        // v8: a short answer to the previous swap question ("sol", "$5") is completed on the device with the kept draft
        const fillR = !refusal && dr ? localAnswer(u.text, lctx) : null, fill = fillR && (fillR.draft || (fillR.proposal && fillR.proposal.type === 'swap')) ? fillR : null;
        const quick = refusal ? { route: 'local', reply: refusalReply(refusal, ctx, ru) } : fill ? { route: 'local', reply: fill } : modelFirst && !lo ? cannedLocal(u.text, ctx) : useProxy || off || lo ? routeLocal(u.text, ctx) : null;
        if (quick && quick.route === 'local') {
          const l = quick.reply, f = { text: l.text, local: true };
          if (!modelFirst && !useProxy && !lo) f.offline = true; if (!modelFirst && lo && !(proxy && fetchFn)) f.offline = true; if (off) f.offlineOnly = true;
          if (l.proposal) f.proposal = l.proposal; if (l.views && l.views.length) f.views = checkViews(l.views); withDraft(f, l);
          const a = bot(f, u, off ? 'offline_only' : 'local', ctx, ru);
          list.push(a); await save(list, key);
          return { ok: true, user: u, reply: a, offline: lo ? !(proxy && fetchFn) : !useProxy, local: true, offlineOnly: off };
        }
        if (lo && !off) {                                                  // v7: local-only question the router did not take: the best on-device answer, no request
          const l = localReply(u.text, lctx), f = { text: l.text, local: true };
          if (!(proxy && fetchFn)) f.offline = true; if (l.proposal) f.proposal = l.proposal; if (l.views && l.views.length) f.views = checkViews(l.views); withDraft(f, l);
          const a = bot(f, u, 'local', ctx, ru);
          list.push(a); await save(list, key);
          return { ok: true, user: u, reply: a, offline: !(proxy && fetchFn), local: true };
        }
        if (off) {                                                         // v6: offline only: not a single request; needs the model -> a polite answer with a hint
          const l = localAnswer(u.text, lctx), f = l ? { text: l.text, offline: true, offlineOnly: true } : { text: offlineOnlyText(ru), offline: true, offlineOnly: true, needsModel: true };
          if (l && l.proposal) f.proposal = l.proposal; if (l && l.views && l.views.length) f.views = checkViews(l.views); withDraft(f, l);
          const a = bot(f, u, 'offline_only', ctx, ru);
          list.push(a); await save(list, key);
          return { ok: true, user: u, reply: a, offline: true, offlineOnly: true };
        }
        if (onStage && useProxy) { try { onStage('thinking'); } catch (e) { /* */ } }
        const remote = useProxy ? await askProxy(list, ctx, onDelta, onStage) : null;
        if (!remote && modelFirst) {                                       // v9: no stand-in answer: say so, offer Try again (the question stays in the chat)
          const a = bot({ text: unreachableText(ru, useProxy ? 'fail' : 'none'), failed: true, retryText: u.text }, u, 'failed', ctx, ru);
          list.push(a); await save(list, key);
          return { ok: true, user: u, reply: a, failed: true };
        }
        let f;
        if (remote) f = { text: remote.text || (remote.proposal ? proposalText(remote.proposal, ru) : '') };
        else { const l = localReply(u.text, lctx); f = { text: l.text, offline: true }; if (l.proposal) f.proposal = l.proposal; if (l.views && l.views.length) f.views = checkViews(l.views); withDraft(f, l); }
        if (remote && remote.proposal) f.proposal = remote.proposal;
        if (remote && remote.views && remote.views.length) f.views = remote.views;
        const a = bot(f, u, remote ? 'model' : 'offline', ctx, ru);
        list.push(a); await save(list, key);
        return { ok: true, user: u, reply: a, offline: !remote };
      } finally { busy = false; }
    }
  };
}
