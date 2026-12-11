/* Tide Wallet (DEMO) front. Classic script, no modules, no framework, no network.
   Mount:   TidemarkWallet.mount(el, { api })   // api defaults to window.TidemarkWalletAPI (wallet/mock-api.js)
            TidemarkWallet.unmount()
   Embed on the landing (screenSource='dom'): give the wallet a host element of the screen size
   (e.g. 380x640 for the laptop "extension" window, full size for the phone), call mount(host), then place
   the host with the CSS matrix3d of the screen plane. The wallet fills its host and never uses fixed positioning.
   Safety: every piece of data goes to the page through textContent / createElement. No innerHTML anywhere.
   Idea: PIN Keypad Unlock + QR Code (116), ziegfiroyt / kevingirelli (21st.dev), code not used
   Idea: Token picker as Search Modal (109), efferd (21st.dev), code not used
   Idea: Fare Selector + Wizard Steps (110), ravikatiyar162 / ddoemonn (21st.dev), code not used
   Idea: Countdown Button (115), ruixen.ui (21st.dev), code not used
   own principle: rails are named sea marks <switch> <chart> <sounding> <buoy> <lighthouse> and every refusal says which one stopped it */
(function (root) {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var ICON = {
    back: 'M15 5l-7 7 7 7', more: 'M5.5 12h.01M12 12h.01M18.5 12h.01', close: 'M6 6l12 12M18 6L6 18', copy: 'M9 9h10v10H9zM5 15V5h10',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
    refresh: 'M20 12a8 8 0 11-2.34-5.66M20 4v5h-5',
    eyeoff: 'M3 3l18 18M10.6 6.1A10 10 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.7 9.7 0 004.4-1',
    plus: 'M12 5v14M5 12h14', swap: 'M7 4v14M4 15l3 3 3-3M17 20V6M14 9l3-3 3 3',
    bridge: 'M3 17c3-6 15-6 18 0M3 17h18M7 13v4M12 11.5V17M17 13v4', send: 'M6 18L18 6M9 6h9v9', recv: 'M18 6L6 18M15 18H6V9',
    buy: 'M3 7h18v11H3zM3 11h18M7 15h3',
    gear: 'M12 9.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zM19.4 13.5l1.6 1.3-1.8 3.1-2-.7a7 7 0 01-1.9 1.1L15 20.4h-3.6l-.4-2.1a7 7 0 01-1.9-1.1l-2 .7-1.8-3.1 1.6-1.3a7 7 0 010-2.2L5.3 10l1.8-3.1 2 .7a7 7 0 011.9-1.1l.4-2.1H15l.4 2.1a7 7 0 011.9 1.1l2-.7 1.8 3.1-1.6 1.3a7 7 0 010 2.2z',
    light: 'M10 9h4l1.5 12h-7zM9.5 9V6.5L12 4l2.5 2.5V9M8 21h8M4 6.5l3 1M20 6.5l-3 1',
    star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z',
    chev: 'M6 9l6 6 6-6', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', check: 'M5 12.5l4.5 4.5L19 7.5',
    agent: 'M12 3v3M6 8h12v10H6zM9.5 12.5v.5M14.5 12.5v.5M9 15.5h6', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
    flip: 'M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4', arrow: 'M5 12h14M13 6l6 6-6 6',
    chat: 'M4 5.5h16v10.5H10l-4.5 3.5V16H4z', up: 'M12 19V5M6 11l6-6 6 6',
    bell: 'M6.5 16.5V11a5.5 5.5 0 0111 0v5.5l1.5 2h-14zM10 20.5a2 2 0 004 0', expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    popup: 'M4 4.5h16v12H4zM9 20.5h6M12 16.5v4', panel: 'M3.5 4.5h17v15h-17zM14.5 4.5v15',
    book: 'M6 3.5h12v17H6zM9 3.5v17M13.5 11a2 2 0 100-4 2 2 0 000 4zM11 15c.5-1.6 4.5-1.6 5 0',
    globe: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM3.5 12h17M12 3.5c2.8 2.8 2.8 14.2 0 17M12 3.5c-2.8 2.8-2.8 14.2 0 17',
    layers: 'M12 4l8.5 4-8.5 4-8.5-4zM3.5 12l8.5 4 8.5-4M3.5 16l8.5 4 8.5-4',
    sliders: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
    help: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM9.6 9.6a2.4 2.4 0 113.6 2.1c-.8.5-1.2 1-1.2 2M12 16.6v.4',
    info: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 11v5.5M12 7.6v.4', right: 'M9.5 6l6 6-6 6',
    mail: 'M3.5 6h17v12h-17zM4 6.5l8 6.5 8-6.5', ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13', clock: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 7.5V12l3 2', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
    home: 'M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4z', spark: 'M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
    scan: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M7 12h10', drop: 'M12 3.5c3 4 6 7.2 6 10.5a6 6 0 01-12 0c0-3.3 3-6.5 6-10.5z', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1 1 0 100-.01'
  };
  var ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
  var current = null, REALMODE = false;            // REALMODE: the real extension engine (api.demo === false)

  // ---------- tiny DOM kit (text only) ----------
  function h(tag, a, kids) {
    var el = document.createElement(tag);
    if (a) for (var k in a) {
      var v = a[k]; if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = String(v);
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    add(el, kids); return el;
  }
  function add(el, kids) {
    if (kids == null) return el; if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (c) { if (c == null || c === false) return; el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  }
  function icon(n) { var s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '20'); s.setAttribute('height', '20'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.6'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('class', 'tw-i'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICON[n]); s.appendChild(p); return s; }
  // replaceChildren without "null": the DOM turns null into the text "null", so empty slots are dropped
  function rc(el) { var k = Array.prototype.slice.call(arguments, 1).filter(function (x) { return x != null && x !== false; }); el.replaceChildren.apply(el, k); return el; }
  function ibtn(n, label, fn, cls) { return h('button', { type: 'button', class: 'tw-ibtn' + (cls ? ' ' + cls : ''), 'aria-label': label, title: label, onclick: fn }, icon(n)); }
  function btn(label, fn, cls) { return h('button', { type: 'button', class: 'tw-btn' + (cls ? ' ' + cls : ''), onclick: fn, text: label }); }
  // ui6: in the extension (REALMODE) there are no TESTNET pills; networks name themselves Base Sepolia / Sepolia. The landing mock keeps DEMO.
  function demoChip(t) { return REALMODE ? null : h('span', { class: 'tw-demo', text: t || 'DEMO' }); }

  // ---------- formatting ----------
  var NF = {};
  function nf(min, max) { var k = min + '-' + max; return NF[k] || (NF[k] = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })); }
  function usd(n) { n = Number(n) || 0; return (n < 0 ? '-$' : '$') + nf(2, 2).format(Math.abs(n)); }
  function amt(n) { n = Number(n) || 0; var a = Math.abs(n); return nf(0, a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 6 : 8).format(n); }
  function feeAmt(n) { n = Number(n) || 0; return n > 0 && n < 0.000000005 ? '0.00000001' : amt(n); }   // upper estimate: a tiny fee is rounded up, not to "0"
  function short(a) { a = String(a || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; }
  // v5: a plain-language transaction breakdown, built locally from the request action and wallet facts (recipient, first time by history).
  // ac: { type:'pay'|'swap', chain, asset, amount, to, from, data? } · f: { rp:{kind,label}, first:true|false|null, chainName, native }
  // -> { kind: transfer|swap|approve|approve_unlimited|contract_call, title, lines[], warn|null }. Only kind goes to the server.
  var SEL_TRANSFER = '0xa9059cbb', SEL_APPROVE = '0x095ea7b3', UNLIMITED = BigInt('0x8000000000000000000000000000000000000000000000000000000000000000');
  function explainTx(ac, f) {
    ac = ac || {}; f = f || {}; var rp = f.rp || { kind: 'unknown', label: 'unknown address' };
    var who = rp.kind === 'contact' ? 'your contact ' + rp.label : rp.kind === 'allow' ? rp.label + ' (on the agent\'s allow-list)' : 'an unknown address' + (ac.to ? ' ' + short(ac.to) : '');
    var firstLine = f.first === true ? 'First payment to this address in your local history.' : f.first === false ? 'This address was paid before (local history).' : null;
    var data = typeof ac.data === 'string' && /^0x[0-9a-fA-F]*$/.test(ac.data) ? ac.data.toLowerCase() : '';
    if (ac.type === 'x402') {
      return { kind: 'x402', title: 'API payment: ' + amt(ac.amount) + ' ' + (ac.asset || 'USDC') + ' to ' + (ac.api || 'an API'),
        lines: ['The wallet signs a payment for exactly this amount to the API\'s address ' + short(ac.to) + ', valid for a few minutes. The API\'s payment service sends it; the wallet sends nothing itself.',
          'A new API asks you first. "Always allow this API" lets the next payments to it go through the agent\'s usual limits.'], warn: null };
    }
    if (ac.type === 'swap') {
      var lines = ['The coins stay in your wallet: ' + amt(ac.amount) + ' ' + ac.from + ' becomes ' + ac.to + (ac.minOut != null ? ', at least ' + amt(ac.minOut) + ' ' + ac.to : '') + '.'];
      if (ac.from && ac.from !== f.native) lines.push('Before the swap the wallet allows the Uniswap router exactly ' + amt(ac.amount) + ' ' + ac.from + ', not an unlimited amount.');
      return { kind: 'swap', title: 'Swap ' + amt(ac.amount) + ' ' + ac.from + ' → ' + ac.to + ' inside your wallet', lines: lines, warn: null };
    }
    if (data.length >= 10 && data !== '0x') {
      var sel = data.slice(0, 10), arg = function (i) { var x = data.slice(10 + 64 * i, 74 + 64 * i); return x.length === 64 ? x : null; };
      if (sel === SEL_APPROVE && arg(0) && arg(1)) {
        var spender = '0x' + arg(0).slice(24), raw = BigInt('0x' + arg(1)), tok = ac.asset || 'tokens';
        if (raw >= UNLIMITED) return { kind: 'approve_unlimited', title: 'UNLIMITED approval of ' + tok + ' to ' + short(spender), lines: ['The spender could take all your ' + tok + ', now and later, without asking again.'], warn: 'Unlimited allowance: cancel unless you fully trust this contract.' };
        var dec = Number.isInteger(ac.decimals) ? ac.decimals : 18, units = Number(raw) / Math.pow(10, dec);
        return { kind: 'approve', title: 'Approval: ' + short(spender) + ' may take up to ' + amt(units) + ' ' + tok, lines: ['Nothing moves now; the spender can take this amount later.'].concat(firstLine ? [firstLine] : []), warn: null };
      }
      if (sel === SEL_TRANSFER && arg(0) && arg(1)) return { kind: 'transfer', title: 'Transfer of ' + amt(ac.amount) + ' ' + (ac.asset || 'tokens') + ' to ' + who, lines: firstLine ? [firstLine] : [], warn: rp.kind === 'unknown' ? 'The recipient is not in your contacts or on the allow-list.' : null };
      return { kind: 'contract_call', title: 'Call to a contract the wallet does not know (function ' + sel + ')', lines: ['The wallet cannot read what this call does.'].concat(firstLine ? [firstLine.replace('payment to this address', 'call to this contract')] : []), warn: 'Unknown contract call: review it before approving.' };
    }
    return { kind: 'transfer', title: 'Transfer of ' + amt(ac.amount) + ' ' + (ac.asset || 'USDC') + ' to ' + who + (f.chainName ? ' on ' + f.chainName : ''), lines: firstLine ? [firstLine] : [], warn: rp.kind === 'unknown' ? 'The recipient is not in your contacts or on the allow-list.' : null };
  }
  function dur(s) { return s < 60 ? '~' + Math.round(s) + ' s' : '~' + Math.round(s / 60) + ' min'; }
  function hms(ts) { return new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }); }
  function dayLabel(ts) {
    var d = new Date(ts), t = new Date(); var a = new Date(d.getFullYear(), d.getMonth(), d.getDate()), b = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    var diff = Math.round((b - a) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function hash32(s) { var x = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  var LOGO_RE = /^logos\/[A-Za-z0-9_\-\/.]{1,80}$/;                  // only a path inside the package (demo and tests have no logo field; the letter circle stays)
  // size: false | true (is-s, 26px) | 'xs' (18px). logo: a path like 'logos/tokens/eth.webp' or null; if the image fails, the letter stays
  // net: {id, name, logo}, network badge in the bottom right corner (≈40 % of the diameter, ring in the background colour), so one coin on two networks is distinguishable
  function coin(sym, size, logo, net) {
    var hue = hash32(sym) % 360, el = h('span', { class: 'tw-coin' + (size === 'xs' ? ' is-xs' : size ? ' is-s' : ''), 'aria-hidden': 'true', text: String(sym || '?').charAt(0) });
    el.style.background = 'linear-gradient(135deg, hsl(' + hue + ' 16% 62%), hsl(' + ((hue + 60) % 360) + ' 14% 20%))';
    if (typeof logo === 'string' && LOGO_RE.test(logo) && logo.indexOf('..') < 0) {
      var im = h('img', { src: logo, alt: '', decoding: 'async', draggable: 'false' });
      im.addEventListener('load', function () { el.classList.add('has-img'); });
      im.addEventListener('error', function () { im.remove(); });
      el.appendChild(im);
    }
    if (net && net.id) {
      var b = h('span', { class: 'tw-coin-net', 'data-tw': 'coin-net', 'data-chain': net.id, 'data-l': String(net.name || '?').charAt(0) });
      if (typeof net.logo === 'string' && LOGO_RE.test(net.logo) && net.logo.indexOf('..') < 0) {
        var ni = h('img', { src: net.logo, alt: '', decoding: 'async', draggable: 'false' });
        ni.addEventListener('load', function () { b.classList.add('has-img'); });
        ni.addEventListener('error', function () { ni.remove(); });
        b.appendChild(ni);
      }
      el.classList.add('has-net'); el.appendChild(b);
    }
    return el;
  }
  function num(v) { var n = Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : NaN; }
  // v0.2.2: amount in dollars <-> coin units (pure; unit tests in extension/test/amount-units.test.js)
  // coin decimals are capped at 8 for typing; the result is rounded DOWN (never more than the dollars typed); a dollar amount that is the
  // whole balance up to half a cent (the person typed the shown balance) gives the exact balance, never more.
  function floorDec(x, d) { x = Number(x); if (!(x > 0) || !isFinite(x)) return 0; d = Math.max(0, Math.min(8, d | 0)); var f = Math.pow(10, d); return Math.floor(x * f * (1 + 1e-12)) / f; }
  function usdToCoin(usdAmt, price, dec, bal) {
    usdAmt = Number(usdAmt); price = Number(price); if (!(usdAmt > 0) || !(price > 0) || !isFinite(usdAmt) || !isFinite(price)) return 0;
    var d = Number.isInteger(dec) && dec >= 0 ? Math.min(dec, 8) : 8, c = floorDec(usdAmt / price, d);
    bal = Number(bal);
    if (bal > 0 && c > bal) return (c - bal) * price < 0.005 ? bal : c;
    if (bal > 0 && c < bal && (bal - c) * price < 0.005 && Math.abs(usdAmt - bal * price) < 0.005) return bal;   // "$12.34" typed for a balance worth $12.3449: the whole balance
    return c;
  }
  function coinToUsd(c, price) { c = Number(c); price = Number(price); return c > 0 && price > 0 && isFinite(c * price) ? Math.round(c * price * 100) / 100 : 0; }
  function plainErr(r) {
    if (!r) return 'Something went wrong. Try again.';
    if (r.code === 'BUSY') return 'Another action is still running. Wait a moment and try again.';
    if (r.code === 'UNCERTAIN') return 'Status unknown — check Activity. The network did not confirm whether it was sent; do not send it again until Activity shows the result.';
    return r.message || 'Something went wrong. Try again.';
  }
  var reduced = function () { try { return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  // ---------- app ----------
  function createApp(host, api, opts) {
    // wallet chat: only if the panel provided an adapter (the extension and its demo); no chat on the landing with the mock
    var chatApi = opts && opts.chat && typeof opts.chat.send === 'function' ? opts.chat : null;
    // Tide Hub feed: the panel's adapter (extension) or the mock's api.hub object (landing); Tide Pass: api.getPass (engine / mock)
    var hubApi = opts && opts.hub && typeof opts.hub.news === 'function' ? opts.hub : api.hub && typeof api.hub === 'object' && typeof api.hub.news === 'function' ? api.hub : null;
    var PASS = typeof api.getPass === 'function';
    var canAgentSwap = typeof api.agentSwap === 'function';
    // rails v2 (templates, limits, hours, access, report) and the panic button: only if the engine supports them (the landing mock does not)
    var RAILS2 = typeof api.agentReport === 'function', canPanic = typeof api.stopAllAgents === 'function';
    var TRADING = typeof api.listPlans === 'function' && typeof api.agentPnl === 'function';   // agent trading: plans, orders, Report (not in the landing mock)
    var S = {
      view: 'home', params: {}, tab: 'tokens', chain: 'all', hideBal: false, q: '', hideZero: true,
      state: api.getState(), bal: null, balErr: null, agents: null, agErr: null, acts: null, actErr: null, approvals: [], apSig: '', at: {},
      wallets: null, tokens: {}, onData: null, open: {}, lastSwap: {}, pass: null, hub: null
    };
    S.prevWallet = S.state && S.state.activeWalletId;
    // hide balance (eye on Home): remembered in this browser; masks the total, every coin amount and value, section totals, 24 h change and agent amounts
    var HIDE_KEY = 'tw.hideBal';
    try { S.hideBal = localStorage.getItem(HIDE_KEY) === '1'; } catch (e) { /* storage off */ }
    function setHideBal(on) { S.hideBal = !!on; try { localStorage.setItem(HIDE_KEY, on ? '1' : '0'); } catch (e) { /* storage off */ } }
    var MASK = '•••';
    function usdM(n) { return S.hideBal ? '$' + MASK : usd(n); }
    var chains = api.listChains();
    // network filter above the coin list: 'all' or a live network; the choice survives a panel restart (localStorage, network id only)
    function liveChain(id) { return chains.some(function (c) { return c.id === id && c.enabled !== false; }); }
    var NET_KEY = 'tw.net';
    try { var savedNet = localStorage.getItem(NET_KEY); if (savedNet && (savedNet === 'all' || liveChain(savedNet))) S.chain = savedNet; } catch (e) { /* storage off */ }
    // ui6: the "Default network for send" setting is gone (the wallet is multichain: the network is chosen in place).
    // Default network for Send/Swap/chat: the token's network from parameters → home filter (if not "all") → the last network
    // with a send or swap (tw.lastNet, live network only) → the first live network. The old setting value was never stored and is not read.
    var LAST_NET_KEY = 'tw.lastNet';
    // first default network: a testnet with coins (coins from earlier versions and tests), else a network with coins (network sheet order), else the first testnet, else the first live one
    function firstLive() {
      if (!REALMODE && liveChain('base')) return 'base';
      var live = chains.filter(function (x) { return x.enabled !== false; }), held = ((S.bal && S.bal.assets) || []).map(function (a) { return a.chain; });
      var has = function (x) { return held.indexOf(x.id) >= 0; };
      var c = live.filter(function (x) { return x.testnet && has(x); })[0] || live.filter(has)[0] || live.filter(function (x) { return x.testnet; })[0] || live[0] || chains[0]; return c.id;
    }
    function defChain() { try { var x = localStorage.getItem(LAST_NET_KEY); if (x && liveChain(x)) return x; } catch (e) { /* storage off */ } return firstLive(); }
    function rememberNet(id) { if (!liveChain(id)) return; try { localStorage.setItem(LAST_NET_KEY, id); } catch (e) { /* storage off */ } }
    function setNet(id) { if (id !== 'all' && !liveChain(id)) return; S.chain = id; try { localStorage.setItem(NET_KEY, id); } catch (e) { /* storage off */ } updTop(); if (S.onData) S.onData('chain'); say('Network: ' + (id === 'all' ? 'all networks' : chainName(id))); }
    var dead = false, offs = [], vTimers = [], apTimer = null, sheet = null, uidc = 0, toastT = null, sched = {}, schedT = null;
    var R = h('div', { class: 'tw-root' });
    var W = h('div', { class: 'tw-win', role: 'region', 'aria-label': REALMODE ? 'Tide Wallet' : 'Tide Wallet, demo' });
    var top = h('header', { class: 'tw-top' });
    var body = h('main', { class: 'tw-body' });
    var foot = h('footer', { class: 'tw-foot', hidden: REALMODE }, [h('span', { text: REALMODE ? 'Testnet build' : 'DEMO · sample data' }), h('span', { class: 'tw-tick', 'aria-hidden': 'true' }), h('span', { text: REALMODE ? 'no real funds' : 'nothing is sent' })]);
    var toastEl = h('div', { class: 'tw-toast', role: 'status', 'aria-live': 'polite' });
    var live = h('div', { class: 'tw-sr', 'aria-live': 'polite' });
    // ui5: bottom navigation bar: Home, AI (chat, if the panel provided an adapter), Agents, Activity. It does not float over content:
    // a separate grid row of the window under the scroll area, so the sticky chat input sits above it and sheets (absolute, z 20) go over it.
    var navEl = h('nav', { class: 'tw-nav', 'aria-label': 'Main', 'data-tw': 'nav', hidden: true });
    add(W, [top, body, foot, navEl, toastEl, live]); R.appendChild(W); host.appendChild(R);

    function uid(p) { return 'tw-' + (p || 'x') + '-' + (++uidc); }
    function chainIsTest(id) { var c = chains.filter(function (x) { return x.id === id; })[0]; return c ? c.testnet !== false : true; }
    function chainName(id) { var c = chains.filter(function (x) { return x.id === id; })[0]; return c ? c.name : String(id); }
    function nativeOf(id) { var c = chains.filter(function (x) { return x.id === id; })[0]; return c ? c.symbol : 'ETH'; }
    // ---- logos, favorites, last swap: backend fields and methods appear gradually; everything is checked for presence ----
    function chainLogo(id) { var c = chains.filter(function (x) { return x.id === id; })[0]; return c && c.logo ? c.logo : null; }
    function chainCoin(id, size) { var el = coin(chainName(id), size, chainLogo(id)); el.style.background = '#1f2630'; return el; }
    function netOf(id) { return id ? { id: id, name: chainName(id), logo: chainLogo(id) } : null; }
    // ---- networks: groups of the "Select network" sheet (main list, Additional networks, Test networks) ----
    // group: 'main' | 'additional' | 'test' (the landing mock has no such field: all networks in the main list). Networks added from Additional
    // and the "Show test networks" switch live in localStorage (network ids and a flag only) and survive a panel restart.
    var ADDED_KEY = 'tw.netAdded', TEST_KEY = 'tw.showTest';
    function chainObj(id) { return chains.filter(function (x) { return x.id === id; })[0] || null; }
    function grpOf(c) { return c.group || (c.testnet ? 'test' : 'main'); }
    function addedNets() { try { var a = JSON.parse(localStorage.getItem(ADDED_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && chainObj(x); }) : []; } catch (e) { return []; } }
    function addNet(id) { var a = addedNets(); if (a.indexOf(id) < 0) a.push(id); try { localStorage.setItem(ADDED_KEY, JSON.stringify(a)); } catch (e) { /* storage off */ } }
    function showTest() { try { return localStorage.getItem(TEST_KEY) !== '0'; } catch (e) { return true; } }   // visible by default: test coins from earlier versions live there
    function setShowTest(on) { try { localStorage.setItem(TEST_KEY, on ? '1' : '0'); } catch (e) { /* storage off */ } }
    // mainnet of a live wallet: real money (the landing mock has no testnet field; it is a demo, not a mainnet)
    function isMain(id) { var c = chainObj(id); return !!(c && c.testnet === false && c.enabled !== false); }
    // square 32px network logo (network sheet); no image = a letter on a dark square
    function netLogo(id, size) {
      var c = chainObj(id), el = h('span', { class: 'tw-nlogo' + (size === 's' ? ' is-s' : ''), 'aria-hidden': 'true', text: String(c ? c.name : id || '?').charAt(0) });
      var lg = c && c.logo;
      if (typeof lg === 'string' && LOGO_RE.test(lg) && lg.indexOf('..') < 0) {
        var im = h('img', { src: lg, alt: '', decoding: 'async', draggable: 'false' });
        im.addEventListener('load', function () { el.classList.add('has-img'); }); im.addEventListener('error', function () { im.remove(); });
        el.appendChild(im);
      }
      return el;
    }
    // the "Mainnet · real funds" line on confirmation screens (one, visible, unobtrusive)
    function mainnetNote(id) {
      if (!isMain(id)) return null; var c = chainObj(id);
      // v0.2.2: a compact banner: lock icon, "Mainnet · real funds", network name and chain id, network logo on the right
      return h('div', { class: 'tw-mainnet', 'data-tw': 'mainnet-note', role: 'note' }, [h('span', { class: 'tw-mn-ic', 'aria-hidden': 'true' }, icon('lock')),
        h('span', { class: 'tw-mn-txt' }, [h('b', { text: 'Mainnet · real funds' }), h('span', { text: ' · ' + c.name + (c.chainId ? ' (chain ' + c.chainId + ')' : '') })]), netLogo(id, 's')]);
    }
    // ---- v0.2.2 confirmation kit (swap, send, bridge, agent requests): token cards, an arrow, rows, the minimum box, network banner / chip ----
    // network: mainnet = the real-funds banner; a test network = a calm "Test network" chip; the landing mock = the network name only
    function cfNet(id) {
      if (isMain(id)) return mainnetNote(id);
      var c = chainObj(id), test = REALMODE && c && c.testnet;
      return h('div', { class: 'tw-cf-net' + (test ? ' is-test' : ''), 'data-tw': test ? 'test-chip' : 'cf-net', role: 'note' }, [netLogo(id, 's'), h('span', { text: (test ? 'Test network · ' : '') + chainName(id) + (test ? ' · no real value' : '') })]);
    }
    // a token card: label ("You pay"), coin with its network badge, amount, symbol, USD value
    function cfTok(label, sym, chain, amount, usdV, tw, approx) {
      return h('div', { class: 'tw-cf-tok', 'data-tw': tw || null }, [h('span', { class: 'tw-k', text: label }),
        h('div', { class: 'tw-cf-tok-row' }, [tcoin(sym, chain), h('span', { class: 'tw-cf-amt' }, [h('b', { class: 'tw-mono', text: (approx ? '≈ ' : '') + amt(amount) }), h('span', { class: 'tw-cf-sym', text: ' ' + sym })])]),
        h('small', { class: 'tw-cf-usd tw-mono', text: usdV > 0 ? '≈ ' + usdP(usdV) : 'no price' })]);
    }
    // recipient card: name (contact / own account) or a short address + copy; the full address stays visible under it
    function cfTo(name, addr, nx) {
      return h('div', { class: 'tw-cf-tok tw-cf-to', 'data-tw': 'cf-to' }, [h('span', { class: 'tw-k', text: 'To' }),
        h('div', { class: 'tw-cf-tok-row' }, [h('span', { class: 'tw-cf-avatar', 'aria-hidden': 'true' }, icon(name ? 'book' : 'send')), h('span', { class: 'tw-cf-amt' }, [h('b', { text: name || short(addr) })]), copyBtn(addr, 'Address')]),
        h('small', { class: 'tw-cf-addr tw-mono' + (nx ? ' tw-wrap' : ''), text: addr })]);
    }
    function cfPair(a, b) { return h('div', { class: 'tw-cf-pair' }, [a, h('div', { class: 'tw-cf-arrow', 'aria-hidden': 'true' }, icon('up')), b]); }
    // rows: [label, value (text or node), tw?, cls?]
    function cfRows(list) {
      return h('dl', { class: 'tw-cf-rows' }, list.filter(Boolean).reduce(function (acc, r) { acc.push(h('dt', { text: r[0] }), typeof r[1] === 'string' ? h('dd', { 'data-tw': r[2] || null, class: r[3] || null, text: r[1] }) : h('dd', { 'data-tw': r[2] || null, class: r[3] || null }, r[1])); return acc; }, []));
    }
    function cfMin(text, tw) { return h('div', { class: 'tw-cf-min', 'data-tw': tw || 'cf-min', role: 'note' }, [h('span', { class: 'tw-cf-min-ic', 'aria-hidden': 'true' }, icon('check')), h('span', { text: text })]); }
    // price impact: green below 0.5 %, amber up to 3 %, red above
    function impEl(p) { p = Number(p) || 0; var k = p < 0.5 ? 'ok' : p < 3 ? 'mid' : 'bad'; return h('span', { class: 'tw-imp is-' + k, 'data-tw': 'impact', 'data-level': k, text: p.toFixed(3) + '%' }); }
    // fee as coin + USD: "≤ 0.00002 ETH ≈ $0.05"
    function feeCoinUsd(chain, sym, x, le) { var pp = priceInfo(chain, sym), u = pp && x > 0 ? x * pp.usd : 0; return (le ? '≤ ' : '') + feeAmt(x) + ' ' + sym + (u > 0 ? ' ≈ ' + usdP(u) : ''); }
    var SENT_KEY = 'tw.sentNets';                                         // networks with a send from this browser already (ids only)
    function sentBefore(id) { try { return (JSON.parse(localStorage.getItem(SENT_KEY) || '[]') || []).indexOf(id) >= 0; } catch (e) { return true; } }
    function markSent(id) { try { var a = JSON.parse(localStorage.getItem(SENT_KEY) || '[]') || []; if (a.indexOf(id) < 0) { a.push(id); localStorage.setItem(SENT_KEY, JSON.stringify(a.slice(-40))); } } catch (e) { /* storage off */ } }
    function firstSendWarn(id) {
      if (!isMain(id) || sentBefore(id)) return null;
      return h('div', { class: 'tw-warn', 'data-tw': 'first-send', role: 'status', text: 'First send on ' + chainName(id) + ' from this wallet. Check the address and the network: a mainnet transfer cannot be undone.' });
    }
    // coin logo with a network badge; if logo is not passed, it is taken from the network token list
    function tcoin(sym, chain, size, logo) { return coin(sym, size, logo !== undefined ? logo : tokLogo(chain, sym), netOf(chain)); }
    function allCoin(size) { return h('span', { class: 'tw-coin tw-coin-all' + (size === 'xs' ? ' is-xs' : size ? ' is-s' : ''), 'aria-hidden': 'true' }, icon('grid')); }
    function tokOf(chain, sym) { return (S.tokens[chain] || []).filter(function (x) { return x.symbol === sym; })[0] || null; }
    function tokLogo(chain, sym) { var t = tokOf(chain, sym); return t && t.logo ? t.logo : null; }
    var FAVX = {}, MAIN_MAX = 12;                                       // FAVX: favourites from getFavorites(chain) { chain: { SYM: true } }
    function favLocal(chain) { try { return JSON.parse(localStorage.getItem('tw.fav.' + chain) || '[]'); } catch (e) { return []; } }
    function favLocalSet(chain, arr) { try { localStorage.setItem('tw.fav.' + chain, JSON.stringify(arr)); } catch (e) { /* storage off */ } }
    function canFav() { return REALMODE && typeof api.toggleFavorite === 'function'; }
    function isFav(chain, sym) { var t = tokOf(chain, sym); return !!((t && t.favorite) || (FAVX[chain] && FAVX[chain][sym]) || (REALMODE && favLocal(chain).indexOf(sym) >= 0)); }
    function favSyms(chain) { return (S.tokens[chain] || []).filter(function (t) { return isFav(chain, t.symbol); }).map(function (t) { return t.symbol; }); }
    function loadFavs() {
      if (!REALMODE || typeof api.getFavorites !== 'function') return;
      chains.forEach(function (c) {
        Promise.resolve(api.getFavorites(c.id)).then(function (r) {
          if (dead || !Array.isArray(r)) return;
          var m = {}; r.forEach(function (x) {
            var s = typeof x === 'string' ? x : x && (x.symbol || x.address); if (!s) return;
            var t = (S.tokens[c.id] || []).filter(function (z) { return z.symbol === s || (z.address && String(z.address).toLowerCase() === String(s).toLowerCase()); })[0];
            m[t ? t.symbol : s] = true;
          }); FAVX[c.id] = m;
        }, function () { /* old backend */ });
      });
    }
    function toggleFav(chain, sym) {
      var t = tokOf(chain, sym); if (!t) return Promise.resolve(false);
      function local() { var a = favLocal(chain), i = a.indexOf(sym); if (i >= 0) a.splice(i, 1); else a.push(sym); favLocalSet(chain, a); return a.indexOf(sym) >= 0; }
      var arg = { chain: chain }; if (t.address) arg.address = t.address; else arg.symbol = sym;
      return Promise.resolve(api.toggleFavorite(arg)).then(function (r) {
        if (r && r.ok) { t.favorite = !!r.favorite; FAVX[chain] = FAVX[chain] || {}; if (r.favorite) FAVX[chain][sym] = true; else delete FAVX[chain][sym]; return !!r.favorite; }
        if (r && r.code && r.code !== 'BAD_METHOD') { toast(plainErr(r)); return isFav(chain, sym); }   // e.g. LIMIT: an honest message, the state is not changed
        return local();                                                  // backend without favourites yet (BAD_METHOD): remember in this browser
      }, function () { return local(); });
    }
    function lastSwapOf(chain) {
      var own = S.lastSwap && S.lastSwap[chain] || null;
      if (!REALMODE || typeof api.getLastSwap !== 'function') return Promise.resolve(own);
      return Promise.resolve(api.getLastSwap(chain)).then(function (r) { return r && r.from && r.to && !r.code ? r : own; }, function () { return own; });
    }
    function curWallet() { return (S.wallets || []).filter(function (w) { return w.id === S.state.activeWalletId; })[0] || null; }
    function balOf(chain, sym) { var a = S.bal && S.bal.assets ? S.bal.assets.filter(function (x) { return x.chain === chain && x.symbol === sym; })[0] : null; return a ? a.balance : 0; }
    // ---- prices: backend getPrices() (extension: peg / DefiLlama on mainnets / ref / pool), else priceUsd and change24h from the token list (landing mock) ----
    // No price = null, and the UI writes "—", not "$0.00". ch24: percent over 24 h or null (no data).
    function priceInfo(chain, sym) {
      var p = S.prices && S.prices[chain] && S.prices[chain][sym];
      if (p) return p.usd > 0 ? { usd: p.usd, ch24: p.ch24 != null && isFinite(p.ch24) ? Number(p.ch24) : null, src: p.src || 'pool', at: isFinite(p.at) ? Number(p.at) : null, stale: !!p.stale, depeg: !!p.depeg, test: chainIsTest(chain) } : null;
      var t = tokOf(chain, sym);
      if (t && t.priceUsd > 0) return { usd: t.priceUsd, ch24: t.change24h != null && isFinite(t.change24h) ? Number(t.change24h) : null, src: REALMODE ? 'peg' : 'demo' };
      return null;
    }
    // source hint: "price: DefiLlama · 2 min ago" (+ "· stale" if the network did not answer and these are the last known prices)
    function agoTxt(t) { var m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
    function priceSrc(pi) {
      var src = pi && typeof pi === 'object' ? pi.src : pi;
      if (src === 'pons') return 'price: Pons (bonding curve or pool), via tidewallet.cc' + (pi.at ? ' · ' + agoTxt(pi.at) : '') + (pi.stale ? ' · stale' : '');
      if (src === 'llama') return 'price: DefiLlama' + (pi.at ? ' · ' + agoTxt(pi.at) : '') + (pi.stale ? ' · stale (network did not answer)' : '') + (pi.depeg ? ' · off its $1 peg' : '');
      var test = !pi || typeof pi !== 'object' || pi.test !== false;
      return src === 'pool' ? (test ? 'test pool rate' : 'Uniswap pool rate') : src === 'ref' ? 'sample price (demo)' : src === 'peg' ? (test ? 'test USDC counted as $1' : 'USDC counted as $1') : 'demo price';
    }
    function usdP(n) { n = Number(n) || 0; if (n >= 1 || n === 0) return usd(n); var d = Math.min(8, Math.max(2, 1 - Math.floor(Math.log10(n)) + 2)); return '$' + nf(2, d).format(n); }
    // change: "+$32.97 (+1.72%)" in green, "−$4.10 (−0.84%)" in red; d = null shows percent only
    function chgEl(d, pct, tw) {
      var dir = pct > 0.004 ? 'up' : pct < -0.004 ? 'down' : 'flat', sg = dir === 'up' ? '+' : dir === 'down' ? '−' : '';
      var p = sg + nf(2, 2).format(Math.abs(pct)) + '%';
      return h('span', { class: 'tw-chg is-' + dir, 'data-tw': tw || 'chg', 'data-dir': dir, text: d == null ? p : sg + '$' + nf(2, 2).format(Math.abs(d)) + ' (' + p + ')' });
    }
    function rowUsd(chain, sym, b) { var pi = priceInfo(chain, sym); return pi ? b * pi.usd : null; }
    function loadPrices() {
      if (dead || S.state.locked || typeof api.getPrices !== 'function') return Promise.resolve();
      return Promise.resolve(api.getPrices()).then(function (r) { if (dead || !r || r.ok === false || !r.prices) return; S.prices = r.prices; notify('prices'); }, function () { /* prices are optional */ });
    }
    // pairs without a route: marked after a failed quote (NO_ROUTE / NO_QUOTE, reason "no pool"), live 10 min, no new requests
    var NOROUTE = {}, NOROUTE_MS = 600000;
    function noRouteOf(chain, from, to) { var k = chain + '|' + from + '|' + to, x = NOROUTE[k]; if (x && Date.now() - x.at < NOROUTE_MS) return x; delete NOROUTE[k]; return null; }
    function setNoRoute(chain, from, to, reason) { var k = chain + '|' + from + '|' + to; if (reason) NOROUTE[k] = { reason: reason, at: Date.now() }; else delete NOROUTE[k]; }
    function toast(t, ms) { toastEl.removeAttribute('data-kind'); toastEl.textContent = t; toastEl.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, ms || 1600); }
    function say(t) { live.textContent = ''; setTimeout(function () { live.textContent = t; }, 30); }
    function every(fn, ms) { var t = setInterval(fn, ms); vTimers.push(t); return t; }
    function later(fn, ms) { var t = setTimeout(fn, ms); vTimers.push(t); return t; }
    function clearViewTimers() { vTimers.forEach(function (t) { clearInterval(t); clearTimeout(t); }); vTimers = []; }
    function copy(text, what, msg) {
      function done() { toast(msg || ((what || 'Text') + ' copied')); }
      function fallback() { try { var t = h('textarea', { class: 'tw-sr', readonly: true, 'aria-hidden': 'true' }); t.value = text; R.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } catch (e) { /* demo */ } done(); }
      try { if (navigator.clipboard && root.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch (e) { fallback(); }
    }
    function copyBtn(text, what) { return ibtn('copy', 'Copy ' + (what || '').toLowerCase(), function () { copy(text, what); }); }
    function run(b, fn, done) {
      if (b.disabled) return;
      // disabling a focused button drops focus to <body>; remember it so Esc and Tab keep working inside the wallet
      var had = document.activeElement === b;
      b.disabled = true; b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true');
      Promise.resolve().then(fn).then(function (r) { fin(); done(r); }, function () { fin(); done({ ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }); });
      function fin() {
        b.disabled = false; b.classList.remove('is-busy'); b.removeAttribute('aria-busy');
        var a = document.activeElement;
        if (had && !dead && (!a || a === document.body)) { if (b.isConnected) b.focus({ preventScroll: true }); else if (!sheet) focusView(); }
      }
    }
    function errBox(msg, retry) { return h('div', { class: 'tw-err', role: 'alert' }, [h('span', {}, [h('b', { text: 'Could not load. ' }), msg]), retry ? btn('Try again', retry, 'is-small') : null]); }
    function skel(n) { var l = h('div', { class: 'tw-list', 'aria-busy': 'true', 'aria-label': 'Loading' }); for (var i = 0; i < n; i++) l.appendChild(h('div', { class: 'tw-skel' })); return l; }
    function empty(text, actionLabel, fn) { return h('div', { class: 'tw-empty' }, [h('span', { text: text }), actionLabel ? btn(actionLabel, fn, 'is-small') : null]); }
    // empty state with a next-step hint: title, text, buttons [label, fn, main?, tw] and a link {label, href}
    function emptyBox(tw, ic, title, text, acts, link) {
      return h('div', { class: 'tw-empty tw-empty-x', 'data-tw': tw }, [h('i', { class: 'tw-empty-ic', 'aria-hidden': 'true' }, icon(ic)), h('b', { class: 'tw-empty-t', text: title }), text ? h('span', { text: text }) : null,
        acts && acts.length ? h('div', { class: 'tw-empty-acts' }, acts.filter(Boolean).map(function (a) { var b = btn(a[0], a[1], 'is-small' + (a[2] ? ' is-main' : '')); if (a[3]) b.setAttribute('data-tw', a[3]); return b; })) : null,
        link ? h('a', { class: 'tw-empty-link', href: link.href, target: '_blank', rel: 'noopener noreferrer', 'data-tw': link.tw || null, text: link.label }) : null]);
    }
    // ---------- test coin faucet: only links to known faucet pages; the wallet requests nothing itself ----------
    var FAUCETS = {
      'base-sepolia': [{ name: 'Base Sepolia faucets', sub: 'docs.base.org · list of network faucets', url: 'https://docs.base.org/base-chain/tools/network-faucets' }],
      sepolia: [{ name: 'Sepolia PoW faucet', sub: 'sepolia-faucet.pk910.de · mine test ETH in the browser', url: 'https://sepolia-faucet.pk910.de/' },
        { name: 'Google Cloud Web3 faucet', sub: 'cloud.google.com · Sepolia', url: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia' }]
    };
    function faucetChains() { return chains.filter(function (c) { return c.enabled !== false && FAUCETS[c.id]; }); }
    function canFaucet() { return REALMODE && faucetChains().length > 0; }
    function faucetSheet(chain0) {
      openSheet('Get test ETH', function (ctx) {
        var fc = faucetChains(), st = { chain: fc.some(function (c) { return c.id === chain0; }) ? chain0 : (fc.some(function (c) { return c.id === S.chain; }) ? S.chain : fc[0].id) };
        var netG = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Network', 'data-tw': 'faucet-nets' }), list = h('ul', { class: 'tw-mlist', 'data-tw': 'faucet-list', 'aria-label': 'Faucet pages' });
        function draw() {
          netG.replaceChildren.apply(netG, fc.map(function (c) { return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'faucet-net', 'data-chain': c.id, 'aria-checked': st.chain === c.id ? 'true' : 'false', onclick: function () { st.chain = c.id; draw(); } }, [chainCoin(c.id, 'xs'), h('span', { text: c.name })]); }));
          var w = curWallet();
          list.replaceChildren.apply(list, FAUCETS[st.chain].map(function (f) {
            var li = mrow({ ic: 'drop', label: f.name, sub: f.sub, href: f.url, ext: true, tw: 'faucet-link', aria: f.name + ', opens a new tab and copies your address' });
            li.btn.setAttribute('data-chain', st.chain);
            li.btn.addEventListener('click', function () { if (w) copy(w.address, 'Address', 'Address copied — paste it on the faucet page'); });
            return li;
          }));
        }
        draw();
        return [h('p', { class: 'tw-muted', style: 'margin:0 0 8px;font-size:13.5px', text: 'Pick the network. The faucet page opens in a new tab and your address is copied, so you can paste it there. Tide Wallet itself requests nothing.' }),
          netG, list, h('p', { class: 'tw-nfa', text: 'Faucets are run by others and give test coins only. Some ask you to sign in or to hold a little mainnet ETH. Never enter your recovery phrase there.' })];
      });
    }
    function head(title, backTo, extra) {
      return h('div', { class: 'tw-head' }, [ibtn('back', 'Back', function () { back(backTo); }), h('h2', { text: title }), extra || null, demoChip()]);
    }

    // ---------- data ----------
    function focusView() { var v = body.querySelector('.tw-view'); if (v) { v.setAttribute('tabindex', '-1'); v.focus({ preventScroll: true }); } }
    // data events are collected and dispatched in one pass per frame: one engine answer (approvals + agents + acts) = one redraw, not five
    var nQ = [], nT = 0, nR = 0;
    function notify(kind) {
      if (dead) return; if (!(kind === 'acts' && S.actErr) && !(kind === 'agents' && S.agErr) && !(kind === 'bal' && S.balErr)) S.at[kind] = Date.now();
      if (nQ.indexOf(kind) < 0) nQ.push(kind);
      if (!nT) { nT = setTimeout(flushNotify, 40) || 1; if (typeof requestAnimationFrame === 'function') nR = requestAnimationFrame(flushNotify); }
    }
    function flushNotify() {
      clearTimeout(nT); if (nR && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(nR); nT = 0; nR = 0;
      if (dead || !nQ.length) return; var ks = nQ; nQ = [];
      var inside = W.contains(document.activeElement); updTop();
      ks.forEach(function (k) { if (S.onData) S.onData(k); });
      applyFx(); if (inside && !sheet && !W.contains(document.activeElement)) focusView();
    }
    function guardList(r) { return Array.isArray(r) ? null : (r && r.code === 'LOCKED' ? 'LOCKED' : plainErr(r)); }
    function loadBal() { if (S.state.locked) return Promise.resolve(); return api.getBalances().then(function (r) { if (dead) return; if (r && r.ok === false) { if (r.code !== 'LOCKED') S.balErr = plainErr(r); } else { S.bal = r; S.balErr = null; tokGap(r); rhSeen(r); } notify('bal'); }, function () { S.balErr = 'Balances did not load.'; notify('bal'); }); }
    function loadAgents() { if (S.state.locked) return Promise.resolve(); return api.listAgents().then(function (r) { if (dead) return; var e = guardList(r); if (e === 'LOCKED') return; if (e) S.agErr = e; else { S.agents = r; S.agErr = null; } notify('agents'); }, function () { S.agErr = 'Agents did not load.'; notify('agents'); }); }
    function loadActs() { if (S.state.locked) return Promise.resolve(); return api.getActivity(80).then(function (r) { if (dead) return; var e = guardList(r); if (e === 'LOCKED') return; if (e) S.actErr = e; else { freshActs(r); S.acts = r; S.actErr = null; txbSync(r); } notify('acts'); if (!S.awayDone && S.acts) { S.awayDone = 1; away(); } }, function () { S.actErr = 'Activity did not load.'; notify('acts'); }); }
    function loadWallets() { if (S.state.locked) return Promise.resolve(); return api.listWallets().then(function (r) { if (dead || !Array.isArray(r)) return; S.wallets = r; notify('wallets'); }); }
    // the last ETH balance on Robinhood Chain this panel read (for the "last known" line of the TIDE gas hint)
    function rhSeen(r) { if (!r || !r.assets || (r.errors || []).some(function (e) { return e && e.chain === 'robinhood'; })) return; var a = r.assets.filter(function (x) { return x.chain === 'robinhood' && x.symbol === 'ETH'; })[0]; S.rhEth = { v: a ? a.balance : 0, at: Date.now() }; }
    // a token that joined the list after it was loaded (the official TIDE, added once its signature checks out) would show a letter
    // instead of its logo: reload the list once per new symbol
    var tokAsked = {};
    function tokGap(r) {
      var miss = ((r && r.assets) || []).filter(function (a) { var k = a.chain + ':' + a.symbol; return S.tokens[a.chain] && !tokOf(a.chain, a.symbol) && !tokAsked[k] && (tokAsked[k] = 1); });
      if (miss.length) loadTokens();
    }
    function loadTokens() { return Promise.all(chains.map(function (c) { return api.listTokens(c.id, '').then(function (l) { S.tokens[c.id] = cleanToks(l); }); })).then(function () { loadFavs(); notify('tokens'); }); }
    // ui6: "Ether (test)", "Dai Stablecoin (demo)" → "Ether", "Dai Stablecoin" on screen (engine and registry unchanged; the network is called Sepolia anyway)
    function cleanToks(l) { if (!REALMODE || !Array.isArray(l)) return l; return l.map(function (t) { return t && typeof t.name === 'string' && /\((?:test|demo)\)\s*$/i.test(t.name) ? Object.assign({}, t, { name: t.name.replace(/\s*\((?:test|demo)\)\s*$/i, '') }) : t; }); }
    function loadApprovals() {
      if (S.state.locked || dead) return Promise.resolve();
      return api.listApprovals().then(function (r) {
        if (dead || !Array.isArray(r)) return;
        var sig = r.map(function (x) { return x.id + ':' + x.status; }).join('|'), changed = sig !== S.apSig; S.apSig = sig; S.approvals = r; S.at.approvals = Date.now();
        var pend = r.some(function (x) { return x.status === 'pending'; });
        if (REALMODE || typeof api.listConnects === 'function') Promise.resolve(api.listConnects()).then(function (l) { var n = Array.isArray(l) ? l.length : 0; if (!dead && n !== (S.connN || 0)) { S.connN = n; notify('approvals'); } }, function () { /* */ });
        if (pend && !apTimer) apTimer = setInterval(loadApprovals, 1000);
        if (!pend && apTimer) { clearInterval(apTimer); apTimer = null; }
        if (changed) { var hold = (S.holdUntil || 0) - Date.now(); if (hold > 0) setTimeout(function () { notify('approvals'); }, hold); else notify('approvals'); }
      });
    }
    function loadAll() {
      loadWallets(); loadBal(); loadAgents(); loadActs(); loadApprovals(); loadTokens(); loadContacts(); loadSites(); loadPrices(); if (TRADING) loadTrading(); loadPass(false); loadHub(false);
      if (RAILS2 && typeof api.listTemplates === 'function') Promise.resolve(api.listTemplates()).then(function (l) { if (!dead && Array.isArray(l)) { S.templates = l; notify('agents'); } }, function () { /* */ });
    }
    // sites the owner allowed window.tide on (extension); the landing mock has no such method
    function loadSites() {
      if (S.state.locked || dead || typeof api.listSites !== 'function') return Promise.resolve();
      return Promise.resolve(api.listSites()).then(function (r) { if (dead || !Array.isArray(r)) return; S.sites = r; notify('sites'); }, function () { /* */ });
    }
    // ---------- contacts (name, address, network). Extension: chrome.storage.local via the engine; mock without these methods: localStorage ----------
    var CT_KEY = 'tw.contacts', CT_MAX = 200;
    function ctApi() { return REALMODE || typeof api.listContacts === 'function'; }
    function ctLocal() { try { var a = JSON.parse(localStorage.getItem(CT_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (c) { return c && typeof c.id === 'string' && typeof c.name === 'string' && ADDR_RE.test(c.address) && typeof c.chain === 'string'; }) : []; } catch (e) { return []; } }
    function ctLocalSet(a) { try { localStorage.setItem(CT_KEY, JSON.stringify(a)); } catch (e) { /* storage off */ } }
    function loadContacts() {
      if (S.state.locked) return Promise.resolve();
      return Promise.resolve(ctApi() ? api.listContacts() : ctLocal()).then(function (r) { if (dead) return; S.contacts = Array.isArray(r) ? r : (S.contacts || []); notify('contacts'); }, function () { S.contacts = S.contacts || []; notify('contacts'); });
    }
    function saveContact(c) {
      if (ctApi()) return Promise.resolve(api.saveContact(c)).then(function (r) { if (r && r.ok) loadContacts(); return r; });
      var name = String(c.name == null ? '' : c.name).replace(/\s+/g, ' ').trim().slice(0, 24), addr = String(c.address || '').trim();
      if (!name) return Promise.resolve({ ok: false, code: 'BAD_ARG', message: 'Give the contact a name.' });
      if (!ADDR_RE.test(addr)) return Promise.resolve({ ok: false, code: 'BAD_ARG', message: 'That is not a valid address (0x and 40 letters or digits).' });
      if (!chains.some(function (x) { return x.id === c.chain; })) return Promise.resolve({ ok: false, code: 'BAD_ARG', message: 'Pick a network.' });
      var a = ctLocal(), dup = a.filter(function (x) { return x.id !== c.id && x.chain === c.chain && x.address.toLowerCase() === addr.toLowerCase(); })[0];
      if (dup) return Promise.resolve({ ok: false, code: 'DUPLICATE', message: 'This address on this network is already saved as ' + dup.name + '.' });
      var i = c.id ? a.map(function (x) { return x.id; }).indexOf(c.id) : -1;
      if (i >= 0) a[i] = { id: a[i].id, name: name, address: addr, chain: c.chain };
      else { if (a.length >= CT_MAX) return Promise.resolve({ ok: false, code: 'LIMIT', message: 'Up to ' + CT_MAX + ' contacts. Delete one first.' }); a.push({ id: 'ct-' + Date.now().toString(36) + '-' + (++uidc), name: name, address: addr, chain: c.chain }); }
      ctLocalSet(a); loadContacts(); return Promise.resolve({ ok: true });
    }
    function removeContact(id) {
      if (ctApi()) return Promise.resolve(api.removeContact(id)).then(function (r) { if (r && r.ok) loadContacts(); return r; });
      ctLocalSet(ctLocal().filter(function (x) { return x.id !== id; })); loadContacts(); return Promise.resolve({ ok: true });
    }
    function contactOf(chain, addr) { return (S.contacts || []).filter(function (c) { return c.chain === chain && c.address.toLowerCase() === String(addr || '').toLowerCase(); })[0] || null; }
    function schedule(k) { sched[k] = 1; if (schedT) return; schedT = setTimeout(function () { var s = sched; sched = {}; schedT = null; if (dead || S.state.locked) return; if (s.bal) { loadBal(); loadPrices(); } if (s.acts) loadActs(); if (s.agents) loadAgents(); if (s.approvals) loadApprovals(); if (s.wallets) loadWallets(); }, 120); }
    offs.push(api.on('state', function (st) {
      var was = S.state.locked; S.state = st;
      if (st.locked !== was) {
        closeSheet(true); clearViewTimers(); if (apTimer) { clearInterval(apTimer); apTimer = null; }
        if (!st.locked) { if (!VIEWS[S.view] || MENU_VIEWS[S.view]) { S.view = 'home'; S.params = {}; } S.bal = S.agents = S.acts = null; loadAll(); }   // unlocking returns to the screen the person was on
        render(); if (st.locked) say('Wallet locked.');
      } else {
        if (S.prevWallet && st.activeWalletId && st.activeWalletId !== S.prevWallet) { S.bal = null; S.acts = null; loadBal(); loadActs(); }   // another account: its own balances and history
        if (S.wallets) schedule('wallets'); notify('state');
      }
      S.prevWallet = st.activeWalletId;
    }));
    offs.push(api.on('activity', function (d) { txbTrack(d); schedule('acts'); schedule('bal'); }));
    var onVisible = function () { if (!dead && document.visibilityState === 'visible' && S.view === 'home') schedule('bal'); };
    document.addEventListener('visibilitychange', onVisible); offs.push(function () { document.removeEventListener('visibilitychange', onVisible); });
    offs.push(api.on('agent', function (d) { schedule('agents'); animAgent(d); }));
    offs.push(api.on('approval', function (d) { if (!animApproval(d)) schedule('approvals'); schedule('agents'); }));
    offs.push(api.on('txstep', function (d) { if (d && (d.planId || d.orderId)) onTradeStep(d); else onTxStep(d); }));
    offs.push(api.on('bridge', function () { schedule('bal'); schedule('acts'); }));
    offs.push(api.on('balances', function () { schedule('bal'); }));             // a non-EVM node answered later: re-read balances
    if (REALMODE) offs.push(api.on('connect', function () { schedule('approvals'); loadSites(); }));
    if (REALMODE) offs.push(api.on('sites', function () { loadSites(); }));
    // ---------- agent trading: plans, orders, P&L report (extension and demo; the landing mock has no such methods, the block stays silent) ----------
    // Presentation only: approve / reject / pause / cancel call the engine; it checks rails and budgets.
    S.plans = []; S.orders = []; var trT = null;
    function pendF(x) { return x.status === 'pending'; }
    function tradePend() { return TRADING ? (S.plans || []).filter(pendF).length + (S.orders || []).filter(pendF).length : 0; }
    function loadTrading() {
      if (!TRADING || S.state.locked || dead) return Promise.resolve();
      return Promise.all([api.listPlans(), api.listOrders()]).then(function (r) { if (dead) return; if (Array.isArray(r[0])) S.plans = r[0]; if (Array.isArray(r[1])) S.orders = r[1]; notify('trading'); }, function () { /* */ });
    }
    function tradingSoon() { if (trT) return; trT = setTimeout(function () { trT = null; loadTrading(); }, 120); }
    // "Run without me" trading session (extension and demo): the wallet is locked while covered plans / orders run; not in the landing mock
    var SESS = TRADING && REALMODE && typeof api.startTradeSession === 'function';
    function sessOn() { var t = S.state && S.state.tradeSession; return !!(SESS && t && t.active); }
    if (SESS) offs.push(api.on('session', function (d) {
      if (!d || dead) return; tradingSoon(); schedule('acts');
      if (d.event === 'step') evToast('ok', (d.title || 'Step done') + ' · session');
      else if (d.event === 'refused') evToast('refuse', (d.title || 'Step skipped') + ' · session', null, 2800);
      else if (d.event === 'ended' && d.reason !== 'replaced') { evToast('calm', 'Trading session ended · keys wiped'); say('Trading session ended.'); }
    }));
    if (TRADING) {
      offs.push(api.on('plan', function (d) { tradingSoon(); schedule('acts'); animTrade('plan', d); }));
      offs.push(api.on('order', function (d) { tradingSoon(); schedule('acts'); animTrade('order', d); }));
    }
    // plain words instead of codes: rail name and a short refusal reason (the code stays in data attributes and in the journal)
    var RAIL_NAME = { 'switch': 'On/off', chart: 'Allowed list', sounding: 'Price check', buoy: 'Spending limit', lighthouse: 'Asks you', funds: 'Funds', trading: 'Trading' };
    var CODE_TXT = { PER_TX_LIMIT: 'Above the per-payment limit', LINE_REACHED: 'Daily limit reached', WEEK_LINE_REACHED: 'Week limit reached', MONTH_LINE_REACHED: 'Month limit reached', UNKNOWN_ADDRESS: 'Address not on its list',
      NOT_ALLOWED: 'Network or swap not allowed', TOKEN_NOT_ALLOWED: 'Coin not allowed', PAIR_NOT_ALLOWED: 'Pair not allowed', NO_SOURCE: 'No price source', NO_QUOTE: 'No price quote', SLIPPAGE_LIMIT: 'Slippage too high',
      PRICE_DEVIATION: 'Price looks off', NO_REF_PRICE: 'No market price', PAUSED: 'Agent is paused', KILLED: 'Agent is stopped', EXPIRED: 'Access time ended', OUTSIDE_HOURS: 'Outside working hours', COOLDOWN: 'Too soon after the last trade',
      DRAWDOWN_STOP: 'Paused after a price drop', TRADE_VOLUME_REACHED: 'Trade volume limit reached', POSITION_LIMIT: 'Position limit reached', FUNDS: 'Not enough funds', TIMED_OUT: 'No answer in time', NEEDS_APPROVAL: 'Needs your OK', SLIPPAGE: 'Price moved', BUSY: 'Wallet busy, try again' };
    function codeTxt(c) { return CODE_TXT[c] || (c ? String(c).toLowerCase().replace(/_/g, ' ') : 'Stopped by a rail'); }
    function plainCodes(t) { return String(t || '').replace(/<(switch|chart|sounding|buoy|lighthouse|trading)>/g, function (_, r) { return RAIL_NAME[r]; }).replace(/\b[A-Z][A-Z_]{4,}\b/g, function (c) { return CODE_TXT[c] ? CODE_TXT[c].toLowerCase() : c; }); }
    var TRS = function (id) { return '[data-tw=tcard][data-id="' + String(id).replace(/[^\w-]/g, '') + '"]'; };
    var CODE_RAIL = { KILLED: 'switch', EXPIRED: 'switch', DRAWDOWN_STOP: 'switch', PAUSED: 'switch', OUTSIDE_HOURS: 'switch', COOLDOWN: 'switch', NOT_ALLOWED: 'chart', TOKEN_NOT_ALLOWED: 'chart', PAIR_NOT_ALLOWED: 'chart', UNKNOWN_ADDRESS: 'chart',
      NO_SOURCE: 'sounding', SLIPPAGE_LIMIT: 'sounding', NO_QUOTE: 'sounding', PRICE_DEVIATION: 'sounding', NO_REF_PRICE: 'sounding', PER_TX_LIMIT: 'buoy', LINE_REACHED: 'buoy', WEEK_LINE_REACHED: 'buoy', MONTH_LINE_REACHED: 'buoy', TRADE_VOLUME_REACHED: 'buoy', POSITION_LIMIT: 'buoy' };
    function animTrade(kind, d) {
      if (!d || dead) return; var w = kind === 'plan' ? 'Plan' : 'Order';
      if (d.status === 'pending' && d.kind) { evToast('go', (kind === 'plan' ? 'A plan' : 'An order') + ' waits for your OK', null, 2800); ping(); }
      else if (d.event === 'skipped') { var rl = CODE_RAIL[d.code] || null; evToast('refuse', w + ' step skipped · ' + codeTxt(d.code), null, 2800); fx(TRS(d.id), 'fx-sweep', 900); if (rl) fx('[data-rail="' + rl + '"]', 'fx-hit-' + rl, 1100); }
      else if (d.status === 'filled') { evToast('ok', 'Order filled · within rails'); fx(TRS(d.id), 'fx-swash', 1100); surge(0.8); }
      else if (d.status === 'completed') evToast('calm', 'Plan finished · budget and dates kept');
      else if (d.event === 'run') fx(TRS(d.id), 'fx-swash', 1100);
      else if (d.status === 'paused' || d.status === 'cancelled' || d.status === 'expired' || d.status === 'rejected') fx(TRS(d.id), 'fx-sweep', 900);
    }
    function onTradeStep(d) {                                             // plan / order execution steps: toasts and a wave across the card
      var id = d.planId || d.orderId, w = d.planId ? 'Plan step' : 'Order'; if (!id || dead) return;
      if (d.step === 'run') { fx(TRS(id), 'fx-press', 700); say(w + ': checking the rails.'); }
      else if (d.step === 'broadcast') { evToast('go', w + ' · sent to network'); say(w + ' sent to the network.'); }
      else if (d.step === 'confirmed') { evToast('ok', w + ' · confirmed'); surge(0.7); fx(TRS(id), 'fx-swash', 1100); say(w + ' confirmed.'); }
      else if (d.step === 'failed') evToast('refuse', w + ' · not confirmed, check Activity');
      else if (d.step === 'unknown') evToast('refuse', w + ' · status unknown, check Activity');
    }
    var TST = { pending: 'Waiting for you', active: 'Running', paused: 'Paused', completed: 'Finished', cancelled: 'Cancelled', rejected: 'Rejected', expired: 'Expired', filled: 'Filled', failed: 'Not filled', unknown: 'Status unknown' };
    var TRADE_HONEST = 'Runs while the browser is open and the wallet is unlocked' + (SESS ? ' (or during Run without me)' : '') + '.';
    function whenTxt(ts) { return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); }
    function histText(e) {
      if (e.status === 'done') return 'Done' + (e.usd != null ? ' · ' + usd(e.usd) : '') + (e.from ? ' · ' + amt(e.amount) + ' ' + e.from + ' → ' + e.to : '') + (e.price ? ' · at ' + amt(e.price) : '');
      if (e.status === 'missed' || e.status === 'idle') return e.message || e.status;
      if (e.status === 'unknown') return 'Status unknown · check Activity' + (e.usd != null ? ' · ' + usd(e.usd) + ' counted until the wallet finds out' : '');
      if (e.status === 'failed') return 'Not sent' + (e.usd != null ? ' · ' + usd(e.usd) + ' returned to the budget' : '');
      return 'Skipped' + (e.n > 1 ? ' ×' + e.n : '') + ' · <' + (e.rail || 'rail') + '> ' + (e.code || '') + (e.message ? ' · ' + e.message : '');
    }
    function tradeCard(x, kind, o) {
      o = o || {};
      var isPlan = kind === 'plan', pend = x.status === 'pending', msg = h('div'), P0 = x.params || {};
      var coins = isPlan ? (x.type === 'dca' ? [P0.from, P0.to] : x.type === 'rebalance' ? Object.keys(P0.targets || {}) : ['USDC']) : [x.from, x.to];
      var tag = isPlan ? ({ dca: 'DCA', rebalance: 'rebalance', recurring_payment: 'subscription' }[x.type] || x.type) : String(x.type).replace('_', ' ');
      var el = h('div', { class: 'tw-req tw-tcard tw-cf-card' + (pend ? ' is-pending' : '') + ' is-' + x.status + enterCls(x, pend), 'data-tw': 'tcard', 'data-kind': kind, 'data-id': x.id, 'data-status': x.status }, [
        h('div', { class: 'tw-req-top' }, [h('b', { text: x.agent }), h('span', { class: 'tw-tag', text: tag }), h('span', { class: 'tw-stxt' + (/cancelled|rejected|expired|failed/.test(x.status) ? ' is-refused' : ''), 'data-tw': 'tcard-status', text: TST[x.status] || x.status })]),
        h('div', { class: 'tw-tcard-what' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, coins.slice(0, 3).map(function (s) { return tcoin(s, x.chain, true); })), h('span', { 'data-tw': 'tcard-text', text: x.text })])]);
      var facts = [];
      if (isPlan) {
        facts.push(['How much', x.type === 'recurring_payment' ? amt(P0.amount) + ' USDC a run' : x.type === 'dca' ? amt(P0.amount) + ' ' + P0.from + ' a run · about ' + usd(x.stepUsd) : 'one swap of up to ' + usd(P0.maxStepUsd) + ' when a coin leaves ±' + P0.tolerancePct + ' %']);
        facts.push(['How often', (x.every || '') + (x.nextAt ? ' · next ' + whenTxt(x.nextAt) : '')]);
        facts.push(['Budget cap', usd(x.spent) + ' of ' + usd(x.budget) + ' used · never more']);
        facts.push(['Until', (x.until ? whenTxt(x.until) : 'no end date') + (x.maxRuns ? ' · at most ' + x.maxRuns + ' runs' : '') + ' · ' + x.runs + ' done' + (x.missed ? ' · ' + x.missed + ' missed' : '')]);
      } else {
        facts.push(['Trigger', x.base + (x.type === 'limit_buy' || x.type === 'stop_loss' ? ' ≤ ' : ' ≥ ') + amt(x.triggerPrice) + ' ' + x.quote + (x.lastPrice ? ' · now ' + amt(x.lastPrice) : '')]);
        facts.push(['Size', amt(x.amount) + ' ' + x.from + ' · about ' + usd(x.notionalUsd) + (x.auto ? ' · placed within “Orders without approval”' : '')]);
        facts.push(['Expires', whenTxt(x.expiresAt)]);
        if (x.fill) facts.push(['Filled', (x.fill.price ? 'at ' + amt(x.fill.price) + ' · ' : '') + 'about ' + amt(x.fill.receive) + ' ' + x.to + ' · ' + usd(x.fill.usd)]);
      }
      facts.push(['Network', chainName(x.chain) + (x.source ? ' · source: ' + x.source : '') + (x.origin ? ' · from ' + x.origin : '')]);
      if (x.endReason && !pend && x.status !== 'active') facts.push(['Ended', String(x.endReason)]);
      if (pend) el.appendChild(cfNet(x.chain));
      el.appendChild(h('dl', { class: 'tw-dl tw-tcard-dl' }, facts.reduce(function (acc, f) { acc.push(h('dt', { text: f[0] }), h('dd', { text: f[1] })); return acc; }, [])));
      if (isPlan) { var fr = x.budget > 0 ? Math.min(1, x.spent / x.budget) : 0; el.appendChild(h('div', { class: 'tw-tbudget', role: 'progressbar', 'aria-label': 'Budget used', 'aria-valuemin': '0', 'aria-valuemax': String(x.budget), 'aria-valuenow': String(x.spent) }, h('i', { style: 'transform:scaleX(' + fr.toFixed(3) + ')' }))); }
      if (!o.compact) el.appendChild(h('p', { class: 'tw-tcard-note', title: TRADE_HONEST, text: isPlan ? 'One approval · each step checked by the rails · runs while the browser is open.' : 'Acts at the trigger price, rails checked · watches while the browser is open.' }));
      if (x.history && x.history.length && !o.compact) el.appendChild(h('details', { class: 'tw-tdet' }, [h('summary', { text: 'History · ' + x.history.length }),
        h('ol', { class: 'tw-thist', 'data-tw': 'tcard-hist' }, x.history.slice(0, 8).map(function (e) { return h('li', { class: 'is-' + e.status }, [h('span', { class: 'tw-mono', text: hms(e.ts) }), h('span', { text: histText(e) })]); }))]));
      var F = isPlan ? { ap: 'approvePlan', rj: 'rejectPlan', pa: 'pausePlan', re: 'resumePlan', ca: 'cancelPlan' } : { ap: 'approveOrder', rj: 'rejectOrder', pa: 'pauseOrder', re: 'resumeOrder', ca: 'cancelOrder' };
      function mk(label, tw, fn, cls, ok) {
        var b = btn(label, null, cls); b.setAttribute('data-tw', tw);
        b.addEventListener('click', function () { run(b, function () { return api[fn](x.id); }, function (r) { if (!r || !r.ok) msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'tcard-error', text: plainErr(r) })); else { if (ok) { say(ok); evToast(fn.indexOf('approve') === 0 || fn.indexOf('resume') === 0 ? 'ok' : 'calm', ok); } loadTrading(); schedule('acts'); } }); });
        return b;
      }
      var btns = [];
      if (pend) btns.push(mk('Reject', 'trade-reject', F.rj, 'is-small', 'Rejected · nothing runs'), mk(isPlan ? 'Approve plan' : 'Approve order', 'trade-approve', F.ap, 'is-main is-small', 'Approved once · each step still goes through the rails'));
      else if (x.status === 'active') btns.push(mk('Pause', 'trade-pause', F.pa, 'is-small', 'Paused'), mk('Cancel', 'trade-cancel', F.ca, 'is-small is-bad', 'Cancelled'));
      else if (x.status === 'paused') btns.push(mk('Cancel', 'trade-cancel', F.ca, 'is-small is-bad', 'Cancelled'), mk('Resume', 'trade-resume', F.re, 'is-main is-small', 'Resumed'));
      if (pend) el.appendChild(h('div', { class: 'tw-count' }, [h('small', { class: 'tw-muted', text: 'No answer by ' + hms(isPlan ? x.expiresAt : x.approveBy) + ' = nothing runs' })]));
      if (btns.length) add(el, [msg, h('div', { class: 'tw-row-btns' }, btns)]);
      if (SESS && x.status === 'active' && !o.compact) el.appendChild(sessRow(x));
      return el;
    }
    // session line in the card: "Runs without you until 18:40 · End" or the "Run without me" button
    function sessRow(x) {
      var ts = S.state.tradeSession || {};
      if (x.inSession && sessOn()) {
        var end = btn('End', null, 'is-small'); end.setAttribute('data-tw', 'session-end');
        end.addEventListener('click', function () { run(end, function () { return api.stopTradeSession(); }, function () { loadTrading(); }); });
        return h('div', { class: 'tw-tsess is-on', 'data-tw': 'tcard-session' }, [h('i', { class: 'tw-sess-dot', 'aria-hidden': 'true' }), h('span', { class: 'tw-li-main' }, [h('b', { text: 'Runs without you until ' + hms(ts.until) }), h('small', { text: 'Trading session · runs while locked' })]), end]);
      }
      var go = btn('Run without me', function () { sessionSheet(); }, 'is-small'); go.setAttribute('data-tw', 'session-start');
      return h('div', { class: 'tw-tsess', 'data-tw': 'tcard-session' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: sessOn() ? 'Not in the running session' : 'Waits while the wallet is locked' }), h('small', { text: sessOn() ? 'Approved after it started. A new session covers it.' : 'Keep it running for 1 to 8 h after auto-lock.' })]), go]);
    }
    function sessionSheet() {
      var live = (S.plans || []).filter(function (x) { return x.status === 'active'; }).length + (S.orders || []).filter(function (x) { return x.status === 'active'; }).length;
      var OPTS = [['1', '1 hour', { hours: 1 }], ['4', '4 hours', { hours: 4 }], ['8', '8 hours', { hours: 8 }], ['plan', 'Until the plan ends', { untilPlan: true }]], pick = OPTS[1];
      openSheet('Run without me', function (ctx) {
        var chips = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'How long', 'data-tw': 'session-len' }), msg = h('div', { role: 'alert' });
        function drawC() { chips.replaceChildren.apply(chips, OPTS.map(function (o) { return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': o === pick ? 'true' : 'false', 'data-tw': 'session-len-' + o[0], text: o[1], onclick: function () { pick = o; drawC(); } }); })); }
        drawC();
        var inp = h('input', { class: 'tw-in', type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', 'data-tw': 'session-pw' });
        var go = btn('Start session', function () {
          run(go, function () { var p = inp.value; inp.value = ''; return api.startTradeSession(Object.assign({ password: p }, pick[2])); }, function (r) {
            if (!r || !r.ok) { msg.replaceChildren(h('div', { class: 'tw-err', 'data-tw': 'session-error', text: plainErr(r) })); return; }
            ctx.close(); evToast('go', 'Agents trade without you until ' + hms(r.until)); say('Trading session started until ' + hms(r.until) + '.'); loadTrading(); schedule('acts');
          });
        }, 'is-main is-wide'); go.setAttribute('data-tw', 'session-go');
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
        var fact = function (t) { return h('li', { text: t }); };
        return [h('p', { class: 'tw-muted', style: 'margin:0 0 8px;font-size:13.5px', 'data-tw': 'session-cover', text: 'Covers the ' + live + (live === 1 ? ' plan or order' : ' plans and orders') + ' running now. Anything approved later is not covered.' }),
          h('div', { class: 'tw-k', text: 'How long' }), chips,
          h('ul', { class: 'tw-sess-facts', 'data-tw': 'session-facts' }, [
            fact('Keeps only the trading keys in memory, 24 h at most. Never the recovery phrase.'),
            fact('Every step still goes through the rails.')]),
          h('details', { class: 'tw-sess-more', 'data-tw': 'session-more' }, [h('summary', { text: 'Details' }), h('ul', { class: 'tw-sess-facts' }, [
            fact('Auto-lock still locks the wallet; everything else asks for the password.'),
            fact('Ends at your time, on Stop all, on End, or when Chrome closes.')]),
            h('p', { class: 'tw-muted tw-sess-honest', 'data-tw': 'session-honest', text: 'Chrome must stay open (minimised is fine) and the computer awake. Malware on this computer is out of scope.' })]),
          h('div', { class: 'tw-field' }, [h('label', { text: 'Password' }), inp]), h('div', { class: 'tw-gap' }), go, h('div', { class: 'tw-gap' }), msg];
      }, { tw: 'session-sheet' });
    }
    function tradeGroups(agentId) {
      var f = function (x) { return !agentId || x.agentId === agentId; };
      var all = (S.plans || []).filter(f).map(function (x) { return ['plan', x]; }).concat((S.orders || []).filter(f).map(function (x) { return ['order', x]; }));
      var by = function (st) { return all.filter(function (p) { return st.indexOf(p[1].status) >= 0; }).sort(function (a, b) { return b[1].createdAt - a[1].createdAt; }); };
      var G = [['Waiting for you', by(['pending']), false], ['Running', by(['active', 'paused']), false], ['Finished', by(['completed', 'filled', 'cancelled', 'rejected', 'expired', 'failed']).slice(0, 10), true]], out = [];
      G.forEach(function (g) { if (!g[1].length) return; out.push(h('div', { class: 'tw-k tw-group', text: g[0] + ' · ' + g[1].length })); g[1].forEach(function (p) { out.push(tradeCard(p[1], p[0], { compact: g[2] })); }); });
      if (!out.length) out.push(empty(agentId ? 'No plans from this agent yet. You approve each one once.' : 'No plans yet. You approve each one once.'));
      return out;
    }
    function viewPlans() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Plans and orders' }), box = h('div', { 'data-tw': 'plans' });
      function draw() { box.replaceChildren.apply(box, tradeGroups(null)); }
      add(v, [head('Plans and orders'), h('p', { class: 'tw-muted tw-trade-honest', 'data-tw': 'trade-honest', text: TRADE_HONEST }), box]);
      draw(); loadTrading();
      S.onData = function (k) { if (k === 'trading' || k === 'agents') draw(); };
      return v;
    }
    // ---- P&L report: tiles, SVG (volume by day + cumulative realized P&L), best and worst trades, refusals ----
    function pnlSvg(r) {
      var s = r.series || [], n = s.length || 1, W = 320, H = 132, top = 10, base = 92, bw = Math.max(3, Math.floor((W - (n - 1) * 2) / n)), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
      var maxV = Math.max.apply(null, s.map(function (d) { return (d.paid || 0) + (d.swaps || 0); }).concat([1]));
      var cums = s.map(function (d) { return d.cum || 0; }), lo = Math.min.apply(null, cums.concat([0])), hi = Math.max.apply(null, cums.concat([0])), span = hi - lo || 1;
      var svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'tw-bars tw-pnl-svg'); svg.setAttribute('role', 'img'); svg.setAttribute('data-tw', 'pnl-chart');
      svg.setAttribute('aria-label', 'By day, last ' + n + ' days: payments and swap volume as bars, realized P&L so far as a line, now ' + usd(cums[cums.length - 1] || 0));
      function el(nm, at, t) { var e = document.createElementNS(SVGNS, nm); for (var k in at) e.setAttribute(k, String(at[k])); if (t != null) e.textContent = t; svg.appendChild(e); return e; }
      el('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, class: 'tw-bars-base' });
      s.forEach(function (d, i) {
        var x = i * (bw + gap), hp = d.paid > 0 ? Math.max(1.5, d.paid / maxV * (base - top - 20)) : 0, hs = d.swaps > 0 ? Math.max(1.5, d.swaps / maxV * (base - top - 20)) : 0;
        if (hs) el('rect', { x: x.toFixed(1), y: (base - hs).toFixed(1), width: bw, height: hs.toFixed(1), rx: 2, class: 'tw-pnl-swap', 'data-tw': 'pnl-bar' });
        if (hp) el('rect', { x: x.toFixed(1), y: (base - hs - hp).toFixed(1), width: bw, height: hp.toFixed(1), rx: 2, class: 'tw-pnl-paid' });
        if (!hs && !hp) el('rect', { x: x.toFixed(1), y: base - 1, width: bw, height: 1, class: 'tw-bars-zero' });
      });
      var flat = hi === lo, y = function (v) { return flat ? (top + base) / 2 : top + (hi - v) / span * (base - top - 6); }, pts = s.map(function (d, i) { return (i * (bw + gap) + bw / 2).toFixed(1) + ',' + y(d.cum || 0).toFixed(1); });
      if (lo < 0 && hi > 0) el('line', { x1: 0, x2: W, y1: y(0).toFixed(1), y2: y(0).toFixed(1), class: 'tw-pnl-zero' });
      if (pts.length > 1) el('polyline', { points: pts.join(' '), class: 'tw-pnl-line' + ((cums[cums.length - 1] || 0) < 0 ? ' is-neg' : ''), fill: 'none' });
      var lab = function (i, anchor) { var d = s[i]; if (!d) return; el('text', { x: (i * (bw + gap) + (anchor === 'end' ? bw : 0)).toFixed(1), y: base + 14, 'text-anchor': anchor, class: 'tw-bars-day' }, i === n - 1 ? 'today' : new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })); };
      lab(0, 'start'); lab(n - 1, 'end');
      return svg;
    }
    function tradeRow(t) {
      var pos = t.pnl > 0, neg = t.pnl < 0;
      return h('li', { class: 'tw-li tw-trow', 'data-tw': 'pnl-trade' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, [tcoin(t.from, t.chain, true), tcoin(t.to, t.chain, true)]),
        h('span', { class: 'tw-li-main' }, [h('b', { text: amt(t.amount) + ' ' + t.from + ' → ' + t.to }), h('small', { class: 'tw-mono', text: whenTxt(t.ts) + ' · ' + usd(t.usd) + (t.planId ? ' · plan' : t.orderId ? ' · order' : '') + (t.unmatched ? ' · basis unknown for ' + amt(t.unmatched) : '') })]),
        h('b', { class: 'tw-mono' + (pos ? ' is-up' : neg ? ' is-down' : ''), text: (pos ? '+' : '') + usd(t.pnl) })]);
    }
    function pnlPane(agentId) {
      var box = h('div', { 'data-tw': 'pnl' }), days = 7, seq = 0, body2 = h('div');
      var chips = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Report period' });
      function chipsDraw() { chips.replaceChildren.apply(chips, [7, 30].map(function (d) { return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': d === days ? 'true' : 'false', 'data-tw': 'pnl-' + d, text: d + ' days', onclick: function () { days = d; chipsDraw(); draw(); } }); })); }
      function tile(label, val, tw, cls, sub) { return h('div', { class: 'tw-tile' + (cls ? ' ' + cls : ''), 'data-tw': tw }, [h('small', { text: label }), h('b', { class: 'tw-mono', text: val }), sub ? h('small', { class: 'tw-muted', text: sub }) : null]); }
      function sign(v) { return (v > 0 ? '+' : '') + usd(v); }
      function draw() {
        var my = ++seq; if (!body2.firstChild) body2.replaceChildren(skel(3));
        Promise.resolve(api.agentPnl(agentId, { days: days })).then(function (r) {
          if (dead || my !== seq) return;
          if (!r || !r.ok) { body2.replaceChildren(errBox(plainErr(r), draw)); return; }
          var RN = ['switch', 'chart', 'sounding', 'buoy', 'lighthouse', 'funds'], codes = Object.keys(r.refusals.byCode || {}).sort(function (a, b) { return r.refusals.byCode[b] - r.refusals.byCode[a]; });
          var parts = [h('div', { class: 'tw-tiles' }, [tile('Paid', usd(r.paidUsd), 'pnl-paid'), tile('Swap volume', usd(r.swapVolumeUsd), 'pnl-volume', null, r.trades + (r.trades === 1 ? ' swap' : ' swaps')),
            tile('Realized P&L', sign(r.realizedUsd), 'pnl-realized', r.realizedUsd > 0 ? 'is-up' : r.realizedUsd < 0 ? 'is-down' : ''), tile('Unrealized', sign(r.unrealizedUsd), 'pnl-unrealized', r.unrealizedUsd > 0 ? 'is-up' : r.unrealizedUsd < 0 ? 'is-down' : '', 'open positions, prices now')]),
            pnlSvg(r), h('div', { class: 'tw-pnl-legend', 'aria-hidden': 'true' }, [h('span', { class: 'is-paid', text: 'payments' }), h('span', { class: 'is-swap', text: 'swaps' }), h('span', { class: 'is-line', text: 'realized P&L so far' })])];
          parts.push(h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Best trades' }), r.best.length ? h('ul', { class: 'tw-list' }, r.best.map(tradeRow)) : h('p', { class: 'tw-muted', text: 'No profitable sale in this period.' }));
          parts.push(h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Worst trades' }), r.worst.length ? h('ul', { class: 'tw-list' }, r.worst.map(tradeRow)) : h('p', { class: 'tw-muted', text: 'No losing sale in this period.' }));
          if (r.positions.length) parts.push(h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Open positions (bought by this agent)' }), h('ul', { class: 'tw-list' }, r.positions.map(function (p) { return h('li', { class: 'tw-li tw-trow' }, [tcoin(p.sym, p.chain, true), h('span', { class: 'tw-li-main' }, [h('b', { text: amt(p.amount) + ' ' + p.sym }), h('small', { class: 'tw-mono', text: 'cost ' + usd(p.cost) + (p.value != null ? ' · now ' + usd(p.value) : ' · no price now') })]), h('b', { class: 'tw-mono' + (p.pnl > 0 ? ' is-up' : p.pnl < 0 ? ' is-down' : ''), text: p.pnl == null ? '—' : sign(p.pnl) })]); })));
          parts.push(h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Refusals by rail · ' + r.refusals.total }), h('div', { class: 'tw-refusals', 'data-tw': 'pnl-refusals' }, RN.map(function (k) { var n = r.refusals.byRail[k] || 0; return h('span', { class: 'tw-ref' + (n ? ' is-hit' : ''), 'data-rail': k }, [h('span', { class: 'tw-rail', text: RAIL_NAME[k] || k }), h('b', { class: 'tw-mono', text: String(n) })]); })));
          if (codes.length) parts.push(h('p', { class: 'tw-mono tw-muted', style: 'font-size:11.5px;overflow-wrap:anywhere', 'data-tw': 'pnl-codes', text: codes.map(function (c) { return codeTxt(c) + ' ×' + r.refusals.byCode[c]; }).join(' · ') }));
          parts.push(h('p', { class: 'tw-muted tw-tcard-note', 'data-tw': 'pnl-method', title: 'Each sale is matched with the oldest coins this agent bought, in USD at the pool quote at trade time.' + (r.unmatched ? ' Coins it did not buy count as zero P&L.' : ''), text: 'FIFO, without network fees · open plans ' + r.plans + ' · orders ' + r.orders }));
          body2.replaceChildren.apply(body2, parts);
        });
      }
      chipsDraw(); add(box, [chips, body2]); draw();
      return { el: box, draw: draw };
    }
    // ---------- anim: what happened and what is next (presentation only; rails, limits and signing untouched) ----------
    // Idea: Hold to Confirm (111), ddoemonn (21st.dev), code not used  (approval = an explicit state, not a blink)
    // own principle: water and lighthouse: send steps as markers on a line, a wave across the card on success, the buoy rocks on its rail.
    // transform/opacity only, short (300-900 ms), no infinite loops (except the waiting ring, which is time-driven);
    // with prefers-reduced-motion CSS turns all animations off and JS adds no delays: the same texts and statuses appear at once.
    var RMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function still() { return !!(RMQ && RMQ.matches); }
    S.tx = {}; S.fresh = {}; S.seenAp = {}; S.txTs = 0;
    var txQ = {}, txT = {}, fxQ = [], fxT = [], pingT = null, awayEl = null, awayT = null, panicAt = 0;
    var TXS = [['approved', 'Approved'], ['signed', 'Signed'], ['broadcast', 'Sent'], ['confirmed', 'Done']];
    var TXHEAD = ['Approved · sending', 'Signed · sending', 'Sent to network · confirming', 'Confirmed'];
    var TXSAY = ['Approved. Sending.', 'Signed.', 'Sent to the network.', 'Confirmed. Paid.'];
    // waiting ring: two half-discs rotate (transform), the hole is a static mask; no redrawing of SVG internals
    function ringEl() { return h('span', { class: 'tw-ring', 'aria-hidden': 'true' }, [h('span', { class: 'tw-ring-c is-r' }, h('i')), h('span', { class: 'tw-ring-c is-l' }, h('i'))]); }
    function ringSet(r, frac) {
      if (!r) return; var p = 360 * Math.max(0, Math.min(1, 1 - frac)), a = r.querySelector('.is-r i'), b = r.querySelector('.is-l i');
      if (a) a.style.transform = 'rotate(' + p.toFixed(1) + 'deg)'; if (b) b.style.transform = 'rotate(' + Math.max(0, p - 180).toFixed(1) + 'deg)';
    }
    function enterCls(x, pend) { if (!pend || S.seenAp[x.id]) return ''; S.seenAp[x.id] = 1; S.txTs = S.txTs || 0; return still() ? '' : ' fx-enter'; }
    // event toast: kind icon, text, and a rail label if needed (it rocks in its own way)
    function evToast(kind, text, rail, ms) {
      var kids = [h('i', { class: 'tw-toast-ic is-' + kind, 'aria-hidden': 'true' }), document.createTextNode(text)];
      if (rail) kids.push(h('span', { class: 'tw-rail tw-toast-rail fx-hit-' + rail, 'data-rail-name': rail, text: RAIL_NAME[rail] || rail }));
      toastEl.replaceChildren.apply(toastEl, kids); toastEl.setAttribute('data-kind', kind);
      toastEl.classList.remove('is-on'); void toastEl.offsetWidth; toastEl.classList.add('is-on');
      clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, ms || 2400);
    }
    // effects on elements that may not be in the DOM yet (the list redraws later): wait up to 3 s
    function fx(sel, cls, ms, stagger) { fxQ.push({ sel: sel, cls: cls, ms: ms || 1400, until: Date.now() + 3000, stagger: stagger }); applyFx(); }
    function applyFx() {
      if (dead || !fxQ.length) return; var now = Date.now();
      fxQ = fxQ.filter(function (f) {
        if (now > f.until) return false;
        var els = W.querySelectorAll(f.sel); if (!els.length) return true;
        els.forEach(function (e, i) { if (f.stagger) e.style.setProperty('--i', String(i)); e.classList.remove(f.cls); void e.offsetWidth; e.classList.add(f.cls); fxT.push(setTimeout(function () { e.classList.remove(f.cls); }, f.ms)); });
        return false;
      });
    }
    function ping() { if (!T.badge || still()) return; T.badge.classList.add('fx-ping'); T.inbox.classList.add('fx-beam'); clearTimeout(pingT); pingT = setTimeout(function () { T.badge.classList.remove('fx-ping'); T.inbox.classList.remove('fx-beam'); }, 1500); }
    var AGS = function (id) { return '.tw-agent[data-id="' + String(id).replace(/[^\w-]/g, '') + '"]'; };
    function animAgent(d) {
      if (!d || dead) return; var a = d.id ? agentById(d.id) : null, nm = a ? a.name : 'Agent';
      if (d.event === 'connected') { fx(AGS(d.id), 'fx-in', 1900); evToast('ok', 'Agent connected'); say('Agent connected. It is in your list.'); }
      else if (d.event === 'paused') { fx(AGS(d.id), 'fx-sweep', 900); fx(AGS(d.id) + ' .tw-st', 'fx-pop', 600); evToast('calm', nm + ' paused'); }
      else if (d.event === 'resumed') { fx(AGS(d.id), 'fx-sweep', 900); fx(AGS(d.id) + ' .tw-st', 'fx-pop', 600); evToast('ok', nm + ' resumed'); }
      else if (d.event === 'killed') { fx(AGS(d.id), 'fx-sweep', 900); evToast('calm', nm + ' stopped'); }
      else if (d.event === 'panic') { if (Date.now() - panicAt < 900) return; panicAt = Date.now(); fx('.tw-agent', 'fx-wave', 1500, true); fx('.tw-stopcard', 'fx-sweep', 900); surge(0.9); }
      else if (d.event === 'expired') { fx(AGS(d.id), 'fx-sweep', 900); }
      else if (d.event === 'drawdown') { fx(AGS(d.id), 'fx-sweep', 900); fx('[data-rail="switch"]', 'fx-hit-switch', 1100); evToast('refuse', nm + ' paused itself: price drop', null, 3600); say(nm + ' paused itself: drawdown stop.'); }
    }
    function surge(v) { try { document.dispatchEvent(new CustomEvent('tw:surge', { detail: { v: v } })); } catch (e) { /* no sea */ } }
    // the request left (refusal/expiry): the card calmly leaves, then the list redraws; true = the redraw was deferred
    function animApproval(d) {
      if (!d || !d.id || dead) return false;
      if (d.status !== 'cancelled' && d.status !== 'expired') return false;
      if (S.tx[d.id]) return false;
      var cards = W.querySelectorAll('[data-tw=req][data-id="' + String(d.id).replace(/[^\w-]/g, '') + '"], [data-tw=v-req][data-id="' + String(d.id).replace(/[^\w-]/g, '') + '"]');
      var t = d.status === 'expired' ? 'No answer in time · not sent' : 'Cancelled · not sent';
      evToast('calm', t); say(t.replace(' · ', '. ') + '.');
      if (!cards.length || still()) return false;
      S.holdUntil = Date.now() + 420; cards.forEach(function (c) { c.classList.add('fx-leave'); });
      fxT.push(setTimeout(function () { schedule('approvals'); }, 420)); return true;
    }
    // new Activity rows: highlight, a toast with the rail (except payments already tracked by the step indicator)
    function freshActs(r) {
      if (!S.acts || !Array.isArray(r)) return; var have = {}; S.acts.forEach(function (x) { have[x.id] = 1; });
      var nw = r.filter(function (x) { return !have[x.id]; }).slice(0, 3); if (!nw.length) return;
      nw.forEach(function (x) { S.fresh[x.id] = 1; fxT.push(setTimeout(function () { delete S.fresh[x.id]; }, 2600)); });
      var x = nw.filter(function (y) { return y.agentId; })[0]; if (!x) return;
      if (x.code === 'DRAWDOWN_STOP' && !x.swap && /drawdown stop/.test(x.title || '')) return;   // drawdown stop is announced by animAgent
      var i = actInfo(x), recentTx = Date.now() - S.txTs < 6000, amtTxt = i.amount != null ? amt(i.amount) + (i.coin ? ' ' + i.coin : '') : '';
      if (recentTx && i.kind !== 'refusal') return;      // a payment already followed by the step indicator is not announced twice
      if (i.kind === 'payment' || (i.kind === 'swap' && i.isAgent)) { evToast('ok', i.who + (i.kind === 'swap' ? ' swapped ' : ' paid ') + amtTxt + ' · within rails'); say(i.who + (i.kind === 'swap' ? ' swapped ' : ' paid ') + amtTxt + ', within the rails.'); fx('.tw-nav-btn[data-v=activity]', 'fx-pop', 600); }
      else if (i.kind === 'refusal') {
        var rail = i.rail || (i.code === 'TIMED_OUT' ? 'lighthouse' : null);
        evToast('refuse', i.who + ': ' + (amtTxt ? amtTxt + ' ' : '') + 'refused · ' + codeTxt(i.code), null, 2800); say(i.who + ': refused' + (rail ? ' at ' + rail : '') + '. Nothing was paid.');
        if (rail) fx('[data-rail="' + rail + '"]', 'fx-hit-' + rail, 1100);
      }
    }
    // "before → after" for a numeric rail: the value in the hint changes with a short morph (the text stays "Saved.")
    function wasNow(hint, o, n) {
      if (o == null || n == null || o === n) return;
      hint.setAttribute('data-was', 'was ' + o + ' → now ' + n); hint.classList.remove('fx-was'); void hint.offsetWidth; hint.classList.add('fx-was');
      say('Changed from ' + o + ' to ' + n + '.');
    }
    // ---- send steps: approved -> signed -> broadcast -> confirmed (the engine sends 'txstep'; without events: a short simulation) ----
    function onTxStep(d) {
      if (!d || !d.approvalId || dead) return; var t = S.tx[d.approvalId] || (S.tx[d.approvalId] = { k: -1 });
      t.real = true; S.txTs = Date.now(); txPush(d.approvalId, { step: d.step, hash: d.hash, block: d.block });
    }
    function txPush(id, ev) { (txQ[id] = txQ[id] || []).push(ev); if (!txT[id]) txPump(id); }
    function txPump(id) {
      var q = txQ[id]; if (!q || !q.length || dead) { txT[id] = 0; return; }
      txApply(id, q.shift());
      txT[id] = setTimeout(function () { txT[id] = 0; txPump(id); }, still() ? 0 : 420);   // steps appear one by one, they do not merge
    }
    function txApply(id, ev) {
      var t = S.tx[id] || (S.tx[id] = { k: -1 }), k = TXS.map(function (s) { return s[0]; }).indexOf(ev.step);
      t.pressing = false; if (ev.hash) t.hash = ev.hash; if (ev.block != null) t.block = ev.block;
      if (ev.step === 'failed') t.failed = true; else if (ev.step === 'unknown') t.unknown = true; else if (k > t.k) t.k = k;
      if ((t.failed || t.unknown || t.k === 3) && !t.doneAt) { t.doneAt = Date.now(); fxT.push(setTimeout(function () { if (!dead) notify('approvals'); }, still() ? 50 : 1700)); }
      S.txTs = Date.now();
      var had = paintTx(id);
      say(t.unknown ? 'Status unknown. Check Activity before trying again.' : t.failed ? 'The network did not confirm it. Check Activity.' : TXSAY[t.k] + (ev.step === 'broadcast' && t.hash ? ' Hash ' + short(t.hash) + '.' : '') + (ev.step === 'confirmed' && t.block ? ' Block ' + t.block + '.' : ''));
      if (!had && t.k === 0) evToast('go', 'Approved · sending');
      if (t.unknown) { evToast('refuse', 'Status unknown · check Activity'); }
      else if (t.failed) { evToast('refuse', 'Not confirmed · check Activity'); }
      else if (t.k === 3) txDone(id, t, had);
      var ks = Object.keys(S.tx); if (ks.length > 30) delete S.tx[ks[0]];
    }
    // a card with a send in progress stays in place (not rebuilt and not moved) until the steps finish plus ~1.5 s
    function txActive(id) { var t = S.tx[id]; return !!t && !(t.doneAt && Date.now() - t.doneAt > (still() ? 0 : 1500)); }
    function txSettled(id) { var t = S.tx[id]; return !!t && !!t.doneAt && !txActive(id); }
    function txCards(id) { var q = String(id).replace(/[^\w-]/g, ''); return W.querySelectorAll('[data-tw=req][data-id="' + q + '"], [data-tw=v-req][data-id="' + q + '"]'); }
    function buildTx(card, id) {
      var tx = card.querySelector('[data-tw=tx]'); if (tx) return tx;
      tx = h('div', { class: 'tw-tx', 'data-tw': 'tx', 'data-id': id, role: 'group', 'aria-label': 'Payment progress' }, [
        h('div', { class: 'tw-tx-head' }, [h('b', { 'data-tw': 'tx-text' }), h('span', { class: 'tw-mono tw-tx-hash', 'data-tw': 'tx-hash' })]),
        h('div', { class: 'tw-tx-track' }, [h('div', { class: 'tw-tx-line', 'aria-hidden': 'true' }, h('i')),
          h('ol', { class: 'tw-tx-steps' }, TXS.map(function (s) { return h('li', { class: 'tw-tx-s', 'data-step': s[0] }, [h('i', { class: 'tw-tx-dot', 'aria-hidden': 'true' }, icon('check')), h('span', { text: s[1] })]); }))])]);
      var had = card.contains(document.activeElement);   // buttons hide: focus stays inside the card (does not jump to body), Esc and Tab keep working
      card.classList.add('is-tx'); card.appendChild(tx);
      if (had) { tx.setAttribute('tabindex', '-1'); tx.focus({ preventScroll: true }); }
      return tx;
    }
    function updTx(card, id) {
      var t = S.tx[id]; if (!t) return; var tx = buildTx(card, id), k = t.k;
      var stop = t.failed || t.unknown;
      tx.classList.toggle('is-final', k === 3 && !stop); tx.classList.toggle('is-failed', !!t.failed); tx.classList.toggle('is-unknown', !!t.unknown);
      tx.querySelectorAll('.tw-tx-s').forEach(function (li, i) { li.classList.toggle('is-done', i <= k); li.classList.toggle('is-cur', !stop && i === k + 1); li.classList.toggle('is-fail', !!stop && i === k + 1); });
      tx.querySelector('.tw-tx-line i').style.transform = 'scaleX(' + (Math.max(0, k) / 3).toFixed(3) + ')';
      var head = t.unknown ? 'Status unknown · check Activity' : t.failed ? 'Not confirmed · check Activity' : k < 0 ? 'Approving…' : TXHEAD[k];
      tx.querySelector('[data-tw=tx-text]').textContent = head;
      tx.querySelector('[data-tw=tx-hash]').textContent = k === 3 && t.block ? 'block ' + t.block : t.hash ? short(t.hash) : '';
      var st = card.querySelector('[data-tw=req-status], [data-tw=v-req-status]'); if (st) { st.textContent = head; st.classList.remove('is-refused'); }
      card.classList.toggle('is-pending', false);
      return tx;
    }
    function paintTx(id) { var cs = txCards(id); cs.forEach(function (c) { updTx(c, id); }); return cs.length > 0; }
    function txRestore(card, id) { if (S.tx[id]) updTx(card, id); }
    function txPress(id) { if (dead) return; S.tx[id] = { k: -1, pressing: true }; S.txTs = Date.now(); txCards(id).forEach(function (c) { c.classList.add('fx-press'); }); paintTx(id); }
    function txAbort(id) {
      delete S.tx[id]; txQ[id] = []; clearTimeout(txT[id]); txT[id] = 0;
      txCards(id).forEach(function (c) { var tx = c.querySelector('[data-tw=tx]'); if (tx) tx.remove(); c.classList.remove('is-tx', 'fx-press'); });
    }
    function txAfter(id) { fxT.push(setTimeout(function () { var t = S.tx[id]; if (!t || t.real || t.syn || dead) return; t.syn = true; ['approved', 'signed', 'broadcast', 'confirmed'].forEach(function (s) { txPush(id, { step: s }); }); }, still() ? 0 : 450)); }
    function txDone(id, t, had) {
      surge(1.0); evToast('ok', 'Confirmed · paid');
      txCards(id).forEach(function (c) {
        var tx = c.querySelector('[data-tw=tx]'), amtEl = c.querySelector('.tw-req-amt > span:last-child, .tw-vreq-amt > span:last-child');   // direct child: not the coin logo placeholder letter ("−U")
        if (tx && !tx.querySelector('.tw-tx-rcpt')) tx.appendChild(h('div', { class: 'tw-tx-rcpt', 'data-tw': 'tx-receipt' }, [h('span', { text: 'Receipt' }), t.hash ? h('span', { class: 'tw-mono', text: short(t.hash) }) : h('span', { text: 'paid within your rails' }), t.hash ? copyBtn(t.hash, 'Hash') : null]));
        if (still()) return;
        c.classList.add('fx-swash'); fxT.push(setTimeout(function () { c.classList.remove('fx-swash'); }, 1100));
        if (amtEl) { var f = h('span', { class: 'tw-tx-float', 'aria-hidden': 'true', text: '−' + amtEl.textContent }); c.appendChild(f); fxT.push(setTimeout(function () { f.remove(); }, 1300)); }
      });
    }
    function txClear() { Object.keys(txT).forEach(function (k) { clearTimeout(txT[k]); }); fxT.forEach(clearTimeout); clearTimeout(pingT); clearTimeout(awayT); }
    // "while you were away": one latest agent event since the panel was last closed, once per opening
    var SEEN_KEY = 'tw.seen';
    function seenGet() { try { return Number(localStorage.getItem(SEEN_KEY)) || 0; } catch (e) { return 0; } }
    function seenSet() { try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch (e) { /* storage off */ } }
    function away() {
      var t0 = seenGet(); seenSet(); if (!t0 || !S.acts || dead) return;
      var ev = S.acts.filter(function (x) { return x.agentId && x.ts > t0 && Date.now() - x.ts < 864e5; }); if (!ev.length) return;
      var i = actInfo(ev[0]), amtTxt = i.amount != null ? ' ' + amt(i.amount) + (i.coin ? ' ' + i.coin : '') : '';
      var line = i.kind === 'refusal' ? i.who + ': refused' + amtTxt + (i.rail ? ' at <' + i.rail + '>' : '') + ' · nothing paid' : i.kind === 'approval' ? i.who + ' asked you' + amtTxt + ' · ' + i.verdict : i.who + ': ' + i.what + amtTxt;
      awayEl = h('div', { class: 'tw-away', role: 'status', 'data-tw': 'away' }, [h('b', { text: 'While you were away' }), h('span', { text: line }), ev.length > 1 ? h('small', { text: '+' + (ev.length - 1) + ' more in Activity' }) : null]);
      W.appendChild(awayEl); clearTimeout(awayT); awayT = setTimeout(function () { if (awayEl) { awayEl.remove(); awayEl = null; } }, 6500);
    }
    window.addEventListener('pagehide', seenSet); offs.push(function () { window.removeEventListener('pagehide', seenSet); });

    // ---------- navigation ----------
    var PARENT = { hub: ['home'], token: ['home'], tx: ['activity'], agent: ['agents'], newagent: ['agents'], inbox: ['agents'], plans: ['agents'], bridgestatus: ['activity'],
      menu: ['home'], settings: ['menu'], contacts: ['menu'], sites: ['menu'], networks: ['menu'], support: ['menu'], about: ['menu'] };
    function go(view, params) { var inside = W.contains(document.activeElement); clearViewTimers(); closeSheet(true); S.view = view; S.params = params || {}; S.onData = null; render(); body.scrollTop = 0; if (inside && !W.contains(document.activeElement)) focusView(); }
    var MENU_VIEWS = { menu: 1, settings: 1, contacts: 1, sites: 1, networks: 1, support: 1, about: 1 };
    function back(to) {
      var p = to || (S.params && S.params.backTo) || PARENT[S.view] || ['home'], from = S.view, hs = S.params && S.params.homeScroll;
      if (p[0] === 'token' && S.tokRet) { go('token', S.tokRet); return; }                     // Receive / Swap / Send opened from a token page return to it
      go(p[1] === 'agents' || p[1] === 'activity' ? p[1] : p[0]);                               // old ['home','agents'] from backTo lead to the tab screen
      if (from === 'token' && S.view === 'home' && hs > 0) body.scrollTop = hs;                // the coin list keeps its scroll position
    }   // old ['home','agents'] from backTo lead to the tab screen
    function render() {
      if (dead) return;
      S.onData = null; S.onChatViews = null; S.chatAsk = null; S.chatSay = null; S.chatReply = null; S.chatSettings = null;
      if (S.state.locked) { W.classList.add('is-locked'); top.hidden = true; top.replaceChildren(); navEl.hidden = true; body.replaceChildren(viewLock()); return; }
      var full = !!MENU_VIEWS[S.view];                                  // menu and its screens: a full-screen list, no header
      W.classList.remove('is-locked'); W.classList.toggle('is-menu', full); top.hidden = full; if (!top.firstChild) buildTop();
      navEl.hidden = false; updNav();
      updTop();
      var fn = VIEWS[S.view] || viewHome; body.replaceChildren(fn());
      if (TXB) txbDraw(false);
    }
    W.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (sheet) { e.preventDefault(); closeSheet(); return; }
      if (!S.state.locked && S.view !== 'home') { e.preventDefault(); back(); }
    });

    // ---------- bottom navigation ----------
    var NAV_OF = { hub: 'home', home: 'home', token: 'home', swap: 'home', send: 'home', receive: 'home', buy: 'home', bridge: 'home', chat: 'chat', agents: 'agents', agent: 'agents', newagent: 'agents', inbox: 'agents', plans: 'agents', activity: 'activity', bridgestatus: 'activity', tx: 'activity' };
    var navBtns = {};
    (function buildNav() {
      var items = [['home', 'Home', 'home'], chatApi ? ['chat', 'AI', 'spark'] : null, ['agents', 'Agents', 'agent'], ['activity', 'Activity', 'clock']].filter(Boolean);
      var ul = h('ul', { class: 'tw-nav-list', style: 'grid-template-columns:repeat(' + items.length + ',1fr)' });
      items.forEach(function (it, i) {
        var b = h('button', { type: 'button', class: 'tw-nav-btn', 'data-tw': 'nav-' + it[0], 'data-v': it[0], onclick: function () { if (S.state.locked) return; if (S.view === it[0] && !sheet) { body.scrollTop = 0; return; } go(it[0]); } }, [h('i', { 'aria-hidden': 'true' }, icon(it[2])), h('span', { text: it[1] })]);
        if (it[0] === 'chat') b.setAttribute('aria-label', 'AI assistant chat');
        b.addEventListener('keydown', function (e) {
          var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault();
          navBtns[items[(i + d + items.length) % items.length][0]].focus();
        });
        navBtns[it[0]] = b; ul.appendChild(h('li', {}, b));
      });
      navEl.appendChild(ul);
    })();
    function updNav() {
      var cur = NAV_OF[S.view] || null;
      Object.keys(navBtns).forEach(function (k) { var on = k === cur; navBtns[k].classList.toggle('is-on', on); if (on) navBtns[k].setAttribute('aria-current', 'page'); else navBtns[k].removeAttribute('aria-current'); });
      navEl.setAttribute('data-cur', cur || '');
    }

    // ---------- top bar ----------
    var T = {};
    function buildTop() {
      T.key = null;
      T.acc = h('button', { type: 'button', class: 'tw-cap', style: 'flex:1;min-width:0', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-tw': 'acc-pill', onclick: openAccMenu });
      T.badge = h('span', { class: 'tw-badge', hidden: true });
      T.inbox = h('button', { type: 'button', class: 'tw-ibtn is-line', 'data-tw': 'top-inbox', title: 'Requests waiting for you', onclick: function () { go('inbox'); } }, [icon('bell'), T.badge]);
      T.set = ibtn('gear', 'Settings', function () { go('menu', { backTo: { chat: 1, agents: 1, activity: 1 }[S.view] ? [S.view] : null }); });   // the menu closes back to where it was opened from (navigation tab)
      T.set.setAttribute('data-tw', 'open-menu');
      top.replaceChildren.apply(top, [T.acc, T.inbox, T.set].filter(Boolean));   // ui5: the chat button in the header is gone; chat is now the AI tab at the bottom
    }
    function avatar(seed, size) { var hue = hash32(seed) % 360, el = h('span', { class: 'tw-coin is-s', 'aria-hidden': 'true' }); el.style.background = 'conic-gradient(from ' + (hash32(seed + 'a') % 360) + 'deg, hsl(' + hue + ' 10% 80%), hsl(' + ((hue + 120) % 360) + ' 12% 30%), hsl(' + hue + ' 10% 80%))'; if (size) { el.style.width = el.style.height = size + 'px'; } return el; }
    function updTop() {
      if (!T.acc || S.state.locked) return;
      var w = curWallet(), key = (w ? w.id + '|' + w.name + '|' + w.address : '-') + '|' + (S.pass && S.pass.tier || '');
      if (T.key !== key) {                                               // ui6: the pill is rebuilt only on account change (images do not flicker)
        T.key = key;
        T.acc.replaceChildren(passRing(avatar(w ? w.address : 'x')), h('span', { class: 'tw-cap-txt' }, [h('b', { text: w ? w.name : 'Account' }), h('small', { text: w ? short(w.address) : '…' })]),
          h('span', { class: 'tw-cap-nets', 'data-tw': 'acc-nets' }, [evmStack(3), h('span', { class: 'tw-cap-sep', 'aria-hidden': 'true' }),
            h('span', { class: 'tw-stack' + (nxLive().length ? '' : ' is-soon'), 'data-tw': 'nonevm-stack', 'data-live': String(nxLive().length), title: NONEVM.map(function (e) { return e.name; }).join(', ') + (nxLive().length ? '' : ': soon') }, NONEVM.map(function (e) { return ecoIcon(e.id); }))]),
          icon('chev'));
        T.acc.setAttribute('aria-label', 'Account: ' + (w ? w.name + ', ' + short(w.address) : 'loading') + (S.pass && S.pass.tier ? '. Tide Pass ' + TIER_NAME[S.pass.tier] : '') + '. EVM networks; ' + NONEVM.map(function (e) { return e.name; }).join(', ') + (nxLive().length ? '' : ' soon') + '. Open the account menu');
      }
      var n = S.approvals.filter(function (x) { return x.status === 'pending'; }).length + tradePend();
      T.badge.hidden = !n; T.badge.textContent = String(n); if (n > (S.prevPend || 0)) ping(); S.prevPend = n;
      T.inbox.setAttribute('aria-label', 'Approvals inbox' + (n ? ', ' + n + ' waiting' : ', empty'));
    }

    // ---------- ui6: mini network logos for the account pill and its menu ----------
    // EVM: one address on all EVM networks (order: Ethereum, Base, Arbitrum, OP, Polygon…, testnets last).
    // Non-EVM (Bitcoin, Solana, Tron, Stellar): their own addresses from the same phrase (listWallets → addresses); the landing mock has none, it shows "soon".
    var EVM_PREF = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb', 'linea', 'monad', 'arc', 'robinhood', 'zksync', 'avalanche', 'hyperevm', 'megaeth', 'sei', 'base-sepolia', 'sepolia'];
    var NONEVM = [{ id: 'bitcoin', name: 'Bitcoin' }, { id: 'solana', name: 'Solana' }, { id: 'tron', name: 'Tron' }, { id: 'stellar', name: 'Stellar' }];
    function isNx(id) { var c = chainObj(id); return !!(c && c.nonEvm); }
    function nxLive() { return NONEVM.filter(function (e) { var c = chainObj(e.id); return !!(c && c.nonEvm && c.enabled !== false); }); }
    // account address on a network: EVM, one for all EVM networks; non-EVM, its own (empty until the engine provides it)
    function addrOn(w, id) { if (!w) return ''; if (!isNx(id)) return w.address; return (w.addresses && typeof w.addresses[id] === 'string' && w.addresses[id]) || ''; }
    // network family by address shape (hint "this is a Bitcoin address, but the network is Base"); checksum validation is in the engine (checkAddress)
    function famOf(s) { s = String(s || '').trim(); if (/^(bc1|BC1)[a-zA-Z0-9]{8,87}$/.test(s) || /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(s)) return 'bitcoin'; if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return 'tron'; if (/^G[A-Z2-7]{55}$/.test(s)) return 'stellar'; if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return 'solana'; return null; }
    var FAM_NAME = { bitcoin: 'Bitcoin', solana: 'Solana', tron: 'Tron', stellar: 'Stellar' };
    // our own simple drawings (nothing downloaded): a circle in the ecosystem colour and a mark
    var ECO_SVG = {
      tron: [['circle', { cx: 12, cy: 12, r: 12, fill: '#eb0029' }], ['path', { d: 'M6.2 6.8l11.4 2.6-5.6 8.8zM6.2 6.8l6.4 4.2 5-1.6M12.6 11l-.6 7.2', fill: 'none', stroke: '#fff', 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }]],
      solana: [['circle', { cx: 12, cy: 12, r: 12, fill: '#232a36' }], ['path', { d: 'M8.2 7.2h9.4l-1.8 1.9H6.4z', fill: '#14f195' }], ['path', { d: 'M6.4 11.05h9.4l1.8 1.9H8.2z', fill: '#7ec8f0' }], ['path', { d: 'M8.2 14.9h9.4l-1.8 1.9H6.4z', fill: '#9945ff' }]],
      stellar: [['circle', { cx: 12, cy: 12, r: 12, fill: '#14161b' }], ['path', { d: 'M6.6 14.6a5.6 5.6 0 0110.2-5.9M17.4 9.4a5.6 5.6 0 01-10.2 5.9M4.6 14.1l14.8-6.3M4.6 16.7l14.8-6.3', fill: 'none', stroke: '#fff', 'stroke-width': 1.3, 'stroke-linecap': 'round' }]],
      bitcoin: [['circle', { cx: 12, cy: 12, r: 12, fill: '#f7931a' }], ['path', { d: 'M9.6 7.2v9.6M9.6 7.2h3.7a2.3 2.3 0 010 4.6H9.6M9.6 11.8h4.2a2.5 2.5 0 010 5H9.6M10.9 5.6v1.6M13 5.6v1.6M10.9 16.8v1.6M13 16.8v1.6', fill: 'none', stroke: '#fff', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }]]
    };
    function evmChains() {
      var ev = chains.filter(function (c) { return (!c.family || c.family === 'evm') && c.enabled !== false; });   // live EVM networks (not soon)
      return ev.slice().sort(function (a, b) { var ia = EVM_PREF.indexOf(a.id), ib = EVM_PREF.indexOf(b.id); return (ia < 0 ? 50 : ia) - (ib < 0 ? 50 : ib); });
    }
    function mini(c, cls) {
      var el = h('span', { class: 'tw-mini' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', 'data-chain': c.id, text: String(c.name || '?').charAt(0) });
      if (typeof c.logo === 'string' && LOGO_RE.test(c.logo) && c.logo.indexOf('..') < 0) {
        var im = h('img', { src: c.logo, alt: '', decoding: 'async', draggable: 'false' });
        im.addEventListener('load', function () { el.classList.add('has-img'); }); im.addEventListener('error', function () { im.remove(); });
        el.appendChild(im);
      }
      return el;
    }
    function evmStack(max, cls) {
      var ev = evmChains(), kids = ev.slice(0, max).map(function (c) { return mini(c, cls); });
      if (ev.length > max) kids.push(h('span', { class: 'tw-mini-more', 'data-tw': 'evm-more', text: '+' + (ev.length - max) }));
      return h('span', { class: 'tw-stack', 'data-tw': 'evm-stack', 'data-n': String(ev.length), title: ev.map(function (c) { return c.name; }).join(', ') }, kids);
    }
    function ecoIcon(id, cls) {
      var s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
      (ECO_SVG[id] || []).forEach(function (p) { var e = document.createElementNS(SVGNS, p[0]); for (var k in p[1]) e.setAttribute(k, String(p[1][k])); s.appendChild(e); });
      return h('span', { class: 'tw-mini is-eco' + (cls ? ' ' + cls : ''), 'data-eco': id, 'aria-hidden': 'true' }, s);
    }
    // v0.2.6: emblems for "Add a wallet". viewBox 48x48; 'c' = currentColor (the card's --em colour), 'd' = the dark ink of the tile.
    var EMBLEM = {
      create: [['rect', { x: 7, y: 13, width: 21, height: 4.2, rx: 2.1, fill: 'c' }],
        ['path', { d: 'M7 29.5q5-4 10 0t10 0t10 0', fill: 'none', stroke: 'c', 'stroke-width': 3.2, 'stroke-linecap': 'round', opacity: '.55' }],
        ['path', { d: 'M7 37.5q5-4 10 0t10 0t10 0', fill: 'none', stroke: 'c', 'stroke-width': 3.2, 'stroke-linecap': 'round' }],
        ['circle', { cx: 37, cy: 14, r: 8.5, fill: 'c' }], ['path', { d: 'M37 10v8M33 14h8', stroke: 'd', 'stroke-width': 2.6, 'stroke-linecap': 'round' }]],
      phrase: [['rect', { x: 5, y: 10, width: 11.5, height: 10, rx: 3, fill: 'none', stroke: 'c', 'stroke-width': 1.8 }], ['rect', { x: 18.25, y: 10, width: 11.5, height: 10, rx: 3, fill: 'c' }],
        ['rect', { x: 31.5, y: 10, width: 11.5, height: 10, rx: 3, fill: 'none', stroke: 'c', 'stroke-width': 1.8 }], ['rect', { x: 5, y: 23, width: 11.5, height: 10, rx: 3, fill: 'none', stroke: 'c', 'stroke-width': 1.8 }],
        ['rect', { x: 18.25, y: 23, width: 11.5, height: 10, rx: 3, fill: 'none', stroke: 'c', 'stroke-width': 1.8 }], ['rect', { x: 31.5, y: 23, width: 11.5, height: 10, rx: 3, fill: 'none', stroke: 'c', 'stroke-width': 1.8, opacity: '.5' }],
        ['path', { d: 'M8.5 15h4.5M21.75 15h4.5M35 15h4.5M8.5 28h4.5M21.75 28h4.5M35 28h4.5', stroke: 'c', 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: '.75' }],
        ['path', { d: 'M21.75 15h4.5', stroke: 'd', 'stroke-width': 1.8, 'stroke-linecap': 'round' }],
        ['circle', { cx: 13, cy: 40, r: 1.7, fill: 'c' }], ['circle', { cx: 19, cy: 40, r: 1.7, fill: 'c', opacity: '.7' }], ['circle', { cx: 25, cy: 40, r: 1.7, fill: 'c', opacity: '.45' }], ['circle', { cx: 31, cy: 40, r: 1.7, fill: 'c', opacity: '.25' }]],
      key: [['circle', { cx: 15.5, cy: 25, r: 8.5, fill: 'none', stroke: 'c', 'stroke-width': 3.2 }], ['circle', { cx: 15.5, cy: 25, r: 2.6, fill: 'c', opacity: '.55' }],
        ['path', { d: 'M24 25h18M35.5 25v6.5M41 25v5', fill: 'none', stroke: 'c', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
        ['path', { d: 'M38 7.5l1.4 3.1 3.1 1.4-3.1 1.4-1.4 3.1-1.4-3.1-3.1-1.4 3.1-1.4z', fill: 'c', opacity: '.8' }]],
      watch: [['path', { d: 'M4.5 24Q24 5.5 43.5 24Q24 42.5 4.5 24Z', fill: 'none', stroke: 'c', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }],
        ['circle', { cx: 24, cy: 24, r: 7.5, fill: 'none', stroke: 'c', 'stroke-width': 2.8 }], ['circle', { cx: 24, cy: 24, r: 3.2, fill: 'c' }], ['circle', { cx: 26.6, cy: 21.4, r: 1.3, fill: 'd' }],
        ['path', { d: 'M13 42q3.5-2.6 7 0t7 0t7 0', fill: 'none', stroke: 'c', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: '.5' }]]
    };
    function emblem(kind, big) {
      var sv = document.createElementNS(SVGNS, 'svg'); sv.setAttribute('viewBox', '0 0 48 48'); sv.setAttribute('aria-hidden', 'true'); sv.setAttribute('focusable', 'false');
      (EMBLEM[kind] || []).forEach(function (q) { var e = document.createElementNS(SVGNS, q[0]); for (var k in q[1]) { var v = String(q[1][k]); e.setAttribute(k, v === 'c' ? 'currentColor' : v === 'd' ? '#071016' : v); } sv.appendChild(e); });
      return h('span', { class: 'tw-em' + (big ? ' is-big' : ''), 'data-em': kind, 'aria-hidden': 'true' }, sv);
    }
    var ACC_BADGE = { 'imported-phrase': ['phrase', 'Imported'], 'imported-key': ['key', 'Key · EVM only'], watch: ['watch', 'Watch-only'] };
    function accBadge(w) { var b = w && ACC_BADGE[w.kind]; return b ? h('span', { class: 'tw-acc-badge', 'data-em': b[0], 'data-tw': 'acc-badge', text: b[1] }) : null; }
    // "Add a wallet": create the next account of this phrase, or add one you already have (recovery phrase, private key) or just watch an address.
    // The landing demo never takes a real phrase or key: those forms show the flow with a sample only.
    var ADD_OPTS = [
      { kind: 'create', title: 'Create a new account', sub: 'The next address from your recovery phrase. Nothing new to back up.' },
      { kind: 'phrase', title: 'Import a recovery phrase', sub: '12 or 24 words from another wallet. All its networks come with it.' },
      { kind: 'key', title: 'Import a private key', sub: 'One account from a 64-character key. EVM networks only.' },
      { kind: 'watch', title: 'Watch an address', sub: 'See balances and history without a key. Nothing can be sent.' }];
    function openAddWallet(start) {
      openSheet('Add a wallet', function (ctx) {
        var body = h('div', { class: 'tw-add', 'data-tw': 'add-wallet' });
        function done(r, msg) {
          closeSheet(true); S.bal = null; S.acts = null; loadBal(); loadActs(); loadWallets(); toast(msg + (r && r.name ? ': ' + r.name : ''));
        }
        function menu() {
          ctx.title('Add a wallet');
          var list = h('div', { class: 'tw-add-opts', role: 'list' }, ADD_OPTS.map(function (o) {
            return h('button', { type: 'button', class: 'tw-add-opt', role: 'listitem', 'data-tw': 'add-opt', 'data-kind': o.kind, onclick: function () { form(o.kind); } },
              [emblem(o.kind), h('span', { class: 'tw-add-txt' }, [h('b', { text: o.title }), h('small', { text: o.sub })]), h('span', { class: 'tw-add-go', 'aria-hidden': 'true' }, icon('right'))]);
          }));
          body.replaceChildren(h('p', { class: 'tw-add-lead', text: 'Keys you add are encrypted on this device, next to your own. Tide never asks for them in chat or on a site.' }), list);
          var f = list.querySelector('button'); if (f) f.focus();
        }
        function form(kind) {
          var o = ADD_OPTS.filter(function (x) { return x.kind === kind; })[0]; ctx.title(o.title);
          var hint = h('div', { class: 'tw-hint', role: 'alert', 'data-tw': 'add-err' });
          var back = h('button', { type: 'button', class: 'tw-ibtn tw-add-back', 'aria-label': 'Back to the options', 'data-tw': 'add-back', onclick: menu }, icon('back'));
          var head = h('div', { class: 'tw-add-head', 'data-em': kind }, [back, emblem(kind, true), h('div', { class: 'tw-add-txt' }, [h('b', { text: o.title }), h('small', { text: o.sub })])]);
          var name = h('input', { class: 'tw-in', maxlength: '24', placeholder: 'Name (optional)', 'aria-label': 'Account name', 'data-tw': 'add-name', autocomplete: 'off' });
          var fields = [], secretIn = null, idx = null, demoSecret = !REALMODE && (kind === 'phrase' || kind === 'key');
          if (kind === 'phrase') {
            secretIn = h('textarea', { class: 'tw-in tw-add-phrase', rows: '3', placeholder: demoSecret ? 'The demo does not take a real phrase' : 'word1 word2 word3 …', 'aria-label': 'Recovery phrase, 12 or 24 words', 'data-tw': 'add-secret', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', disabled: demoSecret });
            idx = h('input', { class: 'tw-in tw-add-idx', inputmode: 'numeric', value: '0', maxlength: '2', 'aria-label': 'Account number in that phrase', 'data-tw': 'add-index' });
            fields.push(h('label', { class: 'tw-field' }, [h('span', { class: 'tw-k', text: 'Recovery phrase' }), secretIn]),
              h('details', { class: 'tw-add-more' }, [h('summary', { text: 'Account number (advanced)' }), h('div', { class: 'tw-inline' }, [idx, h('small', { class: 'tw-k', text: '0 is the first account of that phrase. Other wallets call it the address index.' })])]));
          } else if (kind === 'key') {
            secretIn = h('input', { class: 'tw-in tw-mono', type: 'password', placeholder: demoSecret ? 'The demo does not take a real key' : '0x… 64 characters', 'aria-label': 'Private key', 'data-tw': 'add-secret', spellcheck: 'false', autocomplete: 'off', disabled: demoSecret });
            var show = h('button', { type: 'button', class: 'tw-ibtn', 'aria-label': 'Show the key', 'aria-pressed': 'false', 'data-tw': 'add-show', onclick: function () { var on = secretIn.type === 'password'; secretIn.type = on ? 'text' : 'password'; show.setAttribute('aria-pressed', on ? 'true' : 'false'); } }, icon('eye'));
            fields.push(h('label', { class: 'tw-field' }, [h('span', { class: 'tw-k', text: 'Private key' }), h('div', { class: 'tw-inline' }, [secretIn, show])]));
          } else if (kind === 'watch') {
            secretIn = h('input', { class: 'tw-in tw-mono', placeholder: '0x…', 'aria-label': 'Address to watch', 'data-tw': 'add-secret', spellcheck: 'false', autocomplete: 'off' });
            fields.push(h('label', { class: 'tw-field' }, [h('span', { class: 'tw-k', text: 'EVM address' }), secretIn]));
          }
          fields.push(h('label', { class: 'tw-field' }, [h('span', { class: 'tw-k', text: 'Name' }), name]));
          var note = kind === 'create' ? 'Same recovery phrase, next address. Each account has its own balances and history.'
            : kind === 'watch' ? 'A public address only. You see what it holds; sending, swaps and agents need its key.'
            : demoSecret ? 'This is the demo: never type a real recovery phrase or key on a website. Use the sample to see how it works.'
            : 'Type it only here, in the wallet. Anyone who has it controls that wallet. It is stored encrypted on this device.';
          var noteEl = h('p', { class: 'tw-add-note' + (kind === 'phrase' || kind === 'key' ? ' is-warn' : ''), 'data-tw': 'add-note' }, [icon(kind === 'watch' ? 'eye' : 'lock'), h('span', { text: note })]);
          var label = kind === 'create' ? 'Create account' : kind === 'watch' ? 'Watch address' : demoSecret ? 'Use a sample' : 'Import';
          var go = btn(label, function () {
            hint.textContent = ''; hint.className = 'tw-hint';
            run(go, function () {
              if (kind === 'create') return api.createWallet(name.value);
              var i = { kind: kind, name: name.value };
              if (demoSecret) i.sample = true;
              else if (kind === 'phrase') { i.phrase = secretIn.value; i.index = idx.value; }
              else if (kind === 'key') i.key = secretIn.value;
              else i.address = secretIn.value;
              return api.importAccount(i);
            }, function (r) {
              if (r && r.ok) { if (secretIn) secretIn.value = ''; done(r, kind === 'create' ? 'Account added' : kind === 'watch' ? 'Watching' : 'Wallet added'); return; }
              hint.textContent = plainErr(r); hint.className = 'tw-hint is-bad';
            });
          }, 'is-main is-wide');
          go.setAttribute('data-tw', 'add-go');
          [name, secretIn, idx].forEach(function (x) { if (x && x.tagName === 'INPUT') x.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go.click(); } }); });
          body.replaceChildren(head, h('div', { class: 'tw-add-form' }, fields), noteEl, hint, go);
          later(function () { (secretIn && !secretIn.disabled ? secretIn : name).focus(); }, 0);
        }
        if (start && start !== 'menu') form(start); else menu();
        return [body];
      }, { tw: 'add-sheet', cls: 'is-add' });
    }
    function longShort(a) { a = String(a || ''); return a.length > 16 ? a.slice(0, 7) + '…' + a.slice(-5) : a; }
    // pill menu: EVM row (address + copy), Tron/Solana/Bitcoin rows (inactive, no addresses), "View all accounts" → the previous account list
    function openAccMenu() {
      var w = curWallet(), addr = w && ADDR_RE.test(w.address) ? w.address : '';
      T.acc.setAttribute('aria-expanded', 'true');
      openSheet(w ? w.name : 'Account', function () {
        var copyB = h('button', { type: 'button', class: 'tw-ibtn tw-eco-copy', 'data-tw': 'eco-copy', 'aria-label': 'Copy EVM address', title: 'Copy address', disabled: !addr }, icon('copy'));
        var copyT = null;
        copyB.addEventListener('click', function () {
          if (!addr) return; copy(addr, 'Address', 'Copied'); say('Address copied');
          copyB.replaceChildren(icon('check')); copyB.classList.add('is-done'); copyB.setAttribute('aria-label', 'Copied'); copyB.setAttribute('data-copied', 'true');
          clearTimeout(copyT); copyT = setTimeout(function () { if (!copyB.isConnected) return; copyB.replaceChildren(icon('copy')); copyB.classList.remove('is-done'); copyB.setAttribute('aria-label', 'Copy EVM address'); copyB.removeAttribute('data-copied'); }, 1800);
        });
        var evm = h('li', { class: 'tw-eco-row is-evm', 'data-tw': 'eco-evm' }, [h('span', { class: 'tw-eco-ic' }, evmStack(3, 'is-m')),
          h('span', { class: 'tw-eco-main' }, [h('b', { text: 'Ethereum (EVM)' }), h('small', { class: 'tw-mono', 'data-tw': 'eco-addr', title: addr || null, text: addr ? longShort(addr) : '…' })]), copyB]);
        var rows = NONEVM.map(function (e) {
          var c = chainObj(e.id);
          if (!(c && c.nonEvm && c.enabled !== false)) return h('li', { class: 'tw-eco-row is-off', 'data-tw': 'eco-' + e.id, 'aria-disabled': 'true' }, [h('span', { class: 'tw-eco-ic' }, ecoIcon(e.id, 'is-m')),
            h('span', { class: 'tw-eco-main' }, [h('b', { text: e.name }), h('small', { text: 'Not in this demo · no address' })]), h('span', { class: 'tw-soon', text: 'soon' })]);
          var a = addrOn(w, e.id), cb = h('button', { type: 'button', class: 'tw-ibtn tw-eco-copy', 'data-tw': 'eco-copy', 'data-chain': e.id, 'aria-label': 'Copy ' + e.name + ' address', title: 'Copy address', disabled: !a }, icon('copy')), ct = null;
          cb.addEventListener('click', function () {
            if (!a) return; copy(a, e.name + ' address', 'Copied'); say(e.name + ' address copied');
            cb.replaceChildren(icon('check')); cb.classList.add('is-done'); cb.setAttribute('data-copied', 'true');
            clearTimeout(ct); ct = setTimeout(function () { if (!cb.isConnected) return; cb.replaceChildren(icon('copy')); cb.classList.remove('is-done'); cb.removeAttribute('data-copied'); }, 1800);
          });
          var open = h('button', { type: 'button', class: 'tw-eco-main tw-eco-open', 'data-tw': 'eco-open', 'data-chain': e.id, 'aria-label': 'Show the ' + e.name + ' address with a QR code', onclick: function () { closeSheet(true); go('receive', { net: e.id }); } },
            [h('b', { text: e.name }), h('small', { class: 'tw-mono', 'data-tw': 'eco-addr', title: a || null, text: a ? longShort(a) : '…' })]);
          return h('li', { class: 'tw-eco-row is-nx', 'data-tw': 'eco-' + e.id, 'data-chain': e.id }, [h('span', { class: 'tw-eco-ic' }, ecoIcon(e.id, 'is-m')), open, cb]);
        });
        var all = h('button', { type: 'button', class: 'tw-btn is-wide is-small tw-eco-all', 'data-tw': 'acc-view-all', onclick: function () { closeSheet(true); T.acc.focus(); openAccounts(); } }, [h('span', { text: 'View all accounts' }), icon('right')]);
        var addB = typeof api.importAccount === 'function' ? h('button', { type: 'button', class: 'tw-btn is-wide is-small tw-eco-all', 'data-tw': 'acc-add-drop', onclick: function () { closeSheet(true); T.acc.focus(); openAddWallet(); } }, [h('span', { text: 'Add or import a wallet' }), icon('plus')]) : null;
        var only = w && (w.kind === 'imported-key' || w.kind === 'watch') ? h('p', { class: 'tw-k tw-eco-note', 'data-tw': 'acc-evm-only', text: w.kind === 'watch' ? 'Watch-only: you see this address; nothing can be sent from it.' : 'Imported with a private key: EVM networks only. Bitcoin, Solana, Tron and Stellar need a recovery phrase.' }) : null;
        return [h('ul', { class: 'tw-eco', 'aria-label': 'Addresses by network family', 'data-tw': 'acc-menu' }, [evm].concat(rows)), only, all, addB];
      }, { cls: 'is-drop', tw: 'acc-drop', onClose: function () { T.acc.setAttribute('aria-expanded', 'false'); } });
    }

    // ---------- sheets ----------
    function openSheet(title, build, opts) {
      closeSheet(true);
      var opener = document.activeElement, id = uid('sh');
      var panel = h('div', { class: 'tw-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, 'data-tw': opts && opts.tw || null, tabindex: '-1' });   // ui6: a click on sheet text keeps focus inside, so Esc still closes
      var wrap = h('div', { class: 'tw-sheet-wrap' + (opts && opts.cls ? ' ' + opts.cls : '') }, [h('div', { class: 'tw-scrim', onclick: function () { closeSheet(); } }), panel]);
      var ttl = h('h3', { id: id, text: title });
      panel.appendChild(h('div', { class: 'tw-sheet-head' }, [ttl, demoChip(), ibtn('close', 'Close', function () { closeSheet(); })]));
      var ctx = { panel: panel, close: function () { closeSheet(); }, title: function (t) { ttl.textContent = t; } };
      add(panel, build(ctx));
      wrap.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab') return;
        var f = Array.prototype.filter.call(panel.querySelectorAll('button,input,select,[tabindex="0"]'), function (x) { return !x.disabled && x.offsetParent !== null; });
        if (!f.length) return; var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      });
      W.appendChild(wrap); sheet = { wrap: wrap, opener: opener, onClose: opts && opts.onClose };
      var first = panel.querySelector('input:not([type=checkbox]),[data-autofocus]') || panel.querySelector('.tw-sheet-head .tw-ibtn');
      if (first) first.focus();
      return ctx;
    }
    function closeSheet(silent) { if (!sheet) return; var s = sheet; sheet = null; s.wrap.remove(); if (s.onClose) s.onClose(); if (!silent) { if (s.opener && s.opener.isConnected) s.opener.focus(); else focusView(); } }

    // listbox in a sheet: items(q) -> Promise<[{id,label,sub,end,endSub,left}]>
    // under(redraw): a node between search and list (e.g. network chips); redraw() redraws the list with the current search
    function listSheet(title, items, cur, onPick, withSearch, extra, onClose, under) {
      openSheet(title, function (ctx) {
        var lid = uid('lb'), active = -1, opts = [];
        var list = h('ul', { class: 'tw-list', role: 'listbox', id: lid, 'aria-label': title, tabindex: withSearch ? null : '0' });
        var inp = withSearch ? h('input', { type: 'search', placeholder: 'Search by name or ticker', 'aria-label': 'Search', role: 'combobox', 'aria-controls': lid, 'aria-expanded': 'true', 'aria-autocomplete': 'list', autocomplete: 'off' }) : null;
        function setActive(i) { if (!opts.length) return; active = (i + opts.length) % opts.length; opts.forEach(function (o, k) { o.classList.toggle('is-active', k === active); }); var o = opts[active]; (inp || list).setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); }
        function draw(q, focusId) {
          list.replaceChildren(skel(3));
          Promise.resolve(items(q || '')).then(function (arr) {
            list.replaceChildren(); opts = []; active = -1;
            if (!arr.length) { list.appendChild(h('li', { class: 'tw-empty', role: 'presentation', text: 'Nothing matches. Try another name.' })); return; }
            arr.forEach(function (it) {
              if (it.group) list.appendChild(h('li', { class: 'tw-k tw-opt-grp', role: 'presentation', text: it.group }));
              var star = null;
              if (it.star) {
                star = h('button', { type: 'button', class: 'tw-star', 'data-tw': 'fav', 'aria-pressed': it.star.on ? 'true' : 'false', 'aria-label': (it.star.on ? 'Remove ' : 'Add ') + it.label + (it.star.on ? ' from favorites' : ' to favorites'),
                  onclick: function (e) { e.stopPropagation(); star.disabled = true; Promise.resolve(it.star.toggle()).then(function () { if (!dead && sheet) draw(inp ? inp.value.trim() : '', it.id); }); } }, icon('star'));
                star.firstChild.setAttribute('class', it.star.on ? 'is-on' : '');
              }
              if (it.disabled) {
                list.appendChild(h('li', { class: 'tw-opt is-off', role: 'option', id: uid('op'), 'aria-disabled': 'true', 'aria-selected': 'false', 'data-tw': 'opt-off', 'data-id': it.id }, [it.left || null, h('span', { class: 'tw-li-main' }, [h('b', { text: it.label }), it.sub ? h('small', { text: it.sub }) : null]), it.end != null ? h('span', { class: 'tw-soon', text: it.end }) : null]));
                return;
              }
              var o = h('li', { class: 'tw-opt', role: 'option', id: uid('op'), 'aria-selected': it.id === cur ? 'true' : 'false', 'data-tw': it.tw || null, 'data-chain': it.chain || null, 'data-sym': it.sym || null, title: it.title || null, onclick: function () { pick(it); } }, [
                it.left || null, h('span', { class: 'tw-li-main' }, [h('b', {}, [it.label, it.note ? h('span', { class: 'tw-noroute', 'data-tw': 'no-route', text: it.note }) : null]), it.subEl || (it.sub ? h('small', { text: it.sub }) : null)]),
                it.end != null ? h('span', { class: 'tw-li-end' }, [h('span', { class: 'tw-mono', text: it.end }), it.endSub ? h('small', { text: it.endSub }) : null]) : null,
                it.id === cur ? h('span', { class: 'tw-check', 'aria-hidden': 'true', text: '✓' }) : null, star
              ]);
              o.dataset.id = it.id; opts.push(o); list.appendChild(o);
            });
            var ci = opts.map(function (o) { return o.dataset.id; }).indexOf(cur); setActive(ci >= 0 && !q ? ci : 0);
            if (focusId) opts.forEach(function (o) { if (o.dataset.id === focusId) { var sb = o.querySelector('.tw-star'); if (sb) sb.focus(); } });   // after toggling the star, focus stays on it
          });
        }
        function pick(it) { closeSheet(); onPick(it.id, it); }
        function key(e) {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
          else if (e.key === 'Enter' && active >= 0 && opts[active]) { e.preventDefault(); opts[active].click(); }
        }
        var t = null;
        if (inp) { inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { draw(inp.value.trim()); }, 120); }); inp.addEventListener('keydown', key); }
        list.addEventListener('keydown', key);
        draw('');
        if (!inp) later(function () { list.focus(); }, 0);
        var underEl = under ? under(function () { draw(inp ? inp.value.trim() : ''); }) : null;
        return [inp ? h('div', { class: 'tw-search' }, [icon('search'), inp]) : null, underEl, h('div', { class: 'tw-gap' }), list, extra ? extra(ctx) : null];
      }, onClose ? { onClose: onClose } : undefined);
    }
    // "Select network" sheet: title, close button; rows "square 32px logo + name + optional badge", the selected one highlighted with a check mark.
    // Main list (live networks and "soon", dimmed and not selectable) → divider → "Additional networks" (the + button moves a network
    // to the main list, the choice is remembered) → "Test networks" (visibility switch). Used everywhere a network is chosen.
    function openNetworks(cur, withAll, onPick, exclude) {
      openSheet('Select network', function (ctx) {
        var lid = uid('nl'), box = h('div', { class: 'tw-nsel', 'data-tw': 'net-sheet' }), opts = [], active = -1;
        function setActive(i) { if (!opts.length) return; active = (i + opts.length) % opts.length; opts.forEach(function (o, k) { o.classList.toggle('is-active', k === active); }); var o = opts[active]; ul.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); }
        var ul = h('ul', { class: 'tw-list tw-nlist', role: 'listbox', id: lid, 'aria-label': 'Networks', tabindex: '0' });
        function opt(id, label, left, badge) {
          var sel = id === cur;
          var o = h('li', { class: 'tw-opt tw-nrow' + (sel ? ' is-sel' : ''), role: 'option', id: uid('op'), 'aria-selected': sel ? 'true' : 'false', 'data-id': id, 'data-chain': id === 'all' ? null : id, onclick: function () { closeSheet(); onPick(id); } },
            [left, h('span', { class: 'tw-li-main' }, [h('b', {}, [label, badge ? h('span', { class: 'tw-nbadge', 'data-tw': 'net-badge', text: badge }) : null])]), sel ? h('span', { class: 'tw-check', 'aria-hidden': 'true', text: '✓' }) : null]);
          opts.push(o); return o;
        }
        function soonRow(c) {
          return h('li', { class: 'tw-opt tw-nrow is-off', role: 'option', id: uid('op'), 'aria-disabled': 'true', 'aria-selected': 'false', 'data-tw': 'opt-off', 'data-id': c.id, title: c.soonReason || null },
            [netLogo(c.id), h('span', { class: 'tw-li-main' }, [h('b', { text: c.name })]), h('span', { class: 'tw-soon', text: 'soon' })]);
        }
        function addRow(c) {
          var add = h('button', { type: 'button', class: 'tw-ibtn tw-nadd', 'data-tw': 'net-add', 'data-chain': c.id, 'aria-label': 'Add ' + c.name + ' to the list', title: 'Add to the list', text: '+',
            onclick: function (e) { e.stopPropagation(); addNet(c.id); toast(c.name + ' added'); say(c.name + ' added to the network list'); draw(c.id); } });
          return h('li', { class: 'tw-nrow is-add' + (c.enabled === false ? ' is-off' : ''), role: 'presentation', 'data-tw': 'net-additional', 'data-id': c.id }, [netLogo(c.id), h('span', { class: 'tw-li-main' }, [h('b', { text: c.name }), c.enabled === false ? h('span', { class: 'tw-soon', text: 'soon' }) : null]), add]);
        }
        function cap(text, tw, extra) { return h('li', { class: 'tw-ncap', role: 'presentation', 'data-tw': tw }, [h('span', { class: 'tw-k', text: text }), extra || null]); }
        function draw(focusAdded) {
          opts = []; active = -1;
          var vis = chains.filter(function (c) { return c.id !== exclude; }), added = addedNets();
          var main = vis.filter(function (c) { return grpOf(c) === 'main' || (grpOf(c) === 'additional' && added.indexOf(c.id) >= 0); });
          var more = vis.filter(function (c) { return grpOf(c) === 'additional' && added.indexOf(c.id) < 0; });
          var test = vis.filter(function (c) { return grpOf(c) === 'test'; });
          var kids = [];
          if (withAll) kids.push(opt('all', 'All networks', h('span', { class: 'tw-nlogo is-all', 'aria-hidden': 'true' }, icon('grid'))));
          main.forEach(function (c) { kids.push(c.enabled === false ? soonRow(c) : opt(c.id, c.name, netLogo(c.id), c.badge || null)); });
          if (more.length) { kids.push(h('li', { class: 'tw-nsep', role: 'separator' })); kids.push(cap('Additional networks', 'net-more-cap')); more.forEach(function (c) { kids.push(addRow(c)); }); }
          if (test.length) {
            var on = showTest();
            kids.push(h('li', { class: 'tw-nsep', role: 'separator' }));
            kids.push(cap('Test networks', 'net-test-cap', switchEl('Show', on, function (v) { setShowTest(v); draw(); var sw = box.querySelector('[data-tw=net-showtest]'); if (sw) sw.focus(); }, 'net-showtest')));
            if (on) test.forEach(function (c) { kids.push(c.enabled === false ? soonRow(c) : opt(c.id, c.name, netLogo(c.id), 'test')); });
          }
          ul.replaceChildren.apply(ul, kids);
          var ci = opts.map(function (o) { return o.dataset.id; }).indexOf(cur); setActive(ci >= 0 ? ci : 0);
          if (focusAdded) { var r = ul.querySelector('.tw-opt[data-id="' + focusAdded + '"]'); if (r) { setActive(opts.indexOf(r)); ul.focus(); } }
        }
        ul.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
          else if (e.key === 'Enter' && active >= 0 && opts[active]) { e.preventDefault(); opts[active].click(); }
        });
        draw(); later(function () { ul.focus(); }, 0);
        box.appendChild(ul);
        return [box];
      }, { tw: 'net-select', cls: 'is-nets' });
    }
    // accounts from one phrase: switching, "Add account" (next index m/44'/60'/0'/0/i), renaming. The avatar comes from the address.
    function openAccounts() {
      openSheet('Accounts', function (ctx) {
        var list = h('ul', { class: 'tw-list tw-accs', 'data-tw': 'acc-list', 'aria-label': 'Accounts' });
        function row(w) {
          var cur = w.id === S.state.activeWalletId;
          var pick = h('button', { type: 'button', class: 'tw-acc-pick', 'data-tw': 'acc-pick', 'data-id': w.id, 'aria-current': cur ? 'true' : null, 'aria-label': (cur ? 'Current account: ' : 'Switch to ') + w.name + ', ' + short(w.address),
            onclick: function () { if (cur) { ctx.close(); return; } Promise.resolve(api.setActiveWallet(w.id)).then(function (r) { if (r && r.ok) { ctx.close(); S.bal = null; S.acts = null; loadBal(); loadActs(); loadWallets(); toast('Switched to ' + w.name); } else toast(plainErr(r)); }); } },
            [avatar(w.address, 34), h('span', { class: 'tw-li-main' }, [h('span', { class: 'tw-acc-line' }, [h('b', { 'data-tw': 'acc-name', text: w.name }), accBadge(w)]), h('small', { class: 'tw-mono', text: short(w.address) + (w.path && w.kind === 'account' ? ' · ' + w.path : '') })]),
              w.totalUsd != null ? h('span', { class: 'tw-li-end' }, h('span', { class: 'tw-mono', 'data-tw': 'acc-total', text: usdM(w.totalUsd) })) : null, cur ? h('span', { class: 'tw-check', 'aria-hidden': 'true', text: '✓' }) : null]);
          var li = h('li', { class: 'tw-acc' + (cur ? ' is-cur' : ''), 'data-tw': 'account', 'data-id': w.id }, [pick]);
          if (typeof api.renameWallet === 'function') { var ed = ibtn('edit', 'Rename ' + w.name, function () { renameRow(li, w); }); ed.setAttribute('data-tw', 'acc-rename'); li.appendChild(ed); }
          if (w.kind && w.kind !== 'account' && typeof api.removeAccount === 'function') { var rm = ibtn('trash', 'Remove ' + w.name, function () { removeRow(li, w); }); rm.setAttribute('data-tw', 'acc-remove'); li.appendChild(rm); }
          return li;
        }
        // remove an imported or watch-only account: an inline confirmation; a key or phrase that is not saved elsewhere is gone for good
        function removeRow(li, w) {
          var x = h('div', { class: 'tw-hint', role: 'alert' });
          var yes = btn('Remove', function () { run(yes, function () { return api.removeAccount(w.id); }, function (r) { if (r && r.ok) { toast('Removed: ' + w.name); S.bal = null; S.acts = null; loadBal(); loadActs(); loadWallets(); draw(); } else { x.textContent = plainErr(r); x.className = 'tw-hint is-bad'; } }); }, 'is-small is-bad');
          yes.setAttribute('data-tw', 'acc-remove-yes');
          var no = btn('Keep', function () { draw(); }, 'is-small'); no.setAttribute('data-tw', 'acc-remove-no');
          li.replaceChildren(h('div', { class: 'tw-acc-rm', 'data-tw': 'acc-remove-ask' }, [h('p', { text: w.kind === 'watch' ? 'Stop watching ' + w.name + '?' : 'Remove ' + w.name + ' from this wallet? Keep its recovery phrase or key somewhere safe: without it, this account cannot be added back.' }), h('div', { class: 'tw-inline' }, [no, yes])]), x);
          no.focus();
        }
        function renameRow(li, w) {
          var inp = h('input', { class: 'tw-in', maxlength: '24', 'aria-label': 'New name for ' + w.name, 'data-tw': 'acc-rename-in', value: w.name, autocomplete: 'off' }), x = h('div', { class: 'tw-hint', role: 'alert' });
          var ok = btn('Save', function () { run(ok, function () { return api.renameWallet(w.id, inp.value); }, function (r) { if (r && r.ok) { toast('Account renamed'); loadWallets(); draw(); } else { x.textContent = plainErr(r); x.className = 'tw-hint is-bad'; } }); }, 'is-small is-main');
          ok.setAttribute('data-tw', 'acc-rename-save');
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); draw(); } });
          li.replaceChildren(h('div', { class: 'tw-acc-edit' }, [avatar(w.address, 34), h('div', { class: 'tw-field' }, inp), ok]), x); inp.focus(); inp.select();
        }
        function draw() {
          Promise.resolve(api.listWallets()).then(function (r) {
            if (dead || !Array.isArray(r)) return; S.wallets = r;
            list.replaceChildren.apply(list, r.map(row));
          });
        }
        list.replaceChildren(skel(2)); draw();
        var addB = h('button', { type: 'button', class: 'tw-add-cta', 'data-tw': 'acc-add-open', onclick: function () { openAddWallet(); } },
          [h('span', { class: 'tw-add-cta-em', 'aria-hidden': 'true' }, [emblem('create'), emblem('phrase'), emblem('key')]),
            h('span', { class: 'tw-add-txt' }, [h('b', { text: 'Add or import a wallet' }), h('small', { text: typeof api.importAccount === 'function' ? 'New account, recovery phrase, private key or watch an address' : 'The next address from the same recovery phrase' })]), h('span', { class: 'tw-add-go', 'aria-hidden': 'true' }, icon('plus'))]);
        if (typeof api.importAccount !== 'function') addB.onclick = function () { openAddWallet('create'); };
        return [list, addB];
      });
    }
    // Token picker with network chips under search. o.nets: 'free' (All + live networks; picking on another network changes the screen's network),
    // 'lock' (only network chain: a swap happens on one network, other chips inactive with an explanation), 'none' (no chips: demo bridge).
    // onPick(sym, chain). o.from: for the swap "to", rows without a route from this token are marked "no route" (failed quote cache, no new requests).
    function pickToken(chain, cur, onPick, only, onClose, o) {
      o = o || {}; var mode = o.nets || 'free', live = chains.filter(function (c) { return c.enabled !== false; });
      var net = { id: mode === 'free' && o.all ? 'all' : chain };
      function under(redraw) {
        if (mode === 'none' || live.length < 2) return null;
        var g = h('div', { class: 'tw-chips tw-tnets', role: 'radiogroup', 'aria-label': 'Network', 'data-tw': 'tok-nets' });
        var hint = mode === 'lock' ? h('p', { class: 'tw-k tw-tnet-lock', 'data-tw': 'tok-net-lock', title: 'Cross-network swaps are not available; to use another network, change the coin you pay with.', text: 'Swaps stay on ' + chainName(chain) + '.' }) : null;
        function chip(id, label, left) {
          var off = mode === 'lock' && id !== chain, on = net.id === id;
          return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'tok-net', 'data-chain': id, 'aria-checked': on ? 'true' : 'false', 'aria-disabled': off ? 'true' : null, disabled: off,
            title: off ? 'Cross-network swaps are not available' : null, tabindex: on ? '0' : '-1', onclick: function () { if (off || net.id === id) return; net.id = id; paint(); redraw(); } }, [left, h('span', { text: label })]);
        }
        // chips = quick pick: with many networks, the current one, networks with coins, recent ones; "More" opens the Select network sheet
        function quick() {
          if (live.length <= 6) return live;
          var ids = [chain, net.id].concat(((S.bal && S.bal.assets) || []).map(function (a) { return a.chain; }));
          if (mode === 'lock') ids = [chain];
          var out = []; ids.forEach(function (id) { if (id && id !== 'all' && out.indexOf(id) < 0 && liveChain(id) && out.length < 4) out.push(id); });
          return out.map(chainObj).filter(Boolean);
        }
        function paint() {
          var q = quick(), arr = (mode === 'free' ? [chip('all', 'All', allCoin('xs'))] : []).concat(q.map(function (c) { return chip(c.id, c.name, chainCoin(c.id, 'xs')); }));
          if (mode === 'free' && q.length < live.length) arr.push(h('button', { type: 'button', class: 'tw-chip tw-chip-more', 'data-tw': 'tok-net-more', 'aria-haspopup': 'dialog', 'aria-label': 'More networks', tabindex: '-1',
            onclick: function () { openNetworks(net.id === 'all' ? null : net.id, false, function (id) { pickToken(id, cur, onPick, only, onClose, Object.assign({}, o, { all: false })); }); } }, [h('span', { text: 'More' }), icon('chev')]));
          g.replaceChildren.apply(g, arr);
        }
        g.addEventListener('keydown', function (e) {
          var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
          var bs = Array.prototype.filter.call(g.querySelectorAll('button'), function (b) { return !b.disabled; }), i = bs.indexOf(document.activeElement); if (i < 0) return;
          e.preventDefault(); var id = bs[(i + d + bs.length) % bs.length].getAttribute('data-chain'); bs[(i + d + bs.length) % bs.length].click();
          var f = g.querySelector('[data-chain="' + id + '"]'); if (f) f.focus();
        });
        paint();
        return h('div', { class: 'tw-tnet-wrap' }, [g, hint]);
      }
      function rowsFor(c, q) {
        return Promise.resolve(api.listTokens(c, q)).then(function (l) {
          l = (Array.isArray(l) ? cleanToks(l) : []).filter(function (t) { return !only || only.indexOf(t.symbol) >= 0; });
          // order: favourites, then main ones (rank at most MAIN_MAX), then the rest; without a rank field in the backend, just favourites and the rest
          var rk = function (t) { return isFinite(t.rank) && t.rank != null ? Number(t.rank) : 1e9; };
          var byRank = function (a, b) { return rk(a) - rk(b) || String(a.symbol).localeCompare(b.symbol); };
          var hasRank = l.some(function (t) { return rk(t) < 1e9; });
          var fav = l.filter(function (t) { return isFav(c, t.symbol); }).sort(byRank), rest = l.filter(function (t) { return !isFav(c, t.symbol); });
          var main = hasRank ? rest.filter(function (t) { return rk(t) <= MAIN_MAX; }).sort(byRank) : [], more = hasRank ? rest.filter(function (t) { return rk(t) > MAIN_MAX; }).sort(byRank) : rest;
          return [['Favorites', fav], ['Main', main], [hasRank || fav.length ? 'More' : '', more]].filter(function (g) { return g[1].length; });
        });
      }
      function item(c, t, group) {
        var b = balOf(c, t.symbol), fv = isFav(c, t.symbol), pi = priceInfo(c, t.symbol);
        var nr = o.from && t.symbol !== o.from ? noRouteOf(c, o.from, t.symbol) : null;
        return { id: c + ':' + t.symbol, chain: c, sym: t.symbol, tw: 'tok-opt', label: t.symbol, note: nr ? 'no route' : null, title: t.name + ' · ' + chainName(c) + (pi ? ' · ' + priceSrc(pi) : ' · no price'),
          subEl: h('small', { class: 'tw-tprice', 'data-tw': 'tok-price' }, pi ? [h('span', { class: 'tw-mono', text: usdP(pi.usd) }), pi.ch24 != null ? chgEl(null, pi.ch24) : null] : [h('span', { text: t.name })]),
          end: amt(b), endSub: pi ? usd(b * pi.usd) : '—', left: tcoin(t.symbol, c, false, t.logo), group: group,
          star: canFav() ? { on: fv, toggle: function () { return toggleFav(c, t.symbol); } } : null };
      }
      listSheet(mode === 'lock' ? 'Select a token · ' + chainName(chain) : 'Select a token', function (q) {
        var ids = net.id === 'all' ? live.map(function (c) { return c.id; }) : [net.id];
        return Promise.all(ids.map(function (c) { return rowsFor(c, q); })).then(function (per) {
          var out = [];
          per.forEach(function (groups, k) {
            var c = ids[k];
            groups.forEach(function (g) {
              g[1].forEach(function (t, i) {
                var grp = null;
                if (ids.length > 1 && i === 0) grp = chainName(c) + (g[0] && groups.length > 1 ? ' · ' + g[0] : '');
                else if (i === 0 && groups.length > 1 && g[0]) grp = g[0];
                out.push(item(c, t, grp));
              });
            });
          });
          return out;
        });
      }, cur && cur.indexOf(':') < 0 ? chain + ':' + cur : cur, function (id, it) { onPick(it.sym, it.chain); }, true, null, onClose, under);
    }

    // ---------- hold to confirm (with keyboard / one-tap bypass) ----------
    // v0.2.2: a large primary button that says what it does ("Swap now") with a small hint (hold 1 s / tap once); the tap-instead-of-hold
    // option is a small switch row under it. After confirming: a progress line (the status bar at the bottom follows the transaction).
    function holdConfirm(label, busyLabel, directLabel, onConfirm, o) {
      o = o || {};
      var DUR = 900, t = null, busy = false, hid = uid('hint');
      var lab = h('span', { class: 'tw-hold-label', text: directLabel }), sub = h('small', { class: 'tw-hold-sub', 'aria-hidden': 'true', text: 'Hold 1 s' });
      var b = h('button', { type: 'button', class: 'tw-hold', 'aria-describedby': hid, 'aria-label': label, 'data-tw': 'hold' }, [h('span', { class: 'tw-hold-fill', 'aria-hidden': 'true' }), h('span', { class: 'tw-hold-txt' }, [lab, sub])]);
      var cb = h('input', { type: 'checkbox', role: 'switch', 'data-tw': 'confirm-box', 'aria-label': 'Tap once instead of holding' });
      var prog = h('div', { class: 'tw-cf-prog', role: 'status', 'aria-live': 'polite', 'data-tw': 'cf-progress', hidden: true }, [h('i', { class: 'tw-txb-spin', 'aria-hidden': 'true' }), h('span', { text: o.progress || busyLabel })]);
      function mode() {
        var d = cb.checked; b.classList.toggle('is-direct', d);
        lab.textContent = busy ? busyLabel : directLabel; sub.textContent = busy ? '' : d ? 'Tap once' : 'Hold 1 s';
        b.setAttribute('aria-label', busy ? busyLabel : d ? directLabel : label); prog.hidden = !busy;
      }
      cb.addEventListener('change', mode);
      function start() { if (busy || b.disabled || cb.checked) return; b.classList.add('is-holding'); clearTimeout(t); t = setTimeout(fire, reduced() ? 500 : DUR); }
      function stop() { clearTimeout(t); t = null; b.classList.remove('is-holding'); }
      function fire() {
        stop(); if (busy) return;
        busy = true; b.disabled = true; b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); mode();
        Promise.resolve().then(onConfirm).then(fin, fin);
      }
      function fin() { busy = false; b.disabled = false; b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); mode(); }
      b.addEventListener('pointerdown', function (e) { if (e.button > 0 || cb.checked) return; e.preventDefault(); start(); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, function () { if (t) stop(); }); });
      b.addEventListener('click', function () { if (cb.checked) fire(); });
      b.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !cb.checked) { e.preventDefault(); if (!e.repeat) start(); } });
      b.addEventListener('keyup', function (e) { if ((e.key === ' ' || e.key === 'Enter') && t) stop(); });
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      mode();
      return h('div', { class: 'tw-cf-go' }, [b, prog, h('label', { class: 'tw-cbx tw-cf-switch' }, [h('span', { text: 'Tap once instead of holding' }), h('span', { class: 'tw-sw' }, [cb, h('i', { 'aria-hidden': 'true' })])]), h('span', { class: 'tw-sr', id: hid, text: 'Press and hold for one second, or turn on the switch below and press once.' })]);
    }

    // ---------- dangerous action confirmation: Enter confirms, Esc or the backdrop cancels ----------
    // o: { title, text (string or nodes), ok: 'Delete', tw, onOk: () => Promise<{ok}> }. An error stays in the dialog.
    function confirmSheet(o) {
      openSheet(o.title, function (ctx) {
        var msg = h('div', { role: 'alert', 'data-tw': 'confirm-msg' });
        var no = btn('Cancel', function () { ctx.close(); }, ''), yes = btn(o.ok || 'Confirm', null, 'is-main' + (o.bad === false ? '' : ' is-danger'));
        no.setAttribute('data-tw', 'confirm-no'); yes.setAttribute('data-tw', 'confirm-yes'); yes.setAttribute('data-autofocus', '');
        yes.addEventListener('click', function () {
          run(yes, function () { return o.onOk(); }, function (r) { if (r && r.ok === false) { msg.replaceChildren(h('div', { class: 'tw-err', text: plainErr(r) })); return; } ctx.close(); if (o.done) o.done(r); });
        });
        ctx.panel.setAttribute('data-tw', o.tw || 'confirm');
        ctx.panel.addEventListener('keydown', function (e) { if (e.key === 'Enter' && document.activeElement !== no && !e.repeat) { e.preventDefault(); yes.click(); } });
        return [h('div', { class: 'tw-confirm-txt' }, typeof o.text === 'string' ? h('p', { text: o.text }) : o.text), msg, h('div', { class: 'tw-row-btns' }, [no, yes]),
          h('p', { class: 'tw-k', style: 'margin:10px 0 0;text-align:center', text: 'Enter — ' + (o.ok || 'confirm').toLowerCase() + ' · Esc — cancel' })];
      });
    }
    // panic button: all agents paused, pending requests cancelled; turn them back on one by one
    function stopAllSheet() {
      var act = (S.agents || []).filter(function (a) { return !a.killed && !a.paused; }).length, pend = pendingN();
      confirmSheet({ title: 'Stop all agents?', ok: 'Stop all', tw: 'stopall-sheet',
        text: [h('p', { style: 'margin:0 0 6px' }, [h('b', { text: act + (act === 1 ? ' agent' : ' agents') }), (act === 1 ? ' goes' : ' go') + ' on pause now' + (pend ? ' and ' + pend + (pend === 1 ? ' waiting request is' : ' waiting requests are') + ' cancelled' : '') + '. Nothing is paid after this.']),
          h('p', { class: 'tw-muted', style: 'margin:0 0 12px;font-size:13px' }, ['Undo: Resume each agent.'])],
        onOk: function () { return api.stopAllAgents(); },
        done: function (r) { animAgent({ event: 'panic' }); toast('All agents stopped' + (r && r.paused != null ? ' · ' + r.paused + ' paused' : '') + (r && (r.plans || r.orders) ? ' · plans and orders stopped' : '')); loadAgents(); loadApprovals(); if (TRADING) loadTrading(); } });
    }
    function backupSheet() {                                            // phrase by password -> write down -> check 3 words -> confirmBackup
      openSheet('Save your recovery phrase', function (ctx) {
        var box = h('div', { 'data-tw': 'backup-sheet' });
        function step1() {
          var inp = h('input', { class: 'tw-in', type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', 'data-tw': 'backup-pw' }), out = h('div', { role: 'alert' });
          var b = btn('Show the words', function () { run(b, function () { var p = inp.value; inp.value = ''; return api.revealPhrase(p); }, function (r) { if (!r || !r.ok) out.replaceChildren(h('div', { class: 'tw-err', text: plainErr(r) })); else step2(r.mnemonic.split(' ')); }); }, 'is-main is-wide');
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') b.click(); });
          box.replaceChildren(h('p', { class: 'tw-muted', style: 'margin:0 0 10px;font-size:13.5px', text: 'Only these twelve words can bring the wallet back if this browser is lost. Make sure nobody can see your screen.' }), h('div', { class: 'tw-field' }, [h('label', { text: 'Password' }), inp]), h('div', { class: 'tw-gap' }), b, out);
          inp.focus();
        }
        function step2(words) {
          var ok = h('input', { type: 'checkbox', 'data-tw': 'backup-wrote' }), x = h('div', { class: 'tw-hint is-bad', role: 'alert' });
          var b = btn('Check my copy', function () { if (!ok.checked) { x.textContent = 'Tick the box once the twelve words are written down.'; return; } step3(words); }, 'is-main is-wide');
          box.replaceChildren(h('ol', { class: 'tm-words', 'aria-label': 'Your recovery phrase' }, words.map(function (w) { return h('li', {}, h('b', { text: w })); })),
            h('label', { class: 'tw-cbx' }, [ok, h('span', { text: 'I wrote the twelve words down, in order, and keep them offline.' })]), x, b);
          b.setAttribute('data-tw', 'backup-next'); b.focus();
        }
        function step3(words) {
          var pick = []; while (pick.length < 3) { var i = Math.floor(Math.random() * 12); if (pick.indexOf(i) < 0) pick.push(i); } pick.sort(function (a, b) { return a - b; });
          var ins = pick.map(function (i) { return h('input', { class: 'tw-in tw-mono', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'none', 'aria-label': 'Word ' + (i + 1), 'data-tw': 'backup-word', 'data-n': String(i + 1) }); });
          var x = h('div', { class: 'tw-hint is-bad', role: 'alert' });
          var b = btn('Confirm', function () {
            if (pick.some(function (i, k) { return ins[k].value.trim().toLowerCase() !== words[i]; })) { x.textContent = 'One of the words does not match. Look at your paper and try again.'; return; }
            run(b, function () { return api.confirmBackup(); }, function (r) { if (r && r.ok) { words.length = 0; ctx.close(); toast('Recovery phrase checked'); } else x.textContent = plainErr(r); });
          }, 'is-main is-wide');
          b.setAttribute('data-tw', 'backup-confirm');
          ins.forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') b.click(); }); });
          box.replaceChildren.apply(box, [h('p', { class: 'tw-muted', style: 'margin:0 0 4px;font-size:13.5px', text: 'Type these words from your paper.' })].concat(pick.map(function (i, k) { return h('div', { class: 'tw-field' }, [h('label', { text: 'Word ' + (i + 1) }), ins[k]]); }), [x, h('div', { class: 'tw-gap' }), b, btn('Back to the words', function () { step2(words); }, 'is-wide is-small')]));
          ins[0].focus();
        }
        step1();
        return [box];
      });
    }

    // ---------- gauge: spend rising to the white tide line ----------
    function gauge(spent, line, ap, label) {
      var scale = line * 1.25, g = h('div', { class: 'tw-gauge' + (spent >= line * 0.8 ? ' is-hot' : ''), role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(line), 'aria-valuenow': String(Math.min(spent, line)), 'aria-valuetext': (label || '') + usd(spent) + ' spent of a ' + usd(line) + ' line today' });
      var fill = h('div', { class: 'tw-gauge-fill' }); g.appendChild(fill);
      if (ap != null && ap < line) g.appendChild(h('div', { class: 'tw-gauge-ap', style: 'left:' + (ap / scale * 100).toFixed(2) + '%', title: 'approval above ' + usd(ap) }));
      g.appendChild(h('div', { class: 'tw-gauge-line', style: 'left:80%', title: 'line ' + usd(line) }));
      var v = Math.max(0, Math.min(1, spent / scale));
      if (reduced()) fill.style.transform = 'scaleX(' + v + ')'; else requestAnimationFrame(function () { fill.style.transform = 'scaleX(' + v + ')'; });
      return g;
    }

    // ================= views =================
    function viewLock() {
      var hint = h('div', { class: 'tw-hint', role: 'alert', 'aria-live': 'assertive' });
      var dots = h('div', { class: 'tw-pin' });
      var inp = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '12', 'aria-label': 'PIN. Demo: any 4 or more characters', 'data-tw': 'pin' });
      var dw = h('span', { style: 'display:flex;gap:12px', 'aria-hidden': 'true' }); dots.appendChild(dw); dots.appendChild(inp);
      function sync() { var n = inp.value.length, k = Math.max(4, n); var arr = []; for (var i = 0; i < k; i++) arr.push(h('span', { class: 'tw-dot' + (i < n ? ' is-on' : '') })); dw.replaceChildren.apply(dw, arr); }
      inp.addEventListener('input', function () { hint.textContent = ''; sync(); });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go_(); } });
      var ub = btn('Unlock', go_, 'is-main is-wide');
      function go_() {
        if (inp.value.length < 4) { hint.textContent = 'Too short. Use 4 or more characters (demo).'; hint.className = 'tw-hint is-bad'; dots.classList.remove('is-shake'); void dots.offsetWidth; dots.classList.add('is-shake'); inp.focus(); return; }
        run(ub, function () { return api.unlock(inp.value); }, function (r) { if (!r || r.ok === false) { hint.textContent = plainErr(r); hint.className = 'tw-hint is-bad'; } });
      }
      var keys = h('div', { class: 'tw-keys' });
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].forEach(function (k) {
        if (k === 'ok') { keys.appendChild(h('span')); return; }
        keys.appendChild(h('button', { type: 'button', class: 'tw-key', 'aria-label': k === 'del' ? 'Delete last digit' : 'Digit ' + k, text: k === 'del' ? '⌫' : k, onclick: function () { if (k === 'del') inp.value = inp.value.slice(0, -1); else if (inp.value.length < 12) inp.value += k; hint.textContent = ''; sync(); } }));
      });
      sync();
      var logo = document.createElementNS(SVGNS, 'svg'); logo.setAttribute('viewBox', '0 0 48 48'); logo.setAttribute('class', 'tw-logo'); logo.setAttribute('aria-hidden', 'true');
      var c = document.createElementNS(SVGNS, 'circle'); c.setAttribute('cx', '24'); c.setAttribute('cy', '24'); c.setAttribute('r', '17');
      var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', 'M4 26h40M12 31c4-2 8 2 12 0s8-2 12 0'); logo.appendChild(c); logo.appendChild(p);
      later(function () { inp.focus(); }, 30);
      return h('section', { class: 'tw-lock tw-view', 'aria-label': 'Locked' }, [
        demoChip('DEMO · nothing is stored'), logo,
        h('h1', {}, ['Tide ', h('span', { class: 'tw-it', text: 'Wallet' })]),
        h('p', { class: 'tw-muted', style: 'margin:0;font-size:13.5px', text: 'Enter your PIN. In this demo any 4 or more digits work.' }),
        dots, hint, keys, ub
      ]);
    }

    function viewHome() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Home' });
      var numEl = h('span', { 'data-tw': 'total' }), eye = ibtn('eye', 'Hide balance', function () { setHideBal(!S.hideBal); updBal(); if (panelUpd) panelUpd('bal'); say(S.hideBal ? 'Balances hidden' : 'Balances shown'); });
      var balLabel = h('span', { class: 'tw-k' });
      // incoming funds arrive from outside the wallet: a manual refresh, plus a quiet refresh while Home is open and visible
      var refreshing = false;
      function refreshBal(manual) {
        if (refreshing || S.state.locked) return;
        refreshing = true; refBtn.classList.add('is-spin'); refBtn.setAttribute('aria-busy', 'true');
        Promise.all([loadBal(), loadPrices()]).then(function () {
          refreshing = false; refBtn.classList.remove('is-spin'); refBtn.removeAttribute('aria-busy');
          var downs = S.bal && (S.bal.errors || []).filter(function (e) { return e && e.chain && !e.loading; });   // A3: never "updated" when a network did not answer
          if (manual) { if (S.balErr) toast(S.balErr); else if (downs && downs.length) { var dm = downs.map(function (e) { return chainName(e.chain); }).join(', ') + ' did not answer'; toast(dm); say(dm); } else { toast('Balances updated'); say('Balances updated'); } }
        });
      }
      var refBtn = ibtn('refresh', 'Refresh balances', function () { refreshBal(true); }, 'is-sm tw-bal-ref');
      refBtn.setAttribute('data-tw', 'bal-refresh');
      every(function () { if (document.visibilityState === 'visible') refreshBal(false); }, 45000);
      var addrRow = h('div', { class: 'tw-addr' });
      var tide = h('button', { type: 'button', class: 'tw-tide', style: 'display:block;width:100%;border:0;background:none;padding:0;text-align:left', onclick: function () { go('agents'); } });
      var pfBox = h('div', { class: 'tw-pf', 'data-tw': 'pf-row' });
      function updBal() {
        var w = curWallet(); var chainSel = S.chain !== 'all';
        // the total and 24 h change are computed only over coins with a price; coins without a price do not become $0.00, they are named separately
        var as = S.bal ? S.bal.assets.filter(function (a) { return (!chainSel || a.chain === S.chain) && a.balance > 0; }) : [];
        var priced = as.filter(function (a) { return priceInfo(a.chain, a.symbol); }), noPrice = as.length - priced.length;
        balLabel.textContent = 'Balance · ' + (chainSel ? chainName(S.chain) : 'all networks') + (noPrice ? ' · ' + noPrice + (noPrice === 1 ? ' coin' : ' coins') + ' without price' : '') + (REALMODE ? '' : ' · demo prices');
        if (!S.bal) numEl.textContent = S.balErr ? '—' : '…';
        else { var t = priced.reduce(function (s, a) { return s + rowUsd(a.chain, a.symbol, a.balance); }, 0); numEl.textContent = S.hideBal ? '$•••••' : (as.length && !priced.length ? '—' : usd(t)); }
        var now = 0, then = 0;
        priced.forEach(function (a) { var pi = priceInfo(a.chain, a.symbol); if (pi.ch24 == null) return; var v = a.balance * pi.usd; now += v; then += v / (1 + pi.ch24 / 100); });
        rc(pfBox, then > 0 && !S.hideBal ? chgEl(now - then, (now - then) / then * 100, 'pf-change') : h('span', { class: 'tw-chg is-flat', 'data-tw': 'pf-change', 'data-dir': 'none', text: S.hideBal ? '•••' : (S.bal ? '24h: no price history yet' : '') }), then > 0 && !S.hideBal ? h('span', { class: 'tw-k', text: ' 24h' }) : null);
        eye.replaceChildren(icon(S.hideBal ? 'eyeoff' : 'eye')); eye.setAttribute('aria-label', S.hideBal ? 'Show balance' : 'Hide balance'); eye.setAttribute('aria-pressed', S.hideBal ? 'true' : 'false');
        rc(addrRow, h('span', { text: (w ? w.name + ' · ' + short(w.address) : '') }), w ? copyBtn(w.address, 'Address') : null);
        var ag = (S.agents || []).filter(function (a) { return !a.killed; }), sp = ag.reduce(function (s, a) { return s + a.spentToday; }, 0), ln = ag.reduce(function (s, a) { return s + a.dailyLine; }, 0);
        tide.replaceChildren(gauge(sp, ln || 1, null, 'All agents: '), h('div', { class: 'tw-gauge-cap' }, [h('span', {}, ['agents today ', h('b', { 'data-tw': 'tide-spent', text: usdM(sp) })]), h('span', { 'data-tw': 'tide-line', text: 'tide line ' + usdM(ln) })]));
        tide.setAttribute('aria-label', S.hideBal ? 'Agents today: hidden. Open agents' : 'Agents today: ' + usd(sp) + ' of ' + usd(ln) + '. Open agents');
      }
      var acts = h('div', { class: 'tw-acts' }, [
        REALMODE ? null : actBtn('buy', 'Buy', function () { go('buy'); }), actBtn('swap', 'Swap', needKey(function () { go('swap'); }), !REALMODE), REALMODE ? null : actBtn('bridge', 'Bridge', function () { go('bridge'); }),
        actBtn('send', 'Send', needKey(function () { go('send'); }), REALMODE), actBtn('recv', 'Receive', function () { go('receive'); })
      ]);
      if (REALMODE) acts.classList.add('is-three');
      // a watch-only account has no key: Send and Swap explain that instead of opening a form that cannot finish
      function needKey(fn) { return function () { var w = curWallet(); if (w && w.kind === 'watch') { toast(w.name + ' is watch-only: no key here. Switch to another account to send or swap.'); return; } fn(); }; }
      function actBtn(ic, label, fn, main) { return h('button', { type: 'button', class: 'tw-act' + (main ? ' is-main' : ''), onclick: fn, 'data-tw': 'act-' + label.toLowerCase() }, [h('i', {}, icon(ic)), h('span', { text: label })]); }
      // ui5: the Agents / Activity tabs moved to the bottom navigation bar; coins stay on the home screen
      var tokP = panelTokens(), panelUpd = tokP.upd;
      // backup banner: the phrase was created here and is not verified yet (state.backedUp === false); disappears for good after verification
      var bannerBox = h('div');
      function updBanner() {
        if (!(REALMODE && S.state && S.state.backedUp === false && typeof api.confirmBackup === 'function')) { bannerBox.replaceChildren(); return; }
        if (bannerBox.firstChild) return;
        bannerBox.replaceChildren(h('div', { class: 'tw-banner', role: 'region', 'aria-label': 'Recovery phrase not saved', 'data-tw': 'backup-banner' }, [
          h('i', { class: 'tw-banner-ic', 'aria-hidden': 'true' }, icon('lock')),
          h('div', { class: 'tw-banner-txt' }, [h('b', { text: 'Save your recovery phrase' }), h('small', { text: 'The only way back if this browser is lost · 1 min' })]),
          h('button', { type: 'button', class: 'tw-btn is-small is-main', 'data-tw': 'backup-open', onclick: backupSheet, text: 'Back up' })]));
      }
      updBanner();
      // v0.2.6: the current account is watch-only: say so before anyone presses Send
      var watchBox = h('div');
      function updWatch() {
        var w = curWallet();
        if (!(w && w.kind === 'watch')) { watchBox.replaceChildren(); return; }
        if (watchBox.firstChild && watchBox.firstChild.getAttribute('data-id') === w.id) return;
        watchBox.replaceChildren(h('div', { class: 'tw-banner tw-watch-banner', role: 'region', 'aria-label': 'Watch-only account', 'data-tw': 'watch-banner', 'data-id': w.id }, [
          h('i', { class: 'tw-banner-ic', 'aria-hidden': 'true' }, icon('eye')),
          h('div', { class: 'tw-banner-txt' }, [h('b', { text: 'Watch-only' }), h('small', { text: 'Balances and history. Sending, swaps and agents need this address’s key.' })])]));
      }
      updWatch();
      // trading session: "Agents trading until 18:40 · End"
      var sessBox = h('div');
      function updSess() {
        if (!sessOn()) { sessBox.replaceChildren(); return; }
        var ts = S.state.tradeSession, end = btn('End', null, 'is-small'); end.setAttribute('data-tw', 'session-end');
        end.addEventListener('click', function () { run(end, function () { return api.stopTradeSession(); }, function () { if (TRADING) loadTrading(); }); });
        sessBox.replaceChildren(h('div', { class: 'tw-banner tw-sess-banner', role: 'region', 'aria-label': 'Trading session', 'data-tw': 'session-banner' }, [
          h('i', { class: 'tw-banner-ic', 'aria-hidden': 'true' }, h('i', { class: 'tw-sess-dot' })),
          h('div', { class: 'tw-banner-txt' }, [h('b', { text: 'Agents trading until ' + hms(ts.until) }), h('small', { text: ts.items + (ts.items === 1 ? ' plan or order' : ' plans and orders') + ' on ' + ts.accounts + (ts.accounts === 1 ? ' account' : ' accounts') + ' · runs while locked, through the rails' })]),
          end]));
      }
      updSess();
      add(v, [bannerBox, watchBox, sessBox, h('div', { class: 'tw-bal' }, [h('div', { class: 'tw-bal-top' }, [balLabel, refBtn, h('span', { style: 'flex:1' }), demoChip()]), h('div', { class: 'tw-bal-num' }, [numEl, eye]), pfBox, addrRow, tide]), acts, h('h2', { class: 'tw-k tw-home-cap', text: 'Tokens' }), tokP.el]);
      updBal();
      every(loadPrices, 60000);
      S.onData = function (k) { updBal(); if (k === 'state') { updBanner(); updSess(); } if (k === 'state' || k === 'wallets') updWatch(); if (panelUpd) panelUpd(k); };
      return v;
    }

    function panelTokens() {
      var listBox = h('div');
      var netB = h('button', { type: 'button', class: 'tw-netpick', 'data-tw': 'net-pick', 'aria-haspopup': 'dialog', onclick: function () { openNetworks(S.chain, true, setNet); } });
      function drawNet() {
        var all = S.chain === 'all';
        netB.replaceChildren(all ? allCoin(true) : chainCoin(S.chain, true), h('span', { class: 'tw-netpick-txt', text: all ? 'All networks' : chainName(S.chain) }), icon('chev'));
        netB.setAttribute('data-chain', S.chain); netB.setAttribute('aria-label', 'Network: ' + (all ? 'all networks' : chainName(S.chain)) + '. Change network');
      }
      drawNet();
      var sw = switchEl('Hide zero', S.hideZero, function (on) { S.hideZero = on; draw(); });
      var inp = h('input', { type: 'search', placeholder: 'Search tokens', 'aria-label': 'Search tokens', value: S.q });
      inp.addEventListener('input', function () { S.q = inp.value; draw(); });
      function netDownEl(ids) {                                              // A3: which networks did not answer, and a retry
        var dn = {}; (S.bal.errors || []).forEach(function (e) { if (e && e.chain) dn[e.chain] = e; });
        return h('div', { class: 'tw-net-down', role: 'status', 'data-tw': 'bal-net-err' }, [
          h('span', { class: 'tw-li-main' }, ids.map(function (id) { return h('small', { text: dn[id].message }); })),
          h('button', { type: 'button', class: 'tw-btn is-small is-ghost', 'data-tw': 'bal-retry', text: 'Retry', onclick: function () { loadBal(); } })]);
      }
      function draw() {
        if (S.balErr && !S.bal) { listBox.replaceChildren(errBox(S.balErr, function () { S.balErr = null; draw(); loadBal(); })); return; }
        if (!S.bal) { listBox.replaceChildren(skel(4)); return; }
        var rows = S.bal.assets.slice();
        // A3: a network that did not answer is never filled with zero rows (its coins are unknown, not 0); its last known rows are marked
        var downNet = {}; (S.bal.errors || []).forEach(function (e) { if (e && e.chain && !e.loading) downNet[e.chain] = e; });
        if (!S.hideZero) chains.forEach(function (c) { if (!liveChain(c.id) || downNet[c.id]) return; (S.tokens[c.id] || []).forEach(function (t) { if (!rows.some(function (r) { return r.chain === c.id && r.symbol === t.symbol; })) rows.push({ chain: c.id, chainName: c.name, symbol: t.symbol, balance: 0, usd: 0 }); }); });
        rows = rows.map(function (r) { var pi = priceInfo(r.chain, r.symbol); return { chain: r.chain, chainName: r.chainName, symbol: r.symbol, balance: r.balance, pi: pi, usd: pi ? r.balance * pi.usd : null, stale: !!r.stale }; });
        var q = S.q.trim().toLowerCase();
        rows = rows.filter(function (r) { return (S.chain === 'all' || r.chain === S.chain) && (!q || r.symbol.toLowerCase().indexOf(q) >= 0 || r.chainName.toLowerCase().indexOf(q) >= 0); });
        if (!rows.length) {
          if (q) { listBox.replaceChildren(empty('No tokens match “' + S.q.trim() + '”.')); return; }
          var dn = Object.keys(downNet).filter(function (id) { return S.chain === 'all' || id === S.chain; });   // A3: "nothing here" would be a lie
          if (dn.length) { listBox.replaceChildren(netDownEl(dn)); return; }
          if (!REALMODE) { listBox.replaceChildren(empty('Nothing on this network yet.', 'Bridge some in', function () { go('bridge'); })); return; }
          var none = !S.bal.assets.length;
          listBox.replaceChildren(emptyBox('empty-coins', 'drop', none ? 'No test coins yet' : 'Nothing on ' + chainName(S.chain) + ' yet',
            none ? 'Start with free test ETH from a faucet, or receive from another wallet. The same address works on every test network.' : 'Get test ETH for this network, or receive from another wallet.',
            [canFaucet() ? ['Get test ETH', function () { faucetSheet(S.chain !== 'all' ? S.chain : null); }, true, 'get-test-eth'] : null, ['Receive', function () { go('receive'); }, !canFaucet(), 'empty-receive']]));
          return;
        }
        var out = h('div'), by = {};
        rows.forEach(function (r) { (by[r.chain] = by[r.chain] || []).push(r); });
        chains.forEach(function (c) {
          var g = by[c.id]; if (!g) return; g.sort(function (a, b) { return (b.usd == null ? -1 : b.usd) - (a.usd == null ? -1 : a.usd) || b.balance - a.balance; });
          out.appendChild(h('div', { class: 'tw-k tw-group', 'data-tw': 'group-total', text: c.name + ' · ' + (S.hideBal ? '$' + MASK : usd(g.reduce(function (s, a) { return s + (a.usd || 0); }, 0))) }));
          var ul = h('ul', { class: 'tw-list' });
          g.forEach(function (r) {
            ul.appendChild(h('li', {}, h('button', { type: 'button', class: 'tw-li', 'data-tw': 'token', 'data-chain': r.chain, 'data-sym': r.symbol, 'aria-label': r.symbol + ' on ' + c.name + ': ' + (S.hideBal ? 'balance hidden' : amt(r.balance) + ', ' + (r.usd == null ? 'no price' : usd(r.usd))) + '. Open token page', onclick: function () { openToken(r.chain, r.symbol); } }, [
              tcoin(r.symbol, r.chain), h('span', { class: 'tw-li-main' }, [h('b', {}, [r.symbol, r.chain === 'robinhood' && r.symbol === 'TIDE' ? h('span', { class: 'tw-tag', 'data-tw': 'tok-official', text: 'Official' }) : null, r.stale ? h('span', { class: 'tw-tag is-stale', 'data-tw': 'tok-stale', title: 'The network did not answer: last known balance', text: 'last known' }) : null]), h('small', { class: 'tw-tprice', 'data-tw': 'tok-price', title: r.pi ? priceSrc(r.pi) : (c.testnet === false ? 'No price for this coin' : 'No price for this test coin') }, r.pi ? [h('span', { class: 'tw-mono', text: usdP(r.pi.usd) }), r.pi.ch24 != null ? chgEl(null, r.pi.ch24) : null] : [h('span', { text: c.name + ' · no price' })])]),
              h('span', { class: 'tw-li-end' }, [h('span', { class: 'tw-mono', 'data-tw': 'tok-bal', text: S.hideBal ? MASK : amt(r.balance) }), h('small', { 'data-tw': 'tok-usd', text: S.hideBal ? '$' + MASK : r.usd == null ? '—' : usd(r.usd) })])
            ])));
          });
          out.appendChild(ul);
        });
        // ui6: no price source line under the list; the price source is in the tooltip (title) of each price
        var downs = Object.keys(downNet).filter(function (id) { return S.chain === 'all' || id === S.chain; });
        if (downs.length) out.insertBefore(netDownEl(downs), out.firstChild);
        listBox.replaceChildren(out);
      }
      draw();
      var ad = hubAd();
      return { el: h('div', {}, [h('div', { class: 'tw-netbar' }, [netB]), ad, h('div', { class: 'tw-tools' }, [h('label', { class: 'tw-search' }, [icon('search'), inp]), sw]), listBox]), upd: function (k) { if ((k === 'hub' || k === 'pass') && ad && ad._upd) ad._upd(); if (k === 'chain') drawNet(); if (k === 'bal' || k === 'chain' || k === 'tokens' || k === 'prices') draw(); } };
    }

    // ================= token page: price, chart, Receive / Swap / Send, balance, trust, details =================
    // Opened from a Home coin row. The chart comes from api.getPriceChart (extension: DefiLlama /chart with the coin id only;
    // landing mock: a sample curve); a backend without it hides the chart. Test networks: price if known, "No chart on test networks".
    var TK_RANGES = ['1D', '1W', '1M', '3M', '1Y', 'All'];
    function tokenUrl(chain, t) {
      var c = chainObj(chain); if (!c || !c.explorer || !t || !t.address) return null;
      var ex = String(c.explorer).replace(/\/+$/, ''), a = encodeURIComponent(t.address);
      var u = c.family === 'tron' ? ex + '/#/token20/' + a : c.family === 'stellar' ? ex + '/asset/' + encodeURIComponent(t.symbol) + '-' + a : ex + '/token/' + a;
      return /^https:\/\//.test(u) ? u : null;
    }
    function whenTxt(ts, range) {
      var d = new Date(ts);
      if (range === '1D') return hms(ts);
      if (range === '1W' || range === '1M') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + hms(ts);
      if (range === '3M') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    function asOfTxt(ts) { return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); }
    function pctTxt(p) { return (p > 0.004 ? '+' : p < -0.004 ? '−' : '') + nf(2, 2).format(Math.abs(p)) + '%'; }
    // swap availability on a network: 'ok' | 'nx' (non-EVM: soon) | 'nodex' (EVM without a checked swap contract)
    function swapState(chain) { var c = chainObj(chain); return isNx(chain) ? 'nx' : c && c.swap === false ? 'nodex' : 'ok'; }
    function openToken(chain, sym) { go('token', { chain: chain, sym: sym, homeScroll: S.view === 'home' ? body.scrollTop : 0 }); }
    // the line chart: SVG path (scaled, non-scaling stroke) + HTML labels for min / max, scrub with pointer (mouse and touch)
    function priceChart(pts, sym, range) {
      var n = pts.length, lo = Infinity, hi = -Infinity, iLo = 0, iHi = 0, VW = 1000, VH = 300, PAD = 26;
      pts.forEach(function (p, i) { if (p[1] < lo) { lo = p[1]; iLo = i; } if (p[1] > hi) { hi = p[1]; iHi = i; } });
      var t0 = pts[0][0], t1 = pts[n - 1][0], spanT = t1 - t0 || 1, mid = (hi + lo) / 2, spanV = Math.max(hi - lo, mid * 0.01) || 1, base = mid - spanV / 2;   // tiny moves (stablecoins) stay flat: at least 1 % of the price tall
      var tight = (hi - lo) / (hi || 1) < 0.01, fp = function (x) { return tight && x >= 0.1 ? '$' + nf(4, 4).format(x) : usdP(x); };
      var X = function (i) { return (pts[i][0] - t0) / spanT * VW; }, Y = function (i) { return PAD + (1 - (pts[i][1] - base) / spanV) * (VH - 2 * PAD); };
      var d = '', i; for (i = 0; i < n; i++) d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(i).toFixed(1);
      var gid = uid('tkg'), svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'tw-tk-svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      var defs = document.createElementNS(SVGNS, 'defs'), lg = document.createElementNS(SVGNS, 'linearGradient');
      lg.setAttribute('id', gid); lg.setAttribute('x1', '0'); lg.setAttribute('y1', '0'); lg.setAttribute('x2', '0'); lg.setAttribute('y2', '1');
      [['0', '.22'], ['1', '0']].forEach(function (s) { var st = document.createElementNS(SVGNS, 'stop'); st.setAttribute('offset', s[0]); st.setAttribute('stop-color', 'currentColor'); st.setAttribute('stop-opacity', s[1]); lg.appendChild(st); });
      defs.appendChild(lg); svg.appendChild(defs);
      var area = document.createElementNS(SVGNS, 'path'); area.setAttribute('d', d + 'L' + VW + ' ' + VH + 'L0 ' + VH + 'Z'); area.setAttribute('fill', 'url(#' + gid + ')'); area.setAttribute('stroke', 'none'); svg.appendChild(area);
      var line = document.createElementNS(SVGNS, 'path'); line.setAttribute('d', d); line.setAttribute('fill', 'none'); line.setAttribute('stroke', 'currentColor'); line.setAttribute('stroke-width', '2'); line.setAttribute('stroke-linejoin', 'round'); line.setAttribute('vector-effect', 'non-scaling-stroke'); line.setAttribute('class', 'tw-tk-line'); svg.appendChild(line);
      function lab(idx, cls, tw) { var x = X(idx) / VW * 100; var e = h('span', { class: 'tw-tk-lab tw-mono ' + cls, 'data-tw': tw, text: fp(pts[idx][1]) }); e.style.left = x.toFixed(2) + '%'; e.style.transform = 'translateX(-' + x.toFixed(2) + '%)'; return e; }
      var cur = h('i', { class: 'tw-tk-cur', 'aria-hidden': 'true', hidden: true }), dot = h('i', { class: 'tw-tk-dot', 'aria-hidden': 'true', hidden: true });
      var tip = h('span', { class: 'tw-tk-tip', 'data-tw': 'tk-tip', 'aria-hidden': 'true', hidden: true }, [h('b', { class: 'tw-mono' }), h('small')]);
      var summary = sym + ', ' + range + ': from ' + fp(pts[0][1]) + ' to ' + fp(pts[n - 1][1]) + ', low ' + fp(lo) + ', high ' + fp(hi);
      var box = h('div', { class: 'tw-tk-chart', role: 'img', 'aria-label': summary, 'data-tw': 'tk-chart', 'data-points': String(n), 'data-dir': pts[n - 1][1] >= pts[0][1] ? 'up' : 'down' }, [svg, lab(iHi, 'is-hi', 'tk-hi'), lab(iLo, 'is-lo', 'tk-lo'), cur, dot, tip]);
      function at(clientX) {
        var r = box.getBoundingClientRect(); if (!r.width) return;
        var f = Math.max(0, Math.min(1, (clientX - r.left) / r.width)), tt = t0 + f * spanT, k = 0, best = Infinity;
        for (var j = 0; j < n; j++) { var dd = Math.abs(pts[j][0] - tt); if (dd < best) { best = dd; k = j; } }
        var xp = X(k) / VW * 100, yp = Y(k) / VH * 100;
        cur.style.left = dot.style.left = xp.toFixed(2) + '%'; dot.style.top = 'calc(18px + (100% - 36px) * ' + (yp / 100).toFixed(4) + ')';
        tip.style.left = xp.toFixed(2) + '%'; tip.style.transform = 'translateX(-' + xp.toFixed(2) + '%)';
        tip.firstChild.textContent = fp(pts[k][1]); tip.lastChild.textContent = whenTxt(pts[k][0], range);
        cur.hidden = dot.hidden = tip.hidden = false; box.classList.add('is-scrub');
      }
      function off() { cur.hidden = dot.hidden = tip.hidden = true; box.classList.remove('is-scrub'); }
      box.addEventListener('pointermove', function (e) { at(e.clientX); });
      box.addEventListener('pointerdown', function (e) { at(e.clientX); });
      box.addEventListener('pointerleave', off); box.addEventListener('pointercancel', off);
      box.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') off(); });
      return { el: box, lo: lo, hi: hi, first: pts[0][1], last: pts[n - 1][1], summary: summary, fp: fp };
    }
    function viewToken() {
      var p = S.params || {}, chain = p.chain, sym = p.sym;
      S.tokRet = { chain: chain, sym: sym, homeScroll: p.homeScroll || 0 };
      var c = chainObj(chain), v = h('section', { class: 'tw-view tw-tk', 'aria-label': (sym || 'Token') + ' on ' + chainName(chain), 'data-tw': 'token-page', 'data-chain': chain, 'data-sym': sym });
      if (!c || !sym) { add(v, [head('Token', ['home']), emptyBox('tk-missing', 'drop', 'Token not found', 'Go back and pick a coin from the list.', [])]); return v; }
      var canChart = typeof api.getPriceChart === 'function', test = c.testnet === true;   // the landing mock has no testnet field: its networks are demo mainnets
      S.tkRange = S.tkRange && TK_RANGES.indexOf(S.tkRange) >= 0 ? S.tkRange : '1D';
      var tok = function () { return tokOf(chain, sym) || { symbol: sym, name: sym, native: sym === nativeOf(chain) }; };
      // header: back, coin with the network badge, symbol, verified check, name · network
      var hTitle = h('div', { class: 'tw-tk-title' }), hCoin = h('span', { class: 'tw-tk-hcoin' });
      var hd = h('div', { class: 'tw-head tw-tk-head' }, [ibtn('back', 'Back', function () { back(); }), hCoin, hTitle, demoChip()]);
      function drawHead() {
        var t = tok(); hCoin.replaceChildren(tcoin(sym, chain, false, t.logo || null));
        rc(hTitle, h('h2', { 'data-tw': 'tk-sym' }, [h('span', { text: sym }), t.official === true ? h('span', { class: 'tw-tag is-fill', 'data-tw': 'tk-official', text: 'Official' }) : null, t.verified === true ? h('i', { class: 'tw-tk-ver', 'data-tw': 'tk-verified', role: 'img', 'aria-label': 'Verified: on the checked token list', title: 'On Tide Wallet\'s checked token list' }, icon('check')) : null]),
          h('small', { 'data-tw': 'tk-name', text: (t.name && t.name !== sym && t.name !== chainName(chain) ? t.name + ' · ' : '') + chainName(chain) }));
      }
      // price block: big USD price, 24 h change and "as of"
      var priceEl = h('div', { class: 'tw-tk-price', 'data-tw': 'tk-price' }), chgRow = h('div', { class: 'tw-tk-chgrow', 'data-tw': 'tk-chg' });
      function drawPrice() {
        var pi = priceInfo(chain, sym);
        priceEl.textContent = pi ? usdP(pi.usd) : '—';
        priceEl.setAttribute('title', pi ? priceSrc(pi) : 'No price for this coin');
        var at = pi && pi.at ? pi.at : S.at.prices || null;
        rc(chgRow, pi && pi.ch24 != null ? chgEl(null, pi.ch24, 'tk-ch24') : h('span', { class: 'tw-chg is-flat', 'data-tw': 'tk-ch24', 'data-dir': 'none', text: pi ? '24h: no data' : test ? 'No price on this test network' : 'No price' }),
          pi && pi.ch24 != null ? h('span', { class: 'tw-k', text: '24h' }) : null,
          pi ? h('span', { class: 'tw-tk-asof', 'data-tw': 'tk-asof', text: '· ' + [at ? 'as of ' + asOfTxt(at) : null, pi.stale ? 'stale' : null, pi.src === 'demo' || pi.src === 'ref' ? 'sample price' : null].filter(Boolean).join(' · ') }) : null);
      }
      // chart + range tabs
      var chartBox = h('div', { class: 'tw-tk-cbox', 'data-tw': 'tk-chart-box', 'aria-live': 'polite' }), mkt = h('div'), seq = 0, chartR = null;
      var tabs = h('div', { class: 'tw-tk-tabs', role: 'group', 'aria-label': 'Chart range', 'data-tw': 'tk-ranges' });
      function drawTabs() {
        tabs.replaceChildren.apply(tabs, TK_RANGES.map(function (r) {
          return h('button', { type: 'button', class: 'tw-tk-tab', 'data-tw': 'tk-range', 'data-range': r, 'aria-pressed': S.tkRange === r ? 'true' : 'false', disabled: test || null, onclick: function () { if (S.tkRange === r) return; S.tkRange = r; drawTabs(); loadChart(); } }, r);
        }));
      }
      function chartMsg(tw, title, text) { chartR = null; chartBox.replaceChildren(h('div', { class: 'tw-tk-cmsg', 'data-tw': tw }, [icon(tw === 'tk-chart-test' ? 'drop' : 'info'), h('b', { text: title }), text ? h('small', { text: text }) : null])); drawMkt(); }
      function loadChart() {
        if (!canChart) return;
        if (test) { chartMsg('tk-chart-test', 'No chart on test networks', 'Test coins have no market. The price above is a test or sample price.'); return; }
        var my = ++seq, range = S.tkRange;
        chartBox.replaceChildren(h('div', { class: 'tw-tk-cskel', 'data-tw': 'tk-chart-loading', 'aria-busy': 'true', 'aria-label': 'Loading chart' }));
        Promise.resolve(api.getPriceChart({ chain: chain, symbol: sym, range: range })).then(function (r) {
          if (dead || my !== seq || S.view !== 'token') return;
          if (!r || r.ok === false || !Array.isArray(r.points) || r.points.length < 2) {
            tabs.hidden = !!(r && r.code === 'NO_CHART');
            chartMsg('tk-chart-na', 'Chart unavailable', r && r.code === 'NO_CHART' ? 'No price history for ' + sym + ' on ' + chainName(chain) + '.' : 'The price service did not answer. Try another range or come back later.');
            return;
          }
          var pts = r.points.filter(function (x) { return Array.isArray(x) && isFinite(x[0]) && isFinite(x[1]) && x[1] > 0; });
          if (pts.length < 2) { chartMsg('tk-chart-na', 'Chart unavailable', 'Not enough price points for this range.'); return; }
          chartR = priceChart(pts, sym, range); chartR.src = r.source; chartR.stale = !!r.stale; chartR.at = r.at; chartR.range = range;
          chartBox.replaceChildren(chartR.el); drawMkt();
        }, function () { if (!dead && my === seq) chartMsg('tk-chart-na', 'Chart unavailable', 'The price service did not answer.'); });
      }
      // action row: Receive, Swap, Send (Swap off where swaps are not available, with the same words as the swap screen)
      var ss = swapState(chain), acts = h('div', { class: 'tw-acts is-three tw-tk-acts', 'data-tw': 'tk-acts' }), actNote = null;
      function tAct(ic, label, fn, main, off, tw) { var b = h('button', { type: 'button', class: 'tw-act' + (main ? ' is-main' : ''), 'data-tw': tw, onclick: off ? null : fn, disabled: off || null, 'aria-disabled': off ? 'true' : null }, [h('i', {}, icon(ic)), h('span', { text: label })]); return b; }
      function doSwap() {
        var held = balOf(chain, sym) > 0, alt = sym === 'USDC' ? nativeOf(chain) : tokOf(chain, 'USDC') ? 'USDC' : nativeOf(chain);
        if (held || alt === sym) go('swap', { chain: chain, from: sym, backTo: ['token'] }); else go('swap', { chain: chain, from: alt, to: sym, backTo: ['token'] });
      }
      add(acts, [tAct('recv', 'Receive', function () { go('receive', { net: isNx(chain) ? chain : 'evm', backTo: ['token'] }); }, false, false, 'tk-receive'),
        tAct('swap', 'Swap', doSwap, true, ss !== 'ok', 'tk-swap'),
        tAct('send', 'Send', function () { go('send', { chain: chain, asset: sym, backTo: ['token'] }); }, false, false, 'tk-send')]);
      if (ss !== 'ok') { actNote = h('p', { class: 'tw-tk-note', 'data-tw': 'tk-swap-note', text: ss === 'nx' ? 'Swaps on ' + chainName(chain) + ' — soon. Sending and receiving work now.' : 'No swaps on this network yet: the wallet has no checked swap contract on ' + chainName(chain) + '.' }); acts.querySelector('[data-tw=tk-swap]').setAttribute('aria-describedby', actNote.id = uid('tkn')); }
      // your balance
      var balBox = h('div');
      function drawBal() {
        var t = tok(), b = balOf(chain, sym), pi = priceInfo(chain, sym), u = pi ? b * pi.usd : null;
        rc(balBox, h('h3', { class: 'tw-k tw-tk-h', text: 'Your balance' }), h('div', { class: 'tw-tk-card tw-tk-bal', 'data-tw': 'tk-balance' }, [tcoin(sym, chain, false, t.logo || null),
          h('span', { class: 'tw-li-main' }, [h('b', { text: t.name || sym }), h('small', { class: 'tw-tprice' }, pi && pi.ch24 != null ? [chgEl(null, pi.ch24)] : [h('span', { text: chainName(chain) })])]),
          h('span', { class: 'tw-li-end' }, [h('span', { class: 'tw-mono', 'data-tw': 'tk-bal-usd', text: S.hideBal ? '$' + MASK : u == null ? '—' : usd(u) }), h('small', { 'data-tw': 'tk-bal-amt', text: (S.hideBal ? MASK : amt(b)) + ' ' + sym })])]));
      }
      // security and trust: only what the wallet knows
      var trustBox = h('div');
      function drawTrust() {
        var t = tok(), line, sub, cls;
        if (t.native) { line = 'Native coin of ' + chainName(chain); sub = 'Pays the network fees on ' + chainName(chain) + '.'; cls = 'is-native'; }
        else if (t.official === true) { line = 'Official TIDE · address signed by the Tide Wallet team'; sub = 'The wallet checked the team’s signature of this address. Any other token called TIDE is not ours.'; cls = 'is-ok'; }
        else if (t.verified === true) { line = 'Verified · on Tide Wallet’s checked token list'; sub = isNx(chain) ? 'Address pinned from the issuer’s official list.' : 'Contract address checked by the wallet’s tools.'; cls = 'is-ok'; }
        else { line = REALMODE ? 'Sample token added by the demo' : 'Sample token (demo)'; sub = 'Not on the checked token list.'; cls = 'is-plain'; }
        rc(trustBox, h('h3', { class: 'tw-k tw-tk-h', text: 'Security and trust' }), h('div', { class: 'tw-tk-card tw-tk-trust ' + cls, 'data-tw': 'tk-trust' }, [h('i', { 'aria-hidden': 'true' }, icon(t.native ? 'layers' : t.verified === true ? 'check' : 'info')), h('span', { class: 'tw-li-main' }, [h('b', { text: line }), h('small', { text: sub })])]));
      }
      // token details
      var detBox = h('div');
      function trow(k, val, tw) { return h('div', { class: 'tw-txd-row', 'data-tw': tw || null }, [h('span', { class: 'tw-txd-k', text: k }), h('span', { class: 'tw-txd-v' }, val)]); }
      function drawDet() {
        var t = tok(), rows = [trow('Network', h('span', { class: 'tw-txd-net' }, [chainCoin(chain, 'xs'), h('span', { text: chainName(chain) })]), 'tk-network')];
        if (!t.native && t.address) {
          var ex = tokenUrl(chain, t);
          rows.push(trow(c.family === 'stellar' ? 'Issuer' : c.family === 'solana' ? 'Mint address' : 'Contract', h('span', { class: 'tw-txd-addr' }, [h('span', { class: 'tw-mono', title: t.address, text: short(t.address) }), copyBtn(t.address, 'Contract address'),
            ex ? h('a', { class: 'tw-ibtn', href: ex, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'View ' + sym + ' on the block explorer', title: 'View on explorer', 'data-tw': 'tk-explorer' }, icon('ext')) : null]), 'tk-contract'));
        } else if (t.native) rows.push(trow('Type', h('span', { text: 'Native coin' }), 'tk-type'));
        if (isFinite(t.decimals) && t.decimals != null) rows.push(trow('Decimals', h('span', { class: 'tw-mono', text: String(t.decimals) }), 'tk-decimals'));
        rc(detBox, h('h3', { class: 'tw-k tw-tk-h', text: 'Token details' }), h('div', { class: 'tw-txd-list', 'data-tw': 'tk-details' }, rows));
      }
      // market details: computed from the fetched history only (no market cap, no volume: the price service does not give them)
      function drawMkt() {
        var pi = priceInfo(chain, sym), rows = [], R = chartR;
        if (R) {
          var ch = (R.last / R.first - 1) * 100;
          rows.push(trow('High (' + R.range + ')', h('span', { class: 'tw-mono', text: R.fp(R.hi) }), 'tk-mkt-hi'));
          rows.push(trow('Low (' + R.range + ')', h('span', { class: 'tw-mono', text: R.fp(R.lo) }), 'tk-mkt-lo'));
          rows.push(trow('Change (' + R.range + ')', h('span', { class: 'tw-chg is-' + (ch > 0.004 ? 'up' : ch < -0.004 ? 'down' : 'flat'), 'data-tw': 'tk-mkt-chg', text: pctTxt(ch) }), 'tk-mkt-change'));
        }
        if (pi && pi.ch24 != null && !R) rows.push(trow('Change (24h)', h('span', { class: 'tw-mono', text: pctTxt(pi.ch24) }), 'tk-mkt-24h'));
        var src = R ? (R.src === 'DefiLlama' ? 'DefiLlama' + (R.at ? ' · ' + agoTxt(R.at) : '') + (R.stale ? ' · stale' : '') : 'sample data (demo)') : pi ? priceSrc(pi).replace(/^price: /, '') : 'no price';
        rows.push(trow('Source', h('span', { class: 'tw-txd-note', text: src }), 'tk-mkt-src'));
        rc(mkt, h('h3', { class: 'tw-k tw-tk-h', text: 'Market details' }), h('div', { class: 'tw-txd-list', 'data-tw': 'tk-market' }, rows));
      }
      drawHead(); drawPrice(); drawTabs(); drawBal(); drawTrust(); drawDet(); drawMkt();
      add(v, [hd, h('div', { class: 'tw-tk-top' }, [priceEl, chgRow]), canChart ? chartBox : null, canChart && !test ? tabs : null, acts, actNote, balBox, trustBox, detBox, mkt]);
      loadChart();
      every(loadPrices, 60000);
      S.onData = function (k) { if (k === 'tokens') { drawHead(); drawTrust(); drawDet(); drawBal(); } if (k === 'prices') { drawPrice(); drawBal(); drawMkt(); } if (k === 'bal') drawBal(); };
      return v;
    }

    function switchEl(label, on, fn, extra) {
      var b = h('button', { type: 'button', role: 'switch', class: 'tw-switch', 'aria-checked': on ? 'true' : 'false', 'data-tw': extra || null }, [h('i', { 'aria-hidden': 'true' }), h('span', { text: label }), h('b', { 'aria-hidden': 'true', text: on ? 'ON' : 'OFF' })]);
      b.addEventListener('click', function () { var n = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', n ? 'true' : 'false'); b.lastChild.textContent = n ? 'ON' : 'OFF'; fn(n, b); });
      return b;
    }

    function statusOf(a) { return a.killed ? 'killed' : a.paused ? 'paused' : 'active'; }
    // networks available to agents: live ones with official USDC (agentOk from the engine; the landing mock has no such field, so all live)
    function agentNets() { return chains.filter(function (c) { return c.enabled !== false && c.agentOk !== false; }); }
    // the agent is bound to an account: with several accounts we say which one it pays from
    function accTag(a) { var ws = S.wallets || []; if (ws.length < 2 || !a.walletId) return ''; var w = ws.filter(function (x) { return x.id === a.walletId; })[0]; return w ? ' · pays from ' + w.name : ''; }
    // ---- Agents tab: summary (how many on, how much spent, what waits), clear cards, "how it works" in steps ----
    var HOW_KEY = 'tw.howAgents';
    function howGet() { try { return localStorage.getItem(HOW_KEY); } catch (e) { return null; } }
    function howSet(v) { try { localStorage.setItem(HOW_KEY, v); } catch (e) { /* storage off */ } }
    var HOW = [['globe', 'Connect a site', 'The agent is a web page you trust.'], ['sliders', 'Set limits', 'Daily budget and where it may pay.'], ['check', 'It pays within limits', 'Small payments go through on their own.'],
      ['bell', 'Big ones ask you', 'Above your threshold it waits here.'], ['send', 'You approve, it is sent', 'No answer in time = not sent.']];
    function howAgents(forceOpen) {
      var open = forceOpen || howGet() !== 'closed', id = uid('how');
      var ol = h('ol', { class: 'tw-how-steps', id: id, hidden: !open }, HOW.map(function (s, i) { return h('li', { class: 'tw-how-step' }, [h('i', { class: 'tw-how-ic', 'aria-hidden': 'true' }, [icon(s[0]), h('span', { class: 'tw-how-n', text: String(i + 1) })]), h('span', { class: 'tw-li-main' }, [h('b', { text: s[1] }), h('small', { text: s[2] })])]); }));
      var kids = [];
      if (forceOpen) kids.push(h('div', { class: 'tw-how-h' }, [icon('info'), h('b', { text: 'How agents work' })]));
      else {
        var tb = h('button', { type: 'button', class: 'tw-how-h is-btn', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': id, 'data-tw': 'how-toggle' }, [icon('info'), h('b', { text: 'How agents work' }), h('span', { class: 'tw-how-chev', 'aria-hidden': 'true' }, icon('chev'))]);
        tb.addEventListener('click', function () { var o = ol.hidden; ol.hidden = !o; tb.setAttribute('aria-expanded', o ? 'true' : 'false'); howSet(o ? 'open' : 'closed'); });
        kids.push(tb);
      }
      kids.push(ol);
      return h('section', { class: 'tw-how', 'data-tw': 'how-agents', 'aria-label': 'How agents work' }, kids);
    }
    function nextAsk() {
      var ps = S.approvals.filter(function (x) { return x.status === 'pending'; }).sort(function (a, b) { return a.expiresAt - b.expiresAt; });
      if (ps.length) { var x = ps[0], ac = x.action || {}; return { who: x.agent, what: ac.type === 'swap' ? 'swap ' + amt(ac.amount) + ' ' + ac.from + ' → ' + ac.to : amt(ac.amount) + ' ' + (ac.asset || 'USDC') + (ac.usd != null && (ac.asset || 'USDC') !== 'USDC' ? ' · ' + usd(ac.usd) : ''), until: x.expiresAt }; }
      var tp = TRADING ? (S.plans || []).filter(pendF).concat((S.orders || []).filter(pendF)) : [];
      if (tp.length) { var t = tp[0], ag = agentById(t.agentId); return { who: ag ? ag.name : 'Agent', what: t.what || (t.pair ? 'order ' + t.pair : 'a plan'), until: t.expiresAt || t.approveBy || null }; }
      return null;
    }
    function siteOf(a) { var o = (a.origins || [])[0]; return o ? String(o).replace(/^https?:\/\//, '') : a.model ? a.model : a.chains.map(chainName).join(', '); }
    function panelAgents() {
      var box = h('div', { class: 'tw-agtab' }), sig = '';
      function draw() {
        var pend = S.approvals.filter(function (x) { return x.status === 'pending'; }).length + tradePend();
        var ags = S.agents || [], alive = ags.filter(function (a) { return !a.killed; }), live = alive.filter(function (a) { return !a.paused; }).length;
        var spent = alive.reduce(function (s, a) { return s + (a.spentToday || 0); }, 0), line = alive.reduce(function (s, a) { return s + (a.dailyLine || 0); }, 0);
        var nx = nextAsk(), trN = TRADING ? (S.plans || []).concat(S.orders || []).filter(function (x) { return x.status === 'active' || x.status === 'paused'; }).length : 0;
        // redraw only when what is visible changes: progress bars do not jump on every event
        var sg = JSON.stringify([!!S.agents, S.agErr, pend, nx && [nx.who, nx.what, nx.until], trN, tradePend(), S.state.agentsRunning, ags.map(function (a) { return [a.id, a.name, a.paused, a.killed, a.pausedBy, a.spentToday, a.dailyLine, a.approveAbove, (a.origins || []).join(), a.chains.join(), accTag(a)]; })]);
        if (sg === sig && box.firstChild) return; sig = sg;
        var parts = [];
        if (S.agErr && !S.agents) parts.push(errBox(S.agErr, function () { S.agErr = null; sig = ''; draw(); loadAgents(); }));
        else if (!S.agents) parts.push(skel(3));
        else if (!ags.length) {
          parts.push(REALMODE ? emptyBox('empty-agents', 'agent', 'No agents yet', 'An agent is a site that can pay for you, only inside limits you set.',
            [['Connect a site', function () { if (typeof HOST.connectSite === 'function') connectSiteSheet(); else go('sites'); }, true, 'empty-connect']], { label: 'Developer docs: connect an agent', href: 'https://tidewallet.cc/#docs/agents', tw: 'empty-docs' })
            : emptyBox('empty-agents', 'agent', 'No agents yet', 'Create one and give it a daily budget.', [['New agent', function () { go('newagent'); }, true, 'empty-new']]));
          parts.push(howAgents(true));
          if (pend) parts.push(reviewEntry(pend, nx));
        } else {
          // summary: on / spent today / waiting for you
          var sum = h('section', { class: 'tw-agsum', 'data-tw': 'agents-summary', 'aria-label': 'Summary' }, [
            h('div', { class: 'tw-agsum-stats' }, [
              stat(String(live), live === 1 ? 'agent on' : 'agents on', 'sum-on'),
              stat(usd(spent), 'today · of ' + usd(line), 'sum-spent'),
              stat(String(pend), 'waiting for you', 'sum-wait', pend ? 'is-hot' : '')]),
            h('div', { class: 'tw-agsum-bar', 'aria-hidden': 'true' }, h('i', { style: 'transform:scaleX(' + (line > 0 ? Math.min(1, spent / line) : 0).toFixed(3) + ')' }))]);
          parts.push(sum);
          if (pend) parts.push(reviewEntry(pend, nx));
          var ul = h('ul', { class: 'tw-list tw-aglist', 'aria-label': 'Agents' });
          ags.slice().sort(function (a, b) { return (a.killed ? 1 : 0) - (b.killed ? 1 : 0); }).forEach(function (a) { ul.appendChild(agentRow(a)); });
          parts.push(ul);
          var tools = [];
          if (TRADING) tools.push(h('button', { type: 'button', class: 'tw-agtool', 'data-tw': 'open-plans', onclick: function () { go('plans'); } }, [icon('layers'), h('span', { text: 'Plans & orders' }), trN || tradePend() ? h('span', { class: 'tw-pill', text: (trN ? trN + ' running' : '') + (trN && tradePend() ? ' · ' : '') + (tradePend() ? tradePend() + ' waiting' : '') }) : null, icon('right')]));
          parts.push(h('div', { class: 'tw-agtools' }, tools.concat([h('button', { type: 'button', class: 'tw-agtool', 'data-tw': 'new-agent', onclick: function () { go('newagent'); } }, [icon('plus'), h('span', { text: 'New agent' })]),
            canPanic && alive.length ? h('button', { type: 'button', class: 'tw-agtool is-stop', 'data-tw': 'stop-all', disabled: !live && !pend, title: 'Pause every agent and cancel waiting requests', onclick: stopAllSheet }, [icon('close'), h('span', { text: 'Stop all' })]) : null])));
          parts.push(howAgents(false));
        }
        if (!REALMODE) parts.push(h('div', { class: 'tw-setrow tw-traffic' }, [h('div', {}, [h('b', { text: 'Demo traffic' }), h('small', { text: 'A payment every 3 s.' })]),
          switchEl('Traffic', S.state.agentsRunning, function (on) { if (on) api.startAgents(3000); else api.stopAgents(); toast(on ? 'Demo traffic on' : 'Demo traffic off'); }, 'traffic')]));
        if (S.agents && !ags.length) parts.push(h('button', { type: 'button', class: 'tw-btn is-wide is-small', 'data-tw': 'new-agent', onclick: function () { go('newagent'); } }, [icon('plus'), h('span', { text: 'New agent' })]));
        box.replaceChildren.apply(box, parts);
      }
      function stat(v, l, tw, cls) { return h('div', { class: 'tw-agsum-st' + (cls ? ' ' + cls : ''), 'data-tw': tw }, [h('b', { class: 'tw-mono', text: v }), h('small', { text: l })]); }
      function reviewEntry(pend, nx) {
        return h('button', { type: 'button', class: 'tw-inbox-entry', 'data-tw': 'inbox-entry', onclick: function () { go('inbox'); } }, [
          h('i', { class: 'tw-ie-ic', 'aria-hidden': 'true' }, [icon('bell'), h('span', { class: 'tw-ie-n', text: String(pend) })]),
          h('span', { class: 'tw-li-main' }, [h('b', { text: nx ? nx.who + ' asks ' + nx.what : pend + ' waiting' }), h('small', { 'data-until': nx && nx.until ? String(nx.until) : null, text: (pend > 1 ? pend + ' requests · ' : '') + (nx && nx.until ? leftTxt(nx.until - Date.now()) + ' left' : 'waiting for you') })]),
          h('span', { class: 'tw-ie-go', text: 'Review' })]);
      }
      draw();
      return { el: box, upd: function (k) { if (k === 'agents' || k === 'approvals' || k === 'state' || k === 'trading') draw(); },
        tick: function () { Array.prototype.forEach.call(box.querySelectorAll('[data-until]'), function (e) { var n = e.textContent.match(/^\d+ requests · /); e.textContent = (n ? n[0] : '') + leftTxt(+e.getAttribute('data-until') - Date.now()) + ' left'; }); } };
    }
    // agent card in the list: name, site, status; one bar "spent today of the daily budget"; the "asks above" threshold
    function agentRow(a) {
      var st = statusOf(a), word = a.killed ? 'stopped' : a.paused ? (a.pausedBy === 'drawdown' ? 'paused · price drop' : a.pausedBy === 'expired' ? 'paused · time up' : 'paused') : 'on';
      var frac = a.dailyLine > 0 ? Math.min(1, (a.spentToday || 0) / a.dailyLine) : 0, apF = a.dailyLine > 0 && a.approveAbove != null && a.approveAbove < a.dailyLine ? a.approveAbove / a.dailyLine : null;
      var open = function () { go('agent', { id: a.id, backTo: S.view === 'agents' ? ['agents'] : null }); };
      var li = h('li', { class: 'tw-agent tw-agcard is-' + st + (a.killed ? ' is-killed' : ''), 'data-tw': 'agent', 'data-id': a.id });
      var bar = h('div', { class: 'tw-meter' + (frac >= 0.8 ? ' is-hot' : ''), role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(a.dailyLine), 'aria-valuenow': String(Math.min(a.spentToday || 0, a.dailyLine)), 'aria-valuetext': a.name + ': ' + usd(a.spentToday) + ' spent of ' + usd(a.dailyLine) + ' today' },
        [h('i', { class: 'tw-meter-fill', style: 'transform:scaleX(' + frac.toFixed(3) + ')' }), apF != null ? h('span', { class: 'tw-meter-ap', style: 'left:' + (apF * 100).toFixed(1) + '%', title: 'Asks you above ' + usd(a.approveAbove) }) : null]);
      add(li, [
        h('div', { class: 'tw-agent-top' }, [
          h('span', { class: 'tw-agdot', 'aria-hidden': 'true' }),
          h('button', { type: 'button', class: 'tw-agent-name', 'data-tw': 'agent-open', onclick: open }, [h('b', { 'data-tw': 'agent-name', text: a.name }), h('small', { text: siteOf(a) + accTag(a) })]),
          h('span', { class: 'tw-st is-' + st, 'data-state': st, text: word })]),
        bar,
        h('div', { class: 'tw-meter-cap' }, [h('span', {}, [h('b', { text: usd(a.spentToday) }), ' of ' + usd(a.dailyLine) + ' today']), a.approveAbove != null ? h('span', { class: 'tw-meter-ask', text: 'asks you above ' + usd(a.approveAbove) }) : null])
      ]);
      if (!a.killed) {
        var ob = btn('Open', open, 'is-small'); ob.setAttribute('data-tw', 'agent-open-btn');
        var kb = btn('Kill', function () { confirmKill(a); }, 'is-small is-ghost'); kb.setAttribute('title', 'Stop for good'); kb.setAttribute('data-tw', 'agent-kill');
        li.appendChild(h('div', { class: 'tw-agent-acts' }, [
          btn(a.paused ? 'Resume' : 'Pause', function () { var was = a.paused; Promise.resolve(was ? api.resumeAgent(a.id) : api.pauseAgent(a.id)).then(function (r) { if (r && r.ok) say(a.name + (was ? ' resumed' : ' paused')); }); }, 'is-small' + (a.paused ? ' is-main' : '')),
          ob, kb]));
      } else li.appendChild(h('div', { class: 'tw-agent-acts' }, [h('p', { class: 'tw-k', style: 'margin:8px 0 0;flex:1', text: 'Stopped for good · cannot pay' }), typeof api.removeAgent === 'function' ? removeBtn(a) : null]));
      return li;
    }
    function removeBtn(a) {
      var b = btn('Remove', function () { confirmRemove(a); }, 'is-small'); b.setAttribute('data-tw', 'agent-remove'); b.setAttribute('aria-label', 'Remove ' + a.name + ' from the list'); return b;
    }
    function confirmRemove(a) {
      confirmSheet({ title: 'Remove this agent?', ok: 'Remove', tw: 'remove-sheet', text: [h('p', { style: 'margin:0 0 12px' }, [h('b', { text: a.name }), ' leaves the list. Its receipts and journal stay in the history. This cannot be undone.'])],
        onOk: function () { return api.removeAgent(a.id); }, done: function () { toast(a.name + ' removed'); if (S.view === 'agent') back(); loadAgents(); } });
    }
    function confirmDisconnect(a, origin) {
      confirmSheet({ title: 'Disconnect this site?', ok: 'Disconnect', tw: 'disconnect-sheet',
        text: [h('p', { style: 'margin:0 0 6px' }, [h('b', { class: 'tw-mono', style: 'font-size:13px;overflow-wrap:anywhere', text: origin }), ' stops proposing payments' + (a ? ' as ' + a.name : '') + '.']),
          h('p', { class: 'tw-muted', style: 'margin:0 0 12px;font-size:13px', text: REALMODE ? 'Tide Wallet also stops running on this site and gives back the Chrome access. To use it again: Connect this site.' : 'To use it again, the site asks to connect.' })],
        onOk: function () { return a ? api.disconnectSite(a.id, origin) : api.removeSite(origin); }, done: function () { toast(origin + ' disconnected'); loadAgents(); loadSites(); } });
    }
    function confirmKill(a) {
      openSheet('Kill this agent?', function (ctx) {
        var msg = h('div', { role: 'alert' });
        return [h('p', { style: 'margin:0 0 6px' }, [h('b', { text: a.name }), ' stops now and cannot resume. Pending requests are cancelled. Nothing is paid after this.']),
          h('p', { class: 'tw-muted', style: 'margin:0 0 12px;font-size:13px' }, ['Pause can be undone; Kill cannot.']),
          msg,
          holdConfirm('Hold to kill', 'Stopping…', 'Kill now', function () {
            return Promise.resolve(api.killAgent(a.id)).then(function (r) {
              if (r && r.ok) { ctx.close(); toast(a.name + ' was killed'); loadApprovals(); } else { msg.replaceChildren(h('div', { class: 'tw-err', text: plainErr(r) })); }
            });
          })];
      });
    }

    // history: filters by network, type and agent; the choice is stored in this browser (localStorage, ids only)
    var HF_KEY = 'tw.histf';
    function histF() { var d = { net: 'all', type: 'all', agent: 'all' }; try { var o = JSON.parse(localStorage.getItem(HF_KEY) || '{}'); ['net', 'type', 'agent'].forEach(function (k) { if (o && typeof o[k] === 'string' && o[k].length < 80) d[k] = o[k]; }); } catch (e) { /* storage off */ } return d; }
    function histSet(f) { try { localStorage.setItem(HF_KEY, JSON.stringify(f)); } catch (e) { /* storage off */ } }
    function actType(x) { return x.kind === 'send' ? 'send' : x.kind === 'receive' ? 'receive' : x.kind === 'agent' || x.agentId ? 'agent' : x.kind === 'swap' ? 'swap' : 'other'; }
    function panelActivity() {
      var box = h('div'), F = histF();
      var kindIcon = { swap: 'swap', bridge: 'bridge', send: 'send', agent: 'agent', receive: 'recv' };
      function chipG(label, tw, items, key) {
        return h('div', { class: 'tw-chips tw-hfil', role: 'radiogroup', 'aria-label': label, 'data-tw': tw }, items.map(function (it) {
          return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': tw + '-opt', 'data-v': it[0], 'aria-checked': F[key] === it[0] ? 'true' : 'false', onclick: function () { F[key] = it[0]; histSet(F); draw(); } }, [it[2] || null, h('span', { text: it[1] })]);
        }));
      }
      function filters() {
        var live = chains.filter(function (c) { return c.enabled !== false; });
        if (F.net !== 'all' && !live.some(function (c) { return c.id === F.net; })) F.net = 'all';
        var types = [['all', 'All'], ['send', 'Sends'], ['swap', 'Swaps'], ['agent', 'Agents']];
        if ((S.acts || []).some(function (x) { return actType(x) === 'receive'; })) types.push(['receive', 'Receives']);
        if (!types.some(function (t) { return t[0] === F.type; })) F.type = 'all';
        var ags = (S.agents || []).slice();
        var sel = h('select', { class: 'tw-in tw-hsel', 'aria-label': 'Agent', 'data-tw': 'hist-agent' }, [h('option', { value: 'all', text: 'All agents' })].concat(ags.map(function (a) { return h('option', { value: a.id, text: a.name + (a.killed ? ' (stopped)' : '') }); })));
        if (F.agent !== 'all' && !ags.some(function (a) { return a.id === F.agent; }) && S.agents) F.agent = 'all';
        sel.value = F.agent; sel.addEventListener('change', function () { F.agent = sel.value; if (F.agent !== 'all' && F.type !== 'all' && F.type !== 'agent') F.type = 'all'; histSet(F); draw(); });
        return h('div', { class: 'tw-hbar', 'data-tw': 'hist-filters' }, [chipG('Network', 'hist-net', [['all', 'All']].concat(live.map(function (c) { return [c.id, c.name, chainCoin(c.id, 'xs')]; })), 'net'), chipG('Type', 'hist-type', types, 'type'), ags.length ? sel : null]);
      }
      function pass(x) { return (F.net === 'all' || x.chain === F.net) && (F.type === 'all' || actType(x) === F.type) && (F.agent === 'all' || x.agentId === F.agent); }
      // non-EVM: address history straight from the network (public node, read-only) below the wallet's local history; 60 s cache
      var CH = {};
      function canChainHist() { return REALMODE && typeof api.getChainHistory === 'function' && nxLive().length > 0; }
      function chainHist() {
        if (!canChainHist() || !isNx(F.net)) return null;
        var net = F.net, k = net + '|' + S.state.activeWalletId, el = h('div', { class: 'tw-chist', 'data-tw': 'chain-history', 'data-chain': net });
        var cap = function (t) { return h('div', { class: 'tw-k tw-group', text: 'On-chain · ' + chainName(net) + (t ? ' · ' + t : '') }); };
        function paint(r) {
          if (!r || r.ok === false) { el.replaceChildren(cap(), errBox((r && r.message) || 'History did not load.', function () { delete CH[k]; draw(); })); return; }
          var ex = typeof r.explorer === 'string' && /^https:\/\//.test(r.explorer) ? r.explorer : null, items = Array.isArray(r.items) ? r.items.slice(0, 30) : [];
          var ul = h('ul', { class: 'tw-list' }, items.length ? items.map(function (x) {
            var t = x.amount != null && x.asset ? (x.dir === 'in' ? 'Received ' : x.dir === 'out' ? 'Sent ' : '') + amt(x.amount) + ' ' + x.asset : chainName(net) + ' transaction';
            return h('li', { class: 'tw-chist-row', 'data-tw': 'chain-tx', 'data-dir': x.dir || '' }, [
              h('span', { class: 'tw-shape is-' + (x.status === 'failed' ? 'failed' : x.status === 'pending' ? 'pending' : 'done'), 'aria-hidden': 'true' }, icon(x.dir === 'in' ? 'recv' : x.dir === 'out' ? 'send' : 'swap')),
              h('span', { class: 'tw-li-main' }, [h('b', { text: t }), h('small', { text: x.status + ' · ' + dayLabel(x.ts) + ' ' + hms(x.ts) + ' · ' + short(x.hash) })]),
              ex ? h('a', { class: 'tw-ibtn', href: ex + encodeURIComponent(x.hash), target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open ' + short(x.hash) + ' in the explorer', title: 'Open in the explorer' }, icon('ext')) : copyBtn(x.hash, 'Hash')]);
          }) : [h('li', { class: 'tw-empty', text: 'No transactions on ' + chainName(net) + ' for this address yet.' })]);
          el.replaceChildren(cap('read from a public node'), ul);
        }
        var c = CH[k];
        if (c && Date.now() - c.at < 60000) paint(c.r);
        else { el.replaceChildren(cap(), skel(2)); Promise.resolve(api.getChainHistory(net)).then(function (r) { CH[k] = { at: Date.now(), r: r }; if (!dead && el.isConnected) paint(r); }, function () { if (!dead && el.isConnected) paint(null); }); }
        return el;
      }
      function chainHistEntry() {
        if (!canChainHist()) return null;
        return h('div', { class: 'tw-chist-entry', 'data-tw': 'chain-history-entry' }, [h('span', { class: 'tw-k', text: 'On-chain history' }), h('div', { class: 'tw-chips' }, nxLive().map(function (e) {
          return h('button', { type: 'button', class: 'tw-chip', 'data-tw': 'chain-history-open', 'data-chain': e.id, onclick: function () { F.net = e.id; histSet(F); draw(); } }, [ecoIcon(e.id), h('span', { text: e.name })]);
        }))]);
      }
      function draw() {
        if (S.actErr && !S.acts) { box.replaceChildren(errBox(S.actErr, function () { S.actErr = null; draw(); loadActs(); })); return; }
        if (!S.acts) { box.replaceChildren(skel(4)); return; }
        if (!S.acts.length && !(canChainHist() && isNx(F.net))) {
          // Receive is the main next step; "Get test ETH" only while the account holds nothing on a mainnet (a funded mainnet wallet does not need a faucet)
          rc(box, REALMODE ? emptyBox('empty-history', 'clock', 'No history yet', 'Sends, swaps, agent payments and incoming coins of this account show up here.', [['Receive', function () { go('receive'); }, true, 'empty-receive'], canFaucet() && !hasMainFunds() ? ['Get test ETH', function () { faucetSheet(null); }, false, 'get-test-eth'] : null])
            : empty('Nothing here yet. Try a swap.', 'Swap', function () { go('swap'); }), chainHistEntry());
          return;
        }
        var list = S.acts.filter(pass), bar = filters(), ch = chainHist();
        if (!list.length) { rc(box, bar, ch ? h('p', { class: 'tw-k', style: 'margin:10px 0 0', 'data-tw': 'no-local', text: 'Nothing sent from this wallet on ' + chainName(F.net) + ' yet.' }) : emptyBox('empty-filtered', 'search', 'Nothing matches these filters', null, [['Clear filters', function () { F = { net: 'all', type: 'all', agent: 'all' }; histSet(F); draw(); }, false, 'hist-clear']]), ch); return; }
        var out = h('div', { 'data-tw': 'hist-list' }), last = null, ul = null;
        list.forEach(function (x) {
          var d = dayLabel(x.ts); if (d !== last) { last = d; out.appendChild(h('div', { class: 'tw-k tw-group', text: d })); ul = h('ul', { class: 'tw-list' }); out.appendChild(ul); }
          // a row opens the transaction detail screen (status, date, account, network, recipient, hash, fee, explorer, "again")
          var row = h('button', { type: 'button', class: 'tw-act-row' + (S.fresh[x.id] ? ' is-new' : ''), 'aria-label': x.title + ', ' + stTxt(x.status) + ', ' + hms(x.ts) + '. Open details', 'data-tw': 'act-row', 'data-id': x.id, 'data-type': actType(x), 'data-chain': x.chain || '', onclick: function () { go('tx', { id: x.id, backTo: ['activity'] }); } }, [
            h('span', { class: 'tw-shape is-' + x.status, 'aria-hidden': 'true' }, icon(x.swap ? 'swap' : (kindIcon[x.kind] || 'agent'))),
            x.chain && (x.asset || x.from) ? tcoin(x.asset || x.from, x.chain, true) : null,
            h('span', { class: 'tw-li-main' }, [h('b', { text: x.title }), h('small', {}, [h('span', { class: 'tw-stxt' + (x.status === 'refused' ? ' is-refused' : ''), text: x.status }), ' · ' + hms(x.ts)])]),
            h('span', { class: 'tw-li-end' }, [h('span', { class: 'tw-mono', text: x.usd ? usd(x.usd) : '' })]), (function () { var s = icon('right'); s.setAttribute('class', 'tw-chev'); return s; })()
          ]);
          ul.appendChild(h('li', { class: 'tw-act-li' }, row));
        });
        rc(box, bar, out, chainHist());
      }
      draw();
      return { el: box, upd: function (k) { if (k === 'acts' || k === 'agents') draw(); } };
    }

    // ================= transactions: status bar above the bottom navigation + detail screen =================
    function hasMainFunds() { return !!(S.bal && S.bal.assets && S.bal.assets.some(function (a) { return a.balance > 0 && !chainIsTest(a.chain); })); }
    var ST_TXT = { pending: 'Pending', done: 'Confirmed', failed: 'Failed', unknown: 'Status unknown', refused: 'Refused', expired: 'Expired', cancelled: 'Cancelled' };
    function stTxt(st) { return ST_TXT[st] || String(st || ''); }
    function txKind(x) { return x.kind === 'receive' ? 'receive' : x.kind === 'bridge' ? 'bridge' : (x.kind === 'swap' || x.swap) && x.from && x.to ? 'swap' : x.kind === 'send' ? 'send' : x.agentId && x.hash ? 'agent' : 'other'; }
    function explorerOf(chain, hash) {
      var c = chainObj(chain); if (!c || !hash) return null;
      var u = c.nonEvm ? (c.txUrl ? c.txUrl + encodeURIComponent(hash) : null) : (c.explorer ? String(c.explorer).replace(/\/+$/, '') + '/tx/' + hash : null);
      return u && /^https:\/\//.test(u) ? u : null;
    }
    // ---- status bar: follows the wallet's own transactions through the Activity records (pending/unknown -> done/failed) ----
    // several in flight: the latest one with a count; tap opens the detail screen; hides itself a few seconds after the outcome
    var TXB = { list: [], hideT: 0 }, TXB_LIVE_MS = 600000;
    var txbIc = h('span', { class: 'tw-txb-ic', 'aria-hidden': 'true' }), txbT = h('b', { 'data-tw': 'txbar-text' }), txbS = h('small', { 'data-tw': 'txbar-sub' });
    var txbN = h('span', { class: 'tw-txb-n', 'data-tw': 'txbar-count', hidden: true });
    var txBar = h('button', { type: 'button', class: 'tw-txbar', 'data-tw': 'txbar', hidden: true, onclick: function () {
      var x = txbCur(); if (!x) return; go('tx', { id: x.id, backTo: [{ home: 1, activity: 1, agents: 1, chat: 1 }[S.view] ? S.view : 'activity'] });
    } }, [txbIc, h('span', { class: 'tw-txb-txt' }, [txbT, txbS]), txbN]);
    var txbLive = h('span', { class: 'tw-sr', 'aria-live': 'polite', 'data-tw': 'txbar-live' });
    W.insertBefore(txBar, toastEl); W.appendChild(txbLive);                // over the bottom of the scroll area, just above the navigation row
    function isLive(x) { return x.status === 'pending' || x.status === 'unknown'; }
    function txbCopy(a) { var o = {}; for (var k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k]; return o; }
    function txbTrack(a) {
      if (!a || !a.id || !a.chain || !a.hash) return;
      var k = txKind(a); if (k === 'other' || k === 'receive') return;
      var i = -1; TXB.list.forEach(function (x, j) { if (x.id === a.id) i = j; });
      if (i < 0) { if (!isLive(a) || Date.now() - (Number(a.ts) || 0) > TXB_LIVE_MS) return; TXB.list.push(txbCopy(a)); }
      else { var was = TXB.list[i].status; TXB.list[i] = txbCopy(a); if (was === a.status) { txbDraw(false); return; } TXB.list[i].settledAt = isLive(a) ? 0 : Date.now(); }
      if (TXB.list.length > 12) TXB.list.splice(0, TXB.list.length - 12);
      txbDraw(true);
    }
    function txbSync(list) { (list || []).forEach(function (a) { var t = TXB.list.some(function (x) { return x.id === a.id; }); if (t || (isLive(a) && Date.now() - (Number(a.ts) || 0) < TXB_LIVE_MS)) txbTrack(a); }); }
    function txbLiveList() { return TXB.list.filter(isLive); }
    function txbCur() {
      var live = txbLiveList(), pick = function (l) { return l.slice().sort(function (a, b) { return (b.settledAt || b.ts || 0) - (a.settledAt || a.ts || 0); })[0] || null; };
      return live.length ? pick(live) : pick(TXB.list);
    }
    function txbText(x) {
      var k = txKind(x), st = x.status, n = x.amount != null ? amt(x.amount) + ' ' : '', sym = x.asset || x.from || '';
      if (st === 'unknown') return (k === 'swap' ? 'Swap' : k === 'agent' ? 'Agent payment' : 'Send') + ': status unknown';
      if (k === 'send') return st === 'pending' ? 'Sending ' + n + sym + '…' : st === 'done' ? 'Sent ' + n + sym : 'Send failed';
      if (k === 'swap') return st === 'pending' ? 'Swapping ' + n + x.from + ' → ' + x.to + '…' : st === 'done' ? 'Swapped ' + x.from + ' → ' + x.to : 'Swap failed';
      if (k === 'bridge') return st === 'pending' ? 'Bridging ' + n + sym + '…' : st === 'done' ? 'Bridged ' + n + sym : 'Bridge failed';
      return st === 'pending' ? 'Agent paying ' + n + (sym || 'USDC') + '…' : st === 'done' ? 'Agent payment confirmed' : 'Agent payment failed';
    }
    function txbDraw(changed) {
      clearTimeout(TXB.hideT); TXB.hideT = 0;
      var x = txbCur();
      var live = txbLiveList(), onIt = x && S.view === 'tx' && S.params && S.params.id === x.id && live.length < 2;   // its own detail screen is open: no bar over it
      if (!x || onIt) { txBar.hidden = true; W.classList.remove('has-txbar'); if (!x) return; }
      else { txBar.hidden = false; W.classList.add('has-txbar'); }
      var st = x.status;
      txBar.setAttribute('data-status', st); txBar.setAttribute('data-id', x.id);
      txbIc.replaceChildren(st === 'pending' ? h('i', { class: 'tw-txb-spin' }) : icon(st === 'done' ? 'check' : st === 'failed' ? 'close' : 'info'));
      var t = txbText(x); txbT.textContent = t;
      txbS.textContent = chainName(x.chain) + ' · ' + stTxt(st) + (live.length > 1 ? '' : ' · details');
      txbN.hidden = live.length < 2; txbN.textContent = live.length > 1 ? live.length + ' pending' : '';
      txBar.setAttribute('aria-label', t + ', ' + chainName(x.chain) + ', ' + stTxt(st) + (live.length > 1 ? ', ' + live.length + ' pending' : '') + '. Open details');
      if (changed) { txbLive.textContent = ''; setTimeout(function () { txbLive.textContent = t + '. ' + stTxt(st) + '.'; }, 30); }
      if (!isLive(x) || live.length < TXB.list.length) {                // settled ones leave after a few seconds; the bar hides when nothing is in flight
        TXB.hideT = setTimeout(function () {
          var cut = Date.now() - 3500; TXB.list = TXB.list.filter(function (y) { return isLive(y) || (y.settledAt || 0) > cut; });
          if (dead) return; txbDraw(false);
        }, st === 'unknown' ? 8000 : 4000);
      }
    }
    function txbRemoveAll() { TXB.list = []; txbDraw(false); }
    // ---- transaction detail screen (from the status bar and from any Activity row) ----
    function txById(id) { return (S.acts || []).filter(function (x) { return x.id === id; })[0] || TXB.list.filter(function (x) { return x.id === id; })[0] || null; }
    function txTitleOf(x) {
      var k = txKind(x);
      if (k === 'send') return 'Sent ' + (x.asset || '');
      if (k === 'swap') return (x.agentId ? 'Agent swapped ' : 'Swapped ') + x.from + ' → ' + x.to;
      if (k === 'receive') return 'Received ' + (x.asset || '');
      if (k === 'bridge') return 'Bridge ' + (x.asset || '');
      if (k === 'agent') return 'Agent payment';
      return x.title || 'Activity';
    }
    function walletOf(id) { return (S.wallets || []).filter(function (w) { return w.id === id; })[0] || null; }
    function viewTx() {
      var p = S.params || {}, v = h('section', { class: 'tw-view tw-txd', 'aria-label': 'Transaction details', 'data-tw': 'tx-detail' });
      function row(k, val, tw) { return h('div', { class: 'tw-txd-row', 'data-tw': tw || null }, [h('span', { class: 'tw-txd-k', text: k }), h('span', { class: 'tw-txd-v' }, val)]); }
      function priceOn(chain, sym) { var pi = chain && sym ? priceInfo(chain, sym) : null; return pi ? pi.usd : 0; }
      function big(label, sign, n, sym, chain, usdV, tw, approx) {
        return h('div', { class: 'tw-txd-big', 'data-tw': tw }, [tcoin(sym, chain), h('div', { class: 'tw-txd-bigt' }, [h('span', { class: 'tw-k', text: label }),
          h('b', { class: 'tw-mono' + (sign === '+' ? ' is-in' : ''), text: (approx ? '≈ ' : '') + sign + amt(n) + ' ' + sym }), (usdV = usdV || (Number(n) || 0) * priceOn(chain, sym)) ? h('small', { class: 'tw-mono', text: '≈ ' + usd(usdV) + (REALMODE ? '' : ' (demo)') }) : null])]);
      }
      function draw() {
        var x = txById(p.id);
        if (!x) { rc(v, head('Transaction', p.backTo), S.acts ? emptyBox('tx-missing', 'clock', 'Not in this account’s history', 'Switch to the account that made it, or open Activity.', [['Open Activity', function () { go('activity'); }, true, 'tx-open-activity']]) : skel(3)); return; }
        var k = txKind(x), c = chainObj(x.chain), w = walletOf(x.walletId) || (x.agentId ? null : curWallet()), ag = x.agentId ? agentById(x.agentId) : null;
        var price = function (sym) { return priceOn(x.chain, sym); };
        var blocks = [];
        if (k === 'send') blocks.push(big('You sent', '-', x.amount, x.asset, x.chain, x.usd, 'txd-sent'));
        else if (k === 'swap') {
          blocks.push(big(x.agentId ? (ag ? ag.name : 'Agent') + ' sent' : 'You sent', '-', x.amount, x.from, x.chain, x.usd, 'txd-sent'));
          if (x.received != null) blocks.push(big(x.status === 'done' ? 'You received' : 'You receive', '+', x.received, x.to, x.chain, x.received * price(x.to), 'txd-received', true));
        } else if (k === 'receive') blocks.push(big('You received', '+', x.amount, x.asset, x.chain, x.usd, 'txd-received'));
        else if (k === 'agent' && x.amount != null) blocks.push(big((ag ? ag.name : 'Agent') + ' paid', '-', x.amount, x.asset || 'USDC', x.chain, x.usd, 'txd-sent'));
        else if (k === 'bridge' && x.amount != null) blocks.push(big('You sent', '-', x.amount, x.asset || x.from, x.chain, x.usd, 'txd-sent'));
        var st = h('span', { class: 'tw-txd-st is-' + (x.status || 'done'), 'data-tw': 'txd-status' }, [h('i', { 'aria-hidden': 'true' }), h('span', { text: stTxt(x.status) })]);
        var rows = [row('Status', st)];
        rows.push(row('Date', h('span', { text: new Date(x.ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) }), 'txd-date'));
        var accAddr = k === 'receive' ? (x.toAddr || (w && w.address)) : (x.fromAddr || (w && w.address));
        if (w || accAddr) rows.push(row('Account', h('span', {}, [h('span', { text: (w ? w.name : 'Account') + ' ' }), accAddr ? h('span', { class: 'tw-mono tw-muted', text: short(accAddr) }) : null]), 'txd-account'));
        if (ag) rows.push(row('Agent', h('span', { text: ag.name }), 'txd-agent'));
        if (x.chain) rows.push(row('Network', h('span', { class: 'tw-txd-net' }, [chainCoin(x.chain, 'xs'), h('span', { text: k === 'bridge' && x.toChain ? chainName(x.chain) + ' → ' + chainName(x.toChain) : chainName(x.chain) })]), 'txd-network'));
        var toA = x.toAddr || (k === 'send' && x.to && x.to.length > 20 ? x.to : null);
        if (toA && (k === 'send' || k === 'agent')) {
          var ct = contactOf(x.chain, toA), own = (S.wallets || []).filter(function (o) { return String(addrOn(o, x.chain)).toLowerCase() === String(toA).toLowerCase(); })[0];
          rows.push(row('To', h('span', { class: 'tw-txd-addr' }, [own || ct ? h('span', { text: (own ? own.name : ct.name) + ' ' }) : null, h('span', { class: 'tw-mono', title: toA, text: short(toA) }), copyBtn(toA, 'Address')]), 'txd-to'));
        }
        if (k === 'receive' && x.fromAddr) rows.push(row('From', h('span', { class: 'tw-txd-addr' }, [h('span', { class: 'tw-mono', title: x.fromAddr, text: short(x.fromAddr) }), copyBtn(x.fromAddr, 'Address')]), 'txd-from'));
        rows.push(row('Transaction ID', x.hash ? h('span', { class: 'tw-txd-addr' }, [h('span', { class: 'tw-mono', title: x.hash, text: short(x.hash) + (REALMODE ? '' : ' (demo)') }), copyBtn(x.hash, 'Transaction ID')])
          : h('span', { class: 'tw-muted', text: k === 'receive' ? 'Not known: seen as a balance change' : '—' }), 'txd-hash'));
        var feeN = x.feeNative != null ? Number(x.feeNative) : x.feeEst != null ? Number(x.feeEst) : null, feeSym = x.feeSymbol || (c && c.symbol) || '', feeUsd = feeN != null ? feeN * price(feeSym) : 0;
        if (k !== 'receive' && feeN != null && feeN > 0) rows.push(row('Network fee', h('span', { class: 'tw-mono', text: (x.feeNative != null ? '' : '≤ ') + feeAmt(feeN) + ' ' + feeSym + (feeUsd > 0 ? ' · ' + usdP(feeUsd) : '') + (x.feeNative != null ? '' : ' (estimate)') }), 'txd-fee'));
        var tot = (Number(x.usd) || (k === 'receive' || k === 'send' ? (Number(x.amount) || 0) * price(x.asset) : 0)) + (k === 'send' || k === 'agent' ? feeUsd : 0);
        if (tot > 0) rows.push(row('Total amount', h('span', { class: 'tw-mono', text: usd(tot) + (REALMODE ? '' : ' (demo)') }), 'txd-total'));
        if (x.detail && k !== 'receive') rows.push(row('Details', h('span', { class: 'tw-txd-note', text: x.detail }), 'txd-detail'));
        var ex = explorerOf(x.chain, x.hash);
        var exB = ex ? h('a', { class: 'tw-btn is-wide', 'data-tw': 'tx-explorer', href: ex, target: '_blank', rel: 'noopener noreferrer' }, [h('span', { text: 'View on block explorer' }), icon('ext')]) : null;
        var again = null;
        if (k === 'send') again = btn('Send again', function () { go('send', { chain: x.chain, asset: x.asset, to: toA || undefined, amount: x.amount }); }, 'is-main is-wide');
        else if (k === 'swap' && !x.agentId) again = btn('Swap again', function () { go('swap', { chain: x.chain, from: x.from, to: x.to, amount: x.amount }); }, 'is-main is-wide');
        else if (k === 'receive') again = btn('Receive', function () { go('receive', { net: isNx(x.chain) ? x.chain : 'evm' }); }, 'is-main is-wide');
        else if (ag) again = btn('Open agent', function () { go('agent', { id: ag.id }); }, 'is-main is-wide');
        if (again) again.setAttribute('data-tw', 'tx-again');
        rc(v, head(txTitleOf(x), p.backTo), blocks.length ? h('div', { class: 'tw-txd-blocks' }, blocks) : h('p', { class: 'tw-txd-title', text: x.title }),
          h('div', { class: 'tw-txd-list', role: 'list' }, rows.map(function (r) { r.setAttribute('role', 'listitem'); return r; })), whyBtn(x),
          h('div', { class: 'tw-txd-acts' }, [exB, again]));
      }
      draw();
      S.onData = function (kd) { if (kd === 'acts' || kd === 'wallets' || kd === 'agents' || kd === 'prices') draw(); };
      if (!S.acts) loadActs();
      return v;
    }

    // ---------- amount box ----------
    function amountBox(o) {
      var inp = h('input', { class: 'tw-amt', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', 'aria-label': o.label, readOnly: !!o.readonly, 'data-tw': o.tw || null });
      var pill = h('button', { type: 'button', class: 'tw-pill', onclick: o.onPick, 'data-tw': (o.tw || 'tok') + '-pick' });
      var balEl = h('span', { class: 'tw-muted tw-mono', style: 'font-size:12px' });
      var maxB = o.onMax ? h('button', { type: 'button', class: 'tw-max', text: 'MAX', 'aria-label': 'Use maximum', onclick: o.onMax, 'data-tw': 'max' }) : null;
      var subEl = h('div', { class: 'tw-muted tw-mono', style: 'font-size:12px;min-height:17px' });
      // v0.2.2: "ETH ⇄ $" (o.unitKey: swap | send): type the amount in US dollars at the wallet price (DefiLlama / peg); no price = no toggle.
      // What goes to the engine stays in coin units (val()); MAX, chat and QR amounts set the exact coin amount (setCoin) until the person types.
      var U = { usd: false, exact: null, sym: null, chain: null, usdHint: null }, unitB = null, pre = null, altEl = subEl;
      if (o.unitKey) {
        try { U.usd = localStorage.getItem('tw.amtUnit.' + o.unitKey) === 'usd'; } catch (e) { /* storage off */ }
        pre = h('span', { class: 'tw-amt-pre', 'aria-hidden': 'true', text: '$', hidden: true });
        unitB = h('button', { type: 'button', class: 'tw-chip tw-unit', 'data-tw': (o.tw || 'amt') + '-unit', 'aria-pressed': 'false', hidden: true, onclick: function () { setUnit(!U.usd, true); inp.focus(); } });
        altEl = h('span', { class: 'tw-amt-alt', 'data-tw': (o.tw || 'amt') + '-alt' });
        subEl.className = 'tw-muted tw-mono tw-amt-sub'; subEl.style.cssText = ''; subEl.appendChild(altEl); subEl.appendChild(unitB);
        inp.addEventListener('input', function () { U.exact = null; U.usdHint = null; showAlt(); });
      }
      function price() { return U.sym ? priceOf(U.chain, U.sym) : 0; }
      function dec() { var t = tokOf(U.chain, U.sym), c = chainObj(U.chain); return t && Number.isInteger(t.decimals) ? t.decimals : U.sym === nativeOf(U.chain) ? (c && Number.isInteger(c.decimals) ? c.decimals : 18) : 8; }
      function coinStr(c) { var d = Math.min(dec(), 8); return c > 0 ? String(+floorDec(c, d).toFixed(d)) : ''; }
      function usdOn() { return !!(unitB && U.usd && price() > 0); }
      function val() {
        if (U.exact != null) return U.exact;
        var n = num(inp.value); if (!usdOn() || !(n > 0)) return n;
        return usdToCoin(n, price(), dec(), balOf(U.chain, U.sym));
      }
      function showAlt(usdKnown) {
        if (usdKnown !== undefined) U.usdHint = usdKnown || null;
        if (!unitB) { subEl.textContent = U.usdHint ? '≈ ' + usd(U.usdHint) : ''; return; }
        var p = price(), c = val();
        if (usdOn()) altEl.textContent = c > 0 ? '≈ ' + amt(c) + ' ' + U.sym : '';
        else { var u = U.usdHint || (c > 0 && p > 0 ? c * p : 0); altEl.textContent = u > 0 ? '≈ ' + usdP(u) : ''; }
      }
      function drawUnit() {
        if (!unitB) return; var p = price(), on = usdOn();
        unitB.hidden = !(p > 0) || !!o.readonly; pre.hidden = !on;
        unitB.textContent = on ? '$ ⇄ ' + U.sym : U.sym + ' ⇄ $'; unitB.setAttribute('aria-pressed', on ? 'true' : 'false');
        unitB.setAttribute('aria-label', on ? 'Amount in US dollars. Switch to ' + U.sym : 'Amount in ' + U.sym + '. Switch to US dollars');
        inp.setAttribute('aria-label', o.label + (on ? ' in US dollars' : ''));
        inp.setAttribute('data-unit', on ? 'usd' : 'coin');
        inp.placeholder = on ? '0.00' : '0';
      }
      // switching keeps the same coin amount: the field shows it in the other unit, the exact coin value stays until the person types
      function setUnit(on, remember) {
        if (!unitB) return; var c = val(), p = price();
        U.usd = !!on; if (remember) { try { localStorage.setItem('tw.amtUnit.' + o.unitKey, U.usd ? 'usd' : 'coin'); } catch (e) { /* storage off */ } }
        if (c > 0) { U.exact = c; inp.value = usdOn() ? coinToUsd(c, p).toFixed(2) : coinStr(c); }
        drawUnit(); showAlt();
        say(usdOn() ? 'Amount in US dollars' : 'Amount in ' + U.sym);
      }
      function setCoin(c) {
        c = num(c); if (!(c > 0)) { U.exact = null; inp.value = ''; showAlt(); return; }
        U.exact = c; inp.value = usdOn() ? coinToUsd(c, price()).toFixed(2) : String(c); showAlt();
      }
      var el = h('div', { class: 'tw-box' }, [h('div', { class: 'tw-box-top' }, [h('span', { class: 'tw-k', text: o.title }), h('span', { style: 'display:inline-flex;gap:8px;align-items:center' }, [balEl, maxB])]), h('div', { class: 'tw-box-mid' }, [pre, inp, pill]), subEl]);
      return {
        el: el, inp: inp, sub: altEl, val: val, setCoin: setCoin, setMax: function (c) { setCoin(floorDec(c, Math.min(dec(), 8))); }, showAlt: showAlt, unit: function () { if (!unitB) return; var c = val(), was = inp.getAttribute('data-unit'); drawUnit(); if (was !== inp.getAttribute('data-unit') && c > 0) { U.exact = c; inp.value = usdOn() ? coinToUsd(c, price()).toFixed(2) : coinStr(c); } showAlt(); }, isUsd: usdOn,
        set: function (sym, chain) {
          var ch = U.sym !== sym || U.chain !== chain, wasUsd = usdOn(); U.sym = sym; U.chain = chain;
          pill.replaceChildren(tcoin(sym, chain, true), h('span', { text: sym }), icon('chev')); pill.setAttribute('aria-label', o.title + ' token: ' + sym + '. Change token'); balEl.textContent = 'Balance ' + amt(balOf(chain, sym));
          if (unitB && ch) { U.exact = null; U.usdHint = null; if (wasUsd && !usdOn()) inp.value = ''; drawUnit(); showAlt(); }
        }
      };
    }
    function maxFor(chain, sym, gasUsd, price) {
      var b = balOf(chain, sym); if (sym !== nativeOf(chain)) return b;
      var c = chainObj(chain), reserve = REALMODE ? (c && c.nonEvm ? Number(c.reserve) || 0 : 0.001) : price ? (gasUsd * 3 + 0.5) / price : 0; return Math.max(0, b - reserve);   // real wallet: 0.001 ETH kept for fees; non-EVM, the network reserve (chains.js reserve)
    }
    function priceOf(chain, sym) { var pi = priceInfo(chain, sym); return pi ? pi.usd : 0; }
    function netChip(label, cur, onPick, exclude) {
      var b = h('button', { type: 'button', class: 'tw-chip', 'aria-haspopup': 'dialog', 'data-tw': 'net-' + label.toLowerCase() });
      function set(id) { var k = []; if (chainLogo(id)) k.push(chainCoin(id, 'xs')); k.push(h('span', { text: label + ': ' + chainName(id) + ' ▾' })); b.replaceChildren.apply(b, k); b.setAttribute('aria-label', label + ' network: ' + chainName(id) + '. Change'); }
      b.addEventListener('click', function () { openNetworks(cur(), false, function (id) { set(id); onPick(id); }, exclude && exclude()); });
      b.sync = function () { set(cur()); };
      set(cur()); return b;
    }
    function msgs(box, q) {
      box.replaceChildren();
      (q && q.errors || []).forEach(function (e) { box.appendChild(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'q-error' }, e)); });
      (q && q.warnings || []).forEach(function (w) { box.appendChild(h('div', { class: 'tw-warn', role: 'status' }, w)); });
      if (box.firstChild) box.style.cssText = 'display:grid;gap:8px;margin-top:10px'; else box.style.cssText = '';
    }

    // ---------- swap ----------
    function viewSwap() {
      var p = S.params, chain = p.chain || (S.chain !== 'all' ? S.chain : defChain());
      var st = { chain: chain, from: p.from || nativeOf(chain), to: null, slip: 50, q: null, seq: 0, open: false, t: null, exp: 0, inv: false, qAt: 0 };
      var REFRESH = 15;                                                  // the quote refreshes every 15 s while the screen is open and no sheet is open
      st.to = st.from === 'USDC' ? nativeOf(chain) : 'USDC';
      if (p.to && p.to !== st.from) st.to = p.to;                         // from a chat card: pair and amount filled in, nothing sent
      var v = h('section', { class: 'tw-view', 'aria-label': 'Swap' });
      var slipChip = h('button', { type: 'button', class: 'tw-chip', 'aria-haspopup': 'dialog', 'data-tw': 'slip', onclick: openSlip });
      function defTo(ch, from) { var n = nativeOf(ch); return from === 'USDC' ? (REALMODE || tokOf(ch, n) ? n : 'WETH') : (tokOf(ch, 'USDC') || !S.tokens[ch] ? 'USDC' : n); }
      // "You pay": network chips are free, a coin on another network moves the whole swap to that network; "You receive": the network is fixed (swaps stay within one network)
      var A = amountBox({ title: 'You pay', label: 'Amount to pay', tw: 'swap-amt', onPick: function () { pickToken(st.chain, st.from, function (s, ch) {
        if (ch && ch !== st.chain) { st.chain = ch; st.from = s; if (!tokOf(ch, st.to) || st.to === s) st.to = defTo(ch, s); if (netC) netC.sync(); drawQuick(); }
        else { if (s === st.to) st.to = st.from; st.from = s; }
        sync(); requote(); }, null, drawQuick, { nets: 'free' }); }, onMax: function () { A.setMax(maxFor(st.chain, st.from, 3.3, priceOf(st.chain, st.from))); requote(); }, unitKey: 'swap' });
      var B = amountBox({ title: 'You receive', label: 'Amount you receive (estimate)', readonly: true, tw: 'swap-out', onPick: function () { pickToken(st.chain, st.to, function (s) { if (s === st.from) st.from = st.to; st.to = s; sync(); requote(); }, null, drawQuick, { nets: 'lock', from: st.from }); } });
      var netC = null;
      var flip = h('button', { type: 'button', class: 'tw-flip', 'aria-label': 'Swap the two tokens', onclick: function () { var x = st.from; st.from = st.to; st.to = x; flip.classList.toggle('is-turn'); var rcv = st.q ? +st.q.receive.toFixed(6) : 0; sync(); if (rcv > 0) A.setCoin(rcv); requote(); } }, icon('flip'));
      var qBox = h('div', { class: 'tw-quote', hidden: true });
      var mBox = h('div');
      // rate line: "1 ETH = X USDC", tap flips the direction; $ price of the base coin if known; the ring shows quote freshness
      var rateTxt = h('span', { class: 'tw-mono', 'data-tw': 'rate-text' }), rateUsd = h('span', { class: 'tw-rate-usd tw-mono', 'data-tw': 'rate-usd' });
      var rateBtn = h('button', { type: 'button', class: 'tw-rate-btn', 'data-tw': 'rate-flip', onclick: function () { st.inv = !st.inv; drawRate(); } }, [rateTxt, icon('flip')]);
      var fresh = h('span', { class: 'tw-fresh', 'data-tw': 'quote-fresh', role: 'img' }, h('i', { 'aria-hidden': 'true' }));
      var rateRow = h('div', { class: 'tw-rate', 'data-tw': 'rate', hidden: true }, [rateBtn, rateUsd, fresh]);
      function drawRate() {
        var q = st.q; if (!q) { rateRow.hidden = true; return; }
        var base = st.inv ? q.to : q.from, other = st.inv ? q.from : q.to, r = st.inv ? (q.rate > 0 ? 1 / q.rate : 0) : q.rate, pi = priceInfo(q.chain, base);
        rateTxt.textContent = '1 ' + base + ' = ' + amt(r) + ' ' + other;
        rateUsd.textContent = pi ? '≈ ' + usdP(pi.usd) : '';
        rateUsd.title = pi ? priceSrc(pi) : '';
        rateBtn.setAttribute('aria-label', 'Rate: 1 ' + base + ' equals ' + amt(r) + ' ' + other + '. Show the other direction');
        rateRow.setAttribute('data-dir', st.inv ? 'inv' : 'fwd'); rateRow.hidden = false; drawFresh();
      }
      function drawFresh() {
        var age = st.qAt ? Math.max(0, Math.round((Date.now() - st.qAt) / 1000)) : 0, left = Math.max(0, REFRESH - age);
        fresh.style.setProperty('--p', String(Math.min(1, age / REFRESH)));
        fresh.classList.toggle('is-old', age >= REFRESH); fresh.setAttribute('data-age', String(age));
        fresh.setAttribute('aria-label', 'Quote updated ' + age + ' s ago, refreshes in ' + left + ' s'); fresh.title = fresh.getAttribute('aria-label');
      }
      // quote unavailable: a red chip with the reason; "no pool" and "low liquidity" differ from a network (RPC) failure
      function quoteNA(r) {
        var code = r && r.code, rpc = code === 'RPC' || code === 'UNAVAILABLE', liq = r && r.reason === 'liquidity', nodex = code === 'NO_DEX', nx = nodex && (r.reason === 'nonevm' || isNx(st.chain));
        var why = nx ? 'Swaps on ' + chainName(st.chain) + ' are not in this version. Sending and receiving ' + chainName(st.chain) + ' work now.' : nodex ? 'No swaps on ' + chainName(st.chain) + ' yet: the wallet has no checked swap contract there. Sending works.'
          : rpc ? 'The network did not answer. This is not a missing route — try again in a few seconds.'
          : liq ? 'Too little liquidity in the pool for this amount. Try a smaller amount.'
          : 'No pool for ' + st.from + ' → ' + st.to + ' on ' + chainName(st.chain) + '. This pair cannot be swapped directly; try another coin in between.';
        if (!rpc && !liq && !nodex) setNoRoute(st.chain, st.from, st.to, 'no_pool');
        mBox.replaceChildren(h('div', { class: 'tw-qna', role: 'alert', 'data-tw': 'quote-na', 'data-reason': nx ? 'nonevm' : nodex ? 'no_dex' : rpc ? 'rpc' : liq ? 'liquidity' : 'no_pool' }, [
          h('b', { text: nx ? 'Swaps on ' + chainName(st.chain) + ' — soon' : nodex ? 'Quote unavailable · no swaps on this network yet' : 'Quote unavailable' }), h('small', { text: why }), rpc ? btn('Try again', function () { requote(); }, 'is-small') : null]));
        mBox.style.cssText = 'display:grid;gap:8px;margin-top:10px';
        review.disabled = true; review.classList.remove('is-busy'); review.textContent = nx ? 'Swaps on ' + chainName(st.chain) + ' — soon' : 'Quote unavailable'; rateRow.hidden = true;
      }
      var quick = h('div', { class: 'tw-quick', 'data-tw': 'swap-quick', role: 'group', 'aria-label': 'Quick pairs', hidden: true }), qSeq = 0;
      function useTo(sym) { if (sym !== st.to) { if (sym === st.from) st.from = st.to; st.to = sym; sync(); requote(); } A.inp.focus(); }
      function drawQuick() {
        var seq = ++qSeq, chain = st.chain;
        lastSwapOf(chain).then(function (ls) {
          if (dead || seq !== qSeq) return;
          var parts = [];
          if (ls && ls.from !== ls.to && tokOf(chain, ls.from) && tokOf(chain, ls.to)) {
            parts.push(h('button', { type: 'button', class: 'tw-chip tw-chip-pair', 'data-tw': 'swap-last', 'aria-label': 'Last swap: ' + ls.from + ' to ' + ls.to + '. Use this pair',
              onclick: function () { st.from = ls.from; st.to = ls.to; sync(); requote(); A.inp.focus(); } },
              [tcoin(ls.from, chain, 'xs'), tcoin(ls.to, chain, 'xs'), h('span', { text: 'Last swap: ' + ls.from + ' → ' + ls.to })]));
          }
          favSyms(chain).forEach(function (sym) {
            parts.push(h('button', { type: 'button', class: 'tw-chip tw-chip-fav', 'data-tw': 'swap-fav', 'data-sym': sym, 'aria-label': 'Favorite ' + sym + '. Swap to ' + sym, onclick: function () { useTo(sym); } },
              [tcoin(sym, chain, 'xs'), h('span', { text: sym })]));
          });
          quick.hidden = !parts.length; quick.replaceChildren.apply(quick, parts);
        });
      }
      var review = h('button', { type: 'button', class: 'tw-btn is-main is-wide', 'data-tw': 'swap-review', disabled: true, text: 'Enter an amount', onclick: function () { if (st.q) confirmSwap(st.q); } });
      A.inp.addEventListener('input', requote);
      A.inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !review.disabled) review.click(); });
      function sync() { A.set(st.from, st.chain); B.set(st.to, st.chain); slipChip.textContent = 'Slippage ' + (st.slip / 100) + '%'; slipChip.setAttribute('aria-label', 'Slippage ' + (st.slip / 100) + ' percent. Change'); }
      function requote(soft) {
        clearTimeout(st.t); var n = A.val(); st.seq++;
        if (!soft || !st.q) { st.q = null; B.inp.value = ''; B.sub.textContent = ''; A.showAlt(null); qBox.hidden = true; rateRow.hidden = true; msgs(mBox, null); }
        if (soft && st.q && n > 0) {                                     // timer refresh: the old quote stays visible until the new one arrives
          var sq = st.seq; fresh.classList.add('is-busy');
          return Promise.resolve(api.swapQuote({ chain: st.chain, from: st.from, to: st.to, amount: n, slippageBps: st.slip })).then(function (q) {
            fresh.classList.remove('is-busy'); if (sq !== st.seq || dead) return;
            if (!q || q.ok === false) { st.q = null; B.inp.value = ''; qBox.hidden = true; if (q && (q.code === 'NO_ROUTE' || q.code === 'NO_QUOTE' || q.code === 'NO_DEX' || q.code === 'RPC')) quoteNA(q); else { msgs(mBox, { errors: [plainErr(q)] }); review.disabled = true; review.textContent = 'Fix the amount'; } return; }
            st.q = q; st.exp = Date.now() + q.ttlSec * 1000; st.qAt = Date.now(); showQuote(q);
          });
        }
        if (!(n > 0)) { review.disabled = true; review.textContent = A.inp.value.trim() ? 'Enter an amount above zero' : 'Enter an amount'; return; }
        review.disabled = true; review.textContent = 'Getting a quote…'; review.classList.add('is-busy');
        var seq = st.seq;
        st.t = later(function () {
          api.swapQuote({ chain: st.chain, from: st.from, to: st.to, amount: n, slippageBps: st.slip }).then(function (q) {
            if (seq !== st.seq || dead) return; review.classList.remove('is-busy');
            if (!q || q.ok === false) { if (q && (q.code === 'NO_ROUTE' || q.code === 'NO_QUOTE' || q.code === 'NO_DEX' || q.code === 'RPC')) { quoteNA(q); return; } msgs(mBox, { errors: [plainErr(q)] }); review.textContent = 'Fix the amount'; return; }
            setNoRoute(st.chain, st.from, st.to, null);
            st.q = q; st.exp = Date.now() + q.ttlSec * 1000; st.qAt = Date.now(); showQuote(q);
          });
        }, 300);
      }
      function showQuote(q) {
        var pF = priceInfo(q.chain, q.from), pT = priceInfo(q.chain, q.to), vIn = q.valueUsd || (pF ? q.amount * pF.usd : 0), vOut = q.receiveUsd || (pT ? q.receive * pT.usd : 0);
        B.inp.value = amt(q.receive); B.sub.textContent = (vOut ? '≈ ' + usd(vOut) + ' · ' : '') + 'at least ' + amt(q.receiveMin);
        A.showAlt(vIn || null);
        var fid = uid('qf'), hb = h('button', { type: 'button', class: 'tw-quote-head', 'aria-expanded': st.open ? 'true' : 'false', 'aria-controls': fid, 'data-tw': 'quote-toggle' }, [
          h('span', { class: 'tw-k', text: 'Details' }), h('span', { class: 'tw-muted tw-mono', style: 'font-size:12px', text: REALMODE ? 'fee ≤ ' + feeAmt(q.fee.gasNative) + ' ' + q.fee.symbol : 'fee ' + usd(q.fee.totalUsd) }), (function () { var s = icon('chev'); s.setAttribute('class', 'tw-chev'); return s; })()]);
        var ttl = h('dd', { 'data-tw': 'ttl' });
        var fold = h('div', { class: 'tw-fold' + (st.open ? ' is-open' : ''), id: fid }, h('div', {}, h('dl', { class: 'tw-dl', 'data-tw': 'quote-details' }, [
          h('dt', { text: 'Rate' }), h('dd', { text: '1 ' + q.from + ' = ' + amt(q.rate) + ' ' + q.to }),
          h('dt', { text: 'You receive' }), h('dd', { text: amt(q.receive) + ' ' + q.to }),
          h('dt', { text: 'At least' }), h('dd', { text: amt(q.receiveMin) + ' ' + q.to + ' (slippage ' + (q.slippageBps / 100) + '%)' }),
          h('dt', { text: 'Price impact' }), h('dd', { text: q.priceImpactPct.toFixed(3) + '%' }),
          h('dt', { text: 'Fees' }), h('dd', { text: REALMODE ? 'pool ' + q.fee.poolPct + '% · network ≤ ' + feeAmt(q.fee.gasNative) + ' ' + q.fee.symbol : usd(q.fee.protocolUsd) + ' protocol + ' + usd(q.fee.gasUsd) + ' network' }),
          h('dt', { text: 'Route' }), h('dd', { text: q.route.map(function (r) { return r.name + ' ' + r.share + '%'; }).join(' · ') }),
          q.needsApproval ? h('dt', { text: 'Approval' }) : null, q.needsApproval ? h('dd', { text: REALMODE ? 'first a separate approval for exactly ' + amt(q.amount) + ' ' + q.from + ', then the swap' : 'token approval included (demo)' }) : null,
          REALMODE ? h('dt', { text: 'Price' }) : null, REALMODE ? h('dd', { 'data-tw': 'price-src', text: 'from the test pool, not a market price' }) : null,
          h('dt', { text: 'Quote' }), ttl
        ])));
        hb.addEventListener('click', function () { st.open = !st.open; hb.setAttribute('aria-expanded', st.open ? 'true' : 'false'); fold.classList.toggle('is-open', st.open); });
        qBox.replaceChildren(hb, fold); qBox.hidden = false;
        function tick() {
          var age = Math.max(0, Math.round((Date.now() - st.qAt) / 1000)), s = Math.max(0, REFRESH - age);
          ttl.textContent = 'updated ' + age + ' s ago · refreshes every ' + REFRESH + ' s'; drawFresh();
          if (st.q !== q) return;
          if (Date.now() > st.exp && !sheet) { requote(); return; }    // expired (the backend gave a short ttl): full re-request
          if (s <= 0 && !sheet && !document.hidden) requote(true);   // a hidden panel does not poll the network
        }
        drawRate(); tick(); clearInterval(st.ti); st.ti = every(tick, 1000);
        msgs(mBox, q);
        var bad = q.errors.length > 0; review.disabled = bad; review.textContent = bad ? 'Cannot swap yet' : 'Review swap';
      }
      function openSlip() {
        openSheet('Slippage', function (ctx) {
          var grp = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Slippage' });
          [10, 50, 100].forEach(function (bps) { grp.appendChild(h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': st.slip === bps ? 'true' : 'false', text: (bps / 100) + '%', 'data-autofocus': st.slip === bps ? true : null, onclick: function () { st.slip = bps; sync(); ctx.close(); requote(); } })); });
          var inp = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', placeholder: 'Custom, e.g. 0.3', 'aria-label': 'Custom slippage in percent' });
          var hint = h('div', { class: 'tw-hint', role: 'alert' });
          var ok = btn('Set', function () { var n = num(inp.value); if (!(n >= 0.01 && n <= 10)) { hint.textContent = 'Use a number from 0.01 to 10.'; hint.className = 'tw-hint is-bad'; return; } st.slip = Math.round(n * 100); sync(); ctx.close(); requote(); }, 'is-small');
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok.click(); });
          return [h('p', { class: 'tw-muted', style: 'margin:0;font-size:13px', text: 'If the price moves more than this before the swap settles, nothing is swapped.' }), grp, h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, inp), ok]), hint];
        });
      }
      function confirmSwap(q) {
        openSheet('Confirm swap', function (ctx) {
          var out = h('div', { 'data-tw': 'swap-confirm' });
          var msg = h('div');
          // v0.2.2: "You pay" -> "You receive" cards with coin, network badge and USD; rate, fee in coin + USD, coloured price impact; the minimum in its own box
          var pF = priceInfo(q.chain, q.from), pT = priceInfo(q.chain, q.to), vIn = q.valueUsd || (pF ? q.amount * pF.usd : 0), vOut = q.receiveUsd || (pT ? q.receive * pT.usd : 0);
          add(out, [cfPair(cfTok('You pay', q.from, q.chain, q.amount, vIn, 'cf-pay'), cfTok('You receive · about', q.to, q.chain, q.receive, vOut, 'cf-recv')),
            cfMin('You get at least ' + amt(q.receiveMin) + ' ' + q.to + ' or nothing is swapped', 'swap-min'), cfNet(q.chain),
            cfRows([['Rate', '1 ' + q.from + ' = ' + amt(q.rate) + ' ' + q.to, 'cf-rate'], ['Network', chainName(q.chain), 'confirm-net'],
              ['Network fee', REALMODE ? feeCoinUsd(q.chain, q.fee.symbol, q.fee.gasNative, true) : usdP(q.fee.gasUsd), 'confirm-fee'],
              ['Pool fee', REALMODE ? q.fee.poolPct + '%' : usdP(q.fee.protocolUsd)], ['Price impact', impEl(q.priceImpactPct)],
              ['Slippage', (q.slippageBps / 100) + '%'], ['Route', REALMODE ? q.route[0].name : 'demo pools'],
              REALMODE && q.needsApproval ? ['Steps', '2 transactions: approve exactly ' + amt(q.amount) + ' ' + q.from + ', then swap'] : null]),
            msg,
            holdConfirm('Hold to swap', 'Swapping…', 'Swap now', function () {
              return api.swapExecute(q.id).then(function (r) {
                if (r && r.ok) {
                  ctx.title('Swap done'); loadBal(); st.q = null; rememberNet(q.chain); S.lastSwap[q.chain] = { chain: q.chain, from: q.from, to: q.to };
                  out.replaceChildren(result('Swapped', amt(r.sent) + ' ' + q.from + ' → ' + amt(r.received) + ' ' + q.to, r.hash, function () { closeSheet(true); go('home'); }));
                  say('Swap done. Received ' + amt(r.received) + ' ' + q.to);
                } else if (r && r.code === 'UNCERTAIN') {
                  ctx.title('Status unknown'); loadBal(); st.q = null;
                  out.replaceChildren(unknownResult(amt(q.amount) + ' ' + q.from + ' → ' + q.to, r, function () { closeSheet(true); go('activity'); })); say('Swap status unknown. Check Activity.');
                } else {
                  msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'exec-error' }, [h('span', { text: plainErr(r) }), (r && (r.code === 'QUOTE_EXPIRED' || r.code === 'SLIPPAGE')) ? btn('Get a new quote', function () { ctx.close(); requote(); }, 'is-small') : null]));
                }
              });
            }, { progress: REALMODE ? 'Signing and sending. You can close this: the status bar at the bottom follows the swap.' : 'Swapping (demo, nothing is sent)…' }),
            REALMODE ? null : h('p', { class: 'tw-nfa', text: 'Sample prices, demo routes. Nothing is sent.' })]);
          return out;
        }, { onClose: function () { if (!st.q || Date.now() > st.exp) requote(); } });
      }
      sync();
      drawQuick();
      var fromChat = p.fromChat ? h('div', { class: 'tw-warn', role: 'status', 'data-tw': 'from-chat', style: 'margin-bottom:10px' }, 'Filled in from the chat. Nothing is sent: check the quote and confirm it yourself.') : null;
      if (p.amount != null && num(p.amount) > 0) { A.setCoin(p.amount); requote(); }
      add(v, [head('Swap', null, ibtn('gear', 'Slippage settings', openSlip)), fromChat, quick,
        h('div', { class: 'tw-net', style: 'margin-bottom:10px' }, [netC = netChip('Network', function () { return st.chain; }, function (id) { st.chain = id; st.from = nativeOf(id); st.to = st.from === 'USDC' ? (REALMODE ? nativeOf(id) : 'WETH') : 'USDC'; sync(); requote(); drawQuick(); }), slipChip]),
        h('div', { class: 'tw-pair' }, [A.el, flip, B.el]), rateRow, qBox, mBox, h('div', { class: 'tw-gap' }), review,
        REALMODE ? null : h('p', { class: 'tw-nfa', text: 'Sample prices · routes: demo' })]);
      S.onData = function (k) { if (k === 'bal') sync(); if (k === 'tokens') drawQuick(); if (k === 'prices') { drawRate(); A.unit(); } };
      if (p.from) later(function () { A.inp.focus(); }, 0);
      return v;
    }
    // outcome unknown (UNCERTAIN): not a "nothing was sent" error and not an invitation to retry; the hash and the path to Activity
    function unknownResult(line, r, done) {
      var ex = r && r.explorer && /^https:\/\//.test(r.explorer) ? h('a', { class: 'tw-empty-link', 'data-tw': 'tx-explorer', href: r.explorer, target: '_blank', rel: 'noopener noreferrer', text: 'View on the explorer' }) : null;
      return h('div', { class: 'tw-result is-unknown', role: 'status', 'data-tw': 'result-unknown' }, [h('h3', { text: 'Status unknown — check Activity' }), h('div', { class: 'tw-mono', text: line }),
        h('div', { class: 'tw-warn', text: 'The network did not confirm whether it was sent. The wallet keeps checking by its hash. Do not send it again until Activity shows the result.' }),
        r && r.hash ? h('div', { class: 'tw-hash' }, [h('span', { text: 'hash ' + short(r.hash) }), copyBtn(r.hash, 'Hash')]) : null, ex, h('div', { class: 'tw-gap' }), btn('Open Activity', done, 'is-main is-wide')]);
    }
    function result(title, line, hash, done, extra) {
      return h('div', { class: 'tw-result', role: 'status', 'data-tw': 'result' }, [h('div', { class: 'tw-okmark' }, icon('check')), h('h3', { text: title }), h('div', { class: 'tw-mono', text: line }),
        hash ? h('div', { class: 'tw-hash' }, [h('span', { text: 'hash ' + short(hash) + (REALMODE ? '' : ' (demo)') }), copyBtn(hash, 'Hash')]) : null, extra || null, h('div', { class: 'tw-gap' }), btn('Done', done, 'is-main is-wide')]);
    }

    // ---------- bridge ----------
    function viewBridge() {
      var st = { from: 'ethereum', to: 'base', asset: 'USDC', opts: null, sel: null, seq: 0, t: null };
      var v = h('section', { class: 'tw-view', 'aria-label': 'Bridge' });
      function common() { var a = (S.tokens[st.from] || []).map(function (t) { return t.symbol; }); var b = (S.tokens[st.to] || []).map(function (t) { return t.symbol; }); return a.filter(function (x) { return b.indexOf(x) >= 0; }); }
      var A = amountBox({ title: 'Amount', label: 'Amount to bridge', tw: 'bridge-amt', onPick: function () { pickToken(st.from, st.asset, function (s) { st.asset = s; sync(); compare(); }, common(), null, { nets: 'none' }); }, onMax: function () { A.inp.value = String(+maxFor(st.from, st.asset, 3.5, priceOf(st.from, st.asset)).toFixed(6)); compare(); } });
      var routes = h('div', { class: 'tw-routes', role: 'radiogroup', 'aria-label': 'Bridge routes' });
      var mBox = h('div');
      var review = h('button', { type: 'button', class: 'tw-btn is-main is-wide', 'data-tw': 'bridge-review', disabled: true, text: 'Enter an amount', onclick: function () { var o = selOpt(); if (o) confirmBridge(o.quote); } });
      A.inp.addEventListener('input', compare);
      function sync() { if (common().indexOf(st.asset) < 0) st.asset = common()[0] || 'USDC'; A.set(st.asset, st.from); }
      function selOpt() { return (st.opts || []).filter(function (o) { return o.key === st.sel; })[0]; }
      function compare() {
        clearTimeout(st.t); st.seq++; st.opts = null; routes.replaceChildren(); msgs(mBox, null); A.sub.textContent = '';
        var n = num(A.inp.value);
        if (!(n > 0)) { review.disabled = true; review.textContent = 'Enter an amount'; return; }
        review.disabled = true; review.textContent = 'Comparing routes…'; routes.replaceChildren(skel(3));
        var seq = st.seq;
        st.t = later(function () {
          api.bridgeCompare({ fromChain: st.from, toChain: st.to, asset: st.asset, amount: n }).then(function (r) {
            if (seq !== st.seq || dead) return;
            if (!Array.isArray(r)) { routes.replaceChildren(); msgs(mBox, { errors: [plainErr(r)] }); review.textContent = 'No route'; return; }
            st.opts = r; var best = r.filter(function (o) { return o.best; })[0]; st.sel = best ? best.key : null; drawRoutes();
          });
        }, 300);
      }
      function drawRoutes() {
        var r = st.opts, best = r.filter(function (o) { return o.best; })[0], items = [];
        routes.replaceChildren();
        r.forEach(function (o) {
          var q = o.quote, ok = q && !o.error, on = o.key === st.sel;
          var diff = ok && best && best.quote && o !== best ? (q.receive - best.quote.receive) : null;
          var el = h('button', { type: 'button', role: 'radio', class: 'tw-route', 'aria-checked': on ? 'true' : 'false', 'aria-disabled': ok ? null : 'true', tabindex: on || (!st.sel && ok) ? '0' : '-1', 'data-tw': 'route', 'data-key': o.key }, [
            h('span', {}, [h('b', { text: o.name }), o.best ? h('span', { class: 'tw-tag is-fill', 'data-tw': 'best', text: 'Best' }) : null, o.fastest ? h('span', { class: 'tw-tag', 'data-tw': 'fastest', text: 'Fastest' }) : null]),
            h('span', { class: 'tw-r-recv', text: ok ? amt(q.receive) + ' ' + q.to.symbol : '—' }),
            h('small', { text: ok ? 'fee ' + usd(q.fee.totalUsd) + (diff != null ? ' · ' + amt(diff) + ' vs best' : '') : (o.error || 'Not available') }),
            h('span', { class: 'tw-r-meta', text: q ? dur(q.durationSec) : '' })
          ]);
          if (ok) el.addEventListener('click', function () { st.sel = o.key; drawRoutes(); routes.querySelector('[aria-checked="true"]').focus(); });
          el.addEventListener('keydown', function (e) { var d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 0; if (!d) return; e.preventDefault(); var okl = r.filter(function (x) { return x.quote && !x.error; }); var i = okl.map(function (x) { return x.key; }).indexOf(st.sel); var nx = okl[(i + d + okl.length) % okl.length]; if (nx) { st.sel = nx.key; drawRoutes(); routes.querySelector('[aria-checked="true"]').focus(); } });
          items.push(el);
        });
        add(routes, items);
        var o = selOpt(); review.disabled = !o; review.textContent = o ? 'Review bridge' : 'No route for this amount';
        if (o) { A.sub.textContent = '≈ ' + usd(o.quote.valueUsd); msgs(mBox, { warnings: o.quote.warnings, errors: [] }); }
        else msgs(mBox, { errors: [(r.filter(function (x) { return x.error; })[0] || {}).error || 'No route.'] });
      }
      function confirmBridge(q) {
        openSheet('Confirm bridge', function (ctx) {
          var msg = h('div');
          return [cfPair(cfTok('You send · ' + q.from.chainName, q.from.symbol, q.from.chain, q.amount, q.valueUsd, 'cf-pay'), cfTok('You receive · ' + q.to.chainName, q.to.symbol, q.to.chain, q.receive, q.receiveUsd || 0, 'cf-recv', true)),
            cfMin('You get at least ' + amt(q.receiveMin) + ' ' + q.to.symbol + ' on ' + q.to.chainName, 'bridge-min'),
            cfRows([['Route', q.bridge + ' (demo)'], ['Fees', usd(q.fee.totalUsd)], ['Time', dur(q.durationSec) + ' (demo runs faster)']]),
            msg,
            holdConfirm('Hold to bridge', 'Sending…', 'Bridge now', function () {
              return api.bridgeExecute(q.id).then(function (r) {
                if (r && r.ok) { closeSheet(true); go('bridgestatus', { id: r.id, tx: r.sendingTx, q: q }); loadBal(); }
                else msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'exec-error' }, [h('span', { text: plainErr(r) }), r && r.code === 'QUOTE_EXPIRED' ? btn('Compare again', function () { ctx.close(); compare(); }, 'is-small') : null]));
              });
            }),
            h('p', { class: 'tw-nfa', text: 'Demo bridge. Nothing leaves this page.' })];
        });
      }
      var fromChip = netChip('From', function () { return st.from; }, function (id) { st.from = id; if (st.to === id) { st.to = id === 'base' ? 'arbitrum' : 'base'; toChip.replaceWith(toChip = mkTo()); } sync(); compare(); });
      function mkTo() { return netChip('To', function () { return st.to; }, function (id) { st.to = id; sync(); compare(); }, function () { return st.from; }); }
      var toChip = mkTo();
      sync();
      add(v, [head('Bridge'), h('div', { class: 'tw-net', style: 'margin-bottom:10px' }, [fromChip, h('span', { 'aria-hidden': 'true', class: 'tw-muted', text: '→' }), toChip]), A.el, routes, mBox, h('div', { class: 'tw-gap' }), review,
        h('p', { class: 'tw-nfa', text: 'Routes: demo. Compare what arrives, the fee and the time.' })]);
      S.onData = function (k) { if (k === 'bal' || k === 'tokens') sync(); };
      return v;
    }
    function viewBridgeStatus() {
      var p = S.params, q = p.q, v = h('section', { class: 'tw-view', 'aria-label': 'Bridge status' });
      var steps = h('ol', { class: 'tw-steps', 'data-tw': 'bridge-steps' }), doneBox = h('div'), t0 = Date.now();
      function draw(s) {
        var done = s && s.status === 'done';
        steps.replaceChildren(
          h('li', { class: 'tw-step is-done' }, [h('i', { text: '1' }), h('div', {}, [h('b', { text: 'Sent from ' + q.from.chainName }), h('small', {}, [h('span', { text: amt(q.amount) + ' ' + q.from.symbol + ' · ' + short(p.tx) + ' ' }), copyBtn(p.tx, 'Hash')])])]),
          h('li', { class: 'tw-step ' + (done ? 'is-done' : 'is-now') }, [h('i', { text: done ? '' : '' }), h('div', {}, [h('b', { text: done ? 'Crossed' : 'On the way' }), h('small', { text: done ? 'route ' + q.bridge + ' (demo)' : 'usually ' + dur(q.durationSec) + '; the demo runs faster · ' + Math.round((Date.now() - t0) / 1000) + ' s' }),
            done ? null : h('div', { class: 'tw-prog', role: 'progressbar', 'aria-label': 'Bridge in progress' }, h('div'))])]),
          h('li', { class: 'tw-step' + (done ? ' is-done' : '') }, [h('i', { text: '3' }), h('div', {}, [h('b', { text: 'Arrived on ' + q.to.chainName }), h('small', { 'data-tw': 'bridge-arrived', text: done ? 'Received ' + amt(s.receivedAmount) + ' ' + q.to.symbol : 'waiting' })])])
        );
        steps.setAttribute('data-status', done ? 'done' : 'pending');
        if (done && !doneBox.firstChild) { doneBox.appendChild(btn('Done', function () { go('home'); }, 'is-main is-wide')); say('Bridge arrived. Received ' + amt(s.receivedAmount) + ' ' + q.to.symbol); loadBal(); }
      }
      var timer = every(function () { api.bridgeStatus(p.id).then(function (s) { if (dead || !s || s.ok === false) return; draw(s); if (s.status === 'done') clearInterval(timer); }); }, 1000);
      draw(null);
      add(v, [head('Bridge status', ['home', 'activity']), h('p', { class: 'tw-muted', style: 'margin:0;font-size:13.5px', text: amt(q.amount) + ' ' + q.from.symbol + ' · ' + q.from.chainName + ' → ' + q.to.chainName }), steps, doneBox,
        h('p', { class: 'tw-nfa', text: 'You can leave this screen. Activity keeps the status.' })]);
      return v;
    }

    // ---------- send ----------
    // ---------- QR on the Send screen: address 0x… or EIP-681 ethereum:0x…@chainId?value=… (and /transfer?address=…&uint256=… for a token) ----------
    // No external libraries and no network requests: Chrome's BarcodeDetector. The camera only on pressing "Use camera".
    function unitsToDec(v, dec) {                                        // '1.5e18' / '1500000000000000000' in units -> decimal string
      var m = /^(\d{1,80})(?:\.(\d{1,80}))?(?:e\+?(\d{1,3}))?$/i.exec(String(v == null ? '' : v).trim()); if (!m) return null;
      var digits = m[1] + (m[2] || ''), point = m[1].length + Number(m[3] || 0);
      if (point > 120) return null;
      while (digits.length < point) digits += '0';
      var ints = digits.slice(0, point).replace(/^0+/, '') || '0';
      while (ints.length <= dec) ints = '0' + ints;
      var w = ints.slice(0, ints.length - dec).replace(/^0+(?=\d)/, ''), f = ints.slice(ints.length - dec).replace(/0+$/, '');
      var out = w + (f ? '.' + f : ''); return /^0(\.0*)?$/.test(out) ? null : out;
    }
    function parseQr(raw) {
      var s = String(raw == null ? '' : raw).trim(); if (s.length > 2000) return null;
      if (ADDR_RE.test(s)) return { address: s };
      var m = /^ethereum:(?:pay-)?(0x[0-9a-fA-F]{40})(?:@(\d{1,12}))?(?:\/([A-Za-z]{1,20}))?(?:\?([^#]*))?$/i.exec(s); if (!m) return null;
      var q = {}; (m[4] || '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { try { q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* broken escape */ } } });
      var out = { address: m[1] }; if (m[2]) out.chainId = Number(m[2]);
      if (m[3]) { if (m[3].toLowerCase() !== 'transfer' || !ADDR_RE.test(q.address || '')) return null; out.token = m[1]; out.address = q.address; if (q.uint256) out.units = q.uint256; }
      else if (q.value) out.wei = q.value;
      return out;
    }
    function scanSheet(onCode) {
      var BD = root.BarcodeDetector, stream = null, timer = null, stopped = false;
      function stop() { stopped = true; clearInterval(timer); timer = null; if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* */ } }); stream = null; } }
      openSheet('Scan a QR code', function (ctx) {
        ctx.panel.setAttribute('data-tw', 'scan-sheet');
        if (typeof BD !== 'function') return [h('p', { class: 'tw-muted', 'data-tw': 'scan-none', style: 'margin:0 0 10px;font-size:13.5px', text: 'This Chrome cannot read QR codes here: it has no BarcodeDetector (Chrome has it on macOS, ChromeOS and Android). Paste the address instead.' }), btn('OK', function () { ctx.close(); }, 'is-wide')];
        var det = null; try { det = new BD({ formats: ['qr_code'] }); } catch (e) { det = null; }
        var vid = h('video', { class: 'tw-scan-v', playsinline: true, autoplay: true, 'aria-label': 'Camera preview', 'data-tw': 'scan-video' }); vid.muted = true; vid.hidden = true;
        var msg = h('div', { class: 'tw-hint', role: 'status', 'aria-live': 'polite', 'data-tw': 'scan-msg' });
        function say_(t, bad) { msg.textContent = t; msg.className = 'tw-hint' + (bad ? ' is-bad' : ''); }
        function found(text) { var r = parseQr(text); if (!r) { say_('This QR code is not an address or a payment link (ethereum:…).', true); return; } stop(); ctx.close(); onCode(r); }
        var cam = btn('Use camera', function () {
          if (!det) { say_('Chrome cannot read QR codes here. Use Scan from image or paste the address.', true); return; }
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') { say_('No camera access in this window. Use Scan from image.', true); return; }
          cam.disabled = true; say_('Chrome asks for camera access…'); stopped = false;
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (st) {
            if (stopped || !sheet) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
            stream = st; vid.srcObject = st; vid.hidden = false; try { var pp = vid.play(); if (pp && pp.catch) pp.catch(function () { /* */ }); } catch (e) { /* */ }
            say_('Point the camera at the QR code.'); var busy = false;
            timer = setInterval(function () { if (busy || vid.readyState < 2) return; busy = true; det.detect(vid).then(function (l) { busy = false; if (l && l[0] && l[0].rawValue) found(l[0].rawValue); }, function () { busy = false; }); }, 300);
          }, function (e) {
            cam.disabled = false;
            say_(e && e.name === 'NotAllowedError' ? 'Chrome did not allow the camera here. ' + (HOST.mode === 'panel' && typeof HOST.openFull === 'function' ? 'In the side panel Chrome may not show the prompt: open the wallet in a tab (Menu → Open full screen) and allow it once, or use Scan from image.' : 'Allow the camera for Tide Wallet in Chrome settings, or use Scan from image.') : 'No camera found. Use Scan from image.', true);
          });
        }, 'is-main is-wide');
        cam.setAttribute('data-tw', 'scan-camera'); cam.setAttribute('data-autofocus', '');
        var file = h('input', { type: 'file', accept: 'image/*', class: 'tw-sr', tabindex: '-1', 'aria-hidden': 'true', 'data-tw': 'scan-file' });
        var img = h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'scan-image', onclick: function () { file.click(); } }, [icon('image'), h('span', { text: 'Scan from image' })]);
        file.addEventListener('change', function () {
          var f = file.files && file.files[0]; if (!f) return;
          if (!det) { say_('Chrome cannot read QR codes here.', true); return; }
          if (f.size > 20 * 1024 * 1024) { say_('This image is too big (over 20 MB).', true); return; }
          say_('Reading the image…');
          Promise.resolve().then(function () { return createImageBitmap(f); }).then(function (bm) {
            return det.detect(bm).then(function (l) { try { bm.close(); } catch (e) { /* */ } if (!l || !l.length || !l[0].rawValue) say_('No QR code found in this image. Try a sharper picture.', true); else found(l[0].rawValue); });
          }).catch(function () { say_('Could not read this image.', true); }).then(function () { file.value = ''; });
        });
        return [h('p', { class: 'tw-muted', style: 'margin:0 0 10px;font-size:13.5px', text: 'Reads an address (0x…) or a payment link (ethereum:0x…@chain?value=…): address, network and amount are filled in. You still check and confirm the send.' }),
          vid, msg, cam, h('div', { class: 'tw-gap' }), img, file,
          h('p', { class: 'tw-nfa', text: 'The camera picture and the image stay on this device. Nothing is uploaded. Chrome asks for the camera only when you press Use camera.' })];
      }, { onClose: stop });
    }
    function viewSend() {
      var chain = S.params.chain || (S.chain !== 'all' ? S.chain : defChain());
      // ac: the engine's last address check (non-EVM: bech32 / base58check / StrKey checksum); level: Bitcoin fee speed
      var st = { chain: chain, asset: S.params.asset || nativeOf(chain), q: null, seq: 0, t: null, ac: null, acSeq: 0, level: 'normal' };
      var v = h('section', { class: 'tw-view', 'aria-label': 'Send' });
      var P = S.params || {};
      var to = h('input', { class: 'tw-in tw-mono', placeholder: '0x… recipient address', 'aria-label': 'Recipient address', autocomplete: 'off', spellcheck: 'false', 'data-tw': 'send-to' });
      var toHint = h('div', { class: 'tw-hint', role: 'status', 'aria-live': 'polite', 'data-tw': 'send-hint' });
      var quick = h('div', { class: 'tw-chips' });
      var A = amountBox({ title: 'Amount', label: 'Amount to send', tw: 'send-amt', onPick: function () { pickToken(st.chain, st.asset, function (s, ch) { if (ch && ch !== st.chain) { st.chain = ch; st.ac = null; if (netC) netC.sync(); drawExtras(); } st.asset = s; sync(); checkAddr(); requote(); }, null, null, { nets: 'free' }); }, onMax: function () { A.setMax(maxFor(st.chain, st.asset, 2, priceOf(st.chain, st.asset))); requote(); }, unitKey: 'send' });
      var mBox = h('div'), fee = h('div', { class: 'tw-muted tw-mono', 'data-tw': 'send-fee', style: 'font-size:12px;margin-top:8px;min-height:17px' }), notesBox = h('div', { class: 'tw-notes', 'data-tw': 'send-notes' });
      var review = h('button', { type: 'button', class: 'tw-btn is-main is-wide', disabled: true, 'data-tw': 'send-review', text: 'Enter an address', onclick: function () { if (st.q) confirmSend(st.q); } });
      // Bitcoin: fee speed (slow / normal / fast, sat/vB from mempool.space or Esplora)
      var lvBox = h('div', { class: 'tw-chips tw-feelv', role: 'radiogroup', 'aria-label': 'Network fee speed', 'data-tw': 'fee-levels', hidden: true });
      function drawLevels() {
        var c = chainObj(st.chain); lvBox.hidden = !(c && c.feeLevels); if (lvBox.hidden) return;
        var rates = st.q && st.q.fee && st.q.fee.rates;
        lvBox.replaceChildren.apply(lvBox, [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']].map(function (x) {
          return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'fee-level', 'data-v': x[0], 'aria-checked': st.level === x[0] ? 'true' : 'false', onclick: function () { if (st.level === x[0]) return; st.level = x[0]; drawLevels(); requote(); } },
            [h('span', { text: x[1] + (rates && rates[x[0]] ? ' · ' + rates[x[0]] + ' sat/vB' : '') })]);
        }));
      }
      // Stellar: memo (exchanges credit deposits by it)
      var memoIn = h('input', { class: 'tw-in tw-mono', 'aria-label': 'Memo (optional)', placeholder: 'Only if the recipient asks for one', maxlength: '28', autocomplete: 'off', spellcheck: 'false', 'data-tw': 'send-memo' });
      var memoType = h('select', { class: 'tw-in tw-memo-type', 'aria-label': 'Memo type', 'data-tw': 'send-memo-type' }, [h('option', { value: 'text', text: 'Text' }), h('option', { value: 'id', text: 'ID (number)' })]);
      var memoBox = h('div', { class: 'tw-field tw-memo', 'data-tw': 'memo-box', hidden: true }, [h('label', { text: 'Memo' }), h('div', { class: 'tw-inline' }, [memoIn, memoType]),
        h('div', { class: 'tw-hint', text: 'Exchanges often need a memo to credit a deposit: copy it exactly. A personal wallet does not need one.' })]);
      memoIn.addEventListener('input', requote); memoType.addEventListener('change', requote);
      var scanB = null;
      function drawExtras() {
        var c = chainObj(st.chain), nx = !!(c && c.nonEvm);
        memoBox.hidden = !(c && c.memo);
        to.placeholder = nx ? c.name + ' address (' + (c.addressHint || '') + ')' : '0x… recipient address';
        if (scanB) scanB.hidden = nx;
        drawLevels();
      }
      function addrState() {
        var s = to.value.trim(), w = curWallet(), c = chainObj(st.chain);
        if (!s) return { ok: false, msg: '' };
        if (c && c.nonEvm) {                                                    // non-EVM: the engine does the check (checksum, wrong network)
          if (!st.ac || st.ac.s !== s || st.ac.chain !== st.chain) return { ok: false, wait: true, msg: 'Checking the address…' };
          var r = st.ac.r || {};
          if (!r.ok) return { ok: false, bad: !!r.error, msg: r.error || '' };
          if (w && addrOn(w, st.chain) === r.address) return { ok: false, bad: true, msg: 'This is your own account. Pick another address.' };
          var c1 = contactOf(st.chain, r.address);
          return { ok: true, warn: !!r.warn, msg: (c1 ? 'Contact: ' + c1.name + '. ' : '') + (r.warn || c.name + ' address, checksum OK. Check it before sending.') };
        }
        if (!('0x'.indexOf(s) === 0 || /^0x[0-9a-fA-F]*$/.test(s))) {
          var fam = famOf(s);
          return { ok: false, bad: true, msg: fam ? 'This looks like a ' + FAM_NAME[fam] + ' address, not an EVM one. Sending across networks loses the coins.' + (liveChain(fam) ? ' Switch the network to ' + FAM_NAME[fam] + ' to send there.' : '') : 'That is not a valid address. It starts with 0x and has 40 more letters or digits (0-9, a-f).' };
        }
        if (s.length < 42) return { ok: false, msg: 'Keep typing: ' + (42 - s.length) + ' more characters.' };
        if (!ADDR_RE.test(s)) return { ok: false, bad: true, msg: 'That is not a valid address. Check for extra characters.' };
        if (w && s.toLowerCase() === w.address.toLowerCase()) return { ok: false, bad: true, msg: 'This is your own account. Pick another address.' };
        var ct = contactOf(st.chain, s);
        return { ok: true, msg: ct ? 'Contact: ' + ct.name + '. Check the address before sending.' : 'Address format looks right. Check it before sending.' };
      }
      function showAddr() { var a = addrState(); toHint.textContent = a.msg; toHint.className = 'tw-hint' + (a.bad ? ' is-bad' : a.ok && !a.warn ? ' is-ok' : ''); to.classList.toggle('is-bad', !!a.bad); to.setAttribute('aria-invalid', a.bad ? 'true' : 'false'); return a; }
      function checkAddr() {
        var c = chainObj(st.chain), s = to.value.trim();
        if (!c || !c.nonEvm || !s || typeof api.checkAddress !== 'function') return;
        if (st.ac && st.ac.s === s && st.ac.chain === st.chain) return;
        var k = ++st.acSeq, ch = st.chain;
        Promise.resolve(api.checkAddress(ch, s)).then(function (r) { if (dead || k !== st.acSeq) return; st.ac = { s: s, chain: ch, r: r || {} }; showAddr(); requote(); }, function () { /* */ });
      }
      to.addEventListener('input', function () { showAddr(); checkAddr(); requote(); });
      A.inp.addEventListener('input', requote);
      [to, A.inp].forEach(function (x) { x.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !review.disabled) review.click(); }); });
      function sync() { A.set(st.asset, st.chain); drawQuick(); }
      function drawQuick() {
        var others = (S.wallets || []).filter(function (w) { return w.id !== S.state.activeWalletId && addrOn(w, st.chain); });
        var cts = (S.contacts || []).filter(function (c) { return c.chain === st.chain; }).sort(function (a, b) { return a.name.localeCompare(b.name); }).slice(0, 8);
        function use(a) { to.value = a; showAddr(); checkAddr(); requote(); }
        quick.replaceChildren.apply(quick, others.map(function (w) { var a = addrOn(w, st.chain); return h('button', { type: 'button', class: 'tw-chip', 'data-tw': 'send-own', onclick: function () { use(a); } }, [h('span', { text: w.name + ' ' + short(a) })]); })
          .concat(cts.map(function (c) { return h('button', { type: 'button', class: 'tw-chip', 'data-tw': 'send-contact', 'data-id': c.id, 'aria-label': 'Contact ' + c.name + ', ' + short(c.address) + '. Use this address', onclick: function () { use(c.address); } }, [icon('book'), h('span', { text: c.name + ' ' + short(c.address) })]); })));
      }
      // fee: in the network coin and in dollars (at the wallet price); Tron USDT shows "about X, up to Y TRX" (burn limit)
      function feeUsd(q, x) { var pp = priceOf(q.chain, q.fee.symbol); return pp && x > 0 ? ' (' + usdP(x * pp) + ')' : ''; }
      function feeText(q) {
        if (!REALMODE) return 'Network fee ' + usd(q.fee.gasUsd) + ' (' + feeAmt(q.fee.gasNative) + ' ' + q.fee.symbol + ') · demo';
        if (!q.nonEvm) return 'Network fee up to ' + feeAmt(q.fee.gasNative) + ' ' + q.fee.symbol;
        var f = q.fee, up = f.maxNative != null && f.maxNative > f.gasNative + 1e-12;
        return 'Network fee ≈ ' + feeAmt(f.gasNative) + ' ' + f.symbol + feeUsd(q, f.gasNative) + (up ? ', up to ' + feeAmt(f.maxNative) + ' ' + f.symbol + feeUsd(q, f.maxNative) : '') + (f.rate ? ' · ' + f.rate + ' sat/vB' : '');
      }
      function noteEls(list) { return (list || []).map(function (n) { return h('div', { class: 'tw-note', role: 'note', 'data-tw': 'send-note', text: n }); }); }
      function memoArg() { var c = chainObj(st.chain), m = memoIn.value.trim(); return c && c.memo && m ? { type: memoType.value, value: m } : undefined; }
      function requote() {
        clearTimeout(st.t); st.seq++; st.q = null; msgs(mBox, null); fee.textContent = ''; A.showAlt(null); notesBox.replaceChildren();
        var a = addrState(), n = A.val(), c = chainObj(st.chain);
        if (!a.ok) { review.disabled = true; review.textContent = a.wait ? 'Checking…' : a.bad ? 'Fix the address' : 'Enter an address'; return; }
        if (!(n > 0)) { review.disabled = true; review.textContent = 'Enter an amount'; return; }
        review.disabled = true; review.textContent = 'Checking…'; var seq = st.seq;
        var arg = { chain: st.chain, asset: st.asset, to: c && c.nonEvm && st.ac && st.ac.r && st.ac.r.address ? st.ac.r.address : to.value.trim(), amount: n };
        if (c && c.feeLevels) arg.feeLevel = st.level;
        var mm = memoArg(); if (mm) arg.memo = mm;
        st.t = later(function () {
          api.transferQuote(arg).then(function (q) {
            if (seq !== st.seq || dead) return;
            if (!q || q.ok === false) { msgs(mBox, { errors: [plainErr(q)] }); review.textContent = 'Cannot send yet'; return; }
            st.q = q; fee.textContent = feeText(q);
            var vu = q.valueUsd || (priceOf(q.chain, q.asset) * q.amount); A.showAlt(vu || null);
            notesBox.replaceChildren.apply(notesBox, noteEls(q.notes)); if (q.fee && q.fee.rates) drawLevels();
            msgs(mBox, q); review.disabled = q.errors.length > 0; review.textContent = q.errors.length ? 'Cannot send yet' : 'Review send';
          });
        }, 300);
      }
      function confirmSend(q) {
        openSheet('Confirm send', function (ctx) {
          var out = h('div', { 'data-tw': 'send-confirm', 'data-chain': q.chain }), msg = h('div');
          var own = (S.wallets || []).filter(function (w) { var a = addrOn(w, q.chain); return a && (q.nonEvm ? a === q.to : a.toLowerCase() === q.to.toLowerCase()); })[0], ct = own ? null : contactOf(q.chain, q.to);
          var f = q.fee || {}, nx = !!q.nonEvm;
          var feeDd = REALMODE && nx ? '≈ ' + feeAmt(f.gasNative) + ' ' + f.symbol + feeUsd(q, f.gasNative) + (f.maxNative != null && f.maxNative > f.gasNative + 1e-12 ? ' · up to ' + feeAmt(f.maxNative) + ' ' + f.symbol + feeUsd(q, f.maxNative) : '')
            : REALMODE && f.gasNative > 0 ? '≤ ' + feeAmt(f.gasNative) + ' ' + f.symbol : usd(f.gasUsd);
          var vu = q.valueUsd || (priceOf(q.chain, q.asset) * q.amount);
          // v0.2.2: "You send" card -> recipient card (name or short address + copy, full address under it), network banner / chip, fee in coin + USD, total
          var pFee = priceOf(q.chain, f.symbol), feeU = pFee && f.gasNative > 0 ? f.gasNative * pFee : 0, same = f.symbol === q.asset && f.gasNative > 0;
          var totalTxt = !REALMODE ? usdP(vu + (f.gasUsd || 0)) + ' with the fee'
            : same ? (nx ? '≈ ' : '≤ ') + amt(q.amount + (nx && f.maxNative > f.gasNative ? f.maxNative : f.gasNative)) + ' ' + q.asset + (vu + feeU > 0 ? ' ≈ ' + usdP(vu + feeU) : '')
            : amt(q.amount) + ' ' + q.asset + (f.gasNative > 0 ? ' + fee' : '') + (vu > 0 && (feeU > 0 || !(f.gasNative > 0)) ? ' ≈ ' + usdP(vu + feeU) : '');
          if (REALMODE && !nx && f.gasNative > 0 && feeU > 0) feeDd += ' ≈ ' + usdP(feeU);
          add(out, [cfPair(cfTok('You send', q.asset, q.chain, q.amount, vu, 'cf-pay'), cfTo(own ? own.name + ' · your account' : ct ? ct.name : '', q.to, nx)),
            cfNet(q.chain),
            cfRows([nx && q.from ? ['From', short(q.from), null, 'tw-mono'] : null,
              ['Network', chainName(q.chain), 'confirm-net'],
              ['Network fee', feeDd, 'confirm-fee'],
              nx && f.rate ? ['Fee rate', f.rate + ' sat/vB · ' + (f.level || 'normal') + ' · replace-by-fee on'] : null,
              nx && chainObj(q.chain) && chainObj(q.chain).memo ? ['Memo', q.memo ? q.memo.value + (q.memo.type === 'id' ? ' (ID)' : ' (text)') : 'none', 'confirm-memo', 'tw-mono'] : null,
              ['Total', totalTxt, 'confirm-total']]),
            nx ? h('div', { class: 'tw-notes', 'data-tw': 'confirm-notes' }, noteEls(q.notes)) : null,
            q.warnings && q.warnings.length ? h('div', { class: 'tw-notes' }, q.warnings.map(function (x) { return h('div', { class: 'tw-warn', role: 'status', text: x }); })) : null,
            firstSendWarn(q.chain),
            own ? null : h('div', { class: 'tw-warn', text: ct ? 'Saved contact “' + ct.name + '”, not one of your accounts. Sends cannot be undone.' : 'This address is not one of your accounts. Sends cannot be undone.' }), h('div', { class: 'tw-gap' }), msg,
            holdConfirm('Hold to send', 'Sending…', 'Send now', function () {
              return api.transferExecute(q.id).then(function (r) {
                if (r && r.ok) {
                  ctx.title('Sent'); loadBal(); rememberNet(q.chain || st.chain); markSent(q.chain || st.chain);
                  var ex = r.explorer && /^https:\/\//.test(r.explorer) ? h('a', { class: 'tw-empty-link', 'data-tw': 'tx-explorer', href: r.explorer, target: '_blank', rel: 'noopener noreferrer', text: 'View on the explorer' }) : null;
                  out.replaceChildren(result('Sent', amt(q.amount) + ' ' + q.asset + ' → ' + short(q.to), r.hash, function () { closeSheet(true); go('activity'); }, ex)); say('Sent ' + amt(q.amount) + ' ' + q.asset);
                }
                else if (r && r.code === 'UNCERTAIN') {
                  ctx.title('Status unknown'); loadBal();
                  out.replaceChildren(unknownResult(amt(q.amount) + ' ' + q.asset + ' → ' + short(q.to), r, function () { closeSheet(true); go('activity'); })); say('Send status unknown. Check Activity.');
                }
                else msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'exec-error', text: plainErr(r) }));
              });
            }, { progress: REALMODE ? 'Signing and sending. You can close this: the status bar at the bottom follows the send.' : 'Sending (demo, nothing leaves this page)…' })]);
          return out;
        });
      }
      var netC = netChip('Network', function () { return st.chain; }, function (id) { st.chain = id; st.asset = nativeOf(id); st.ac = null; drawExtras(); sync(); showAddr(); checkAddr(); requote(); });
      var qrNote = h('div', { 'data-tw': 'qr-note' });
      function applyQr(r) {
        var notes = [], amount = null;
        if (r.chainId) { var c = chains.filter(function (x) { return x.chainId === r.chainId; })[0]; if (c && liveChain(c.id)) { if (c.id !== st.chain) { st.chain = c.id; st.asset = nativeOf(c.id); netC.sync(); } } else notes.push('The code is for chain id ' + r.chainId + ', which is not a network in this wallet. Only the address was used: check the network.'); }
        if (r.token) { var t = (S.tokens[st.chain] || []).filter(function (x) { return x.address && x.address.toLowerCase() === r.token.toLowerCase(); })[0]; if (t) { st.asset = t.symbol; if (r.units) amount = unitsToDec(r.units, t.decimals); } else notes.push('The code asks for a token that is not in the list for ' + chainName(st.chain) + '. Only the address was used.'); }
        else if (r.wei) { st.asset = nativeOf(st.chain); amount = unitsToDec(r.wei, 18); }
        to.value = r.address; A.set(st.asset, st.chain); if (amount) A.setCoin(amount); if (fromChat) { fromChat.remove(); fromChat = null; }   // the address now comes from QR, not from chat
        qrNote.replaceChildren.apply(qrNote, notes.map(function (n) { return h('div', { class: 'tw-warn', role: 'status', text: n }); }));
        drawExtras(); sync(); showAddr(); requote(); toast('QR code read · check before sending'); say('QR code read. Address ' + short(r.address) + (amount ? ', amount ' + amount + ' ' + st.asset : ''));
      }
      scanB = REALMODE ? h('button', { type: 'button', class: 'tw-chip tw-scan-b', 'data-tw': 'send-scan', 'aria-label': 'Scan a QR code', onclick: function () { scanSheet(applyQr); } }, [icon('scan'), h('span', { text: 'Scan QR' })]) : null;
      if (P.to && (ADDR_RE.test(String(P.to)) || isNx(st.chain))) to.value = String(P.to);
      if (P.amount != null && num(P.amount) > 0) { A.set(st.asset, st.chain); A.setCoin(P.amount); }
      var fromChat = P.fromChat ? h('div', { class: 'tw-warn', role: 'status', 'data-tw': 'send-from-chat', style: 'margin-bottom:10px' }, 'Filled in from the chat' + (P.contact ? ' with your contact “' + P.contact + '”' : '') + '. Nothing is sent: check the address and the amount and confirm it yourself.') : null;
      drawExtras(); sync(); if (to.value) { showAddr(); checkAddr(); requote(); }
      add(v, [head('Send'), fromChat, h('div', { class: 'tw-net', style: 'margin-bottom:6px' }, [netC]),
        h('div', { class: 'tw-field' }, [h('div', { class: 'tw-label-row' }, [h('label', { text: 'To' }), scanB]), to, toHint]), qrNote, quick, A.el, memoBox, lvBox, fee, notesBox, mBox, h('div', { class: 'tw-gap' }), review,
        h('p', { class: 'tw-nfa', text: REALMODE ? 'Check the address: a send cannot be undone.' : 'Demo send between sample accounts. No seed phrase, no key import, nothing leaves this page.' })]);
      S.onData = function (k) { if (k === 'bal') A.set(st.asset, st.chain); if (k === 'wallets' || k === 'contacts') drawQuick(); if (k === 'prices') { A.unit(); if (st.q) fee.textContent = feeText(st.q); } };
      return v;
    }

    // ---------- receive ----------
    function qrSvg(seed) {
      var N = 25, x = hash32(seed) || 1, cells = [], i, j;
      function rnd() { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }
      function finder(r, c) { return (r < 7 && c < 7) || (r < 7 && c >= N - 7) || (r >= N - 7 && c < 7); }
      function sep(r, c) { return (r < 8 && c < 8) || (r < 8 && c >= N - 8) || (r >= N - 8 && c < 8); }
      for (i = 0; i < N; i++) for (j = 0; j < N; j++) {
        var on;
        if (finder(i, j)) { var rr = i >= N - 7 ? i - (N - 7) : i, cc = j >= N - 7 ? j - (N - 7) : j; on = rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4); }
        else if (sep(i, j)) on = false; else if (i === 6) on = j % 2 === 0; else if (j === 6) on = i % 2 === 0; else on = rnd() < 0.48;
        if (on) cells.push('M' + j + ' ' + i + 'h1v1h-1z');
      }
      var s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 25 25'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR placeholder, demo, not scannable'); s.setAttribute('shape-rendering', 'crispEdges');
      var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', cells.join('')); p.setAttribute('fill', '#05070a'); s.appendChild(p); return s;
    }
    // Receive: network family (EVM: one address for all EVM networks; Bitcoin / Solana / Tron / Stellar: their own), QR and a note on what can be sent here
    var RECV_NOTE = {
      bitcoin: 'Native SegWit (bc1q…). Receive only BTC on the Bitcoin network. Coins become spendable after one confirmation.',
      solana: 'Receives SOL and Solana tokens (USDC, USDT). Senders create your token account if it does not exist yet.',
      tron: 'Receives TRX and TRC-20 USDT on Tron. A brand-new address is activated by its first TRX transfer.',
      stellar: 'Receives XLM and USDC (Circle) on Stellar. A new account needs at least 1 XLM first; USDC also needs a trustline. No memo is needed for your own wallet.'
    };
    function viewReceive() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Receive' }), box = h('div');
      var fams = [{ id: 'evm', name: 'EVM' }].concat(nxLive());
      var sel = S.params.net && fams.some(function (f) { return f.id === S.params.net; }) ? S.params.net : isNx(S.chain) ? S.chain : 'evm';
      var chipsEl = fams.length > 1 ? h('div', { class: 'tw-chips tw-recv-nets', role: 'radiogroup', 'aria-label': 'Network family', 'data-tw': 'recv-nets' }) : null;
      function drawChips() {
        if (!chipsEl) return;
        chipsEl.replaceChildren.apply(chipsEl, fams.map(function (f) {
          return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'data-tw': 'recv-net', 'data-net': f.id, 'aria-checked': sel === f.id ? 'true' : 'false', tabindex: sel === f.id ? '0' : '-1',
            onclick: function () { if (sel === f.id) return; sel = f.id; drawChips(); draw(); var b = chipsEl.querySelector('[data-net="' + f.id + '"]'); if (b) b.focus(); } }, [f.id === 'evm' ? mini(chainObj('ethereum') || { id: 'evm', name: 'EVM' }) : ecoIcon(f.id), h('span', { text: f.name })]);
        }));
      }
      function draw() {
        var w = curWallet();
        if (!w) { box.replaceChildren(skel(3)); return; }
        var nx = sel !== 'evm', a = nx ? addrOn(w, sel) : w.address, nm = nx ? chainName(sel) : '';
        if (!a) { box.replaceChildren(skel(3)); return; }
        box.replaceChildren.apply(box, [h('p', { class: 'tw-muted', 'data-tw': 'recv-for', style: 'margin:0;text-align:center;font-size:13.5px', title: REALMODE && !nx ? evmChains().map(function (c) { return c.name; }).join(', ') : null, text: nx ? w.name + ' · your ' + nm + ' address' : w.name + ' · same address on all EVM networks' }),
          !nx && REALMODE ? h('details', { class: 'tw-recv-list', 'data-tw': 'recv-nets-list' }, [h('summary', { text: 'Which networks?' }), h('small', { text: evmChains().map(function (c) { return c.name; }).join(' · ') })]) : null,
          h('div', { class: 'tw-qr', 'data-net': sel }, [REALMODE && root.TidemarkQR ? root.TidemarkQR(a) : qrSvg(a), h('span', { class: 'tw-qr-tag', 'data-tw': 'qr-tag', text: REALMODE ? '' : 'DEMO · not scannable', hidden: REALMODE })]),
          h('div', { class: 'tw-addr-full', 'data-tw': 'recv-addr', 'data-net': sel, text: a }), h('div', { class: 'tw-gap' }),
          h('button', { type: 'button', class: 'tw-btn is-main is-wide', 'data-tw': 'recv-copy', onclick: function () { copy(a, (nx ? nm + ' address' : 'Address')); } }, [icon('copy'), h('span', { text: 'Copy ' + (nx ? nm + ' address' : 'address') })]),
          !nx && canFaucet() ? h('div', { class: 'tw-gap' }) : null,
          !nx && canFaucet() ? h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'recv-faucet', onclick: function () { faucetSheet(S.chain !== 'all' ? S.chain : null); } }, [icon('drop'), h('span', { text: 'Get test ETH' })]) : null,
          nx ? h('div', { class: 'tw-note', role: 'note', 'data-tw': 'recv-note', style: 'margin-top:12px', text: RECV_NOTE[sel] || '' }) : null,
          h('p', { class: 'tw-nfa', text: REALMODE ? (nx ? 'Mainnet · real funds. Send only ' + nm + ' coins to this address: coins from another network are lost.' : 'EVM networks only. Coins sent on any other network will not appear here.') : 'Sample address made by the demo. Do not send real funds to it.' })].filter(Boolean));
      }
      drawChips(); draw(); S.onData = function (k) { if (k === 'wallets' || k === 'state') draw(); };
      add(v, [head('Receive'), chipsEl, chipsEl ? h('div', { class: 'tw-gap' }) : null, box]); return v;
    }
    function viewBuy() {
      return h('section', { class: 'tw-view', 'aria-label': 'Buy' }, [head('Buy'),
        h('div', { class: 'tw-empty', style: 'padding-top:30px' }, [h('div', { class: 'tw-okmark', style: 'border-style:dashed' }, icon('buy')), h('b', { style: 'color:var(--tw-text);font-size:17px', text: 'Buying with a card is not in this demo.' }),
          h('span', { text: 'A real wallet would open a payment provider here. This page takes no payment and asks for no card.' }), btn('Back home', function () { go('home'); }, 'is-small')]),
        h('p', { class: 'tw-nfa', style: 'text-align:center', text: 'Sample prices only.' })]);
    }

    // ---------- agent card ----------
    function viewAgent() {
      var id = S.params.id, v = h('section', { class: 'tw-view', 'aria-label': 'Agent' });
      var sitesBox = h('div', { 'data-tw': 'sites' });
      var title = h('h2'), stEl = h('span'), gBox = h('div'), swBox = h('div'), chartBox = h('div'), listBox = h('ul', { class: 'tw-list' }), srcBox = h('div'), logBox = h('div'), verdict = h('div', { 'aria-live': 'polite' });
      var lineIn = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', 'aria-label': 'Daily line in USD', 'data-tw': 'line-in' });
      var apIn = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', 'aria-label': 'Ask me above, USD', 'data-tw': 'ap-in' });
      var lineHint = h('div', { class: 'tw-hint', role: 'alert' }), apHint = h('div', { class: 'tw-hint', role: 'alert' });
      // ---- rails v2: template, limits (transaction, week, month), working hours, temporary access, lighthouse timer, report ----
      var tplBox = h('div', { 'data-tw': 'tpl' }), accBox = h('div', { 'data-tw': 'access' }), hoursBox = h('div', { 'data-tw': 'hours' }), lockBox = h('div', { 'data-tw': 'timelock' }), repBox = h('div', { 'data-tw': 'report' });
      var accLeft = h('span', { class: 'tw-mono', 'data-tw': 'access-left' });
      function optIn(aria, tw) { return h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', placeholder: 'off', 'aria-label': aria, 'data-tw': tw }); }
      var ptxIn = optIn('Per payment limit, USD (empty = off)', 'ptx-in'), wkIn = optIn('Week line, USD (empty = off)', 'week-in'), moIn = optIn('Month line, USD (empty = off)', 'month-in');
      var ptxHint = h('div', { class: 'tw-hint', role: 'alert' }), wkHint = h('div', { class: 'tw-hint', role: 'alert' }), moHint = h('div', { class: 'tw-hint', role: 'alert' }), hrHint = h('div', { class: 'tw-hint', role: 'alert' });
      var wkSpent = h('small', { class: 'tw-muted', 'data-tw': 'week-spent' }), moSpent = h('small', { class: 'tw-muted', 'data-tw': 'month-spent' });
      function saveOpt(b, inp, key, hint) {
        var t = inp.value.trim(), val = t === '' || t === '0' ? null : num(t);
        if (val !== null && !(val > 0)) { hint.textContent = 'Use an amount above zero, or leave it empty to turn it off.'; hint.className = 'tw-hint is-bad'; return; }
        run(b, function () { var p = {}; p[key] = val; return api.updateAgent(id, p); }, function (r) { if (r && r.ok) { hint.textContent = val === null ? 'Off.' : 'Saved.'; hint.className = 'tw-hint is-ok'; } else { hint.textContent = plainErr(r); hint.className = 'tw-hint is-bad'; } });
      }
      var ptxSave = btn('Save', function () { saveOpt(ptxSave, ptxIn, 'perTxLimit', ptxHint); }, 'is-small'), wkSave = btn('Save', function () { saveOpt(wkSave, wkIn, 'weekLine', wkHint); }, 'is-small'), moSave = btn('Save', function () { saveOpt(moSave, moIn, 'monthLine', moHint); }, 'is-small');
      [[ptxIn, ptxSave], [wkIn, wkSave], [moIn, moSave]].forEach(function (p) { p[0].addEventListener('keydown', function (e) { if (e.key === 'Enter') p[1].click(); }); });
      var hFrom = h('input', { class: 'tw-in tw-mono', type: 'time', 'aria-label': 'Works from (your local time)', 'data-tw': 'hours-from', value: '09:00' }), hTo = h('input', { class: 'tw-in tw-mono', type: 'time', 'aria-label': 'Works until (your local time)', 'data-tw': 'hours-to', value: '21:00' });
      var hSave = btn('Save hours', function () {
        if (!hFrom.value || !hTo.value || hFrom.value === hTo.value) { hrHint.textContent = 'Pick two different times.'; hrHint.className = 'tw-hint is-bad'; return; }
        run(hSave, function () { return api.updateAgent(id, { hours: { from: hFrom.value, to: hTo.value } }); }, function (r) { if (r && r.ok) { hrHint.textContent = 'Saved. Outside these hours every request is refused.'; hrHint.className = 'tw-hint is-ok'; } else { hrHint.textContent = plainErr(r); hrHint.className = 'tw-hint is-bad'; } });
      }, 'is-small');
      hSave.setAttribute('data-tw', 'hours-save');
      var ACC = [['1h', '1 hour'], ['1d', '1 day'], ['7d', '7 days'], ['forever', 'until I stop']], LOCKS = [[10, '10 s'], [30, '30 s'], [60, '60 s'], [300, '5 min']];
      function leftText(ms) { var m = Math.ceil(ms / 60000); if (ms <= 0) return 'ended'; if (ms < 60000) return Math.ceil(ms / 1000) + ' s left'; if (m < 60) return m + ' min left'; var hh = Math.floor(m / 60); return hh < 48 ? hh + ' h ' + (m % 60) + ' min left' : Math.floor(hh / 24) + ' d ' + (hh % 24) + ' h left'; }
      function tickAccess() { var a = A_(); if (!a) return; if (a.accessUntil == null) accLeft.textContent = a.pausedBy === 'expired' ? 'ended · paused' : 'no end · until you stop it'; else accLeft.textContent = leftText(a.accessUntil - Date.now()) + ' · until ' + new Date(a.accessUntil).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); }
      every(tickAccess, 1000);
      function radios(group, list, cur, fn, tw) {
        return h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': group }, list.map(function (x) { return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': cur === x[0] ? 'true' : 'false', 'data-tw': tw + '-' + x[0], text: x[1], onclick: function () { fn(x[0]); } }); }));
      }
      function upd(p, okMsg) { return Promise.resolve(api.updateAgent(id, p)).then(function (r) { if (r && r.ok) { if (okMsg) say(okMsg); } else toast(plainErr(r)); return r; }); }
      function drawRails2(a) {
        if (!RAILS2) return;
        var dis = !!a.killed, T = S.templates || [];
        var tchips = T.map(function (t) { return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': a.template === t.id ? 'true' : 'false', 'data-tw': 'tpl-' + t.id, disabled: dis, text: t.label,
          onclick: function () { upd({ template: t.id }, t.label + ' rails').then(function (r) { if (r && r.ok) { lineIn.value = String(t.dailyLine); apIn.value = String(t.approveAbove); ptxIn.value = String(t.perTxLimit); } }); } }); });
        tchips.push(h('span', { class: 'tw-chip is-static', role: 'radio', 'aria-disabled': 'true', 'aria-checked': a.template === 'custom' ? 'true' : 'false', 'data-tw': 'tpl-custom', text: 'Custom' }));
        var cur = T.filter(function (t) { return t.id === a.template; })[0];
        tplBox.replaceChildren(h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Rails template' }, tchips),
          h('p', { 'data-tw': 'tpl-note', text: cur ? cur.label + ': line ' + usd(cur.dailyLine) + ' a day, ask above ' + usd(cur.approveAbove) + ', at most ' + usd(cur.perTxLimit) + ' a payment, swaps ' + (cur.canSwap ? 'on (USDC and the native coin)' : 'off') + '.' : 'Custom: your own numbers. Pick a template to start again from it.' }));
        accBox.replaceChildren(radios('Access for', ACC, a.accessUntil == null && a.pausedBy !== 'expired' ? 'forever' : (a.accessFor || ''), function (k) { upd({ accessFor: k }, 'Access: ' + k); }, 'acc'),
          h('div', { class: 'tw-access' }, [h('span', { class: 'tw-k', text: 'Access' }), accLeft]),
          h('p', { text: 'Pauses itself when the time is up.' }));
        tickAccess();
        var on = !!a.hours;
        if (a.hours && !hoursBox.contains(document.activeElement)) { hFrom.value = a.hours.from; hTo.value = a.hours.to; }
        var hsw = switchEl('Working hours', on, function (v) { if (!v) upd({ hours: null }, 'Working hours off'); else upd({ hours: { from: hFrom.value || '09:00', to: hTo.value || '21:00' } }, 'Working hours on'); }, 'hours-on');
        hsw.disabled = dis;
        hoursBox.replaceChildren(); add(hoursBox, [h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'Working hours' }), h('small', { text: on ? 'Works ' + a.hours.from + '–' + a.hours.to + ' your time.' : 'Off: works any time.' })]), hsw]),
          on ? h('div', { class: 'tw-inline tw-hours' }, [h('div', { class: 'tw-field' }, [h('label', { text: 'From' }), hFrom]), h('div', { class: 'tw-field' }, [h('label', { text: 'Until' }), hTo]), hSave]) : null, on ? hrHint : null]);
        [hFrom, hTo, hSave, ptxIn, wkIn, moIn, ptxSave, wkSave, moSave].forEach(function (x) { x.disabled = dis; });
        var r2 = function (n) { return n == null ? '' : String(n); };
        if (!hoursBox.contains(document.activeElement) && document.activeElement !== ptxIn && document.activeElement !== wkIn && document.activeElement !== moIn) { ptxIn.value = r2(a.perTxLimit); wkIn.value = r2(a.weekLine); moIn.value = r2(a.monthLine); }
        wkSpent.textContent = 'spent this week ' + usd(a.spentWeek || 0) + (a.weekLine != null ? ' of ' + usd(a.weekLine) : '') + ' · resets Monday 00:00 UTC';
        moSpent.textContent = 'spent this month ' + usd(a.spentMonth || 0) + (a.monthLine != null ? ' of ' + usd(a.monthLine) : '') + ' · resets on the 1st, 00:00 UTC';
        lockBox.replaceChildren(h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Time to answer' }), radios('Time to answer', LOCKS, a.timelockSec || 60, function (k) { upd({ timelockSec: k }, 'Time-lock ' + k + ' s'); }, 'lock'));
        drawReport();
      }
      var repSeq = 0;
      function drawReport() {
        if (!RAILS2) return; var my = ++repSeq;
        Promise.resolve(api.agentReport(id)).then(function (r) {
          if (dead || my !== repSeq || !r || !r.ok) return;
          var max = Math.max.apply(null, r.days.map(function (d) { return d.usd; }).concat([1])), W = 280, H = 96, bw = 28, gap = (W - bw * 7) / 6;
          var svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'tw-bars'); svg.setAttribute('role', 'img');
          svg.setAttribute('aria-label', 'Spend by day, last 7 days: ' + r.days.map(function (d) { return d.day.slice(5) + ' ' + usd(d.usd); }).join(', '));
          function el(n, at, t) { var e = document.createElementNS(SVGNS, n); for (var k in at) e.setAttribute(k, String(at[k])); if (t != null) e.textContent = t; svg.appendChild(e); return e; }
          el('line', { x1: 0, x2: W, y1: 72.5, y2: 72.5, class: 'tw-bars-base' });
          r.days.forEach(function (d, i) {
            var hgt = d.usd > 0 ? Math.max(2, Math.round(d.usd / max * 56)) : 0, x = i * (bw + gap), today = i === 6;
            if (hgt) el('rect', { x: x.toFixed(1), y: 72 - hgt, width: bw, height: hgt, rx: 3, class: 'tw-bars-bar' + (today ? ' is-today' : ''), 'data-tw': 'bar', 'data-usd': d.usd });
            else el('rect', { x: x.toFixed(1), y: 71, width: bw, height: 1, class: 'tw-bars-zero', 'data-tw': 'bar', 'data-usd': 0 });
            if (d.usd > 0) el('text', { x: (x + bw / 2).toFixed(1), y: 68 - hgt, 'text-anchor': 'middle', class: 'tw-bars-val' }, d.usd >= 100 ? Math.round(d.usd) : Math.round(d.usd * 10) / 10);
            el('text', { x: (x + bw / 2).toFixed(1), y: 88, 'text-anchor': 'middle', class: 'tw-bars-day' + (today ? ' is-today' : '') }, today ? 'today' : new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }));
          });
          var topEl = r.top.length ? h('ol', { class: 'tw-top3', 'data-tw': 'top3' }, r.top.map(function (t) { return h('li', {}, [h('span', { class: 'tw-li-main' }, [h('b', { text: t.label || short(t.to) }), h('small', { class: 'tw-mono', text: short(t.to) + ' · ' + t.n + (t.n === 1 ? ' payment' : ' payments') })]), h('b', { class: 'tw-mono', text: usd(t.usd) })]); }))
            : h('p', { text: 'No payments yet.' });
          var RN = ['switch', 'chart', 'sounding', 'buoy', 'lighthouse', 'funds'];
          var refEl = h('div', { class: 'tw-refusals', 'data-tw': 'refusals' }, RN.map(function (k) { var n = r.refusals[k] || 0; return h('span', { class: 'tw-ref' + (n ? ' is-hit' : ''), 'data-rail': k }, [h('span', { class: 'tw-rail', text: RAIL_NAME[k] || k }), h('b', { class: 'tw-mono', text: String(n) })]); }));
          repBox.replaceChildren(h('div', { class: 'tw-rep-sum' }, [h('span', {}, ['7 days ', h('b', { 'data-tw': 'total7', text: usd(r.total7) })]), h('span', { text: r.refusedTotal + (r.refusedTotal === 1 ? ' refusal' : ' refusals') })]), svg,
            h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Top recipients' }), topEl, h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Refusals by rail (all time)' }), refEl);
        });
      }
      function A_() { return (S.agents || []).filter(function (a) { return a.id === id; })[0]; }
      function saveNum(b, inp, key, hint) {
        var oldV = (A_() || {})[key]; hint.removeAttribute('data-was');
        run(b, function () { var p = {}; p[key] = num(inp.value); return api.updateAgent(id, p); }, function (r) { if (r && r.ok) { hint.textContent = 'Saved.'; hint.className = 'tw-hint is-ok'; wasNow(hint, oldV, num(inp.value)); } else { hint.textContent = plainErr(r); hint.className = 'tw-hint is-bad'; } });
      }
      var lineSave = btn('Save', function () { saveNum(lineSave, lineIn, 'dailyLine', lineHint); }, 'is-small');
      var apSave = btn('Save', function () { saveNum(apSave, apIn, 'approveAbove', apHint); }, 'is-small');
      // add address
      var aLabel = h('input', { class: 'tw-in', placeholder: 'Label, e.g. data-feed', maxlength: '30', 'aria-label': 'Address label' });
      var aAddr = h('input', { class: 'tw-in tw-mono', placeholder: '0x…', 'aria-label': 'Address to allow', spellcheck: 'false' });
      var aChain = h('select', { class: 'tw-in', 'aria-label': 'Network for this address' }, chains.map(function (c) { return h('option', { value: c.id, text: c.name }); }));
      var aHint = h('div', { class: 'tw-hint', role: 'alert' });
      var aBtn = btn('Add to chart', function () {
        if (!ADDR_RE.test(aAddr.value.trim())) { aHint.textContent = 'That is not a valid address (0x and 40 letters or digits).'; aHint.className = 'tw-hint is-bad'; return; }
        run(aBtn, function () { return api.addAllowed(id, { chain: aChain.value, address: aAddr.value.trim(), label: aLabel.value }); }, function (r) { if (r && r.ok) { aAddr.value = ''; aLabel.value = ''; aHint.textContent = 'Added.'; aHint.className = 'tw-hint is-ok'; } else { aHint.textContent = plainErr(r); aHint.className = 'tw-hint is-bad'; } });
      }, 'is-small');
      // try a payment
      var tAmt = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', value: '12', 'aria-label': 'Test payment amount, USDC', 'data-tw': 'try-amt' });
      var tTo = h('select', { class: 'tw-in', 'aria-label': 'Pay to', 'data-tw': 'try-to' });
      var tNet = h('select', { class: 'tw-in', 'aria-label': 'Network', 'data-tw': 'try-net' }, agentNets().map(function (c) { return h('option', { value: c.id, text: c.name }); }));
      var tSrc = switchEl('With a price source', true, function () { }, 'try-src');
      // try a swap (the agent proposes a swap through the rails)
      var swapsBox = h('div', { 'data-tw': 'agent-swaps' }), x402Box = h('div', { 'data-tw': 'agent-x402' }), CAN_X402 = REALMODE || typeof api.siteX402 === 'function';
      var sFrom = h('select', { class: 'tw-in', 'aria-label': 'Swap from', 'data-tw': 'try-swap-from' }), sTo = h('select', { class: 'tw-in', 'aria-label': 'Swap to', 'data-tw': 'try-swap-to' });
      var sAmt = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', value: '5', 'aria-label': 'Swap amount, in the coin it gives', 'data-tw': 'try-swap-amt' });
      var sBtn = h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'try-swap', text: 'Agent proposes this swap', onclick: function () {
        run(sBtn, function () { return api.agentSwap({ agentId: id, chain: tNet.value, from: sFrom.value, to: sTo.value, amount: num(sAmt.value), source: tSrc.getAttribute('aria-checked') === 'true' ? (REALMODE ? 'pool quote' : 'pool quote (demo)') : null, what: 'test swap' }); }, showVerdict);
      } });
      function fillSwapSel() {
        var syms = (S.tokens[tNet.value] || []).map(function (t) { return t.symbol; }), f = sFrom.value, t = sTo.value;
        [sFrom, sTo].forEach(function (s) { s.replaceChildren.apply(s, syms.map(function (x) { return h('option', { value: x, text: x }); })); });
        sFrom.value = syms.indexOf(f) >= 0 ? f : (syms.indexOf('USDC') >= 0 ? 'USDC' : syms[0] || '');
        sTo.value = syms.indexOf(t) >= 0 && t !== sFrom.value ? t : (nativeOf(tNet.value) !== sFrom.value ? nativeOf(tNet.value) : syms[1] || '');
      }
      tNet.addEventListener('change', fillSwapSel);
      function swapSetOf(a) { var nat = a.chains.map(nativeOf).filter(function (x, i, l) { return l.indexOf(x) === i; }); return a.swapTokens && a.swapTokens.length ? a.swapTokens.slice() : ['USDC'].concat(nat); }
      // x402: the agent may pay HTTP APIs that answer 402, through the same rails; a new API waits for you, "Always allow" adds it here
      function drawX402(a) {
        if (!CAN_X402) return;
        var sw = switchEl('API payments (x402)', !!a.canX402, function (on) { Promise.resolve(api.updateAgent(id, { canX402: on })).then(function (r) { if (r && r.ok) say(a.name + (on ? ': API payments on' : ': API payments off')); else toast(plainErr(r)); }); }, 'can-x402');
        sw.disabled = !!a.killed;
        var list = a.x402Apis || [];
        var chips = h('div', { class: 'tw-chips', role: 'group', 'aria-label': 'APIs this agent may pay', 'data-tw': 'x402-apis' }, list.length ? list.map(function (d) {
          return h('button', { type: 'button', class: 'tw-chip', 'aria-pressed': 'true', 'data-tw': 'x402-api', 'data-api': d, disabled: a.killed, 'aria-label': d + ': allowed. Remove',
            onclick: function () { Promise.resolve(api.updateAgent(id, { x402Apis: list.filter(function (x) { return x !== d; }) })).then(function (r) { if (!r || !r.ok) toast(plainErr(r)); }); } }, [h('span', { class: 'tw-mono', text: d }), h('span', { class: 'tw-chip-x', 'aria-hidden': 'true', text: '×' })]);
        }) : [h('small', { class: 'tw-muted', text: 'None yet: the first payment to an API waits for you.' })]);
        var inp = h('input', { class: 'tw-in tw-mono', placeholder: 'api.example.com', 'aria-label': 'Allow an API by its host name', 'data-tw': 'x402-add-in', autocomplete: 'off', spellcheck: 'false' });
        var addB = btn('Allow', function () {
          var d = String(inp.value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!d) return;
          Promise.resolve(api.updateAgent(id, { x402Apis: list.concat([d]) })).then(function (r) { if (r && r.ok) { inp.value = ''; toast('Allowed: ' + d); } else toast(plainErr(r)); });
        }, 'is-small'); addB.setAttribute('data-tw', 'x402-add');
        x402Box.replaceChildren(
          h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'API payments (x402)' }), h('small', { text: a.canX402 ? 'Pays APIs that ask for USDC, through the same lines and limits. Nothing else is signed.' : 'Off: API payment requests are refused.' })]), sw]),
          h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Allowed APIs' }), chips,
          h('div', { class: 'tw-inline', style: 'margin-top:8px' }, [h('div', { class: 'tw-field' }, inp), addB]),
          h('p', { text: 'A payment to an API not on this list waits for you, with "Always allow this API". Signed for that amount and payee only, valid 5 minutes.' }));
      }
      function drawSwaps(a) {
        if (!canAgentSwap) return;
        var eff = swapSetOf(a), all = [];
        a.chains.forEach(function (c) { (S.tokens[c] || []).forEach(function (t) { if (!all.some(function (x) { return x.symbol === t.symbol; })) all.push({ symbol: t.symbol, chain: c, logo: t.logo }); }); });
        var sw = switchEl('Can swap', !!a.canSwap, function (on) { Promise.resolve(api.updateAgent(id, { canSwap: on })).then(function (r) { if (r && r.ok) say(a.name + (on ? ': swaps on' : ': swaps off')); else toast(plainErr(r)); }); }, 'can-swap');
        sw.disabled = !!a.killed;
        var chips = h('div', { class: 'tw-chips', role: 'group', 'aria-label': 'Coins this agent may swap' }, all.slice(0, 24).map(function (t) {
          var on = eff.indexOf(t.symbol) >= 0;
          return h('button', { type: 'button', class: 'tw-chip tw-chip-tok', 'aria-pressed': on ? 'true' : 'false', 'data-tw': 'swap-tok', 'data-sym': t.symbol, disabled: a.killed, 'aria-label': t.symbol + (on ? ': allowed. Remove' : ': not allowed. Allow'),
            onclick: function () { var next = on ? eff.filter(function (x) { return x !== t.symbol; }) : eff.concat([t.symbol]); Promise.resolve(api.updateAgent(id, { swapTokens: next })).then(function (r) { if (!r || !r.ok) toast(plainErr(r)); }); } },
            [tcoin(t.symbol, t.chain, 'xs', t.logo), h('span', { text: t.symbol })]);
        }));
        swapsBox.replaceChildren(
          h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'Can swap' }), h('small', { text: a.canSwap ? 'Swaps pass the same rails.' : 'Off: swaps are refused.' })]), sw]),
          h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Coins it may swap' + (a.swapTokens && a.swapTokens.length ? '' : ' · default: USDC and the native coin') }), chips,
          h('p', { title: TRADING ? 'Slippage: up to the max in Trading limits (default 0.5 %).' : 'Slippage is fixed at 0.5 %.', text: 'Only these coins. Counts on the daily budget.' }));
      }
      // ---- trading rails (Trading group): they only add refusals; lines, chart and lighthouse above work as before ----
      var trBox = h('div', { 'data-tw': 'trading' }), trIn = {}, trHint = {}, trSaves = {};
      var TR = [
        ['maxSlippageBps', 'Max slippage, %', 'SLIPPAGE_LIMIT', 'The agent may ask for up to this per swap. Default 0.5 %.', true, function (x) { return Math.round(x * 100); }, function (x) { return x / 100; }],
        ['positionLimitPct', 'Position limit, % of its portfolio', 'POSITION_LIMIT', 'After a swap one coin is at most this share of the coins this agent trades. USDC is never limited.'],
        ['tradeDailyUsd', 'Daily trade volume, USD', 'TRADE_VOLUME_REACHED', 'Swaps only, resets 00:00 UTC. Swaps still count on the daily line together with payments.'],
        ['drawdownPct', 'Drawdown stop, %', 'DRAWDOWN_STOP', 'If the coins this agent trades fall this much in 24 h (DefiLlama prices), it pauses itself.'],
        ['deviationPct', 'Pool price guard, %', 'PRICE_DEVIATION', 'A pool quote further than this from the DefiLlama price is refused.', true],
        ['orderAutoUsd', 'Orders without approval, up to USD', null, 'Orders up to this size (and your Ask me above) start without asking you. Empty: every order waits for you.']
      ];
      TR.forEach(function (r) {
        trIn[r[0]] = h('input', { class: 'tw-in tw-mono', inputmode: 'decimal', placeholder: r[4] ? '' : 'off', 'aria-label': r[1], 'data-tw': 'tr-' + r[0] }); trHint[r[0]] = h('div', { class: 'tw-hint', role: 'alert' });
        var b = btn('Save', function () { trSave(b, r); }, 'is-small'); b.setAttribute('data-tw', 'tr-save-' + r[0]); trSaves[r[0]] = b;
        trIn[r[0]].addEventListener('keydown', function (e) { if (e.key === 'Enter') b.click(); });
      });
      function trSave(b, r) {
        var t = trIn[r[0]].value.trim(), val = t === '' || t === '0' ? null : num(t), hint = trHint[r[0]];
        if (val === null && r[4]) { hint.textContent = 'This one cannot be off. Use a number above zero.'; hint.className = 'tw-hint is-bad'; return; }
        if (val !== null && !(val > 0)) { hint.textContent = 'Use a number above zero, or leave it empty to turn it off.'; hint.className = 'tw-hint is-bad'; return; }
        run(b, function () { var p = {}; p[r[0]] = val !== null && r[5] ? r[5](val) : val; return api.updateAgent(id, p); }, function (res) { if (res && res.ok) { hint.textContent = val === null ? 'Off.' : 'Saved.'; hint.className = 'tw-hint is-ok'; } else { hint.textContent = plainErr(res); hint.className = 'tw-hint is-bad'; } });
      }
      var pairsIn = h('input', { class: 'tw-in tw-mono', placeholder: 'any pair, e.g. ETH/USDC', 'aria-label': 'Allowed pairs', 'data-tw': 'tr-pairs', spellcheck: 'false' }), pairsHint = h('div', { class: 'tw-hint', role: 'alert' });
      var pairsSave = btn('Save', function () { run(pairsSave, function () { return api.updateAgent(id, { pairs: pairsIn.value.trim() }); }, function (res) { if (res && res.ok) { pairsHint.textContent = pairsIn.value.trim() ? 'Saved. Other pairs are refused.' : 'Any pair on the swap list.'; pairsHint.className = 'tw-hint is-ok'; } else { pairsHint.textContent = plainErr(res); pairsHint.className = 'tw-hint is-bad'; } }); }, 'is-small');
      pairsSave.setAttribute('data-tw', 'tr-save-pairs');
      pairsIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') pairsSave.click(); });
      var COOL = [[0, 'off'], [60, '1 min'], [300, '5 min'], [900, '15 min'], [3600, '1 h']], NOREF = [['auto', 'auto'], ['refuse', 'refuse'], ['allow', 'allow']];
      function drawTrading(a) {
        if (!TRADING || !canAgentSwap) return;
        if (!trBox.contains(document.activeElement)) { TR.forEach(function (r) { var v0 = a[r[0]]; trIn[r[0]].value = v0 == null ? '' : String(r[6] ? r[6](v0) : v0); }); pairsIn.value = (a.pairs || []).join(', '); }
        var dis = !!a.killed; TR.forEach(function (r) { trIn[r[0]].disabled = dis; trSaves[r[0]].disabled = dis; }); pairsIn.disabled = dis; pairsSave.disabled = dis;
        var row = function (r) { return [h('div', { class: 'tw-k tw-k-i', style: 'margin-top:12px', title: r[3] }, [h('span', { text: r[1] }), h('span', { class: 'tw-i-tip', 'aria-label': r[3], role: 'img' }, icon('info'))]), h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, trIn[r[0]]), trSaves[r[0]]]), trHint[r[0]]]; };
        var kids = [];
        if (a.paused && a.pausedBy === 'drawdown') kids.push(h('div', { class: 'tw-verdict is-refused', role: 'alert', 'data-tw': 'drawdown-alert' }, [h('b', { text: 'Paused: its coins fell ' + (a.drawdownHit || a.drawdownPct) + ' % in 24 h' })]));
        kids.push(h('p', { text: 'Extra limits for swaps, plans and orders.' }),
          h('small', { class: 'tw-muted', 'data-tw': 'tr-traded', text: 'traded today ' + usd(a.tradeToday || 0) + (a.tradeDailyUsd != null ? ' of ' + usd(a.tradeDailyUsd) : '') + (a.lastTradeAt ? ' · last trade ' + ago(a.lastTradeAt) : '') }));
        TR.slice(0, 3).forEach(function (r) { kids = kids.concat(row(r)); });
        kids.push(h('div', { class: 'tw-k', style: 'margin-top:12px', text: 'Cooldown between trades' }), radios('Cooldown between trades', COOL, a.cooldownSec || 0, function (k) { upd({ cooldownSec: k || null }, k ? 'Cooldown ' + k + ' s' : 'Cooldown off'); }, 'cool'));
        kids.push(h('div', { class: 'tw-k', style: 'margin-top:12px', text: 'Allowed pairs', title: 'ETH/USDC allows both directions. Empty: any pair on the swap list.' }), h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, pairsIn), pairsSave]), pairsHint);
        TR.slice(3).forEach(function (r) { kids = kids.concat(row(r)); });
        kids.push(h('div', { class: 'tw-k', style: 'margin-top:12px', text: 'No market price', title: 'auto: refuse on mainnets, allow on test networks.' }), radios('No reference price', NOREF, a.noRefPrice || 'auto', function (k) { upd({ noRefPrice: k }, 'No reference price: ' + k); }, 'noref'));
        trBox.replaceChildren.apply(trBox, kids);
      }
      // ---- card tabs: Rails (as before) · Plans & orders · Report (P&L) ----
      var tab = (S.params && S.params.tab) || 'rails', railsPane = h('div', { 'data-tw': 'agent-rails' }), plansPane = h('div', { 'data-tw': 'agent-plans', hidden: true }), reportPane = h('div', { 'data-tw': 'agent-report', hidden: true }), pnl = null;
      var tabsEl = TRADING ? h('div', { class: 'tw-tabs', role: 'tablist', 'aria-label': 'Agent card' }) : null;
      function tradeCount() { return (S.plans || []).concat(S.orders || []).filter(function (x) { return x.agentId === id && (x.status === 'pending' || x.status === 'active' || x.status === 'paused'); }).length; }
      function drawTabs() {
        if (!tabsEl) return; var np = tradeCount();
        tabsEl.replaceChildren.apply(tabsEl, [['rails', 'Rails'], ['plans', 'Plans' + (np ? ' · ' + np : '')], ['report', 'Report']].map(function (t) { return h('button', { type: 'button', role: 'tab', class: 'tw-tab', 'aria-selected': tab === t[0] ? 'true' : 'false', 'data-tw': 'agent-tab-' + t[0], text: t[1], onclick: function () { setTab(t[0]); } }); }));
      }
      function setTab(t) {
        tab = t; railsPane.hidden = t !== 'rails'; plansPane.hidden = t !== 'plans'; reportPane.hidden = t !== 'report'; drawTabs();
        if (t === 'plans') drawPlansPane();
        if (t === 'report') { if (!pnl) { pnl = pnlPane(id); reportPane.replaceChildren(pnl.el); } else pnl.draw(); }
      }
      function drawPlansPane() { if (TRADING) plansPane.replaceChildren.apply(plansPane, [h('p', { class: 'tw-muted tw-trade-honest', 'data-tw': 'trade-honest', text: TRADE_HONEST })].concat(tradeGroups(id))); }
      var stranger = '0x' + (function () { var s = '', x = hash32(id + 'stranger') || 7; for (var i = 0; i < 40; i++) { x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0; s += (x % 16).toString(16); } return s; })();
      var tBtn = h('button', { type: 'button', class: 'tw-btn is-main is-wide', 'data-tw': 'try-go', text: 'Agent proposes this payment', onclick: function () {
        var a = A_(); if (!a) return; var toV = tTo.value === 'stranger' ? stranger : (a.allowlist[+tTo.value] || {}).address;
        run(tBtn, function () { return api.agentPropose({ agentId: id, type: 'pay', chain: tNet.value, asset: 'USDC', amount: num(tAmt.value), to: toV, source: tSrc.getAttribute('aria-checked') === 'true' ? (REALMODE ? 'price feed' : 'price feed (demo)') : null, what: 'test payment' }); }, showVerdict);
      } });
      var RAIL = { buoy: ['buoy', 'Daily limit reached'], chart: ['chart', 'Not on its list'], sounding: ['sounding', 'No price source'], 'switch': ['switch', 'Agent is off'], lighthouse: ['lighthouse', 'Waits for you'], funds: ['funds', 'Not enough funds'] };
      var CODE = { TOKEN_NOT_ALLOWED: 'Coin not on the swap list', NO_QUOTE: 'No quote', PER_TX_LIMIT: 'Above the per-payment limit', WEEK_LINE_REACHED: 'Week line reached', MONTH_LINE_REACHED: 'Month line reached', OUTSIDE_HOURS: 'Outside working hours', EXPIRED: 'Access time ended' };
      function showVerdict(r) {
        var el;
        if (r && r.verdict === 'allowed' && r.receipt && r.receipt.kind === 'swap') el = h('div', { class: 'tw-verdict', 'data-tw': 'verdict', 'data-code': 'ALLOWED' }, [h('b', { text: 'Swapped within the rails' }), h('span', { class: 'tw-mono', text: amt(r.receipt.amount) + ' ' + r.receipt.from + ' → ' + r.receipt.to + ' · at least ' + amt(r.receipt.minOut) + ' ' + r.receipt.to }), h('span', { class: 'tw-mono tw-muted', style: 'font-size:11px', text: 'receipt ' + r.receipt.id + ' · ' + String(r.receipt.hash || '').slice(0, 18) + '…' })]);
        else if (r && r.verdict === 'allowed') el = h('div', { class: 'tw-verdict', 'data-tw': 'verdict', 'data-code': 'ALLOWED' }, [h('b', { text: 'Paid within the rails' }), h('span', { class: 'tw-mono', text: 'receipt ' + r.receipt.id + ' · ' + (r.receipt.hash || r.receipt.signature).slice(0, 18) + '…' })]);
        else if (r && r.verdict === 'needs_approval') { var lk = r.expiresAt ? Math.max(1, Math.round((r.expiresAt - Date.now()) / 1000)) : 60; el = h('div', { class: 'tw-verdict is-wait', 'data-tw': 'verdict', 'data-code': 'NEEDS_APPROVAL' }, [h('span', {}, [h('b', { text: 'Waits for your OK' }), ' ', h('span', { class: 'tw-rail', text: 'lighthouse' })]), h('span', { text: 'You have ' + (lk >= 120 ? Math.round(lk / 60) + ' min' : lk + ' s') + '; no answer = not sent.' }), btn('Open inbox', function () { go('inbox'); }, 'is-small')]); }
        else if (r && r.verdict === 'refused') { var rl = RAIL[r.rail] || [r.rail, 'Stopped']; if (CODE[r.code]) rl = [rl[0], CODE[r.code]]; if (!CODE[r.code] && CODE_TXT[r.code]) rl = [rl[0], CODE_TXT[r.code]]; el = h('div', { class: 'tw-verdict is-refused', role: 'alert', 'data-tw': 'verdict', 'data-code': r.code }, [h('span', {}, [h('b', { text: rl[1] }), ' ', h('span', { class: 'tw-rail', text: rl[0] })]), h('span', { text: r.message })]); if (r.rail === 'buoy') { var g = gBox.querySelector('.tw-meter'); if (g) { g.classList.remove('is-flash'); void g.offsetWidth; g.classList.add('is-flash'); } } }
        else el = h('div', { class: 'tw-verdict is-refused', role: 'alert', 'data-tw': 'verdict', 'data-code': (r && r.code) || 'ERR' }, plainErr(r));
        verdict.replaceChildren(el);
      }
      var SEC_IC = { '<rails>': 'grid', '<switch>': 'lock', '<buoy>': 'sliders', '<chart>': 'globe', '<sounding>': 'search', '<lighthouse>': 'bell', '<trading>': 'layers', '<site>': 'globe', '<report>': 'layers', '<log>': 'clock', test: 'send', demo: 'send' };
      function sec(rail, titleT, kids) { var k = String(rail).replace(/[<>]/g, ''); return h('div', { class: 'tw-sec', 'data-rail': k }, [h('div', { class: 'tw-sec-h' }, [h('i', { class: 'tw-sec-ic', 'aria-hidden': 'true' }, icon(SEC_IC[rail] || 'info')), h('h3', { text: titleT })])].concat(kids)); }
      // five rails in plain words: what each one protects from
      function railsExplain() {
        var L = [['switch', 'lock', 'On/off', 'Stop it any time; hours and access time.'], ['chart', 'globe', 'Allowed list', 'Pays only your networks and addresses.'], ['sounding', 'search', 'Price check', 'No price source, no payment.'],
          ['buoy', 'sliders', 'Spending limits', 'Day, week and per-payment caps.'], ['lighthouse', 'bell', 'Asks you', 'Big payments wait for your OK.']];
        return h('details', { class: 'tw-rails-x', 'data-tw': 'rails-explain', open: howGet() !== 'closed' ? true : null }, [h('summary', {}, [icon('info'), h('b', { text: 'Five rails protect your money' })]),
          h('ul', { class: 'tw-rails-xl' }, L.map(function (r) { return h('li', { 'data-rail': r[0] }, [h('i', { class: 'tw-rx-ic', 'aria-hidden': 'true' }, icon(r[1])), h('span', { class: 'tw-li-main' }, [h('b', { text: r[2] }), h('small', { text: r[3] })])]); }))]);
      }
      var inited = false;
      function draw() {
        var a = A_();
        if (!a) { title.textContent = S.agents ? 'Agent not found' : 'Loading…'; return; }
        title.textContent = a.name; var st = statusOf(a); stEl.className = 'tw-st is-' + st; stEl.textContent = !a.killed && a.paused && a.pausedBy === 'drawdown' ? 'drawdown stop' : st;
        var fr = a.dailyLine > 0 ? Math.min(1, (a.spentToday || 0) / a.dailyLine) : 0, apF = a.dailyLine > 0 && a.approveAbove != null && a.approveAbove < a.dailyLine ? a.approveAbove / a.dailyLine : null;
        rc(gBox, h('div', { class: 'tw-meter tw-meter-big' + (fr >= 0.8 ? ' is-hot' : ''), role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(a.dailyLine), 'aria-valuenow': String(Math.min(a.spentToday || 0, a.dailyLine)), 'aria-valuetext': a.name + ': ' + usd(a.spentToday) + ' spent of ' + usd(a.dailyLine) + ' today' },
            [h('i', { class: 'tw-meter-fill', style: 'transform:scaleX(' + fr.toFixed(3) + ')' }), apF != null ? h('span', { class: 'tw-meter-ap', style: 'left:' + (apF * 100).toFixed(1) + '%' }) : null]),
          h('div', { class: 'tw-meter-cap' }, [h('span', {}, [h('b', { 'data-tw': 'spent', text: usd(a.spentToday) }), ' of ' + usd(a.dailyLine) + ' today']), h('span', { class: 'tw-meter-ask', text: 'asks you above ' + usd(a.approveAbove) })]),
          !a.killed && a.paused && a.pausedBy === 'drawdown' ? h('div', { class: 'tw-verdict is-refused tw-dd-top', role: 'status', 'data-tw': 'drawdown-banner' }, [h('b', { text: 'Paused: its coins fell ' + (a.drawdownHit || a.drawdownPct) + ' % in 24 h' }), h('span', { text: 'Plans and orders wait. Resume when ready.' })]) : null);
        var rmb = v.querySelector('[data-tw=agent-remove-box]'); if (rmb) rmb.replaceChildren.apply(rmb, a.killed ? [h('div', { class: 'tw-gap' }), removeBtn(a)] : []);
        swBox.replaceChildren(a.killed ? h('p', { class: 'tw-k', text: 'Stopped for good · cannot pay' }) : h('div', { class: 'tw-row-btns' }, [
          btn(a.paused ? 'Resume' : 'Pause', function () { if (a.paused) api.resumeAgent(id); else api.pauseAgent(id); }, 'is-small'), btn('Kill', function () { confirmKill(a); }, 'is-small is-bad')]));
        // agent networks: testnets and (separately) mainnets with official USDC; a mainnet is enabled only explicitly, by one owner click each
        function netChipA(c) {
          var on = a.chains.indexOf(c.id) >= 0;
          return h('button', { type: 'button', class: 'tw-chip', 'aria-pressed': on ? 'true' : 'false', 'data-tw': 'agent-net', 'data-chain': c.id, text: c.name, disabled: a.killed, onclick: function () { var next = on ? a.chains.filter(function (x) { return x !== c.id; }) : a.chains.concat([c.id]); if (!next.length) { toast('Keep at least one network'); return; } api.updateAgent(id, { chains: next }); if (!on && isMain(c.id)) toast('Mainnet on: ' + c.name + ' · the agent pays real USDC'); } });
        }
        var aNets = agentNets(), aTest = aNets.filter(function (c) { return !isMain(c.id); }), aMain = aNets.filter(function (c) { return isMain(c.id); });
        chartBox.replaceChildren(h('div', { class: 'tw-chips', role: 'group', 'aria-label': 'Allowed networks' }, aTest.map(netChipA)),
          aMain.length ? h('div', { class: 'tw-k', style: 'margin-top:8px', 'data-tw': 'agent-mainnets-cap', text: 'Mainnets · real funds · off until you turn one on' }) : null,
          aMain.length ? h('div', { class: 'tw-chips', role: 'group', 'aria-label': 'Mainnets for this agent', 'data-tw': 'agent-mainnets' }, aMain.map(netChipA)) : null);
        listBox.replaceChildren.apply(listBox, a.allowlist.length ? a.allowlist.map(function (x) { return h('li', { class: 'tw-li', style: 'min-height:48px' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: x.label || 'no label' }), h('small', { class: 'tw-mono', text: short(x.address) + ' · ' + chainName(x.chain) })]), copyBtn(x.address, 'Address')]); }) : [h('li', { class: 'tw-empty', text: 'No addresses yet. The agent can pay nobody.' })]);
        srcBox.replaceChildren(h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'Require a price source' }), h('small', { text: 'No source: refused.' })]), switchEl('Source', a.requireSource, function (on) { api.updateAgent(id, { requireSource: on }); }, 'req-src')]));
        var cur = tTo.value; tTo.replaceChildren.apply(tTo, a.allowlist.map(function (x, i) { return h('option', { value: String(i), text: (x.label || 'address') + ' ' + short(x.address) }); }).concat([h('option', { value: 'stranger', text: 'An address not on the chart' })]));
        if (cur) tTo.value = cur;
        if (!inited) { inited = true; lineIn.value = String(a.dailyLine); apIn.value = String(a.approveAbove); tNet.value = a.chains[0]; }
        if (!sFrom.options.length) fillSwapSel();
        [lineIn, apIn, lineSave, apSave, aBtn, tBtn, sBtn].forEach(function (x) { x.disabled = a.killed; });
        drawSwaps(a); drawX402(a); drawTrading(a); drawTabs();
        if (REALMODE) drawSites(a);
        drawRails2(a);
        drawLog();
      }
      function drawSites(a) {
        var o = a.origins || [];
        sitesBox.replaceChildren.apply(sitesBox, o.length ? o.map(function (s) { var b = btn('Disconnect', function () { confirmDisconnect(a, s); }, 'is-small'); b.setAttribute('data-tw', 'site-disconnect'); return h('div', { class: 'tw-li', style: 'min-height:48px;width:100%;margin:0' }, [h('span', { class: 'tw-li-main' }, [h('b', { class: 'tw-mono', style: 'font-size:13px;overflow-wrap:anywhere', text: s }), h('small', { text: 'can propose payments as ' + a.name })]), b]); }) : [h('p', { text: typeof HOST.connectSite === 'function' ? 'No site is connected. Open the agent site, then Menu → Connected sites → Connect this site.' : 'No site is connected. An agent site asks to connect through window.tide; you decide here.' })]);
      }
      function drawLog() {
        api.listReceipts(id).then(function (rc) {
          if (dead || !logBox.isConnected && inited && !v.isConnected) return;
          var acts = (S.acts || []).filter(function (x) { return x.agentId === id; }).slice(0, 10);
          var parts = [];
          if (!acts.length && !(Array.isArray(rc) && rc.length)) parts.push(h('p', { text: REALMODE ? 'No moves yet. Propose a payment above.' : 'No moves yet. Propose a payment above or run demo traffic.' }));
          acts.forEach(function (x) { parts.push(h('div', { class: 'tw-li' + (x.swap ? ' is-swap' : ''), style: 'min-height:48px;width:100%;margin:0', 'data-tw': x.swap ? 'log-swap' : 'log-pay' }, [h('span', { class: 'tw-shape is-' + x.status, 'aria-hidden': 'true' }, icon(x.swap ? 'swap' : 'agent')), h('span', { class: 'tw-li-main' }, [h('b', {}, [x.swap ? h('span', { class: 'tw-tag', text: 'swap' }) : null, x.swap ? ' ' : null, x.title]), h('small', { style: 'white-space:normal', text: x.detail })]), h('span', { class: 'tw-stxt' + (x.status === 'refused' ? ' is-refused' : ''), text: x.status })])); });
          if (Array.isArray(rc) && rc.length) {
            parts.push(h('div', { class: 'tw-k tw-group', text: REALMODE ? 'Receipts (on-chain)' : 'Receipts (demo-signed)' }));
            rc.slice(0, 6).forEach(function (x) {
              var swp = x.kind === 'swap';
              parts.push(h('div', { class: 'tw-li', style: 'min-height:48px;width:100%;margin:0', 'data-tw': swp ? 'receipt-swap' : 'receipt' }, [x.chain ? tcoin(swp ? x.from : x.asset, x.chain, true) : null, h('span', { class: 'tw-li-main' }, [h('b', {}, [swp ? h('span', { class: 'tw-tag', text: 'swap' }) : null, swp ? ' ' : null, swp ? amt(x.amount) + ' ' + x.from + ' → ' + x.to + ' · ' + hms(x.ts) : amt(x.amount) + ' ' + x.asset + ' · ' + hms(x.ts)]), h('small', { class: 'tw-mono', style: 'white-space:normal', text: (swp ? 'at least ' + amt(x.minOut) + ' ' + x.to + ' · ' : '') + (x.hash || x.signature).slice(0, 22) + '…' })]), copyBtn(x.hash || x.signature, REALMODE ? 'Hash' : 'Receipt')]));
            });
          }
          logBox.replaceChildren.apply(logBox, parts);
        });
      }
      lineIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') lineSave.click(); });
      apIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') apSave.click(); });
      function limRow(label, inp, b, hint, extra) { return [h('div', { class: 'tw-k', style: 'margin-top:12px', text: label }), h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, inp), b]), extra || null, hint]; }
      add(v, [h('div', { class: 'tw-head' }, [ibtn('back', 'Back', function () { back(); }), title, stEl, demoChip()]), gBox, tabsEl, railsPane, TRADING ? plansPane : null, TRADING ? reportPane : null]);
      add(railsPane, [
        railsExplain(),
        RAILS2 ? sec('<rails>', 'Template', [tplBox]) : null,
        sec('<switch>', 'On or off', [swBox].concat(RAILS2 ? [h('div', { class: 'tw-k', style: 'margin-top:12px', text: 'Access for' }), accBox, hoursBox] : [])),
        sec('<buoy>', RAILS2 ? 'Spending limits' : 'Daily budget', [h('p', { text: 'Over a limit = refused whole, never cut.' })].concat(RAILS2 ? [h('div', { class: 'tw-k', text: 'Daily budget' })] : [], [h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, lineIn), lineSave]), lineHint],
          RAILS2 ? limRow('Per payment', ptxIn, ptxSave, ptxHint).concat(limRow('Week line', wkIn, wkSave, wkHint, wkSpent), limRow('Month line', moIn, moSave, moHint, moSpent)) : [])),
        sec('<chart>', 'Where it can pay', [chartBox, listBox, h('div', { class: 'tw-field' }, [h('span', { class: 'tw-k', text: 'Add an address' }), aLabel, aAddr, aChain]), h('div', { class: 'tw-gap' }), aBtn, aHint]),
        sec('<sounding>', 'Price check', [srcBox]),
        sec('<lighthouse>', 'Asks you above', [h('p', { text: 'Above this, it waits for you. No answer = not sent.' }), h('div', { class: 'tw-inline' }, [h('div', { class: 'tw-field' }, apIn), apSave]), apHint, RAILS2 ? lockBox : null]),
        canAgentSwap ? sec('<chart>', 'Swaps', [swapsBox]) : null,
        CAN_X402 ? sec('<chart>', 'API payments', [x402Box]) : null,
        TRADING && canAgentSwap ? sec('<trading>', 'Trading limits', [trBox]) : null,
        sec(REALMODE ? 'test' : 'demo', REALMODE ? 'Try a payment' : 'Try a payment (demo)', [h('p', { text: REALMODE ? 'Try a test payment (test USDC).' : 'See which rail answers.' }), h('div', { class: 'tw-field' }, [h('label', { text: 'Amount, USDC' }), tAmt]), h('div', { class: 'tw-field' }, [h('label', { text: 'Pay to' }), tTo]), h('div', { class: 'tw-field' }, [h('label', { text: 'Network' }), tNet]), tSrc, h('div', { class: 'tw-gap' }), tBtn,
          canAgentSwap ? h('div', { class: 'tw-try-swap' }, [h('div', { class: 'tw-k', style: 'margin-top:14px', text: 'Or a swap, same network and price source' }), h('div', { class: 'tw-inline tw-swap-sel' }, [h('div', { class: 'tw-field' }, sFrom), h('span', { class: 'tw-muted', 'aria-hidden': 'true', text: '→' }), h('div', { class: 'tw-field' }, sTo)]), h('div', { class: 'tw-field' }, [h('label', { text: 'Amount, in the coin it gives' }), sAmt]), h('div', { class: 'tw-gap' }), sBtn]) : null,
          verdict]),
        REALMODE ? sec('<site>', 'Connected sites', [sitesBox]) : null,
        RAILS2 ? sec('<report>', 'Last 7 days', [repBox]) : null,
        sec('<log>', 'Journal and receipts', [logBox]),
        RAILS2 && typeof api.removeAgent === 'function' ? h('div', { 'data-tw': 'agent-remove-box' }) : null]);
      title.setAttribute('data-tw', 'agent-title');
      draw();
      if (TRADING) { loadTrading(); if (tab !== 'rails') setTab(tab); }
      S.onData = function (k) { if (k === 'agents') draw(); if (k === 'acts') drawLog(); if (k === 'tokens') { fillSwapSel(); var a = A_(); if (a) drawSwaps(a); } if (k === 'trading') { drawTabs(); if (tab === 'plans') drawPlansPane(); } };
      return v;
    }

    // ---------- new agent wizard ----------
    function viewNewAgent() {
      var wizDef = agentNets().filter(function (c) { return !isMain(c.id); })[0];   // a new agent starts on the first testnet, not on mainnet
      var st = { step: 1, name: '', line: '100', chains: [REALMODE ? (wizDef || agentNets()[0] || chains[0]).id : 'base'], allow: [], ap: '25' };
      var v = h('section', { class: 'tw-view', 'aria-label': 'New agent' }), bar = h('ol', { class: 'tw-wiz', 'aria-hidden': 'true' }), box = h('div'), hint = h('div', { class: 'tw-hint is-bad', role: 'alert', 'data-tw': 'wiz-hint' });
      var TITLES = ['Name it', 'Daily budget', 'Where it can pay', 'When to ask you', 'Review'];
      var nextB = h('button', { type: 'button', class: 'tw-btn is-main', 'data-tw': 'wiz-next', onclick: next }), backB = btn('Back', function () { if (st.step > 1) { st.step--; draw(); } else back(); }, '');
      function inputFor(key, label, mode, ph) { var i = h('input', { class: 'tw-in' + (mode ? ' tw-mono' : ''), value: st[key], inputmode: mode || null, placeholder: ph || '', 'aria-label': label, 'data-tw': 'wiz-' + key, maxlength: key === 'name' ? '24' : null }); i.addEventListener('input', function () { st[key] = i.value; hint.textContent = ''; }); i.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); next(); } }); return i; }
      function draw() {
        hint.textContent = '';
        bar.replaceChildren.apply(bar, TITLES.map(function (_, i) { return h('li', { class: i < st.step ? 'is-done' : '' }); }));
        var k = [h('p', { class: 'tw-k', text: 'Step ' + st.step + ' of 5' }), h('h3', { class: 'tw-wiz-t', id: 'tw-wiz-t', tabindex: '-1', text: TITLES[st.step - 1] })], first;
        if (st.step === 1) { first = inputFor('name', 'Agent name', null, 'e.g. ferry-08'); k.push(h('p', { class: 'tw-muted', style: 'font-size:13.5px', text: 'Any short name. It is shown as plain text.' }), h('div', { class: 'tw-field' }, [h('label', { text: 'Name' }), first])); }
        if (st.step === 2) { first = inputFor('line', 'Daily line in USD', 'decimal'); k.push(h('p', { class: 'tw-muted', style: 'font-size:13.5px', text: 'How much the agent may spend in a day. A payment that would cross the line is refused whole.' }), h('div', { class: 'tw-field' }, [h('label', { text: 'Daily line, USD' }), first])); }
        if (st.step === 3) {
          var chips = h('div', { class: 'tw-chips', role: 'group', 'aria-label': 'Networks' }, agentNets().filter(function (c) { return !isMain(c.id); }).map(function (c) { var on = st.chains.indexOf(c.id) >= 0; return h('button', { type: 'button', class: 'tw-chip', 'aria-pressed': on ? 'true' : 'false', text: c.name, onclick: function () { st.chains = on ? st.chains.filter(function (x) { return x !== c.id; }) : st.chains.concat([c.id]); draw(); } }); }));
          var lab = h('input', { class: 'tw-in', placeholder: 'Label', maxlength: '30', 'aria-label': 'Address label', 'data-tw': 'wiz-alabel' }), ad = h('input', { class: 'tw-in tw-mono', placeholder: '0x…', 'aria-label': 'Address', spellcheck: 'false', 'data-tw': 'wiz-addr' });
          var ch = h('select', { class: 'tw-in', 'aria-label': 'Network for address' }, st.chains.map(function (c) { return h('option', { value: c, text: chainName(c) }); }));
          var addB = btn('Add address', function () { if (!ADDR_RE.test(ad.value.trim())) { hint.textContent = 'That is not a valid address (0x and 40 letters or digits).'; return; } st.allow.push({ chain: ch.value, address: ad.value.trim(), label: lab.value }); draw(); }, 'is-small');
          k.push(h('div', { class: 'tw-k', text: 'Networks' }), chips, h('div', { class: 'tw-k', style: 'margin-top:10px', text: 'Addresses it may pay (optional now)' }),
            h('ul', { class: 'tw-list' }, st.allow.map(function (x, i) { return h('li', { class: 'tw-li', style: 'min-height:48px' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: x.label || 'no label' }), h('small', { class: 'tw-mono', text: short(x.address) + ' · ' + chainName(x.chain) })]), ibtn('close', 'Remove address', function () { st.allow.splice(i, 1); draw(); })]); })),
            h('div', { class: 'tw-field' }, [lab, ad, ch]), h('div', { class: 'tw-gap' }), addB);
        }
        if (st.step === 4) { first = inputFor('ap', 'Ask me above, USD', 'decimal'); k.push(h('p', { class: 'tw-muted', style: 'font-size:13.5px', text: 'Bigger payments wait for your OK. No answer = not sent.' }), h('div', { class: 'tw-field' }, [h('label', { text: 'Ask me above, USD' }), first])); }
        if (st.step === 5) k.push(h('dl', { class: 'tw-dl', style: 'padding:6px 0' }, [h('dt', { text: 'Name' }), h('dd', { text: st.name.trim() }), h('dt', { text: 'Daily budget' }), h('dd', { text: usd(num(st.line)) + ' a day' }), h('dt', { text: 'Where' }), h('dd', { text: st.chains.map(chainName).join(', ') + ' · ' + st.allow.length + ' address(es)' }), h('dt', { text: 'Price check' }), h('dd', { text: 'source required' }), h('dt', { text: 'Asks you' }), h('dd', { text: 'above ' + usd(num(st.ap)) })]));
        k.push(hint);
        box.replaceChildren.apply(box, k);
        nextB.textContent = st.step === 5 ? 'Create agent' : 'Next';
        later(function () { (first || box.querySelector('#tw-wiz-t')).focus(); }, 0);
      }
      function next() {
        var n;
        if (st.step === 1 && !st.name.trim()) { hint.textContent = 'Give the agent a name.'; return; }
        if (st.step === 2) { n = num(st.line); if (!(n > 0)) { hint.textContent = 'Set a daily line above zero.'; return; } }
        if (st.step === 3 && !st.chains.length) { hint.textContent = 'Pick at least one network.'; return; }
        if (st.step === 4) { n = num(st.ap); if (!(n > 0)) { hint.textContent = 'Use an amount above zero.'; return; } }
        if (st.step < 5) { st.step++; draw(); return; }
        run(nextB, function () { return api.createAgent({ name: st.name, dailyLine: num(st.line), approveAbove: num(st.ap), chains: st.chains, allowlist: st.allow.filter(function (x) { return st.chains.indexOf(x.chain) >= 0; }) }); }, function (r) {
          if (!r || !r.ok) { hint.textContent = plainErr(r); return; }
          loadAgents();
          v.replaceChildren(head('New agent'), result('On the line', st.name.trim() + ' · line ' + usd(num(st.line)), null, function () { go('agent', { id: r.id }); }, h('p', { class: 'tw-muted', style: 'font-size:13px', text: 'It can spend up to its line and only on its chart.' })));
          var d = v.querySelector('[data-tw=result] .tw-btn'); if (d) { d.textContent = 'Open agent'; d.setAttribute('data-tw', 'wiz-open'); d.focus(); }
        });
      }
      add(v, [head('New agent'), bar, box, h('div', { class: 'tw-gap' }), h('div', { class: 'tw-row-btns' }, [backB, nextB])]);
      draw(); return v;
    }

    // ---------- inbox ----------
    function viewInbox() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Approvals inbox' }), box = h('div', { 'data-tw': 'inbox' }), bars = [], keep = {}, tsig = '';
      function draw() {
        // an approved card stays in its place (ordered by request time) while send steps run; cards already built are not rebuilt
        var live = function (x) { return x.status === 'pending' || txActive(x.id) ? 0 : 1; };
        var all = S.approvals.slice().sort(function (a, b) { return live(a) - live(b) || b.createdAt - a.createdAt; }).slice(0, 12);
        var tp = TRADING ? (S.plans || []).filter(pendF).map(function (x) { return [x, 'plan']; }).concat((S.orders || []).filter(pendF).map(function (x) { return [x, 'order']; })) : [];
        if (!all.length && !tp.length) { keep = {}; bars = []; box.replaceChildren(empty('Nothing waits for you.')); return; }
        var sig = JSON.stringify(tp.map(function (t) { return [t[0].id, t[0].status, t[0].approveBy, t[0].expiresAt]; }));
        var tcards = sig === tsig && box.querySelector('[data-tw=tcard]') ? Array.prototype.slice.call(box.querySelectorAll(':scope > [data-tw=tcard]')) : tp.map(function (t) { return tradeCard(t[0], t[1]); }); tsig = sig;
        var nk = {}, nodes = all.map(function (x) {
          var k = keep[x.id], st = txSettled(x.id) ? 'done' : x.status;
          var el = k && (k.st === st || txActive(x.id)) ? k.el : (st === 'done' ? doneRow(x, 'req') : card(x));
          nk[x.id] = { el: el, st: k && k.el === el ? k.st : st }; if (el.getAttribute('data-status') !== x.status) el.setAttribute('data-status', x.status); return el;
        });
        keep = nk; bars = bars.filter(function (b) { return keep[b.x.id] && keep[b.x.id].el.contains(b.pb); });
        var want = tcards.concat(nodes);
        want.forEach(function (n, i) { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
        while (box.children.length > want.length) box.removeChild(box.lastChild);
        tick();
      }
      function card(x) {
        var pend = x.status === 'pending', ac = x.action || {}, msg = h('div');
        var el = h('div', { class: 'tw-req tw-cf-card' + (pend ? ' is-pending' : '') + enterCls(x, pend), 'data-tw': 'req', 'data-status': x.status, 'data-id': x.id }, [
          h('div', { class: 'tw-req-top' }, [h('b', { text: x.agent }), h('span', { class: 'tw-stxt' + (x.status === 'expired' || x.status === 'cancelled' ? ' is-refused' : ''), 'data-tw': 'req-status', text: x.status === 'expired' ? 'Not sent (safe default)' : x.status === 'cancelled' ? 'Cancelled · not sent' : x.status === 'approved' ? (ac.type === 'x402' ? 'Approved · signed for the API' : 'Approved · paid') : x.status === 'sending' ? 'Approved · sending' : 'Waiting for you' })]),
          h('div', { class: 'tw-req-amt' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, ac.type === 'swap' ? [tcoin(ac.from, ac.chain, true), tcoin(ac.to, ac.chain, true)] : [tcoin(ac.asset || 'USDC', ac.chain, true)]),
            h('span', { text: ac.type === 'swap' ? amt(ac.amount) + ' ' + ac.from + ' → ' + ac.to : amt(ac.amount) + ' ' + (ac.asset || '') })]),
          h('div', { class: 'tw-req-sub' }, [h('span', { class: 'tw-cf-torow' }, [h('span', { text: ac.type === 'swap' ? 'about ' + usd(ac.usd) + ' · at least ' + amt(ac.minOut) + ' ' + ac.to : ac.type === 'x402' ? usd(ac.usd) + ' · API ' + ac.api : usd(ac.usd) + ' · to ' + short(ac.to) }), ac.type !== 'swap' && ac.to ? copyBtn(ac.to, 'Address') : null]),
            h('small', { text: chainName(ac.chain) + (ac.type === 'x402' ? ' · pays the API for ' + (ac.url ? String(ac.url).replace(/^https?:\/\/[^/]+/, '') || '/' : 'a call') + ' · signed, not sent by the wallet' : ac.what ? ' · ' + ac.what : '') + (x.origin ? ' · from ' + x.origin : '') })]),
          pend ? cfNet(ac.chain) : null
        ]);
        var ex = pend || S.tx[x.id] ? explainEl(apFacts(x)) : null; if (ex) el.appendChild(ex);          // v5: what this transaction is, in plain language (live requests only)
        if (!pend && !S.tx[x.id]) el.classList.add('is-past');
        if (pend) {
          var total = Math.max(1, x.expiresAt - x.createdAt), fill = h('div'), sec = h('b');
          var pb = h('div', { class: 'tw-count-bar', role: 'progressbar', 'aria-label': 'Time left to answer', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(total / 1000)) }, fill), rg = ringEl();
          bars.push({ x: x, fill: fill, sec: sec, pb: pb, total: total, rg: rg });
          var ap = btn('Approve', null, 'is-main is-small'), cn = btn('Cancel', null, 'is-small');
          ap.setAttribute('data-tw', 'approve'); cn.setAttribute('data-tw', 'cancel');
          function act(b, fn) { (b === ap ? cn : ap).disabled = true; if (b === ap) { txPress(x.id); try { el.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }); } catch (e) { /* */ } } run(b, fn, function (r) { if (!r || !r.ok) { if (b === ap) txAbort(x.id); msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'req-error', text: plainErr(r) })); } else if (b === ap) txAfter(x.id); else say('Cancelled. Not sent.'); loadApprovals(); }); }
          var aw = ac.type === 'x402' && ac.api ? btn('Always allow this API', null, 'is-small') : null; if (aw) aw.setAttribute('data-tw', 'approve-api');
          // an API payment is only a signature: no send steps to follow, the card just updates
          function actX(b, opt) { [ap, cn, aw].forEach(function (z) { if (z && z !== b) z.disabled = true; }); run(b, function () { return api.approve(x.id, opt); }, function (r) { if (!r || !r.ok) msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'req-error', text: plainErr(r) })); else say(opt && opt.allowApi ? 'Signed. ' + ac.api + ' is now allowed.' : 'Signed for the API.'); loadApprovals(); if (opt && opt.allowApi) loadAgents(); }); }
          ap.addEventListener('click', function () { if (ac.type === 'x402') actX(ap, null); else act(ap, function () { return api.approve(x.id); }); });
          if (aw) aw.addEventListener('click', function () { actX(aw, { allowApi: true }); });
          cn.addEventListener('click', function () { act(cn, function () { return api.cancel(x.id); }); });
          add(el, [h('div', { class: 'tw-count' }, [rg, h('span', { class: 'tw-count-l', text: 'Time to answer' }), pb, sec]), msg, h('div', { class: 'tw-row-btns' }, aw ? [cn, aw, ap] : [cn, ap])]);
        }
        txRestore(el, x.id);
        return el;
      }
      var asked = 0;
      function tick() {
        var now = Date.now(), need = false;
        bars.forEach(function (b) { var left = Math.max(0, b.x.expiresAt - now); b.fill.style.transform = 'scaleX(' + (left / b.total).toFixed(3) + ')'; var s = Math.ceil(left / 1000); ringSet(b.rg, left / b.total); b.pb.parentNode.classList.toggle('is-low', s <= 3); b.sec.textContent = s + ' s'; b.pb.setAttribute('aria-valuenow', String(s)); if (left <= 0) need = true; });
        if (need && now - asked > 400) { asked = now; loadApprovals(); }
      }
      every(tick, 250);
      add(v, [head('Requests'), h('p', { class: 'tw-muted tw-lead', 'data-tw': 'inbox-lead', text: 'No answer in time = not sent.' }), box]);
      draw(); loadApprovals(); if (TRADING) loadTrading();
      S.onData = function (k) { if (k === 'approvals' || k === 'trading') draw(); };
      return v;
    }

    // ---------- settings (real wallet) ----------
    function passwordSheet(title, note, action, onOk) {               // password only in the sheet field; the field is cleared after the answer
      openSheet(title, function (ctx) {
        var inp = h('input', { class: 'tw-in', type: 'password', autocomplete: 'current-password', 'aria-label': 'Password' });
        var out = h('div', { role: 'alert' });
        var b = btn(action, function () { run(b, function () { var p = inp.value; inp.value = ''; return onOk(p); }, function (r) { if (!r || !r.ok) out.replaceChildren(h('div', { class: 'tw-err', text: plainErr(r) })); else if (r.show) out.replaceChildren(r.show); else ctx.close(); }); }, 'is-main is-wide');
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') b.click(); });
        return [h('p', { class: 'tw-muted', style: 'margin:0 0 10px;font-size:13.5px', text: note }), h('div', { class: 'tw-field' }, [h('label', { text: 'Password' }), inp]), h('div', { class: 'tw-gap' }), b, h('div', { class: 'tw-gap' }), out];
      });
    }
    function viewSettingsReal() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Settings' });
      var alG = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Auto-lock' });
      function drawAl() { alG.replaceChildren.apply(alG, [5, 15, 30, 60].map(function (m) { var on = (S.state.autolockMin || 15) === m; return h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': on ? 'true' : 'false', text: m + ' min', 'data-tw': 'autolock-' + m, onclick: function () { Promise.resolve(api.setAutolock(m)).then(function (r) { if (r && r.ok) { S.state.autolockMin = m; drawAl(); toast('Auto-lock: ' + m + ' min'); } }); } }); })); }
      drawAl();
      var lockB = h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'lock', onclick: function () { api.lock(); } }, [icon('lock'), h('span', { text: 'Lock now' })]);
      var reveal = btn('Show recovery phrase', function () {
        passwordSheet('Recovery phrase', 'Make sure nobody can see your screen. Tide Wallet will never ask you for these words.', 'Show', function (p) {
          return Promise.resolve(api.revealPhrase(p)).then(function (r) {
            if (!r || !r.ok) return r;
            var ol = h('ol', { class: 'tm-words', 'aria-label': 'Your recovery phrase' }, r.mnemonic.split(' ').map(function (w) { return h('li', {}, h('b', { text: w })); }));
            return { ok: true, show: ol };
          });
        });
      }, 'is-wide is-small');
      var erase = btn('Remove wallet from this browser', function () {
        passwordSheet('Remove the wallet?', 'This erases the encrypted wallet from this browser. Without your recovery phrase the funds cannot be reached again.', 'Remove', function (p) { return api.resetWallet(p); });
      }, 'is-wide is-small is-bad');
      add(v, [mhead('Settings'),
        h('div', { class: 'tw-sec', style: 'margin-top:0;border-top:0;padding-top:0' }, [h('div', { class: 'tw-k', text: 'Auto-lock after' }), alG, h('p', { text: 'The wallet also locks when you close the browser.' })]),
        h('div', { class: 'tw-sec' }, [h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'Start a new day now' }), h('small', { text: 'Lines reset by themselves at 00:00 UTC.' })]), btn('Reset', function () { api.resetDay(); toast('New day: spend back to zero'); }, 'is-small')])]),
        h('div', { class: 'tw-sec' }, [lockB, h('div', { class: 'tw-gap' }), reveal, h('div', { class: 'tw-gap' }), erase]),
        h('div', { class: 'tw-sec' }, [h('p', { text: 'Version and build: Menu → About.' })])]);
      S.onData = function (k) { if (k === 'state') drawAl(); };
      return v;
    }

    // ---------- settings ----------
    function viewSettings() {
      if (REALMODE) return viewSettingsReal();
      var v = h('section', { class: 'tw-view', 'aria-label': 'Settings' });
      var modeG = h('div', { class: 'tw-chips', role: 'radiogroup', 'aria-label': 'Demo market' });
      function drawMode() { modeG.replaceChildren.apply(modeG, ['calm', 'volatile'].map(function (m, i, arr) { var on = S.state.mode === m; var b = h('button', { type: 'button', role: 'radio', class: 'tw-chip', 'aria-checked': on ? 'true' : 'false', tabindex: on ? '0' : '-1', text: m, 'data-tw': 'mode-' + m, onclick: function () { api.setMode(m); } }); b.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); api.setMode(arr[1 - i]); later(function () { var f = modeG.querySelector('[aria-checked=true]'); if (f) f.focus(); }, 0); } }); return b; })); }
      drawMode();
      var lockB = h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'lock', onclick: function () { api.lock(); } }, [icon('lock'), h('span', { text: 'Lock now' })]);
      add(v, [mhead('Settings'),
        h('div', { class: 'tw-sec', style: 'margin-top:0;border-top:0;padding-top:0' }, [h('div', { class: 'tw-k', text: 'Demo market' }), modeG, h('p', { text: 'Volatile makes demo prices move between quote and swap, so slippage can stop a swap.' })]),
        h('div', { class: 'tw-sec' }, [h('div', { class: 'tw-setrow' }, [h('div', {}, [h('b', { text: 'Start a new day' }), h('small', { text: 'Sets every agent’s spend back to zero.' })]), btn('Reset', function () { api.resetDay(); toast('New day: spend back to zero'); }, 'is-small')])]),
        h('div', { class: 'tw-sec' }, [lockB, h('div', { class: 'tw-gap' }), btn('Reset the whole demo', function () { api.reset(); }, 'is-wide is-small')]),
        h('div', { class: 'tw-sec' }, [h('p', { text: 'About this demo: Menu → About.' })])]);
      S.onData = function (k) { if (k === 'state') drawMode(); };
      return v;
    }

    // ---------- menu (gear): rows with a thin icon, groups with captions; host = what the extension page supports ----------
    // opts.host: { mode: 'panel'|'popup'|'tab', openFull(), switchMode('popup'|'panel'), version }. No function, no row.
    var HOST = (opts && opts.host) || {};
    function pendingN() { return S.approvals.filter(function (x) { return x.status === 'pending'; }).length + (S.connN || 0) + tradePend(); }
    function mhead(title) { return h('div', { class: 'tw-head tw-mhead' }, [ibtn('back', 'Back', function () { back(); }, 'is-line'), h('h2', { text: title }), demoChip()]); }
    // o: { ic, label, sub, tw, badge, onclick, href, bad, ext, aria }
    function mrow(o) {
      var sub = o.sub != null ? h('small', { text: o.sub }) : null;
      var kids = [h('i', { class: 'tw-mrow-ic', 'aria-hidden': 'true' }, icon(o.ic)), h('span', { class: 'tw-mrow-txt' }, [h('b', { text: o.label }), sub])];
      var badge = h('span', { class: 'tw-mbadge', 'data-tw': 'menu-badge', 'aria-hidden': 'true', hidden: !o.badge, text: o.badge > 9 ? '9+' : String(o.badge || '') });
      if (o.badge != null) kids.push(badge);
      if (!o.bad) { var c = icon(o.ext ? 'ext' : 'right'); c.setAttribute('class', 'tw-mrow-go'); kids.push(c); }
      var at = { class: 'tw-mrow' + (o.bad ? ' is-bad' : ''), 'data-tw': o.tw || null, 'aria-label': o.aria || null };
      var el;
      if (o.href) { at.href = o.href; at.target = '_blank'; at.rel = 'noopener noreferrer'; el = h('a', at, kids); }
      else { at.type = 'button'; at.onclick = o.onclick; el = h('button', at, kids); }
      var li = h('li', {}, el); li.sub = sub; li.badge = badge; li.btn = el; return li;
    }
    function mgroup(title, rows) {
      var id = uid('mg');
      return h('div', { class: 'tw-mgroup' }, [title ? h('div', { class: 'tw-mcap', id: id, text: title }) : null, h('ul', { class: 'tw-mlist', 'aria-labelledby': title ? id : null, 'aria-label': title ? null : 'Wallet' }, rows.filter(Boolean))]);
    }
    // phone alerts (Telegram): link, status, unlink. The phone can decline a request or stop all agents; approving stays here.
    function phoneSheet() {
      openSheet('Phone alerts', function () {
        var body = h('div', { class: 'tw-phone', 'data-tw': 'phone-sheet' }, skel(2));
        function draw(st) {
          var lead = h('p', { class: 'tw-add-lead', text: 'When an agent asks above your line, Telegram shows it on your phone. From the phone you can Decline the request or Stop all agents. Approving is only here, in the wallet.' });
          var facts = h('ul', { class: 'tw-phone-facts' }, ['The alert has the agent name, amount, coin and network. No addresses, no balances.', 'Our server passes the alert and your answer. It can only cancel or pause, never send.', 'Unlink any time: the chat stops getting alerts.'].map(function (t) { return h('li', { text: t }); }));
          if (st && st.configured === false) { body.replaceChildren(lead, facts, h('p', { class: 'tw-hint', 'data-tw': 'phone-off', text: 'Phone alerts are not switched on on our server yet.' })); return; }
          if (st && st.linked) {
            var ul = btn('Unlink Telegram', null, 'is-wide'); ul.setAttribute('data-tw', 'phone-unlink');
            ul.addEventListener('click', function () { run(ul, function () { return hubApi.tgUnlink(); }, function () { toast('Phone alerts are off'); load(); }); });
            body.replaceChildren(h('div', { class: 'tw-pass-link is-on', 'data-tw': 'phone-linked' }, [h('div', {}, [h('b', { text: 'Linked to Telegram' + (st.bot ? ' · @' + st.bot : '') }), h('small', { text: 'Alerts arrive while this browser is open.' })])]), lead, facts, ul);
            return;
          }
          var lk = btn('Link Telegram', null, 'is-main is-wide'); lk.setAttribute('data-tw', 'phone-link');
          var after = h('p', { class: 'tw-hint', 'data-tw': 'phone-hint' });
          lk.addEventListener('click', function () { run(lk, function () { return hubApi.tgLink(); }, function (r) {
            if (!(r && r.ok)) { after.textContent = plainErr(r); after.className = 'tw-hint is-bad'; return; }
            window.open(r.link, '_blank', 'noopener'); after.className = 'tw-hint';
            after.replaceChildren(document.createTextNode('Telegram opened: press Start in the bot chat. The link works for 15 minutes. '), (function () { var b = btn('I pressed Start', function () { load(); }, 'is-small'); b.setAttribute('data-tw', 'phone-check'); return b; })());
          }); });
          body.replaceChildren(lead, facts, lk, after);
        }
        function load() { Promise.resolve(hubApi.tgState()).then(function (st) { if (!dead) draw(st || {}); }, function () { draw({}); }); }
        load();
        return [body];
      }, { tw: 'phone' });
    }
    function viewMenu() {
      var v = h('section', { class: 'tw-view tw-menu', 'aria-label': 'Menu', 'data-tw': 'menu' });
      var liveN = chains.filter(function (c) { return c.enabled !== false; }).length, soonN = chains.length - liveN;
      function sitesN() { return (S.agents || []).reduce(function (s, a) { return s + ((a.origins || []).length); }, 0); }
      function agentsN() { return (S.agents || []).filter(function (a) { return !a.killed; }).length; }
      var notif = mrow({ ic: 'bell', label: 'Notifications', sub: '', tw: 'menu-notifications', badge: 0, onclick: function () { go('inbox', { backTo: ['menu'] }); } });
      var ct = mrow({ ic: 'book', label: 'Contacts', sub: '', tw: 'menu-contacts', onclick: function () { go('contacts'); } });
      var st = mrow({ ic: 'globe', label: 'Connected sites', sub: '', tw: 'menu-sites', onclick: function () { go('sites'); } });
      var phone = hubApi && typeof hubApi.tgState === 'function' ? mrow({ ic: 'bell', label: 'Phone alerts', sub: 'Telegram: decline or stop agents from your phone', tw: 'menu-phone', onclick: function () { phoneSheet(); } }) : null;
      function upd() {
        var n = pendingN();
        notif.badge.hidden = !n; notif.badge.textContent = n > 9 ? '9+' : String(n);
        notif.sub.textContent = n ? n + (n === 1 ? ' request waits for you' : ' requests wait for you') : 'Approvals and agent requests';
        notif.btn.setAttribute('aria-label', 'Notifications, ' + (n ? n + ' waiting' : 'none waiting'));
        ct.sub.textContent = S.contacts ? (S.contacts.length ? S.contacts.length + (S.contacts.length === 1 ? ' address' : ' addresses') : 'Address book') : '…';
        st.sub.textContent = S.agents ? (sitesN() ? sitesN() + (sitesN() === 1 ? ' site' : ' sites') + ' can propose payments' : 'No site connected') : '…';
      }
      var top = [notif];
      if (typeof HOST.openFull === 'function' && HOST.mode !== 'tab') top.push(mrow({ ic: 'expand', label: 'Open full screen', sub: 'This wallet in a browser tab', tw: 'menu-full', ext: true, onclick: function () { HOST.openFull(); } }));
      if (typeof HOST.switchMode === 'function' && HOST.mode === 'panel') top.push(mrow({ ic: 'popup', label: 'Switch to popup', sub: 'The toolbar icon opens a small popup', tw: 'menu-popup', onclick: function () { Promise.resolve(HOST.switchMode('popup')).then(function (r) { if (r && r.message) toast(r.message); }); } }));
      if (typeof HOST.switchMode === 'function' && HOST.mode === 'popup') top.push(mrow({ ic: 'panel', label: 'Switch to side panel', sub: 'The toolbar icon opens the side panel', tw: 'menu-panel', onclick: function () { Promise.resolve(HOST.switchMode('panel')).then(function (r) { if (r && r.message) toast(r.message); }); } }));
      // ui6: demo page actions (e.g. "Sample agents" in the panel demo) are a menu row, not a top bar. The extension has none.
      var demoActs = (Array.isArray(HOST.demoActions) ? HOST.demoActions : []).filter(function (a) { return a && typeof a.run === 'function' && a.label; }).slice(0, 3).map(function (a) {
        var row = mrow({ ic: 'spark', label: a.label, sub: a.sub || '', tw: a.tw || 'menu-demo', onclick: function () {
          // aria-disabled, not disabled: focus stays on the row (Esc and Tab keep working)
          if (row.btn.getAttribute('aria-disabled') === 'true') return; row.btn.setAttribute('aria-disabled', 'true'); row.btn.setAttribute('aria-busy', 'true'); row.sub.textContent = 'Loading…';
          function end(t) { if (dead) return; row.btn.removeAttribute('aria-disabled'); row.btn.removeAttribute('aria-busy'); row.sub.textContent = a.sub || ''; toast(t, 2600); }
          Promise.resolve(a.run()).then(function (r) { end(r && r.ok ? (a.done || 'Done') : plainErr(r)); }, function () { end('Something went wrong. Try again.'); });
        } });
        return row;
      });
      add(v, [mhead('Menu'),
        mgroup(null, top),
        mgroup('Manage', [ct, st, phone, mrow({ ic: 'layers', label: 'Networks', sub: liveN + ' live' + (soonN ? ' · ' + soonN + ' soon' : ''), tw: 'menu-networks', onclick: function () { go('networks'); } })]),
        demoActs.length ? mgroup('Demo', demoActs) : null,
        mgroup('Help and settings', [
          mrow({ ic: 'sliders', label: 'Settings', sub: REALMODE ? 'Auto-lock, recovery phrase, remove wallet' : 'Demo market, reset', tw: 'menu-settings', onclick: function () { go('settings'); } }),
          mrow({ ic: 'help', label: 'Support', sub: 'Email, X, Telegram', tw: 'menu-support', onclick: function () { go('support'); } }),
          mrow({ ic: 'info', label: 'About', sub: REALMODE ? (HOST.version ? 'Version ' + HOST.version : 'Version and build') : (HOST.version ? 'Version ' + HOST.version + ' · ' : '') + 'demo', tw: 'menu-about', onclick: function () { go('about'); } })]),
        canPanic ? h('ul', { class: 'tw-mlist tw-mlock tw-mpanic', 'aria-label': 'Stop all agents' }, mrow({ ic: 'agent', label: 'Stop all agents', sub: 'Pause every agent, cancel waiting requests', tw: 'menu-stop-all', bad: true, onclick: stopAllSheet })) : null,
        h('ul', { class: 'tw-mlist tw-mlock', 'aria-label': 'Lock' }, mrow({ ic: 'lock', label: 'Lock', tw: 'lock', bad: true, aria: 'Lock the wallet', onclick: function () { api.lock(); } }))]);
      upd();
      S.onData = function (k) { if (k === 'approvals' || k === 'agents' || k === 'contacts') upd(); };
      return v;
    }
    function contactSheet(c) {
      openSheet(c ? 'Edit contact' : 'New contact', function (ctx) {
        var live = chains.filter(function (x) { return x.enabled !== false; });
        var name = h('input', { class: 'tw-in', maxlength: '24', 'aria-label': 'Contact name', 'data-tw': 'ct-name', autocomplete: 'off', value: c ? c.name : '' });
        var addr = h('input', { class: 'tw-in tw-mono', placeholder: '0x…', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Contact address', 'data-tw': 'ct-addr', value: c ? c.address : '' });
        var net = h('select', { class: 'tw-in', 'aria-label': 'Contact network', 'data-tw': 'ct-net' }, live.map(function (x) { return h('option', { value: x.id, text: x.name }); }));
        net.value = c && liveChain(c.chain) ? c.chain : (S.chain !== 'all' && liveChain(S.chain) ? S.chain : live[0] ? live[0].id : '');
        var hint = h('div', { class: 'tw-hint', role: 'alert', 'data-tw': 'ct-hint' });
        var b = btn(c ? 'Save' : 'Add contact', function () {
          run(b, function () { return saveContact({ id: c ? c.id : null, name: name.value, address: addr.value, chain: net.value }); }, function (r) {
            if (r && r.ok) { ctx.close(); toast(c ? 'Contact saved' : 'Contact added'); } else { hint.textContent = plainErr(r); hint.className = 'tw-hint is-bad'; }
          });
        }, 'is-main is-wide');
        b.setAttribute('data-tw', 'ct-save');
        [name, addr].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); b.click(); } }); i.addEventListener('input', function () { hint.textContent = ''; }); });
        return [h('div', { class: 'tw-field' }, [h('label', { text: 'Name' }), name]), h('div', { class: 'tw-field' }, [h('label', { text: 'Address' }), addr]), h('div', { class: 'tw-field' }, [h('label', { text: 'Network' }), net]), hint, h('div', { class: 'tw-gap' }), b];
      });
    }
    function viewContacts() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Contacts' });
      var box = h('div', { 'data-tw': 'contacts' });
      function draw() {
        if (!S.contacts) { box.replaceChildren(skel(3)); return; }
        if (!S.contacts.length) { box.replaceChildren(emptyBox('empty-contacts', 'book', 'No contacts yet', 'Save an address you send to often. It shows up as a chip in Send, and in the chat you can say “send 5 USDC @Name”: the wallet fills in the address.')); return; }
        var ul = h('ul', { class: 'tw-list', 'aria-label': 'Contacts' });
        S.contacts.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (c) {
          var del = ibtn('trash', 'Delete ' + c.name, function () {
            confirmSheet({ title: 'Delete this contact?', ok: 'Delete', tw: 'ct-del-sheet', text: [h('p', { style: 'margin:0 0 12px' }, [h('b', { text: c.name }), ' · ' + chainName(c.chain) + ' · ', h('span', { class: 'tw-mono', text: short(c.address) }), h('br'), 'The address leaves your address book. Payments already sent are not affected.'])],
              onOk: function () { return removeContact(c.id); }, done: function () { toast(c.name + ' deleted'); focusView(); } });
          }, 'is-del');
          del.setAttribute('data-tw', 'ct-del');
          var ed = ibtn('edit', 'Edit ' + c.name, function () { contactSheet(c); }); ed.setAttribute('data-tw', 'ct-edit');
          ul.appendChild(h('li', { class: 'tw-ct', 'data-tw': 'contact', 'data-id': c.id, 'data-chain': c.chain }, [avatar(c.address, 34),
            h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'ct-name-txt', text: c.name }), h('small', {}, [chainCoin(c.chain, 'xs'), h('span', { text: chainName(c.chain) })]), h('small', { class: 'tw-mono', 'data-tw': 'ct-addr-txt', text: short(c.address) })]),
            copyBtn(c.address, 'Address'), ed, del]));
        });
        box.replaceChildren(ul);
      }
      var addB = h('button', { type: 'button', class: 'tw-btn is-wide', 'data-tw': 'ct-add', onclick: function () { contactSheet(null); } }, [icon('plus'), h('span', { text: 'Add contact' })]);
      add(v, [mhead('Contacts'), h('p', { class: 'tw-muted tw-mnote', text: 'Saved addresses show up as suggestions in Send. They stay in this browser.' }), box, h('div', { class: 'tw-gap' }), addB]);
      draw(); loadContacts();
      S.onData = function (k) { if (k === 'contacts') draw(); };
      return v;
    }
    function viewSites() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Connected sites' });
      var box = h('div', { 'data-tw': 'sites' });
      function draw() {
        if (S.agErr && !S.agents) { box.replaceChildren(errBox(S.agErr, function () { S.agErr = null; draw(); loadAgents(); })); return; }
        if (!S.agents) { box.replaceChildren(skel(2)); return; }
        var rows = [];
        S.agents.forEach(function (a) { (a.origins || []).forEach(function (o) { rows.push({ a: a, o: o }); }); });
        // allowed by the owner, but the agent is not connected yet (waiting for tide_connect, or the request was declined/expired)
        (S.sites || []).forEach(function (s) { if (!rows.some(function (r) { return r.o === s.origin; })) rows.push({ a: null, o: s.origin, pending: s.pending }); });
        if (!rows.length) { box.replaceChildren(empty(REALMODE ? (typeof HOST.connectSite === 'function' ? 'No site is connected. Open the agent site in a tab, then press Connect this site.' : 'No site is connected. An agent site asks through window.tide; you decide here in the panel.') : 'No site is connected. In this demo agents run inside the wallet.')); return; }
        var ul = h('ul', { class: 'tw-list', 'aria-label': 'Connected sites' });
        rows.forEach(function (r) {
          var b = btn(r.a ? 'Disconnect' : 'Remove', function () { confirmDisconnect(r.a, r.o); }, 'is-small');
          b.setAttribute('data-tw', 'site-disconnect'); b.setAttribute('aria-label', (r.a ? 'Disconnect ' : 'Remove ') + r.o);
          ul.appendChild(h('li', { class: 'tw-ct', 'data-tw': 'site', 'data-origin': r.o }, [h('i', { class: 'tw-mrow-ic', 'aria-hidden': 'true' }, icon('globe')),
            h('span', { class: 'tw-li-main' }, [h('b', { class: 'tw-mono', style: 'font-size:13px;overflow-wrap:anywhere', text: r.o }), h('small', { text: r.a ? 'as agent ' + r.a.name + (r.a.killed ? ' (stopped)' : r.a.paused ? ' (paused)' : '') : r.pending ? 'asks to connect · decide in the panel' : 'allowed · window.tide is on, waiting for the site to ask' })]), b]));
        });
        box.replaceChildren(ul);
      }
      var conn = typeof HOST.connectSite === 'function' ? h('button', { type: 'button', class: 'tw-btn is-wide is-main', 'data-tw': 'site-connect', onclick: connectSiteSheet }, [icon('plus'), h('span', { text: 'Connect this site' })]) : null;
      add(v, [mhead('Connected sites'), h('p', { class: 'tw-muted tw-mnote', text: 'Sites that can ask you for payments.' }), conn, conn ? h('div', { class: 'tw-gap' }) : null, box]);
      draw(); loadAgents(); loadSites();
      S.onData = function (k) { if (k === 'agents' || k === 'sites') draw(); };
      return v;
    }
    // "Connect this site": the active tab's address (or typed by hand) -> Chrome's "allow on this site" dialog -> the window.tide bridge only there
    function connectSiteSheet() {
      openSheet('Connect this site', function (ctx) {
        var inp = h('input', { class: 'tw-in tw-mono', placeholder: 'https://agent.example', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Site address', 'data-tw': 'site-origin' });
        var x = h('div', { class: 'tw-hint', role: 'alert', 'data-tw': 'site-hint' });
        var b = btn('Allow on this site', function () {
          run(b, function () { return HOST.connectSite(inp.value); }, function (r) {
            if (r && r.ok) { ctx.close(); toast(r.injected ? 'Connected. The page sees window.tide now.' : 'Allowed. Reload the agent page.'); loadSites(); }
            else { x.textContent = plainErr(r); x.className = 'tw-hint is-bad'; }
          });
        }, 'is-main is-wide');
        b.setAttribute('data-tw', 'site-allow');
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') b.click(); });
        if (typeof HOST.activeOrigin === 'function') Promise.resolve(HOST.activeOrigin()).then(function (o) { if (o && !inp.value) { inp.value = o; x.textContent = 'From the active tab.'; } });
        return [h('p', { class: 'tw-muted', style: 'margin:0 0 6px;font-size:13.5px', text: 'Lets this site ask you for payments. Chrome asks once.' }),
          h('div', { class: 'tw-field' }, [h('label', { text: 'Site' }), inp]), x, h('div', { class: 'tw-gap' }), b,
          h('p', { class: 'tw-nfa', text: 'https sites or http://localhost.' })];
      });
    }
    function viewAgentList() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Agents', 'data-tw': 'agents-view' });
      var p = panelAgents();
      add(v, [h('div', { class: 'tw-head tw-navhead' }, [h('h2', { text: 'Agents' }), demoChip()]), p.el]);
      every(p.tick, 1000);
      S.onData = function (k) { p.upd(k); };
      return v;
    }
    function viewActivity() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Activity', 'data-tw': 'activity-view' });
      var p = panelActivity();
      add(v, [h('div', { class: 'tw-head tw-navhead' }, [h('h2', { text: 'Activity' }), demoChip()]), p.el]);
      S.onData = function (k) { p.upd(k); };
      return v;
    }
    function viewNetworks() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Networks', 'data-tw': 'networks' });
      var live = chains.filter(function (c) { return c.enabled !== false; }), soon = chains.filter(function (c) { return c.enabled === false; });
      var ul = h('ul', { class: 'tw-list', 'aria-label': 'Live networks' }, live.map(function (c) {
        var tag = !REALMODE ? 'demo' : c.testnet ? 'testnet' : 'mainnet';
        return h('li', { class: 'tw-netrow', 'data-tw': 'net-live', 'data-chain': c.id }, [
          h('div', { class: 'tw-netrow-top' }, [netLogo(c.id), h('span', { class: 'tw-li-main' }, [h('b', { text: c.name }), h('small', { text: (c.nonEvm ? 'Not EVM · keys ' + String(c.path || '').replace("i'", "N'") : 'Chain ID ' + c.chainId) + ' · fee in ' + c.symbol + (c.swap === false ? ' · no swaps yet' : '') })]), h('span', { class: 'tw-tag', text: tag })]),
          rpcBox(c)
        ]);
      }));
      // primary and fallback RPC; the active one is marked (the engine switches by itself on primary failure or timeout)
      function rpcBox(c) {
        var urls = [c.rpc].concat(c.rpcFallback || []).filter(Boolean), box = h('div', { class: 'tw-rpc', 'data-tw': 'net-rpcs', 'data-chain': c.id });
        function draw(active) {
          box.replaceChildren.apply(box, [h('span', { class: 'tw-k', text: (c.nonEvm ? 'Node' : 'RPC') + (urls.length > 1 ? ' · read-only · switches by itself if one fails' : ' · read-only') })].concat(urls.length ? urls.map(function (u, i) {
            var on = i === active;
            return h('div', { class: 'tw-rpc-row' + (on ? ' is-active' : ''), 'data-tw': 'net-rpc', 'data-active': on ? 'true' : 'false' }, [h('span', { class: 'tw-rpc-dot', 'aria-hidden': 'true' }), h('code', { class: 'tw-mono', text: u }), h('span', { class: 'tw-tag', text: (i === 0 ? 'main' : 'backup') + (on ? ' · active' : '') }), copyBtn(u, 'RPC address')]);
          }) : [h('code', { class: 'tw-mono', 'data-tw': 'net-rpc', text: 'simulated in this demo, no RPC' })]));
        }
        draw(0);
        if (typeof api.rpcStatus === 'function') Promise.resolve(api.rpcStatus()).then(function (l) { var s = Array.isArray(l) ? l.filter(function (x) { return x.chain === c.id; })[0] : null; if (s && !dead) draw(s.active); }, function () { /* */ });
        return box;
      }
      var ul2 = soon.length ? h('ul', { class: 'tw-list tw-soonlist', 'aria-label': 'Mainnets, not yet' }, soon.map(function (c) {
        return h('li', { class: 'tw-ct is-off', 'data-tw': 'net-soon', 'data-chain': c.id }, [netLogo(c.id), h('span', { class: 'tw-li-main' }, [h('b', { text: c.name }), h('small', { text: c.soonReason || 'Not supported yet' })]), h('span', { class: 'tw-soon', text: 'soon' })]);
      })) : null;
      add(v, [mhead('Networks'), h('div', { class: 'tw-mcap', text: 'Live' }), ul,
        ul2 ? h('div', { class: 'tw-mcap', text: 'Soon' }) : null, ul2,
        REALMODE ? h('p', { class: 'tw-nfa', text: 'Mainnets move real funds. Test networks (Base Sepolia, Sepolia) carry no value.' }) : null]);
      return v;
    }
    function viewSupport() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Support' });
      add(v, [mhead('Support'),
        mgroup('Write to us', [
          mrow({ ic: 'mail', label: 'Email', sub: 'support@tidewallet.cc', href: 'mailto:support@tidewallet.cc', tw: 'support-mail', ext: true, aria: 'Email support@tidewallet.cc' }),
          mrow({ ic: 'close', label: 'X', sub: '@tidewalletcc', href: 'https://x.com/tidewalletcc', tw: 'support-x', ext: true, aria: 'Tide Wallet on X, opens a new tab' }),
          mrow({ ic: 'send', label: 'Telegram', sub: 't.me/tidewalletcc', href: 'https://t.me/tidewalletcc', tw: 'support-tg', ext: true, aria: 'Tide Wallet on Telegram, opens a new tab' })]),
        h('p', { class: 'tw-nfa', text: 'Support never asks for your recovery phrase or password. Anyone who does is not us.' })]);
      return v;
    }
    function viewAbout() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'About' });
      var live = chains.filter(function (c) { return c.enabled !== false; }).map(function (c) { return c.name; }).join(', ');
      add(v, [mhead('About'),
        h('dl', { class: 'tw-dl tw-about' }, [h('dt', { text: 'App' }), h('dd', { text: 'Tide Wallet' }),
          h('dt', { text: 'Version' }), h('dd', { 'data-tw': 'about-version', class: 'tw-mono', text: HOST.version || (REALMODE ? '—' : 'demo') }),
          h('dt', { text: 'Build' }), h('dd', { text: REALMODE ? 'EVM mainnets, Bitcoin, Solana, Tron, Stellar + test networks' : 'Demo, sample data' }),
          h('dt', { text: 'Networks' }), h('dd', { text: live })]),
        h('p', { class: 'tw-muted tw-mnote', text: REALMODE ? 'Live on EVM mainnets and on Bitcoin, Solana, Tron and Stellar (real funds), and on the test networks Base Sepolia and Sepolia. Tempo: soon. Swaps on Bitcoin, Solana, Tron and Stellar: soon. Your keys stay in this browser, encrypted with your password; Tide Wallet never sees them. No outside security review of the code yet.' : 'Tide Wallet is a demo. No network, no keys, no money. Prices and routes are samples. There is no seed phrase and no key import here.' }),
        h('p', { class: 'tw-nfa', 'data-tw': 'about-disclaimer', text: 'Not financial advice. Start with small amounts.' })]);
      return v;
    }

    // ---------- Tide Hub: the Tide Pass (TIDE holder tiers), themes, roadmap votes, releases and news ----------
    // Pass: api.getPass() (engine reads the TIDE share of supply on Robinhood Chain itself; 'soon' until the token is live).
    // Feed: hubApi.news() (the extension: bg.js fetches the chat server feed; the landing mock: api.hub). Never payouts: perks are product features.
    var TIER_ORDER = ['ripple', 'current', 'tide'];
    var TIER_NAME = { ripple: 'Ripple', current: 'Current', tide: 'Tide' };
    var THEME_NAME = { tide: 'Tide', abyss: 'Abyss', coral: 'Coral', kelp: 'Kelp', gold: 'Gold' };
    var THEME_KEY = 'tw.theme', HUBAD_KEY = 'tw.hubAdClosed';
    function passPerks() { return S.pass && S.pass.perks ? S.pass.perks : { themes: ['tide'], badge: false }; }
    function themeOk(id) { return passPerks().themes.indexOf(id) >= 0; }
    function applyTheme() {
      var id = 'tide'; try { id = localStorage.getItem(THEME_KEY) || 'tide'; } catch (e) { /* storage off */ }
      if (!THEME_NAME[id] || !themeOk(id)) id = 'tide';
      if (id === 'tide') R.removeAttribute('data-theme'); else R.setAttribute('data-theme', id);
      return id;
    }
    function setTheme(id) { if (!themeOk(id)) return; try { localStorage.setItem(THEME_KEY, id); } catch (e) { /* storage off */ } applyTheme(); say('Theme: ' + THEME_NAME[id]); }
    function loadPass(refresh) {
      if (!PASS) return Promise.resolve(null);
      return Promise.resolve(api.getPass(refresh ? { refresh: true } : {})).then(function (p) { if (p && p.ok) { S.pass = p; applyTheme(); T.key = null; updTop(); notify('pass'); } return p; }, function () { return null; });
    }
    // holder mark in the account pill: a coloured ring around the avatar (the pill is too narrow for a text badge)
    function passRing(av) {
      var t = S.pass && S.pass.tier; if (!t || !passPerks().badge || !av) return av;
      av.classList.add('tw-av-pass', 'is-' + t); av.setAttribute('data-tw', 'pass-badge'); av.setAttribute('title', 'Tide Pass · ' + TIER_NAME[t]); return av;
    }
    function passBadge() {
      var t = S.pass && S.pass.tier; if (!t || !passPerks().badge) return null;
      return h('span', { class: 'tw-pass-chip is-' + t, 'data-tw': 'pass-badge', title: 'Tide Pass · ' + TIER_NAME[t] }, TIER_NAME[t]);
    }
    function loadHub(refresh) {
      if (!hubApi) return Promise.resolve(null);
      return Promise.resolve(hubApi.news(refresh ? { refresh: true } : {})).then(function (r) { if (r && r.ok) { S.hub = r; notify('hub'); } return r; }, function () { return null; });
    }
    // banner slides (Tide Hub feed: news.slides = [{ id, img:'hub/…webp', alt }]): image slides that turn by themselves every 5 s.
    // Pauses on hover / focus / hidden tab; no auto-turn with reduced motion (dots and swipe still work). Slides whose image fails are dropped.
    var CAR_MS = 5000, carOk = {};
    function slidesReady(sl, cb) {
      var left = sl.length, ok = [];
      sl.forEach(function (s, k) {
        if (carOk[s.img] != null) { if (carOk[s.img]) ok[k] = s; if (!--left) cb(ok.filter(Boolean)); return; }
        var im = new Image(); im.onload = function () { carOk[s.img] = true; ok[k] = s; if (!--left) cb(ok.filter(Boolean)); }; im.onerror = function () { carOk[s.img] = false; if (!--left) cb(ok.filter(Boolean)); }; im.setAttribute('src', s.img);
      });
    }
    function carousel(sl, closeBtn) {
      var n = sl.length, i = 0, hover = false, focus = false;
      var reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      var slides = sl.map(function (s, k) {
        return h('button', { type: 'button', class: 'tw-hubcar-slide', 'aria-roledescription': 'slide', 'aria-label': (k + 1) + ' of ' + n + ': ' + (s.alt || 'Tide Hub') + '. Open Tide Hub', 'data-tw': 'hub-slide', 'data-id': s.id, onclick: function () { go('hub'); } },
          [h('img', { src: s.img, alt: '', draggable: 'false' })]);
      });
      var track = h('div', { class: 'tw-hubcar-track' }, slides);
      var dots = n > 1 ? sl.map(function (s, k) { var d = h('button', { type: 'button', class: 'tw-hubcar-dot', 'aria-label': 'Slide ' + (k + 1), 'data-tw': 'hub-dot', onclick: function () { show(k); } }, [h('i', { 'aria-hidden': 'true' })]); return d; }) : [];
      var wrap = h('div', { class: 'tw-hubcar', role: 'region', 'aria-roledescription': 'carousel', 'aria-label': 'Tide Hub news', 'data-tw': 'hub-ad' }, [h('div', { class: 'tw-hubcar-view' }, [track]), n > 1 ? h('div', { class: 'tw-hubcar-dots' }, dots) : null, closeBtn]);
      function show(k) {
        i = (k + n) % n; track.style.transform = 'translateX(' + (-100 * i) + '%)'; wrap.setAttribute('data-slide', String(i + 1));
        slides.forEach(function (s, j) { s.tabIndex = j === i ? 0 : -1; s.setAttribute('aria-hidden', j === i ? 'false' : 'true'); });
        dots.forEach(function (d, j) { d.classList.toggle('is-on', j === i); d.setAttribute('aria-current', j === i ? 'true' : 'false'); });
      }
      wrap.addEventListener('mouseenter', function () { hover = true; }); wrap.addEventListener('mouseleave', function () { hover = false; });
      wrap.addEventListener('focusin', function () { focus = true; }); wrap.addEventListener('focusout', function () { focus = false; });
      var x0 = null; wrap.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
      wrap.addEventListener('pointerup', function (e) { if (x0 == null) return; var dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) { show(i + (dx < 0 ? 1 : -1)); e.preventDefault(); } });
      if (n > 1 && !reduced) every(function () { if (!hover && !focus && document.visibilityState === 'visible' && wrap.isConnected) show(i + 1); }, CAR_MS);
      show(0); return wrap;
    }
    // the "ad" under the network picker on Home: opens the Hub. Closing hides this banner until the feed has a new one.
    function hubAd() {
      if (!hubApi && !PASS) return null;
      var box = h('div', { 'data-tw': 'hub-ad-box' });
      function draw() {
        var b = S.hub && S.hub.news && S.hub.news.banner, id = b ? b.id : 'hub-default', closed = null;
        try { closed = localStorage.getItem(HUBAD_KEY); } catch (e) { /* storage off */ }
        if (closed === id) { box.replaceChildren(); return; }
        var t = S.pass && S.pass.tier;
        var x = ibtn('close', 'Hide this banner', function (e) { e.stopPropagation(); try { localStorage.setItem(HUBAD_KEY, id); } catch (er) { /* storage off */ } box.replaceChildren(); say('Banner hidden. Tide Hub stays in the menu.'); }, 'is-sm tw-hubad-x');
        x.setAttribute('data-tw', 'hub-ad-close');
        var sl = S.hub && S.hub.news && Array.isArray(S.hub.news.slides) ? S.hub.news.slides : [];
        if (sl.length) {
          var sig = sl.map(function (z) { return z.img; }).join('|');
          if (box._sig === sig && box.firstChild) return;                // the same slides: keep the running carousel
          slidesReady(sl, function (ok) { if (!ok.length) { drawText(); return; } if (box._sig === sig && box.querySelector('.tw-hubcar')) return; box._sig = sig; box.replaceChildren(carousel(ok, x)); });
          if (!box.firstChild) drawText();
          return;
        }
        drawText();
        function drawText() {
        box._sig = null;
        var card = h('button', { type: 'button', class: 'tw-hubad', 'data-tw': 'hub-ad', onclick: function () { go('hub'); } }, [
          h('span', { class: 'tw-hubad-glow', 'aria-hidden': 'true' }),
          h('span', { class: 'tw-hubad-k' }, [h('i', { class: 'tw-hubad-dot', 'aria-hidden': 'true' }), (b && b.kicker) || 'Tide Hub', t ? h('b', { text: ' · ' + TIER_NAME[t] + ' pass' }) : null]),
          h('span', { class: 'tw-hubad-t', text: t ? 'Your Tide Pass perks are on' : (b && b.title) || 'Tide Pass is coming' }),
          h('span', { class: 'tw-hubad-s', text: (b && b.text) || 'Hold TIDE, unlock more of the wallet. Releases and news inside.' }),
          h('span', { class: 'tw-hubad-go', 'aria-hidden': 'true' }, ['Open Hub', icon('chev')])]);
        box.replaceChildren(h('div', { class: 'tw-hubad-wrap' }, [card, x]));
        }
      }
      draw(); box._upd = draw; return box;
    }
    function fmtPct(p) { return p >= 0.1 ? nf(2, 2).format(p) + '%' : p >= 0.001 ? nf(2, 4).format(p) + '%' : p > 0 ? '< 0.001%' : '0%'; }
    function perkLines(pk) {
      var b = S.pass && S.pass.base || {};
      return [pk.badge ? 'Holder badge in the header' : null,
        'Themes: ' + pk.themes.map(function (x) { return THEME_NAME[x]; }).join(', '),
        pk.chatBoost ? 'Assistant: a reserve after the shared daily limit' + (pk.chatBoost > 1 ? ', ' + (pk.chatBoost === 2 ? '2' : '3') + '× messages a minute' : '') : null,
        pk.openPerAgent > (b.openPerAgent || 20) ? 'Up to ' + pk.openPerAgent + ' open plans and orders per agent' : null,
        pk.sessionHours > (b.sessionHours || 24) ? 'Trading sessions up to ' + pk.sessionHours + ' h' : null,
        pk.early ? 'Early posts in the Hub' : null, pk.vote ? 'Votes on the roadmap' : null].filter(Boolean);
    }
    function viewHub() {
      var v = h('section', { class: 'tw-view', 'aria-label': 'Tide Hub' });
      // ---------- TIDE: the token's own card (address, stage, curve progress). Data: hubApi.tide() -> our server's /token. Absent in the site demo. ----------
      var TIDEAPI = hubApi && typeof hubApi.tide === 'function', tideBox = h('div', { 'data-tw': 'hub-tide' }), TD = null;
      var tnum = function (n, d) { if (n == null || !isFinite(n)) return '—'; var a = Math.abs(n); if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M'; if (a >= 1e3) return (n / 1e3).toFixed(1) + 'K'; if (a >= 1) return n.toFixed(d == null ? 2 : d); if (a === 0) return '0'; if (a < 0.0001) return '< 0.0001'; return n.toFixed(Math.min(18, 2 - Math.floor(Math.log10(a)))); };
      // B9: tideLive = { at, seen } from bg (first time this wallet verified the live address). Shown once: the Hub marks it seen when it draws the banner.
      var TL = null, TL_FRESH_MS = 10 * 60000, tlShown = false;
      function loadTide() { if (!TIDEAPI) return Promise.resolve(); return hubApi.tide().then(function (r) { TD = r && r.ok ? r : TD; }, function () {})
        .then(function () { return typeof hubApi.state === 'function' ? hubApi.state().then(function (r) { if (r && r.ok) TL = r.tideLive || null; }, function () {}) : null; }); }
      function drawTide() {
        if (!TIDEAPI || !TD) { tideBox.replaceChildren(); return; }
        var head1 = h('div', { class: 'tw-pass-head' }, [h('span', { class: 'tw-k', text: 'TIDE' }), h('span', { style: 'flex:1' }), h('span', { class: 'tw-mono tw-muted', text: 'Robinhood Chain · Pons' })]);
        if (TD.status === 'unverified') {                                   // 0.2.9: the server sent an address without the team's offline signature
          rc(tideBox, h('div', { class: 'tw-pass tw-tide is-bad', 'data-tw': 'tide-unverified', role: 'alert' }, [head1,
            h('b', { text: 'Address not verified' }),
            h('p', { text: 'Our server sent a TIDE address that is not signed by the Tide Wallet team. The wallet does not use it. Do not buy or send anything to it until this card shows the official address again.' }),
            h('p', { class: 'tw-mono tw-muted tw-tide-raw', text: TD.token })]), tideCheckBox());
          return;
        }
        if (TD.status !== 'live') {
          rc(tideBox, h('div', { class: 'tw-pass is-soon', 'data-tw': 'tide-soon' }, [head1, h('p', { class: 'tw-muted', text: 'Not launched yet. The contract address will appear here and on tidewallet.cc at the same moment. Any other address is not ours.' })]), tideCheckBox());
          return;
        }
        var q = TD.quote || 'ETH', stageTxt = TD.stage === 'curve' ? 'On the bonding curve' : TD.stage === 'graduating' ? 'Curve complete · moving to Uniswap v4' : TD.stage === 'pool' ? 'Trading on Uniswap v4' : 'Live';
        var rows = [head1,
          h('div', { class: 'tw-tide-addr' }, [h('span', { class: 'tw-mono', 'data-tw': 'tide-addr', text: TD.token }), copyBtn(TD.token, 'Address')]),
          h('b', { 'data-tw': 'tide-stage', text: stageTxt })];
        if (TD.stage === 'curve' && TD.curve) {
          var pct = Math.max(0, Math.min(100, TD.curve.progress * 100));
          var bar = h('div', { class: 'tw-tide-bar', role: 'progressbar', 'aria-label': 'Bonding curve', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': pct.toFixed(1) }, [h('i', {})]);
          bar.firstChild.style.width = pct.toFixed(2) + '%';
          rows.push(bar, h('p', { class: 'tw-muted', 'data-tw': 'tide-curve', text: pct.toFixed(pct < 10 ? 2 : 1) + '% · ' + tnum(TD.curve.raised, 3) + ' of ' + tnum(TD.curve.threshold, 2) + ' ' + q + '. Then a Uniswap v4 pool with locked liquidity.' }));
        }
        if (TD.marketCap != null) rows.push(h('p', { class: 'tw-mono', text: 'Market cap ' + tnum(TD.marketCap) + ' ' + q + (TD.marketCapUsd != null ? ' · $' + tnum(TD.marketCapUsd) : '') }));
        rows.push(h('div', { class: 'tw-tide-links' }, [
          h('a', { class: 'tw-btn is-small is-main', href: TD.links.pons, target: '_blank', rel: 'noopener noreferrer', 'data-tw': 'tide-pons', text: 'Open on Pons' }),
          h('a', { class: 'tw-btn is-small is-ghost', href: TD.links.explorer, target: '_blank', rel: 'noopener noreferrer', 'data-tw': 'tide-scan', title: 'Open the TIDE contract on Robinhood Chain’s block explorer (Blockscout) and compare the address', text: 'Check on explorer' })]));
        // Tide Wallet has no window.ethereum, so it cannot connect to Pons: TIDE is bought with another wallet and sent here (0.2.9, owner's choice: link out, no in-wallet buy)
        var tw = curWallet(), ta = tw && ADDR_RE.test(tw.address) ? tw.address : '';
        if (ta) rows.push(h('div', { class: 'tw-tide-recv', 'data-tw': 'tide-recv' }, [
          h('b', { text: 'Getting TIDE into Tide Wallet' }),
          h('p', { class: 'tw-muted', text: 'Tide Wallet does not connect to Pons. Buy there with a wallet that does, then send TIDE to this account on Robinhood Chain. Fees on Robinhood Chain are paid in ETH on that network.' }),
          h('p', { class: 'tw-muted', 'data-tw': 'tide-only-checked', text: 'This wallet lists only checked tokens, and TIDE only at the signed address. A “TIDE” that shows up somewhere else and not here is not ours.' }),
          h('div', { class: 'tw-tide-addr' }, [h('span', { class: 'tw-mono', 'data-tw': 'tide-recv-addr', title: ta, text: short(ta) }), copyBtn(ta, 'Address')]),
          tideGas()]));
        var tax = TD.creatorTaxBps != null ? (TD.creatorTaxBps ? ' plus a ' + +(TD.creatorTaxBps / 100).toFixed(2) + '% creator tax' : ', no creator tax') : ' plus any creator tax';
        rows.push(h('p', { class: 'tw-muted tw-tide-note', 'data-tw': 'tide-note', text: 'A new launch: the price can move fast and go to zero. 1% Pons fee per trade' + tax + '. In the first seconds after launch an anti-sniper tax can take up to 99% of a buy: wait a minute. Check the contract address above before you buy. Not financial advice.' + (TD.stale ? ' Last known data.' : '') }));
        // B8: the wallet's first sight of the live address is never before the launch, so "minutes ago" here errs on the safe side
        if (TL && Date.now() - TL.at < TL_FRESH_MS) rows.splice(3, 0, h('p', { class: 'tw-tide-fresh', role: 'alert', 'data-tw': 'tide-fresh', text: 'Launched minutes ago. Right after launch an anti-sniper tax can take up to 99% of a buy. Waiting a few minutes costs nothing.' }));
        head1.insertBefore(h('span', { class: 'tw-tag is-fill', 'data-tw': 'tide-official', title: 'Address signed by the Tide Wallet team and checked by this wallet', text: 'Official' }), head1.children[1]);
        var news = null;
        if (TL && (!TL.seen || tlShown)) {                                   // B9: once; stays for this visit of the Hub
          news = h('div', { class: 'tw-tide-live', role: 'status', 'data-tw': 'tide-live' }, [h('b', { text: 'TIDE is live' }),
            h('small', { text: 'The official address, signed by the Tide Wallet team, is in the card below. Any other address is not ours.' })]);
          if (!tlShown) { tlShown = true; if (typeof hubApi.tideLiveSeen === 'function') hubApi.tideLiveSeen(); }
        }
        rc(tideBox, news, h('div', { class: 'tw-pass tw-tide', 'data-tw': 'tide-card', 'data-stage': TD.stage }, rows), tideCheckBox());
      }
      // A4 (0.2.9): fees on Robinhood Chain are paid in ETH on that network. Measured on real Pons trades (11.12.2026, gas price ~0.02 gwei):
      // a curve buy ~133k gas, a pool buy ~248k gas, median fee about 0.000003–0.000005 ETH, the most expensive seen 0.00012 ETH.
      // Links: only Robinhood's own docs page and the canonical bridge it names (lookalike "Robinhood bridge" sites exist).
      var RH_BRIDGE_DOCS = 'https://docs.robinhood.com/chain/bridging', RH_BRIDGE = 'https://portal.arbitrum.io/bridge?destinationChain=robinhood-chain&sourceChain=ethereum', RH_FEE_ENOUGH = 0.0002;
      // A4 + 0.3.0: while Robinhood Chain does not answer, the last ETH balance seen in this panel is shown as "last known"
      // (with its time), with Retry; nothing known yet -> "checking", not "not known"
      var gasRetry = 0, gasT = null;
      function tideGas() {
        var a = S.bal && (S.bal.assets || []).filter(function (x) { return x.chain === 'robinhood' && x.symbol === 'ETH'; })[0];
        var down = S.bal && (S.bal.errors || []).some(function (e) { return e && e.chain === 'robinhood'; });
        if (S.bal && !down) { S.rhEth = { v: a ? a.balance : 0, at: Date.now() }; gasRetry = 0; }
        var last = down && (a ? { v: a.balance, at: a.staleAt || (S.rhEth && S.rhEth.at) || null } : S.rhEth);
        var eth = S.bal && !down ? (a ? a.balance : 0) : last ? last.v : null, low = eth != null && eth < RH_FEE_ENOUGH;
        if (down && gasRetry < 3 && !gasT) gasT = setTimeout(function () { gasT = null; gasRetry++; if (!dead) loadBal(); }, 15000);   // a short outage heals itself
        var hm = last && last.at ? new Date(last.at).toISOString().slice(11, 16) + ' UTC' : '';
        var txt = eth == null ? (S.bal ? 'ETH on Robinhood Chain: the network did not answer, checking again.' : 'ETH on Robinhood Chain: checking…')
          : 'ETH on Robinhood Chain: ' + (S.hideBal ? MASK : amt(eth)) + (down ? ' · last known' + (hm ? ', ' + hm : '') : '') + (low ? ' · not enough for fees yet' : ' · enough for fees');
        return h('div', { class: 'tw-tide-gas' + (low ? ' is-low' : ''), 'data-tw': 'tide-gas', 'data-low': low ? 'true' : 'false' }, [
          h('small', { 'data-tw': 'tide-gas-bal', 'data-stale': down && eth != null ? 'true' : 'false', text: txt }),
          down ? h('button', { type: 'button', class: 'tw-btn is-small is-ghost', 'data-tw': 'tide-gas-retry', text: 'Retry', onclick: function () { gasRetry = 0; loadBal(); } }) : null,
          h('small', { class: 'tw-muted', text: 'One trade on Pons has cost about 0.000005 ETH in fees (up to 0.0001 ETH when busy); 0.001 ETH covers many. Bring ETH with the canonical Arbitrum bridge (about 10 minutes from Ethereum) or another route on Robinhood’s list. Lookalike bridge sites exist: use these links.' }),
          h('div', { class: 'tw-tide-links' }, [
            h('a', { class: 'tw-btn is-small is-ghost', href: RH_BRIDGE, target: '_blank', rel: 'noopener noreferrer', 'data-tw': 'tide-bridge', text: 'Arbitrum bridge' }),
            h('a', { class: 'tw-btn is-small is-ghost', href: RH_BRIDGE_DOCS, target: '_blank', rel: 'noopener noreferrer', 'data-tw': 'tide-bridge-docs', text: 'Robinhood’s bridge list' })])]);
      }
      // "Is this TIDE?": paste a Robinhood Chain address -> official / imitation (symbol or name like TIDE) / another token. Engine: api.tideCheck.
      var TCHK = typeof api.tideCheck === 'function', tcIn = null, tcOut = null;
      function tideCheckBox() {
        if (!TCHK) return null;
        tcIn = tcIn || h('input', { class: 'tw-in tw-mono', type: 'text', 'data-tw': 'tide-check-in', placeholder: '0x… token address', 'aria-label': 'Token address on Robinhood Chain', spellcheck: 'false', autocomplete: 'off', maxlength: '64' });
        tcOut = tcOut || h('p', { class: 'tw-tide-res', 'data-tw': 'tide-check-out', 'aria-live': 'polite' });
        var go = h('button', { type: 'button', class: 'tw-btn is-small', 'data-tw': 'tide-check-go', text: 'Check' });
        function say(kind, txt) { tcOut.className = 'tw-tide-res is-' + kind; tcOut.setAttribute('data-kind', kind); tcOut.textContent = txt; }
        function run1() {
          var a = String(tcIn.value || '').trim(); if (!ADDR_RE.test(a)) { say('bad', 'Paste a 0x address (42 characters).'); return; }
          go.disabled = true; say('wait', 'Checking…');
          Promise.resolve(api.tideCheck(a)).then(function (r) {
            if (!r || !r.ok) { say('bad', (r && r.message) || 'Could not check this address.'); return; }
            var nm = [r.symbol, r.name && r.name !== r.symbol ? r.name : null].filter(Boolean).join(' · ');
            if (r.official) say('ok', 'This is the official TIDE.');
            else if (!r.live) say(r.lookalike === false ? 'plain' : 'bad', 'Not the official TIDE: this wallet has no signed TIDE address yet (not launched, or not verified), so no token called TIDE can be trusted now.' + (nm ? ' This one calls itself ' + nm + '.' : ''));
            else if (r.lookalike) say('bad', 'Not the official TIDE. It calls itself ' + nm + ' to look like it. Do not buy it.');
            else if (r.contract === false) say('bad', 'Not the official TIDE. There is no token contract at this address on Robinhood Chain.');
            else if (r.rpc === false) say('bad', 'Not the official TIDE. (Robinhood Chain did not answer, so its name is unknown.)');
            else say('plain', 'Not TIDE.' + (nm ? ' This token is ' + nm + '.' : ''));
          }, function () { say('bad', 'Could not check this address.'); }).then(function () { go.disabled = false; });
        }
        go.onclick = run1; tcIn.onkeydown = function (e) { if (e.key === 'Enter') run1(); };
        return h('div', { class: 'tw-tide-check', 'data-tw': 'tide-check' }, [h('b', { text: 'Is this TIDE?' }), h('small', { class: 'tw-muted', text: 'Paste a token address from Robinhood Chain. Fake tokens copy the name; only the address tells.' }), h('div', { class: 'tw-tide-check-row' }, [tcIn, go]), tcOut]);
      }
      var passBox = h('div', { 'data-tw': 'hub-pass' }), ptsBox = h('div', { 'data-tw': 'hub-points' }), themeBox = h('div', { 'data-tw': 'hub-themes' }), pollBox = h('div', { 'data-tw': 'hub-polls' }), feedBox = h('div', { 'data-tw': 'hub-feed' });
      var refresh = ibtn('refresh', 'Refresh', function () { run(refresh, function () { return Promise.all([loadTide(), loadPass(true), loadHub(true), loadPts()]); }, function () { drawAll(); toast('Hub updated'); }); }, 'is-sm');
      // ---------- Tide Points: one linked address, its total and level, how to earn, the public board. Features only, never payouts. ----------
      var PTS = hubApi && typeof hubApi.points === 'function';
      var PTS_WAYS = [['Link an address', '+100', 'once'], ['Vote in a roadmap poll', '+10', 'from 500 points, once per poll'], ['Invite someone', '+50', 'counted after their wallet makes 3 transactions; they get +25'], ['An agent pays through the rails', '+5', 'per mainnet payment or swap, counted on chain; in the weekly cap'], ['Report a bug or a security issue', '+50 to +1000', 'set by the team'], ['Quests and guides', 'varies', 'announced here']];
      var PTS_LEVELS = [[1, 500, 'Ripple perks without TIDE: themes, holder ring, roadmap votes'], [2, 2000, 'Everything above, plus early posts']];
      var ACT_NAME = { link: 'Linked this address', vote: 'Roadmap vote', invite: 'Invite counted', invited: 'Joined with an invite', agent_pay: 'Agent payment through Tide', bug: 'Bug report', quest: 'Quest', guide: 'Guide', fix: 'Correction' };
      function loadPts() { if (!PTS) return Promise.resolve(); return Promise.resolve(hubApi.points()).then(function (r) { if (!dead && r && r.ok) S.pts = r; }, function () {}); }
      function drawPoints() {
        if (!PTS) { ptsBox.replaceChildren(); return; }
        var r = S.pts; if (!r) { rc(ptsBox, skel(2)); return; }
        var L = r.linked, cur = curWallet();
        var board = r.top && r.top.length ? h('div', { class: 'tw-pts-board', 'data-tw': 'pts-board' }, [h('span', { class: 'tw-k', text: 'Top' }),
          h('ol', {}, r.top.slice(0, 5).map(function (x) { var me = L && L.address && x.address === (L.address.slice(0, 6) + '…' + L.address.slice(-4)); return h('li', { class: me ? 'is-me' : null }, [h('span', { class: 'tw-mono', text: '#' + x.rank }), h('span', { class: 'tw-mono', text: x.address }), h('b', { class: 'tw-mono', text: String(x.total) })]); }))]) : null;
        var ways = h('details', { class: 'tw-pts-ways', 'data-tw': 'pts-ways' }, [h('summary', { text: 'How to earn' }),
          h('ul', {}, PTS_WAYS.map(function (w) { return h('li', {}, [h('span', { text: w[0] }), h('b', { class: 'tw-mono', text: w[1] }), h('small', { text: w[2] })]); })),
          h('ul', { class: 'tw-pts-lv' }, PTS_LEVELS.map(function (l) { return h('li', {}, [h('b', { class: 'tw-mono', text: l[1] }), h('span', { text: l[2] })]); })),
          h('small', { class: 'tw-muted', text: 'Automatic points: up to 300 a week. Points unlock features only: no payouts, no conversion.' })]);
        var head1 = h('div', { class: 'tw-pass-head' }, [h('span', { class: 'tw-k', text: 'Tide Points' })]);
        // quests from the feed; a done mark when the linked address got it (the team awards them by hand)
        var qs = S.hub && S.hub.news && Array.isArray(S.hub.news.quests) ? S.hub.news.quests : [], done = L && Array.isArray(L.quests) ? L.quests : [];
        var quests = qs.length ? h('div', { class: 'tw-pts-quests', 'data-tw': 'pts-quests' }, [h('span', { class: 'tw-k', text: 'Quests' })].concat(qs.map(function (q) {
          var ok = done.indexOf(q.id) >= 0;
          return h('div', { class: 'tw-quest' + (ok ? ' is-done' : ''), 'data-tw': 'quest-' + q.id }, [
            h('div', { class: 'tw-quest-top' }, [h('b', { text: q.title }), h('span', { class: 'tw-mono', text: ok ? 'done' : '+' + q.pts })]),
            q.text ? h('p', { text: q.text }) : null, !ok && q.how ? h('small', { text: q.how + (q.until ? ' Until ' + String(q.until).slice(0, 10) + '.' : '') }) : null]);
        }))) : null;
        if (!L) {
          var can = REALMODE && r.server !== false && cur && cur.kind !== 'watch';
          var lb = btn(can ? 'Link ' + cur.name : r.server === false ? 'Link (not in the demo)' : 'Pick an account that can sign', null, 'is-small is-main'); lb.setAttribute('data-tw', 'pts-link'); lb.disabled = !can;
          var invIn = h('input', { class: 'tw-in tw-mono tw-pts-inv', maxlength: '8', placeholder: 'Invite code (optional)', 'aria-label': 'Invite code, optional', 'data-tw': 'pts-invite', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
          lb.addEventListener('click', function () { run(lb, function () { return hubApi.pointsLink(cur && cur.id, invIn.value); }, function (x) { if (x && x.ok) { toast((x.earned ? '+' + x.earned + ' Tide Points' : 'Linked') + (x.invite === 'pending' ? ' · invite noted' : x.invite ? ' · invite code not counted' : '')); say('Tide Points linked'); Promise.all([loadPts(), loadPass(true), loadHub(true)]).then(drawAll); } else toast((x && x.message) || 'Not linked'); }); });
          rc(ptsBox, h('div', { class: 'tw-pts', 'data-tw': 'pts-card', 'data-linked': 'false' }, [head1,
            h('p', { class: 'tw-muted', text: 'Earn points for things our server can check and for work the team rewards. 500 points open the Ripple perks without holding TIDE.' }),
            h('div', { class: 'tw-pass-link' }, [h('div', {}, [h('b', { text: 'Link one account' }), h('small', { text: 'Signs a message with ' + (cur ? cur.name : 'the current account') + ' (no transaction) and shares that one address with our server. Chat messages are never tied to it.' })]), lb]),
            can ? invIn : null, quests, ways, board]));
          return;
        }
        var nx = L.next, prog = nx ? Math.max(0, Math.min(1, L.total / nx.min)) : 1;
        var ul = btn('Unlink', null, 'is-small'); ul.setAttribute('data-tw', 'pts-unlink');
        ul.addEventListener('click', function () { run(ul, function () { return hubApi.pointsUnlink(); }, function () { Promise.all([loadPts(), loadPass(true), loadHub(true)]).then(drawAll); toast('Tide Points unlinked on this device'); }); });
        rc(ptsBox, h('div', { class: 'tw-pts is-on' + (L.level ? ' is-l' + L.level : ''), 'data-tw': 'pts-card', 'data-linked': 'true', 'data-level': String(L.level) }, [head1,
          h('div', { class: 'tw-pass-big' }, [h('b', { 'data-tw': 'pts-total', text: String(L.total) }), h('span', { text: L.level ? 'Level ' + L.level + (L.level === 1 ? ' · Ripple perks' : ' · early posts') : 'points' })]),
          nx ? h('div', { class: 'tw-pass-bar', role: 'progressbar', 'aria-label': 'Progress to level ' + nx.level, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(prog * 100)) }, [h('i', { style: 'width:' + (prog * 100).toFixed(1) + '%' })]) : null,
          h('small', { class: 'tw-muted', text: (nx ? nx.left + ' to level ' + nx.level : 'Top level: every points perk is on.') + (L.rank ? ' · #' + L.rank + ' on the board' : '') }),
          L.recent && L.recent.length ? h('ul', { class: 'tw-pts-recent', 'data-tw': 'pts-recent' }, L.recent.slice(0, 5).map(function (x) { return h('li', {}, [h('span', { text: x.note || ACT_NAME[x.act] || x.act }), h('b', { class: 'tw-mono' + (x.pts < 0 ? ' is-neg' : ''), text: (x.pts > 0 ? '+' : '') + x.pts })]); })) : null,
          L.invites ? h('div', { class: 'tw-pts-invite', 'data-tw': 'pts-invite-code' }, [h('div', {}, [h('span', { class: 'tw-k', text: 'Your invite code' }), h('b', { class: 'tw-mono', text: L.invites.code }),
            h('small', { text: L.invites.counted + ' counted · ' + L.invites.pending + ' waiting for 3 transactions' })]), (function () { var cb = ibtn('copy', 'Copy invite code', function () { copy(L.invites.code, 'Invite code', 'Copied'); }); cb.setAttribute('data-tw', 'pts-invite-copy'); return cb; })()]) : null,
          h('div', { class: 'tw-pass-link is-on' }, [h('div', {}, [h('b', { text: 'Linked: ' + (L.address ? L.address.slice(0, 6) + '…' + L.address.slice(-4) : '') }), h('small', { text: 'Only this address and its points are on our server.' })]), ul]),
          quests, ways, board]));
      }

      refresh.setAttribute('data-tw', 'hub-refresh');
      function tierCards(cur) {
        var base = S.pass && S.pass.base;
        return h('div', { class: 'tw-tiers', role: 'list' }, (S.pass ? S.pass.tiers : []).map(function (t) {
          var on = cur === t.id, got = cur && TIER_ORDER.indexOf(cur) >= TIER_ORDER.indexOf(t.id);
          return h('div', { class: 'tw-tier is-' + t.id + (on ? ' is-on' : '') + (got ? ' is-got' : ''), role: 'listitem', 'data-tw': 'tier-' + t.id }, [
            h('div', { class: 'tw-tier-top' }, [h('b', { text: t.name }), h('span', { class: 'tw-mono', text: '≥ ' + t.minPct + '% of supply' }), on ? h('span', { class: 'tw-tier-you', text: 'You' }) : null]),
            h('ul', {}, perkLines(t.perks).map(function (l) { return h('li', { text: l }); }))]);
        }).concat(base ? [h('p', { class: 'tw-muted tw-tier-base', text: 'Everyone keeps today’s wallet: ' + base.openPerAgent + ' open plans and orders per agent, sessions up to ' + base.sessionHours + ' h. A tier only adds.' })] : []));
      }
      function drawPass() {
        var p = S.pass;
        if (!PASS) { passBox.replaceChildren(); return; }
        if (!p) { rc(passBox, skel(2)); return; }
        var head1 = h('div', { class: 'tw-pass-head' }, [h('span', { class: 'tw-k', text: 'Tide Pass' }), h('span', { style: 'flex:1' }), refresh]);
        if (p.status === 'soon') {
          rc(passBox, h('div', { class: 'tw-pass is-soon', 'data-tw': 'pass-soon' }, [head1,
            h('div', { class: 'tw-pass-big' }, [h('b', { text: 'Soon' }), h('span', { text: 'TIDE on Robinhood Chain' })]),
            h('p', { class: 'tw-muted', text: 'When TIDE is live, the wallet checks your share of the supply on its own accounts. Nothing leaves this device unless you link the pass to the assistant.' }),
            tierCards(null)]));
          return;
        }
        if (p.status === 'error') { rc(passBox, h('div', { class: 'tw-pass' }, [head1, errBox(p.message || 'Could not read Robinhood Chain.', function () { loadPass(true).then(drawAll); }), tierCards(null)])); return; }
        var t = p.tier, nx = p.next ? TIER_NAME[p.next] : null;
        var minNext = p.next ? (p.tiers.filter(function (x) { return x.id === p.next; })[0] || {}).minPct : null;
        var prog = minNext ? Math.max(0, Math.min(1, p.pct / minNext)) : 1;
        var linkRow = null;
        if (t && hubApi && S.hub && S.hub.server) {
          var lk = S.hub.link;
          if (lk) {
            var ul = btn('Unlink', null, 'is-small'); ul.setAttribute('data-tw', 'pass-unlink');
            ul.addEventListener('click', function () { run(ul, function () { return hubApi.unlink(); }, function () { loadHub(true).then(drawAll); toast('Pass unlinked'); }); });
            linkRow = h('div', { class: 'tw-pass-link is-on', 'data-tw': 'pass-linked' }, [h('div', {}, [h('b', { text: 'Linked to the assistant' }), h('small', { text: TIER_NAME[lk.tier] + ' · until ' + hms(lk.expiresAt) + '. Renew after that.' })]), ul]);
          } else {
            var lb = btn('Link pass', null, 'is-small is-main'); lb.setAttribute('data-tw', 'pass-link');
            lb.addEventListener('click', function () { run(lb, function () { return hubApi.link(); }, function (r) { if (r && r.ok) { toast('Pass linked: ' + TIER_NAME[r.tier]); say('Tide Pass linked'); loadHub(true).then(drawAll); } else toast((r && r.message) || 'Could not link the pass.', 3200); }); });
            linkRow = h('div', { class: 'tw-pass-link', 'data-tw': 'pass-link-row' }, [h('div', {}, [h('b', { text: 'Use the pass in the assistant' }), h('small', { text: 'Signs a message with your holding account and shares that one address with the Tide Wallet server. No transaction, no cost. Needed for the chat reserve and votes.' })]), lb]);
          }
        }
        rc(passBox, h('div', { class: 'tw-pass' + (t ? ' is-' + t : ' is-none'), 'data-tw': 'pass-card', 'data-tier': t || 'none' }, [head1,
          h('div', { class: 'tw-pass-big' }, [h('b', { 'data-tw': 'pass-tier', text: t ? TIER_NAME[t] : 'No tier yet' }), h('span', { class: 'tw-mono', 'data-tw': 'pass-share', text: (S.hideBal ? '•••' : fmtPct(p.pct)) + ' of TIDE supply' })]),
          nx ? h('div', { class: 'tw-pass-bar', role: 'progressbar', 'aria-label': 'Progress to ' + nx, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(prog * 100)) }, [h('i', { style: 'width:' + (prog * 100).toFixed(1) + '%' })]) : null,
          nx ? h('small', { class: 'tw-muted', text: (S.hideBal ? '' : '+' + fmtPct(p.toNextPct) + ' ') + 'to ' + nx }) : h('small', { class: 'tw-muted', text: 'Top tier. Every perk is on.' }),
          p.stale ? h('small', { class: 'tw-muted', text: 'Last read ' + hms(p.at) + '. Refresh to check again.' }) : null,
          linkRow, tierCards(t)]));
      }
      function drawThemes() {
        if (!PASS) { themeBox.replaceChildren(); return; }
        var cur = applyTheme();
        rc(themeBox, h('div', { class: 'tw-hub-sec' }, [h('h3', { class: 'tw-k', text: 'Themes' }),
          h('div', { class: 'tw-themes', role: 'radiogroup', 'aria-label': 'Wallet theme' }, Object.keys(THEME_NAME).map(function (id) {
            var ok = themeOk(id), need = ok ? null : (S.pass && S.pass.tiers || []).filter(function (t) { return t.perks.themes.indexOf(id) >= 0; })[0];
            return h('button', { type: 'button', class: 'tw-theme is-' + id + (cur === id ? ' is-on' : ''), role: 'radio', 'aria-checked': cur === id ? 'true' : 'false', disabled: !ok, 'data-tw': 'theme-' + id,
              title: ok ? THEME_NAME[id] : THEME_NAME[id] + ': ' + (need ? need.name : 'Tide') + ' tier', onclick: function () { setTheme(id); drawThemes(); } },
              [h('i', { 'aria-hidden': 'true' }), h('span', { text: THEME_NAME[id] }), ok ? null : h('small', { text: need ? need.name : '' })]);
          }))]));
      }
      function drawPolls() {
        var n = S.hub && S.hub.news; if (!n || !n.polls || !n.polls.length) { pollBox.replaceChildren(); return; }
        var canVote = !!(S.hub.link && S.hub.link.tier === 'tide') || !!(n.points && n.points.canVote);
        rc(pollBox, h('div', { class: 'tw-hub-sec' }, [h('h3', { class: 'tw-k', text: 'Roadmap vote' })].concat(n.polls.map(function (q) {
          var tl = q.tallies, sum = tl ? Object.keys(tl).reduce(function (s, k) { return s + tl[k]; }, 0) : 0;
          return h('div', { class: 'tw-poll', 'data-tw': 'poll-' + q.id }, [h('b', { text: q.question }),
            h('div', { class: 'tw-poll-opts' }, q.options.map(function (o) {
              var c = tl ? tl[o.id] || 0 : null, mine = q.yourVote === o.id;
              var b = h('button', { type: 'button', class: 'tw-poll-opt' + (mine ? ' is-mine' : ''), disabled: !canVote, 'aria-pressed': mine ? 'true' : 'false', 'data-tw': 'vote-' + o.id }, [
                tl ? h('i', { class: 'tw-poll-fill', style: 'width:' + (sum ? (c / sum * 100).toFixed(1) : 0) + '%', 'aria-hidden': 'true' }) : null,
                h('span', { text: o.label }), tl ? h('small', { class: 'tw-mono', text: String(c) }) : null]);
              b.addEventListener('click', function () { run(b, function () { return hubApi.vote(q.id, o.id); }, function (r) { if (r && r.ok) { toast('Vote counted'); loadHub(true).then(drawAll); } else toast((r && r.message) || 'The vote was not counted.', 3000); }); });
              return b;
            })),
            h('small', { class: 'tw-muted', text: canVote ? 'One vote per address. You can change it until ' + (q.until ? String(q.until).slice(0, 10) : 'the poll closes') + '. The first vote earns 10 points.' : 'Tide-tier holders, or 500 Tide Points, vote here.' })]);
        }))));
      }
      function drawFeed() {
        var r = S.hub;
        if (!hubApi) { feedBox.replaceChildren(); return; }
        if (!r) { rc(feedBox, skel(3)); return; }
        var KIND = { release: 'Release', news: 'News', early: 'Early look' };
        rc(feedBox, h('div', { class: 'tw-hub-sec' }, [h('h3', { class: 'tw-k', text: 'Releases and news' }), r.offline ? h('small', { class: 'tw-muted', 'data-tw': 'hub-offline', text: 'Offline: showing the copy that came with this version.' }) : null].concat(r.news.items.map(function (x) {
          return h('article', { class: 'tw-post is-' + x.kind, 'data-tw': 'post-' + x.id }, [
            h('div', { class: 'tw-post-top' }, [h('span', { class: 'tw-post-kind', text: KIND[x.kind] || 'News' }), x.date ? h('span', { class: 'tw-mono tw-muted', text: x.date }) : null]),
            h('h4', { text: x.title }), x.text ? h('p', { text: x.text }) : null,
            x.bullets && x.bullets.length ? h('ul', {}, x.bullets.map(function (b) { return h('li', { text: b }); })) : null]);
        }))));
        var top = r.news.items[0]; if (top && hubApi.seen) hubApi.seen(top.id);
      }
      function drawAll() { drawTide(); drawPass(); drawPoints(); drawThemes(); drawPolls(); drawFeed(); }
      add(v, [head('Tide Hub', ['home']), tideBox, passBox, ptsBox, themeBox, pollBox, feedBox, h('p', { class: 'tw-muted tw-mnote', text: 'The pass and Tide Points unlock product features only: no payouts, no yield, no fee share. ' })]);
      drawAll(); loadTide().then(drawAll); loadPass(false).then(drawAll); loadHub(false).then(drawAll); loadPts().then(drawAll);
      S.onData = function (k) { if (k === 'pass' || k === 'hub') drawAll(); if (k === 'bal') { var g = v.querySelector('[data-tw=tide-gas]'); if (g) g.replaceWith(tideGas()); } };   // A4: the ETH line follows balances, without redrawing the Hub
      return v;
    }

    // ---------- v5: a refusal in history -> a question to chat (no addresses: agent, code, amount, coin) ----------
    function refusalOf(x) {
      if (!x || x.status !== 'refused' || !x.code || !x.agentId) return null;
      var ag = agentById(x.agentId), m = /· ([A-Z0-9.]{1,12})(?: and [A-Z0-9.]{1,12})? (?:is|are) not on the swap list/.exec(x.detail || '');
      return { agent: ag ? ag.name : null, code: x.code, amount: x.amount != null ? Number(x.amount) : null, asset: x.sym || x.asset || null, token: m ? m[1] : null, actId: x.id };
    }
    function askWhy(r) { if (!r) return; if (S.view === 'chat' && typeof S.chatAsk === 'function') S.chatAsk(r); else go('chat', { refusal: r }); }
    function whyBtn(x) {
      var r = chatApi ? refusalOf(x) : null; if (!r) return null;
      return h('button', { type: 'button', class: 'tw-btn is-small tw-why', 'data-tw': 'why-refusal', 'data-code': r.code, onclick: function () { askWhy(r); } }, 'Ask the chat why · ' + r.code);
    }
    // ---------- chat views (v4): the chat chooses WHAT to show; the view is drawn here from the wallet's OWN data at display time ----------
    // The model never sees addresses: names, addresses, logos, timers come only from here. Any button in a view is an owner action on click.
    var RAILS5 = ['switch', 'chart', 'sounding', 'buoy', 'lighthouse'];
    var VCODE = { LINE_REACHED: 'daily line', WEEK_LINE_REACHED: 'week line', MONTH_LINE_REACHED: 'month line', PER_TX_LIMIT: 'per-payment limit', NOT_ALLOWED: 'not on the chart', UNKNOWN_ADDRESS: 'unknown address',
      COOLDOWN: 'cooldown', DRAWDOWN_STOP: 'drawdown stop', PAIR_NOT_ALLOWED: 'pair not allowed', SLIPPAGE_LIMIT: 'slippage too high', PRICE_DEVIATION: 'pool off the price', NO_REF_PRICE: 'no reference price', TRADE_VOLUME_REACHED: 'trade volume', POSITION_LIMIT: 'position limit',
      TOKEN_NOT_ALLOWED: 'coin not allowed', NO_SOURCE: 'no price source', NO_QUOTE: 'no quote', PAUSED: 'paused', KILLED: 'killed', EXPIRED: 'access ended', OUTSIDE_HOURS: 'outside hours', NEEDS_APPROVAL: 'waits for you', TIMED_OUT: 'no answer in time', FUNDS: 'not enough funds' };
    var rcCache = {};                                                      // agent receipts for the report: { id: { at, list } }
    function agentById(id) { return (S.agents || []).filter(function (a) { return a.id === id; })[0] || null; }
    function agentNamed(n) { n = String(n || '').toLowerCase(); return (S.agents || []).filter(function (a) { return a.name.toLowerCase() === n; })[0] || null; }
    function minOf(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; }
    function inHoursNow(hr) { if (!hr) return true; var d = new Date(), m = d.getHours() * 60 + d.getMinutes(), f = minOf(hr.from), t = minOf(hr.to); if (f == null || t == null) return true; return f < t ? m >= f && m < t : m >= f || m < t; }
    // agent status in words: as <switch> sees it
    function agentState(a) {
      if (a.killed) return 'killed';
      if (a.pausedBy === 'expired' || (a.accessUntil != null && Date.now() >= a.accessUntil)) return 'expired';
      if (a.paused) return 'paused';
      if (a.hours && !inHoursNow(a.hours)) return 'outside hours';
      return 'active';
    }
    function leftTxt(ms) { if (ms <= 0) return 'ended'; var s = Math.ceil(ms / 1000); if (s < 60) return s + ' s'; var m = Math.ceil(s / 60); if (m < 60) return m + ' min'; var hh = Math.floor(m / 60); return hh < 48 ? hh + ' h ' + (m % 60) + ' min' : Math.floor(hh / 24) + ' d ' + (hh % 24) + ' h'; }
    function ago(ts) { var m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
    // payment recipient in words: a contact, an address from the agent's list, else an unknown address (we show the address; this is local data)
    function recipientOf(chain, to, a) {
      if (!to) return { kind: 'none', label: '', word: null };
      var c = contactOf(chain, to); if (c) return { kind: 'contact', label: c.name, word: 'contact ' + c.name };
      var al = a && (a.allowlist || []).filter(function (x) { return String(x.address).toLowerCase() === String(to).toLowerCase() && (!x.chain || x.chain === chain); })[0];
      if (al) return { kind: 'allow', label: al.label || 'allow-list', word: 'on allow-list' };
      return { kind: 'unknown', label: 'unknown address', word: 'unknown address' };
    }
    // history record -> table row: who, what, how much, coin, network, verdict
    function actInfo(x) {
      var ag = x.agentId ? agentById(x.agentId) : null, w = curWallet();
      var m = /(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z0-9.]{1,10})/.exec((x.title || '') + ' ' + (x.detail || ''));
      var kind = x.status === 'refused' ? 'refusal' : (x.swap || x.kind === 'swap') ? 'swap' : x.kind === 'send' ? 'send' : x.kind === 'receive' ? 'receive'
        : x.kind === 'agent' ? (x.receiptId ? 'payment' : (x.code === 'NEEDS_APPROVAL' || /asks for approval/.test(x.title || '')) ? 'approval' : 'agent') : 'other';
      var amount = x.amount != null ? Number(x.amount) : m && kind !== 'agent' && kind !== 'other' ? Number(m[1]) : null;
      var coinSym = x.asset || x.from || x.sym || (m && kind !== 'agent' && kind !== 'other' ? m[2].toUpperCase() : null);
      var rail = x.rail || (/ · (switch|chart|sounding|buoy|lighthouse|funds) · /.exec(x.detail || '') || [])[1] || null;
      var v = 'done', code = x.code || null;
      if (kind === 'refusal') v = 'refused';
      else if (kind === 'approval') { var ap = x.approvalId ? S.approvals.filter(function (y) { return y.id === x.approvalId; })[0] : null; v = ap ? (ap.status === 'pending' ? 'waits' : ap.status === 'approved' ? 'approved' : ap.status === 'sending' ? 'sending' : ap.status) : x.status === 'pending' ? 'waits' : 'asked'; }
      else if (x.status === 'failed') v = 'failed';
      else if (x.status === 'unknown') v = 'unknown';
      else if (kind === 'payment') v = 'allowed';
      else if (kind === 'send') v = 'sent';
      else if (kind === 'swap') v = x.status === 'pending' ? 'pending' : 'swapped';
      else if (kind === 'receive') v = 'received';
      var what = { refusal: x.swap ? 'swap refused' : 'payment refused', swap: 'swap', send: 'send', receive: 'receive', payment: 'payment', approval: 'asks approval', agent: (x.title || '').replace(ag ? ag.name + ': ' : '', '').replace(ag ? ag.name + ' ' : '', '').slice(0, 28) || 'agent', other: (x.title || 'event').slice(0, 28) }[kind];
      return { x: x, kind: kind, who: ag ? ag.name : x.agentId ? 'agent' : (w ? w.name : 'You'), isAgent: !!x.agentId, what: what, amount: amount, coin: coinSym, chain: x.chain || x.net || null, verdict: v, code: code, rail: rail, usd: x.usd || 0 };
    }
    // the view's "live" caption: data time; data older than 2 min shows "as of HH:MM"
    function freshFoot(kinds) {
      var at = kinds.map(function (k) { return (S.at || {})[k] || 0; }), t = Math.min.apply(null, at);
      if (!t) return h('div', { class: 'tw-vw-foot is-stale', 'data-tw': 'v-asof', text: 'loading…' });
      var stale = Date.now() - t > 120000;
      return h('div', { class: 'tw-vw-foot' + (stale ? ' is-stale' : ''), 'data-tw': stale ? 'v-asof' : 'v-live', text: stale ? 'as of ' + hms(t) + ' · could not refresh' : 'live · ' + hms(t) });
    }
    function vwrap(type, ic, title, kids, foot, extra) {
      var tid = uid('vt');
      return h('div', { class: 'tw-vw', 'data-tw': 'view', 'data-view': type, role: 'group', 'aria-labelledby': tid }, [
        h('div', { class: 'tw-vw-h' }, [h('i', { class: 'tw-vw-ic', 'aria-hidden': 'true' }, icon(ic)), h('b', { id: tid, text: title }), extra || null])].concat(kids, [foot || null]));
    }
    function vnote(t, tw) { return h('p', { class: 'tw-vw-note', 'data-tw': tw || null, text: t }); }
    function scroller(label, table) { return h('div', { class: 'tw-vw-scroll', tabindex: '0', role: 'region', 'aria-label': label + ' (scrolls sideways)' }, table); }
    function vtable(cols, rows, foot) {
      return h('table', { class: 'tw-vt' }, [h('thead', {}, h('tr', {}, cols.map(function (c) { return h('th', { scope: 'col', class: c[1] || null, text: c[0] }); }))), h('tbody', {}, rows), foot ? h('tfoot', {}, foot) : null]);
    }
    function verdictEl(i) {
      var cls = { allowed: 'is-ok', sent: 'is-ok', swapped: 'is-ok', received: 'is-ok', approved: 'is-ok', refused: 'is-bad', failed: 'is-bad', expired: 'is-bad', cancelled: 'is-bad', waits: 'is-wait', pending: 'is-wait', sending: 'is-wait', unknown: 'is-wait' }[i.verdict] || '';
      var t = i.verdict === 'refused' ? 'refused' + (i.code ? ' · ' + i.code : i.rail ? ' · ' + (RAIL_NAME[i.rail] || i.rail) : '') : i.verdict === 'expired' ? 'expired · not sent' : i.verdict === 'cancelled' ? 'cancelled' : i.verdict;
      return h('span', { class: 'tw-vv ' + cls, 'data-tw': 'v-verdict', 'data-v': i.verdict, text: t });
    }
    // receipt: history record + agent receipt (recipient address and label are local)
    function receiptSheet(x) {
      var i = actInfo(x);
      openSheet('Details', function () {
        var dl = h('dl', { class: 'tw-dl', 'data-tw': 'receipt-dl', style: 'padding:2px 0 12px' });
        function row(k, v) { if (v == null || v === '') return; dl.appendChild(h('dt', { text: k })); dl.appendChild(h('dd', {}, v)); }
        row('What', x.title); row('Detail', x.detail); row('When', new Date(x.ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }));
        row(i.isAgent ? 'Agent' : 'Account', i.who); if (i.chain) row('Network', chainName(i.chain));
        if (i.amount != null && i.coin) row('Amount', amt(i.amount) + ' ' + i.coin); if (x.usd) row('Value', usd(x.usd) + (REALMODE ? '' : ' (demo)'));
        row('Verdict', i.verdict + (i.code ? ' · ' + codeTxt(i.code) : '')); if (i.rail) row('Rail', RAIL_NAME[i.rail] || i.rail);
        if (x.hash) row('Hash', h('span', {}, [h('span', { text: short(x.hash) + ' ' }), copyBtn(x.hash, 'Hash')]));
        var rbox = h('div', { 'data-tw': 'receipt-box' });
        if (x.receiptId && x.agentId && typeof api.listReceipts === 'function') Promise.resolve(api.listReceipts(x.agentId)).then(function (l) {
          var rc = Array.isArray(l) ? l.filter(function (r) { return r.id === x.receiptId; })[0] : null; if (!rc || dead) return;
          var d2 = h('dl', { class: 'tw-dl', style: 'padding:2px 0 12px' }), a = agentById(x.agentId);
          function r2(k, v) { if (v == null || v === '') return; d2.appendChild(h('dt', { text: k })); d2.appendChild(h('dd', {}, v)); }
          r2('Receipt', rc.id);
          if (rc.to) { var rp = recipientOf(rc.chain, rc.to, a); r2('To', h('span', {}, [h('span', { text: (rp.kind === 'unknown' ? 'unknown · ' : rp.label + ' · ') + short(rc.to) + ' ' }), copyBtn(rc.to, 'Address')])); }
          if (rc.kind === 'swap') r2('Swap', amt(rc.amount) + ' ' + rc.from + ' → ' + rc.to + ' · at least ' + amt(rc.minOut) + ' ' + rc.to);
          r2('Source', rc.source); r2('Approved by you', rc.approvalId ? 'yes' : 'no, within the rails');
          rbox.replaceChildren(h('div', { class: 'tw-k', text: REALMODE ? 'Receipt (on-chain)' : 'Receipt (demo-signed)' }), d2);
        }, function () { /* */ });
        return [dl, rbox];
      });
    }

    // ---- show_activity ----
    function vActivity(v) {
      var a = v.agent ? agentNamed(v.agent) : null;
      var title = (v.kind === 'refusals' ? 'Refusals' : v.kind === 'swaps' ? 'Swaps' : v.kind === 'sends' ? 'Sends' : v.kind === 'payments' ? 'Payments' : 'Activity') + (a ? ' · ' + a.name : v.scope === 'account' ? ' · your own' : '') + (v.period !== 'all' ? ' · ' + (v.period === 'today' ? 'today' : v.period === 'week' ? '7 days' : '30 days') : '');
      if (v.scope === 'agent' && !a) return vwrap('show_activity', 'clock', title, [vnote(S.agents ? 'There is no agent named ' + v.agent + ' in this wallet.' : 'Loading agents…', 'v-missing')]);
      if (!S.acts) return vwrap('show_activity', 'clock', title, [S.actErr ? vnote(S.actErr) : skel(2)], freshFoot(['acts']));
      var since = v.period === 'today' ? new Date(new Date().setHours(0, 0, 0, 0)).getTime() : v.period === 'week' ? Date.now() - 7 * 864e5 : v.period === 'month' ? Date.now() - 30 * 864e5 : 0;
      var rows = S.acts.filter(function (x) {
        if (x.ts < since) return false; if (v.scope === 'agent' && x.agentId !== a.id) return false; if (v.scope === 'account' && x.agentId) return false;
        var k = actInfo(x).kind; return v.kind === 'all' || (v.kind === 'refusals' && k === 'refusal') || (v.kind === 'swaps' && k === 'swap') || (v.kind === 'sends' && k === 'send') || (v.kind === 'payments' && k === 'payment');
      });
      var all = rows.length; rows = rows.slice(0, v.limit);
      if (!rows.length) return vwrap('show_activity', 'clock', title, [vnote('Nothing here for this filter yet.', 'v-empty')], freshFoot(['acts']));
      var sum = 0, refN = 0, waitN = 0, tr = rows.map(function (x) {
        var i = actInfo(x); if (i.verdict === 'refused' || i.verdict === 'expired') refN++; if (i.verdict === 'waits') waitN++;
        if ((i.verdict === 'allowed' || i.verdict === 'sent' || i.verdict === 'swapped') && x.usd) sum += x.usd;
        var det = h('button', { type: 'button', class: 'tw-vlink', 'data-tw': 'v-details', 'data-key': 'det-' + x.id, 'aria-label': 'Details: ' + (x.title || i.what), onclick: function () { receiptSheet(x); } }, 'Details');
        return h('tr', { 'data-tw': 'v-act-row', 'data-kind': i.kind, 'data-verdict': i.verdict }, [
          h('td', { class: 'tw-mono', text: (dayLabel(x.ts) === 'Today' ? '' : dayLabel(x.ts).replace('Yesterday', 'Yest.') + ' ') + hms(x.ts) }),
          a ? null : h('td', {}, [h('span', { class: 'tw-vwho' + (i.isAgent ? ' is-agent' : ''), text: i.who })]),
          h('td', { text: i.what }),
          h('td', { class: 'tw-mono is-num', text: i.amount != null ? amt(i.amount) : '—' }),
          h('td', {}, i.coin ? h('span', { class: 'tw-vcoin' }, [i.chain ? tcoin(i.coin, i.chain, 'xs') : null, h('span', { text: i.coin })]) : '—'),
          h('td', {}, i.verdict === 'refused' && chatApi && refusalOf(x) ? h('button', { type: 'button', class: 'tw-vlink is-why', 'data-tw': 'v-why', 'data-key': 'why-' + x.id, 'aria-label': 'Why was it refused: ' + (i.code || ''), onclick: function () { askWhy(refusalOf(x)); } }, verdictEl(i)) : verdictEl(i)), h('td', {}, det)]);
      });
      var foot = h('tr', { 'data-tw': 'v-total' }, [h('td', { colspan: a ? '6' : '7' }, [h('span', {}, ['Total moved ', h('b', { class: 'tw-mono', 'data-tw': 'v-sum', text: usd(sum) })]), h('span', { text: ' · ' + refN + (refN === 1 ? ' refusal' : ' refusals') + (waitN ? ' · ' + waitN + ' waiting' : '') + (all > rows.length ? ' · first ' + rows.length + ' of ' + all : '') })])]);
      return vwrap('show_activity', 'clock', title, [scroller(title, vtable([['Time']].concat(a ? [] : [['Who']], [['Action'], ['Amount', 'is-num'], ['Coin'], ['Verdict'], ['']]), tr, foot))], freshFoot(['acts']));
    }

    // ---- rail chain of the agent's last request (rail scene style: labels <switch> … <lighthouse>) ----
    function lastRequest(a) {
      var x = (S.acts || []).filter(function (y) { if (y.agentId !== a.id) return false; var k = actInfo(y).kind; return k === 'refusal' || k === 'payment' || k === 'approval'; })[0];
      if (!x) return null;
      var i = actInfo(x), st = RAILS5.map(function () { return 'pass'; }), note;
      if (i.kind === 'refusal') {
        var r = i.rail || (i.code === 'TIMED_OUT' ? 'lighthouse' : null), k = RAILS5.indexOf(r);
        if (k < 0 && r === 'funds') note = 'All five rails passed; the wallet had not enough funds.';
        else if (k >= 0) { for (var j = 0; j < 5; j++) st[j] = j < k ? 'pass' : j === k ? 'fail' : 'skip'; note = 'Stopped at ' + (RAIL_NAME[r] || r).toLowerCase() + (i.code ? ' · ' + i.code + (VCODE[i.code] ? ' (' + VCODE[i.code] + ')' : '') : '') + '. Nothing was paid.'; }
        else { st = st.map(function () { return 'skip'; }); note = 'Refused. Nothing was paid.'; }
      } else if (i.kind === 'approval') {
        if (i.verdict === 'waits') { st[4] = 'cur'; note = 'Passed four rails and waits at <lighthouse> for your answer.'; }
        else if (i.verdict === 'approved' || i.verdict === 'sending') note = 'You approved it at <lighthouse>.';
        else { st[4] = 'fail'; note = i.verdict === 'expired' ? 'No answer in time at <lighthouse>: not sent (safe default).' : 'Cancelled at <lighthouse>: not sent.'; }
      } else note = 'Passed all five rails' + (x.status === 'pending' ? '; the network is confirming it.' : '.');
      return { x: x, i: i, st: st, note: note };
    }
    function railChain(st, label) {
      return h('ol', { class: 'tw-vrails', 'data-tw': 'v-rails', 'aria-label': label }, RAILS5.map(function (r, k) {
        var s = st[k];
        return h('li', { class: 'tw-vrail is-' + s, 'data-rail': r, 'data-state': s }, [h('span', { class: 'tw-rail', text: RAIL_NAME[r] || r }), h('span', { class: 'tw-sr', text: s === 'pass' ? ' passed' : s === 'fail' ? ' refused here' : s === 'cur' ? ' current, waits for you' : ' not reached' })]);
      }));
    }
    function vbar(label, spent, line, tw) {
      if (line == null) return h('div', { class: 'tw-vline is-off', 'data-tw': tw }, [h('span', { class: 'tw-k', text: label }), h('span', { class: 'tw-mono', text: usd(spent || 0) + ' · no line' })]);
      var p = line > 0 ? Math.min(1, (spent || 0) / line) : 0;
      return h('div', { class: 'tw-vline' + (p >= 0.8 ? ' is-hot' : ''), 'data-tw': tw }, [h('span', { class: 'tw-k', text: label }), h('span', { class: 'tw-mono', text: usd(spent || 0) + ' / ' + usd(line) }),
        h('span', { class: 'tw-vline-bar', role: 'progressbar', 'aria-label': label + ' line', 'aria-valuemin': '0', 'aria-valuemax': String(line), 'aria-valuenow': String(Math.min(spent || 0, line)) }, h('i', { style: 'transform:scaleX(' + p.toFixed(3) + ')' }))]);
    }
    // ---- show_agent_status ----
    function vStatus(v) {
      var a = agentNamed(v.agent), title = 'Agent · ' + v.agent;
      if (!a) return vwrap('show_agent_status', 'agent', title, [vnote(S.agents ? 'There is no agent named ' + v.agent + ' in this wallet.' : 'Loading agents…', 'v-missing')]);
      var st = agentState(a), tpl = a.template ? (S.templates || []).filter(function (t) { return t.id === a.template; })[0] : null;
      var site = (a.origins || [])[0], ws = S.wallets || [], w = ws.length > 1 && a.walletId ? ws.filter(function (x) { return x.id === a.walletId; })[0] : null;
      var kv = h('dl', { class: 'tw-vkv' }, [
        h('dt', { text: 'Per payment' }), h('dd', { class: 'tw-mono', text: a.perTxLimit != null ? 'up to ' + usd(a.perTxLimit) : 'no limit' }),
        h('dt', { text: 'Asks you above' }), h('dd', { class: 'tw-mono', text: usd(a.approveAbove) }),
        h('dt', { text: 'Working hours' }), h('dd', { class: 'tw-mono', text: a.hours ? a.hours.from + '–' + a.hours.to + (inHoursNow(a.hours) ? ' · now in' : ' · now outside') : 'any time' }),
        h('dt', { text: 'Access' }), h('dd', { class: 'tw-mono', 'data-tw': 'v-access', 'data-until': a.accessUntil != null ? String(a.accessUntil) : null, text: a.accessUntil != null ? leftTxt(a.accessUntil - Date.now()) + ' left' : a.pausedBy === 'expired' ? 'ended · paused' : 'until you stop it' }),
        h('dt', { text: 'Time to answer' }), h('dd', { class: 'tw-mono', text: (a.timelockSec || 10) + ' s' })]);
      var lr = lastRequest(a), last;
      if (lr) last = h('div', { class: 'tw-vlast', 'data-tw': 'v-last' }, [h('div', { class: 'tw-vlast-t' }, [h('b', { text: 'Last request' }), h('span', { class: 'tw-muted', text: (lr.i.amount != null ? amt(lr.i.amount) + ' ' + (lr.i.coin || '') + ' · ' : '') + ago(lr.x.ts) })]),
        railChain(lr.st, 'Rails of the last request'), h('p', { class: 'tw-vw-note', 'data-tw': 'v-rail-note', text: lr.note })]);
      else last = h('div', { class: 'tw-vlast', 'data-tw': 'v-last' }, [h('b', { text: 'Last request' }), railChain(['skip', 'skip', 'skip', 'skip', 'skip'], 'No requests yet'), vnote('No requests yet.')]);
      var pend = S.approvals.filter(function (x) { return x.agentId === a.id && x.status === 'pending'; });
      var acts = [];
      var openB = btn('Open agent', function () { go('agent', { id: a.id }); }, 'is-small'); openB.setAttribute('data-tw', 'v-open-agent'); openB.setAttribute('data-key', 'open-' + a.id); acts.push(openB);
      if (!a.killed) {
        var pb = btn(a.paused ? 'Resume' : 'Pause', function () {
          run(pb, function () { return a.paused ? api.resumeAgent(a.id) : api.pauseAgent(a.id); }, function (r) { if (r && r.ok) { say(a.name + (a.paused ? ' resumed' : ' paused')); toast(a.name + (a.paused ? ' resumed' : ' paused')); loadAgents(); } else toast(plainErr(r)); });
        }, 'is-small is-main' + (a.paused ? '' : ' is-bad'));
        pb.setAttribute('data-tw', 'v-pause'); pb.setAttribute('data-key', 'pause-' + a.id); acts.push(pb);
      }
      return vwrap('show_agent_status', 'agent', a.name, [
        h('div', { class: 'tw-vstat' }, [h('span', { class: 'tw-st is-' + (st === 'outside hours' ? 'paused' : st === 'expired' ? 'paused' : st), 'data-tw': 'v-state', 'data-state': st, text: st }),
          h('span', { class: 'tw-muted', text: (tpl ? tpl.label + ' rails' : a.template === 'custom' ? 'Custom rails' : 'Rails') + (site ? ' · ' + site.replace(/^https?:\/\//, '') : '') + (w ? ' · pays from ' + w.name : '') })]),
        vbar('Today', a.spentToday, a.dailyLine, 'v-line-day'), vbar('This week', a.spentWeek, a.weekLine, 'v-line-week'), vbar('This month', a.spentMonth, a.monthLine, 'v-line-month'),
        kv, last,
        pend.length ? h('div', { class: 'tw-k', style: 'margin-top:10px', text: pend.length + (pend.length === 1 ? ' request waits for you' : ' requests wait for you') }) : null].concat(pend.map(apCard), [h('div', { class: 'tw-row-btns tw-vacts' }, acts)]),
        freshFoot(['agents', 'acts']));
    }
    // ---- show_agents_overview ----
    function vOverview() {
      if (!S.agents) return vwrap('show_agents_overview', 'agent', 'Your agents', [S.agErr ? vnote(S.agErr) : skel(2)]);
      if (!S.agents.length) return vwrap('show_agents_overview', 'agent', 'Your agents', [vnote('No agents yet. Connect an agent site: Menu → Connected sites.', 'v-empty')], freshFoot(['agents']));
      var since = Date.now() - 7 * 864e5;
      var tr = S.agents.slice().sort(function (x, y) { return (x.killed ? 1 : 0) - (y.killed ? 1 : 0); }).map(function (a) {
        var st = agentState(a), ref = (S.acts || []).filter(function (x) { return x.agentId === a.id && x.status === 'refused' && x.ts >= since; }).length;
        var pend = S.approvals.filter(function (x) { return x.agentId === a.id && x.status === 'pending'; }).length;
        var nb = h('button', { type: 'button', class: 'tw-vlink is-name', 'data-tw': 'v-agent-open', 'data-key': 'ov-' + a.id, 'aria-label': 'Open agent ' + a.name, onclick: function () { go('agent', { id: a.id }); } }, a.name);
        return h('tr', { 'data-tw': 'v-agent-row', 'data-agent': a.name }, [h('td', {}, nb), h('td', { class: 'tw-muted', text: (a.origins || [])[0] ? a.origins[0].replace(/^https?:\/\//, '') : '—' }),
          h('td', {}, h('span', { class: 'tw-st is-' + (st === 'active' ? 'active' : st === 'killed' ? 'killed' : 'paused'), text: st })),
          h('td', { class: 'tw-mono is-num', text: usd(a.spentToday) + ' / ' + usd(a.dailyLine) }), h('td', { class: 'tw-mono is-num' + (ref ? ' is-bad' : ''), text: String(ref) }), h('td', { class: 'tw-mono is-num' + (pend ? ' is-wait' : ''), text: String(pend) })]);
      });
      return vwrap('show_agents_overview', 'agent', 'Your agents · ' + S.agents.length, [scroller('Agents table', vtable([['Agent'], ['Site'], ['Status'], ['Today / line', 'is-num'], ['Refusals 7 d', 'is-num'], ['Waiting', 'is-num']], tr))], freshFoot(['agents', 'acts']));
    }
    // ---- show_agent_report: spend by day (UTC), top recipients, refusals by rail ----
    function barsSvg(days, todayIdx) {
      var n = days.length, max = Math.max.apply(null, days.map(function (d) { return d.usd; }).concat([1])), W = 280, H = 96, gap = n > 10 ? 2 : (W - 28 * n) / Math.max(1, n - 1), bw = n > 10 ? (W - gap * (n - 1)) / n : 28;
      var svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'tw-bars'); svg.setAttribute('role', 'img'); svg.setAttribute('data-tw', 'v-bars');
      svg.setAttribute('aria-label', 'Spend by day: ' + days.filter(function (d) { return d.usd > 0; }).map(function (d) { return d.day.slice(5) + ' ' + usd(d.usd); }).join(', ') || 'no spending');
      function el(nm, at, t) { var e = document.createElementNS(SVGNS, nm); for (var k in at) e.setAttribute(k, String(at[k])); if (t != null) e.textContent = t; svg.appendChild(e); return e; }
      el('line', { x1: 0, x2: W, y1: 72.5, y2: 72.5, class: 'tw-bars-base' });
      days.forEach(function (d, i) {
        var hgt = d.usd > 0 ? Math.max(2, Math.round(d.usd / max * 56)) : 0, x = i * (bw + gap), today = i === todayIdx;
        if (hgt) el('rect', { x: x.toFixed(1), y: 72 - hgt, width: bw.toFixed(1), height: hgt, rx: n > 10 ? 1.5 : 3, class: 'tw-bars-bar' + (today ? ' is-today' : ''), 'data-tw': 'bar', 'data-usd': d.usd });
        else el('rect', { x: x.toFixed(1), y: 71, width: bw.toFixed(1), height: 1, class: 'tw-bars-zero', 'data-tw': 'bar', 'data-usd': 0 });
        if (d.usd > 0 && n <= 10) el('text', { x: (x + bw / 2).toFixed(1), y: 68 - hgt, 'text-anchor': 'middle', class: 'tw-bars-val' }, d.usd >= 100 ? Math.round(d.usd) : Math.round(d.usd * 10) / 10);
        if (n <= 10 || today || i % 7 === 0) el('text', { x: (x + bw / 2).toFixed(1), y: 88, 'text-anchor': 'middle', class: 'tw-bars-day' + (today ? ' is-today' : '') }, today ? 'today' : n <= 10 ? new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) : d.day.slice(8));
      });
      return svg;
    }
    function receiptsOf(a) {
      var c = rcCache[a.id];
      if (!c || Date.now() - c.at > 15000) {
        if (!c) rcCache[a.id] = c = { at: 0, list: null };
        if (!c.busy) { c.busy = true; Promise.resolve(api.listReceipts(a.id)).then(function (l) { c.busy = false; c.at = Date.now(); c.list = Array.isArray(l) ? l : []; if (!dead && S.onChatViews) S.onChatViews(); }, function () { c.busy = false; c.at = Date.now(); c.list = c.list || []; }); }
      }
      return c.list;
    }
    // ---- show_agent_pnl: how the agent traded: payments, swap volume, P&L (FIFO), best/worst trades, refusals, mini chart ----
    var pnlCache = {};
    function pnlOf(a, days) {
      var k = a.id + ':' + days, c = pnlCache[k];
      if (!c || Date.now() - c.at > 15000) {
        if (!c) pnlCache[k] = c = { at: 0, r: null };
        if (!c.busy && typeof api.agentPnl === 'function') { c.busy = true; Promise.resolve(api.agentPnl(a.id, { days: days })).then(function (r) { c.busy = false; c.at = Date.now(); c.r = r || { ok: false }; if (!dead && S.onChatViews) S.onChatViews(); }, function () { c.busy = false; c.at = Date.now(); c.r = c.r || { ok: false }; }); }
      }
      return c.r;
    }
    function vPnl(v) {
      var a = agentNamed(v.agent), n = v.period === 'month' ? 30 : 7, title = 'How ' + v.agent + ' traded · ' + n + ' days';
      if (!a) return vwrap('show_agent_pnl', 'layers', title, [vnote(S.agents ? 'There is no agent named ' + v.agent + ' in this wallet.' : 'Loading agents…', 'v-missing')]);
      if (!TRADING) return vwrap('show_agent_pnl', 'layers', title, [vnote('Trading reports are in the Tide Wallet extension.', 'v-missing')]);
      var r = pnlOf(a, n);
      if (!r) return vwrap('show_agent_pnl', 'layers', title, [skel(2)]);
      if (!r.ok) return vwrap('show_agent_pnl', 'layers', title, [vnote(plainErr(r), 'v-missing')]);
      var sign = function (x) { return (x > 0 ? '+' : '') + usd(x); }, cls = function (x) { return x > 0 ? 'is-up' : x < 0 ? 'is-down' : ''; };
      var tile = function (label, val, tw, c) { return h('div', { class: 'tw-tile' + (c ? ' ' + c : ''), 'data-tw': tw }, [h('small', { text: label }), h('b', { class: 'tw-mono', text: val })]); };
      var kids = [h('div', { class: 'tw-tiles' }, [tile('Paid', usd(r.paidUsd), 'v-pnl-paid'), tile('Swap volume', usd(r.swapVolumeUsd), 'v-pnl-volume'), tile('Realized P&L', sign(r.realizedUsd), 'v-pnl-realized', cls(r.realizedUsd)), tile('Unrealized', sign(r.unrealizedUsd), 'v-pnl-unrealized', cls(r.unrealizedUsd))]), pnlSvg(r)];
      var rows = r.best.concat(r.worst).slice(0, 4);
      if (rows.length) kids.push(vtable(['Trade', 'USD', 'P&L'], rows.map(function (t) { return [amt(t.amount) + ' ' + t.from + ' → ' + t.to, usd(t.usd), sign(t.pnl)]; })));
      else kids.push(vnote(r.trades ? r.trades + (r.trades === 1 ? ' swap' : ' swaps') + ', no sale yet: realized P&L is zero until the agent sells.' : 'No swaps in this period.', 'v-pnl-none'));
      var codes = Object.keys(r.refusals.byCode || {}).sort(function (x, y) { return r.refusals.byCode[y] - r.refusals.byCode[x]; }).slice(0, 4);
      kids.push(vnote('Refusals: ' + r.refusals.total + (codes.length ? ' · ' + codes.map(function (c) { return c + ' ×' + r.refusals.byCode[c]; }).join(' · ') : '') + '. FIFO in USD at the trade-time quote; network fees not included.', 'v-pnl-note'));
      var ob = btn('Open report', function () { go('agent', { id: a.id, tab: 'report' }); }, 'is-small'); ob.setAttribute('data-tw', 'v-open-report'); ob.setAttribute('data-key', 'pnl-open-' + a.id);
      kids.push(h('div', { class: 'tw-row-btns tw-vacts' }, [ob]));
      return vwrap('show_agent_pnl', 'layers', title, kids, freshFoot(['agents']));
    }
    function vReport(v) {
      var a = agentNamed(v.agent), n = v.period === 'month' ? 30 : 7, title = 'Report · ' + v.agent + ' · ' + (n === 30 ? '30 days' : '7 days');
      if (!a) return vwrap('show_agent_report', 'layers', title, [vnote(S.agents ? 'There is no agent named ' + v.agent + ' in this wallet.' : 'Loading agents…', 'v-missing')]);
      var rc = typeof api.listReceipts === 'function' ? receiptsOf(a) : [];
      if (!rc) return vwrap('show_agent_report', 'layers', title, [skel(2)]);
      var day = function (t) { return new Date(t).toISOString().slice(0, 10); }, t0 = Date.now(), days = [];
      for (var i = n - 1; i >= 0; i--) days.push({ day: day(t0 - i * 864e5), usd: 0 });
      var top = {};
      rc.forEach(function (r) {
        var d = days.filter(function (x) { return x.day === day(r.ts); })[0]; if (d) d.usd = Math.round((d.usd + (r.usd || 0)) * 1e6) / 1e6; else return;
        if (r.kind === 'swap' || !r.to) return; var k = String(r.to).toLowerCase(); top[k] = top[k] || { to: r.to, chain: r.chain, usd: 0, n: 0 }; top[k].usd += r.usd || 0; top[k].n++;
      });
      var total = Math.round(days.reduce(function (s, d) { return s + d.usd; }, 0) * 100) / 100;
      var tops = Object.keys(top).map(function (k) { return top[k]; }).sort(function (x, y) { return y.usd - x.usd || y.n - x.n; }).slice(0, 3);
      var topEl = tops.length ? h('ol', { class: 'tw-top3', 'data-tw': 'v-top' }, tops.map(function (t) { var rp = recipientOf(t.chain, t.to, a); return h('li', {}, [h('span', { class: 'tw-li-main' }, [h('b', { text: rp.kind === 'unknown' ? 'unknown address' : rp.label }), h('small', { class: 'tw-mono', text: short(t.to) + ' · ' + t.n + (t.n === 1 ? ' payment' : ' payments') })]), h('b', { class: 'tw-mono', text: usd(t.usd) })]); }))
        : vnote('No payments in this period.');
      var R = ['switch', 'chart', 'sounding', 'buoy', 'lighthouse', 'funds'], refs = a.refused || {}, refT = R.reduce(function (s, k) { return s + (refs[k] || 0); }, 0);
      var refEl = h('div', { class: 'tw-refusals', 'data-tw': 'v-refusals' }, R.map(function (k) { var c = refs[k] || 0; return h('span', { class: 'tw-ref' + (c ? ' is-hit' : ''), 'data-rail': k }, [h('span', { class: 'tw-rail', text: RAIL_NAME[k] || k }), h('b', { class: 'tw-mono', text: String(c) })]); }));
      return vwrap('show_agent_report', 'layers', title, [h('div', { class: 'tw-rep-sum' }, [h('span', {}, [(n === 30 ? '30 days ' : '7 days '), h('b', { 'data-tw': 'v-total7', text: usd(total) })]), h('span', { text: refT + (refT === 1 ? ' refusal' : ' refusals') + ' (all time)' })]),
        barsSvg(days, n - 1), h('div', { class: 'tw-k', style: 'margin-top:8px', text: 'Top recipients' }), topEl, h('div', { class: 'tw-k', style: 'margin-top:8px', text: 'Refusals by rail (all time)' }), refEl], freshFoot(['agents']));
    }
    // ---- pending approval card: the same api.approve / api.cancel as in the inbox (guard and line recheck in the engine) ----
    var apUi = {};                                                         // the "confirm" state survives a redraw
    function apFacts(x) {
      var a = agentById(x.agentId), ac = x.action || {}, rp = ac.type === 'swap' ? { kind: 'swap', label: 'swap', word: null } : recipientOf(ac.chain, ac.to, a);
      var share = a && a.dailyLine > 0 && ac.usd != null ? Math.round(ac.usd / a.dailyLine * 100) : null, spent = a && a.dailyLine > 0 ? Math.round((a.spentToday || 0) / a.dailyLine * 100) : null;
      var first = ac.type === 'swap' ? null : firstTimeOf(ac.to);
      return { a: a, ac: ac, rp: rp, share: share, spent: spent, crosses: !!(a && ac.usd != null && (a.spentToday || 0) + ac.usd > a.dailyLine + 1e-9), first: first,
        ex: explainTx(ac, { rp: rp, first: first, chainName: chainName(ac.chain), native: nativeOf(ac.chain) }) };
    }
    // all agent receipts (recipient addresses are local) for "first time": null until loaded
    var rcAll = { at: 0, list: null, busy: false };
    function firstTimeOf(to) {
      if (!to || typeof api.listReceipts !== 'function') return null;
      if ((!rcAll.list || Date.now() - rcAll.at > 15000) && !rcAll.busy) { rcAll.busy = true; Promise.resolve(api.listReceipts()).then(function (l) { rcAll.busy = false; rcAll.at = Date.now(); rcAll.list = Array.isArray(l) ? l : []; if (!dead && S.onChatViews) S.onChatViews(); }, function () { rcAll.busy = false; rcAll.at = Date.now(); }); }
      if (!rcAll.list) return null;
      var k = String(to).toLowerCase(); return !rcAll.list.some(function (r) { return r.kind !== 'swap' && r.to && String(r.to).toLowerCase() === k; });
    }
    function explainEl(f) {
      var e = f.ex; if (!e) return null;
      return h('div', { class: 'tw-vexplain' + (e.warn ? ' is-warn' : ''), 'data-tw': 'v-explain', 'data-kind': e.kind }, [h('b', { text: e.title })].concat(e.lines.map(function (l) { return h('span', { text: l }); }), e.warn ? [h('span', { class: 'tw-vexplain-warn', 'data-tw': 'v-explain-warn', text: e.warn })] : []));
    }
    function apCard(x) {
      var f = apFacts(x), ac = f.ac, pend = x.status === 'pending', msg = h('div', { 'data-tw': 'v-ap-msg' });
      var amountTxt = ac.type === 'swap' ? amt(ac.amount) + ' ' + ac.from + ' → ' + ac.to : amt(ac.amount) + ' ' + (ac.asset || 'USDC');
      var toTxt = ac.type === 'swap' ? 'swap inside your wallet' : f.rp.kind === 'contact' ? 'to contact ' + f.rp.label : f.rp.kind === 'allow' ? 'to ' + f.rp.label + ' (on allow-list)' : 'to an unknown address';
      var stTxt = { pending: 'Waiting for you', approved: (x.action && x.action.type === 'x402') ? 'Approved · signed for the API' : 'Approved · paid', cancelled: 'Cancelled · not sent', expired: 'Not sent (safe default)', sending: 'Sending…', unknown: 'Status unknown' }[x.status] || x.status;
      var el = h('div', { class: 'tw-vreq tw-cf-card' + (pend ? ' is-pending' : '') + (f.rp.kind === 'unknown' ? ' is-unknown' : '') + enterCls(x, pend), 'data-tw': 'v-req', 'data-id': x.id, 'data-status': x.status }, [
        h('div', { class: 'tw-req-top' }, [h('b', { text: x.agent }), h('span', { class: 'tw-stxt' + (x.status === 'expired' || x.status === 'cancelled' ? ' is-refused' : ''), 'data-tw': 'v-req-status', text: stTxt })]),
        h('div', { class: 'tw-vreq-amt' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, ac.type === 'swap' ? [tcoin(ac.from, ac.chain, true), tcoin(ac.to, ac.chain, true)] : [tcoin(ac.asset || 'USDC', ac.chain, true)]), h('span', { class: 'tw-mono', text: amountTxt })]),
        h('div', { class: 'tw-vreq-sub' }, [h('span', { 'data-tw': 'v-req-to', text: toTxt + (ac.type !== 'swap' && ac.to ? ' · ' + short(ac.to) : '') }), ac.type !== 'swap' && ac.to ? copyBtn(ac.to, 'Address') : null, h('span', { text: ' · ' + (ac.usd != null ? usd(ac.usd) + ' · ' : '') + chainName(ac.chain) + (ac.what ? ' · ' + ac.what : '') })]),
        cfNet(ac.chain),
        h('div', { class: 'tw-vfacts' }, [f.rp.kind === 'unknown' ? h('span', { class: 'tw-vfact is-bad', text: 'unknown address' }) : f.rp.kind === 'swap' ? null : h('span', { class: 'tw-vfact', text: f.rp.kind === 'contact' ? 'contact' : 'on allow-list' }),
          f.share != null ? h('span', { class: 'tw-vfact' + (f.share > 50 ? ' is-bad' : ''), text: f.share + '% of the daily line' }) : null, f.spent != null ? h('span', { class: 'tw-vfact', text: 'line ' + f.spent + '% spent' }) : null,
          f.crosses ? h('span', { class: 'tw-vfact is-bad', text: 'would cross the line' }) : null, f.first === true ? h('span', { class: 'tw-vfact is-bad', 'data-tw': 'v-first', text: 'first time' }) : null]), explainEl(f)]);
      if (!pend) { txRestore(el, x.id); return el; }
      var total = Math.max(1, x.expiresAt - x.createdAt), fill = h('i'), sec = h('b', { class: 'tw-mono' });
      var pb = h('div', { class: 'tw-count-bar', role: 'progressbar', 'aria-label': 'Time left to answer', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(total / 1000)) }, fill);
      var timer = h('div', { class: 'tw-count', 'data-tw': 'v-timer', 'data-exp': String(x.expiresAt), 'data-total': String(total) }, [ringEl(), h('span', { class: 'tw-count-l', text: 'Time to answer' }), pb, sec]);
      tickTimer(timer);
      var btns = h('div', { class: 'tw-row-btns' });
      function done(r, what) { delete apUi[x.id]; if (r && r.code === 'UNCERTAIN') { msg.replaceChildren(h('div', { class: 'tw-warn', role: 'status', 'data-tw': 'v-ap-unknown', text: plainErr(r) })); toast('Status unknown · check Activity'); txPush(x.id, { step: 'unknown', hash: r.hash }); } else if (!r || !r.ok) { msg.replaceChildren(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'v-ap-error', text: plainErr(r) })); toast(plainErr(r)); txAbort(x.id); } else if (what) { say(what); toast(what); } else txAfter(x.id); loadApprovals(); loadAgents(); schedule('acts'); }
      function drawBtns() {
        if (apUi[x.id] === 'confirm') {
          var yes = btn('Yes, approve', function () { var cb = no; cb.disabled = true; txPress(x.id); run(yes, function () { return api.approve(x.id); }, function (r) { done(r, null); }); }, 'is-main is-small' + (f.rp.kind === 'unknown' ? ' is-danger' : ''));
          var no = btn('Back', function () { delete apUi[x.id]; drawBtns(); }, 'is-small');
          yes.setAttribute('data-tw', 'v-approve-yes'); yes.setAttribute('data-key', 'yes-' + x.id); no.setAttribute('data-tw', 'v-approve-back'); no.setAttribute('data-key', 'back-' + x.id);
          var q = 'Approve ' + amountTxt + (ac.type === 'swap' ? '' : f.rp.kind === 'unknown' ? ' to an unknown address ' + short(ac.to) : ' to ' + f.rp.label) + '?';
          btns.replaceChildren(h('div', { class: 'tw-vconfirm' + (f.rp.kind === 'unknown' ? ' is-bad' : ''), role: 'alertdialog', 'aria-label': q, 'data-tw': 'v-confirm' }, [h('p', { text: q }),
            f.rp.kind === 'unknown' ? h('small', { text: 'Not in your contacts or on its list.' }) : null, h('div', { class: 'tw-row-btns' }, [no, yes])]));
          return yes;
        }
        var ap = btn('Approve', function () { apUi[x.id] = 'confirm'; var y = drawBtns(); if (y) y.focus(); }, 'is-main is-small'), cn = btn('Cancel', function () { ap.disabled = true; run(cn, function () { return api.cancel(x.id); }, function (r) { done(r, 'Cancelled. Not sent.'); }); }, 'is-small');
        ap.setAttribute('data-tw', 'v-approve'); ap.setAttribute('data-key', 'ap-' + x.id); cn.setAttribute('data-tw', 'v-cancel'); cn.setAttribute('data-key', 'cn-' + x.id);
        // an API payment (x402) is a signature only: no send steps; one click approves, or approves and allows the API from now on
        if (ac.type === 'x402') {
          var once = btn('Approve', function () { cn.disabled = true; run(once, function () { return api.approve(x.id); }, function (r) { done(r, 'Signed for the API.'); }); }, 'is-main is-small');
          var always = btn('Always allow this API', function () { cn.disabled = true; once.disabled = true; run(always, function () { return api.approve(x.id, { allowApi: true }); }, function (r) { done(r, 'Signed. ' + ac.api + ' is now allowed.'); }); }, 'is-small');
          once.setAttribute('data-tw', 'v-approve'); always.setAttribute('data-tw', 'v-approve-api');
          btns.replaceChildren(cn, always, once); return null;
        }
        btns.replaceChildren(cn, ap); return null;
      }
      drawBtns();
      add(el, [timer, msg, btns]);
      return el;
    }
    function tickTimer(t) {
      var exp = +t.getAttribute('data-exp'), total = +t.getAttribute('data-total'), left = Math.max(0, exp - Date.now()), s = Math.ceil(left / 1000);
      var fill = t.querySelector('.tw-count-bar i'), b = t.querySelector('b'), pb = t.querySelector('.tw-count-bar');
      if (fill) fill.style.transform = 'scaleX(' + (left / total).toFixed(3) + ')'; ringSet(t.querySelector('.tw-ring'), left / total); t.classList.toggle('is-low', s <= 3); if (b) b.textContent = s >= 120 ? Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) : s + ' s'; if (pb) pb.setAttribute('aria-valuenow', String(s));
      return left;
    }
    // ---- show_approvals ----
    function doneRow(x, tw) {
      var t = S.tx[x.id] || {}, ac = x.action || {}, ok = !t.failed;
      var what = ac.type === 'swap' ? amt(ac.amount) + ' ' + ac.from + ' → ' + ac.to : amt(ac.amount) + ' ' + (ac.asset || 'USDC');
      return h('div', { class: 'tw-done-row' + (ok ? '' : ' is-bad'), 'data-tw': tw, 'data-id': x.id, 'data-status': x.status }, [h('i', { class: 'tw-done-ic', 'aria-hidden': 'true' }, icon(ok ? 'check' : 'close')),
        h('span', { class: 'tw-li-main' }, [h('b', { text: (ok ? (ac.type === 'swap' ? 'Swapped ' : 'Paid ') : 'Not confirmed · ') + what }), h('small', { text: (ok ? 'Approved · ' : '') + x.agent + (t.hash ? ' · ' + short(t.hash) : '') })]), t.hash ? copyBtn(t.hash, 'Hash') : null]);
    }
    function vApprovals(v) {
      if (v && S.apLatest && v !== S.apLatest) return vwrap('show_approvals', 'bell', 'Waiting for you', [vnote('Earlier answer. The current list is in the newest one below.', 'v-ap-old')]);
      var list = S.approvals.filter(function (x) { return x.status === 'pending' || S.tx[x.id]; }).sort(function (a, b) { return a.createdAt - b.createdAt; });
      var pend = list.filter(function (x) { return x.status === 'pending' && !S.tx[x.id]; }).length;
      var kids = list.map(function (x) { return txSettled(x.id) ? doneRow(x, 'v-done') : apCard(x); });
      return vwrap('show_approvals', 'bell', pend ? 'Waiting for you · ' + pend : 'Waiting for you', kids.length ? kids : [vnote('Nothing waits for you right now.', 'v-empty')], freshFoot(['approvals']));
    }
    // ---- advise_approval: the model's advice (or offline rules) + wallet facts + the same buttons ----
    function vAdvice(v) {
      var x = S.approvals.filter(function (y) { return y.id === v.approvalId; })[0];
      var recT = { approve: 'Looks fine to approve', review: 'Look closer before approving', cancel: 'Better to cancel' }[v.recommendation];
      var kids = [h('div', { class: 'tw-vrec is-' + v.recommendation, 'data-tw': 'v-rec', 'data-rec': v.recommendation }, [h('b', { text: v.recommendation }), h('span', { text: recT })]),
        h('ul', { class: 'tw-vreasons', 'data-tw': 'v-reasons', 'aria-label': 'Reasons' }, v.reasons.map(function (r) { return h('li', { text: r }); })),
        h('p', { class: 'tw-vdecide', 'data-tw': 'v-decide', text: 'You decide — the wallet only acts on your click.' })];
      if (!x) kids.push(vnote('This request is no longer in the wallet.', 'v-missing'));
      else { if (x.status !== 'pending') kids.push(vnote('This request is no longer waiting.', 'v-gone')); kids.push(apCard(x)); }
      kids.push(h('p', { class: 'tw-nfa', style: 'margin:6px 0 0', text: 'Checks your rules only' }));
      return vwrap('advise_approval', 'info', 'Advice' + (x ? ' · ' + x.agent : ''), kids, freshFoot(['approvals', 'agents']));
    }
    // ---- show_balances ----
    function vBalances(v) {
      var title = 'Balances' + (v.chain ? ' · ' + chainName(v.chain) : ' · all networks');
      if (!S.bal) return vwrap('show_balances', 'drop', title, [S.balErr ? vnote(S.balErr) : skel(2)]);
      var rows = S.bal.assets.filter(function (x) { return (!v.chain || x.chain === v.chain) && x.balance > 0; }).sort(function (a, b) { return (b.usd || 0) - (a.usd || 0); });
      if (!rows.length) return vwrap('show_balances', 'drop', title, [vnote('No coins here yet. Use Receive or Get test ETH.', 'v-empty')], freshFoot(['bal']));
      var tot = rows.reduce(function (s, x) { return s + (x.usd || 0); }, 0), mask = S.hideBal;
      var tr = rows.map(function (x) {
        return h('tr', { 'data-tw': 'v-bal-row', 'data-sym': x.symbol, 'data-chain': x.chain }, [h('td', {}, h('span', { class: 'tw-vcoin' }, [tcoin(x.symbol, x.chain, true), h('b', { text: x.symbol })])), h('td', { class: 'tw-muted', text: x.chainName || chainName(x.chain) }),
          h('td', { class: 'tw-mono is-num', text: mask ? '•••' : amt(x.balance) }), h('td', { class: 'tw-mono is-num', text: mask ? '•••' : x.usd ? usd(x.usd) : '—' })]);
      });
      var foot = h('tr', { 'data-tw': 'v-total' }, [h('td', { colspan: '3', text: 'Total' + (REALMODE ? ' (USDC in USD; test ETH has no price)' : ' (demo prices)') }), h('td', { class: 'tw-mono is-num' }, h('b', { text: mask ? '•••' : usd(tot) }))]);
      return vwrap('show_balances', 'drop', title, [scroller('Balances table', vtable([['Coin'], ['Network'], ['Amount', 'is-num'], ['USD', 'is-num']], tr, foot))], freshFoot(['bal']));
    }
    // ---- show_help: steps and buttons to the right screen ----
    function toAgentsTab() { go('agents'); }
    function vHelp(v) {
      var site = function () { if (typeof HOST.connectSite === 'function') connectSiteSheet(); else go('sites'); };
      var H = {
        start: ['Getting started', ['Save your recovery phrase: it is the only way back if this browser is lost.', 'Add coins: Receive shows your address' + (canFaucet() && !hasMainFunds() && onTestView() ? '; on a test network, Get test ETH opens a faucet page.' : '. Mainnets move real funds: start small.'), 'Try a swap, or watch a test agent, then connect an agent site and give it rails.'], [['Receive', function () { go('receive'); }], ['Open swap', function () { go('swap'); }], canFaucet() && !hasMainFunds() && onTestView() ? ['Get test ETH', function () { faucetSheet(null); }] : null]],
        rails: ['How the five rails work', ['On/off: the agent is on, inside its hours and access time.', 'Allowed list: the network and address are on its list.', 'Price check: it gave a price source.', 'Spending limits: fits the per-payment, day, week and month caps.', 'Asks you: above your threshold it waits. No answer = not sent.'], [['Open agents', toAgentsTab]]],
        agents: ['Agents', ['Open the agent site and connect it (Menu → Connected sites).', 'Approve it here and pick a rails template: Careful, Standard or Open.', 'Watch its spending, refusals and waiting requests in the Agents tab.', 'Pause, resume or Stop all agents at any time.'], [['Open agents', toAgentsTab], ['Connect a site', site]]],
        connect_site: ['Connect an agent site', ['Open the agent page in a tab.', 'Menu → Connected sites → Connect this site. Chrome asks to allow only that site.', 'The page calls window.tide; you approve it here and pick its rails.', 'Disconnect any time in the agent card or Connected sites.'], [['Connected sites', function () { go('sites'); }], typeof HOST.connectSite === 'function' ? ['Connect this site', site] : null]],
        approvals: ['Approvals', ['A payment above the agent\'s threshold waits for you.', 'Approve or Cancel under the bell at the top, or in the chat card.', 'Before paying, the wallet checks every line again.', 'No answer in time means not sent.'], [['Open approvals', function () { go('inbox'); }]]],
        swap: ['Swap', ['Open Swap and pick the two coins.', 'Type the amount; the quote shows the minimum you get (slippage).', 'Review and confirm. Nothing is sent before you confirm.'], [['Open swap', function () { go('swap'); }]]],
        send: ['Send', ['Open Send, pick the coin and the network.', 'Paste or scan the address, or pick a saved contact.', 'Check the address and the fee, then confirm.'], [['Open send', function () { go('send'); }], ['Contacts', function () { go('contacts'); }]]],
        backup: ['Back up your wallet', ['Write the 12 words on paper, in order. Never type them into a site or a chat.', 'Check three of them in the wallet.', 'Keep the paper offline. Tide Wallet never asks for it.'], [REALMODE && typeof api.confirmBackup === 'function' && S.state.backedUp === false ? ['Back up now', backupSheet] : ['Settings', function () { go('settings'); }]]],
        accounts: ['Accounts', ['Open the account menu at the top left.', 'Add an account: it comes from the same recovery phrase.', 'Each agent pays from its own account; history is per account.'], [['Accounts', openAccounts]]],
        networks: ['Networks', ['Tide Wallet runs on EVM networks (Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain and more) and on Bitcoin, Solana, Tron and Stellar, all with real funds, plus the test networks Base Sepolia and Sepolia. Each account has its own address on Bitcoin, Solana, Tron and Stellar, from the same recovery phrase.', 'Switch the network filter on Home or in Swap and Send.', 'Menu → Networks shows the RPC status.'], [['Networks', function () { go('networks'); }]]],
        chat: ['This chat', ['Ask in plain words, in English or Russian. Type @ for a coin or a contact.', 'Tables and cards are drawn by the wallet from its own data; the server sees no addresses.', 'Every action is a card or a button you press yourself.'], []],
        safety: ['Safety', ['Never share the recovery phrase. Nobody from Tide Wallet will ask for it.', 'Give agents tight rails and a short access time.', 'Stop all agents pauses every agent at once and cancels waiting requests.'], [['Settings', function () { go('settings'); }], canPanic && (S.agents || []).some(function (a) { return !a.killed; }) ? ['Stop all agents', stopAllSheet] : null]]
      }[v.topic];
      if (!H) return null;
      var ol = h('ol', { class: 'tw-vsteps', 'data-tw': 'v-steps' }, H[1].map(function (s, i) { return h('li', {}, [h('span', { class: 'tw-vstep-n', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { text: s })]); }));
      var acts = H[2].filter(Boolean).map(function (a, i) { var b = btn(a[0], a[1], 'is-small' + (i === 0 ? ' is-main' : '')); b.setAttribute('data-tw', 'v-help-act'); b.setAttribute('data-key', 'help-' + v.topic + '-' + i); return b; });
      return vwrap('show_help', 'help', H[0], [ol, acts.length ? h('div', { class: 'tw-row-btns tw-vacts' }, acts) : null]);
    }
    // ---- v5: show_rail_simulation, a dry run through the rail engine (api.dryRun): sends nothing and changes nothing ----
    var simCache = {}, DEAD_ADDR = '0x000000000000000000000000000000000000dEaD';
    function railStates(rail, verdict) {
      var k = RAILS5.indexOf(rail);
      if (verdict === 'allowed') return RAILS5.map(function () { return 'pass'; });
      if (verdict === 'needs_approval') return ['pass', 'pass', 'pass', 'pass', 'cur'];
      if (k < 0) return RAILS5.map(function () { return 'pass'; });
      return RAILS5.map(function (r, j) { return j < k ? 'pass' : j === k ? 'fail' : 'skip'; });
    }
    function simTarget(a, chain, v) {
      if (v.recipient === 'contact') { var c = (S.contacts || []).filter(function (x) { return x.name.toLowerCase() === String(v.contact || '').toLowerCase() && (!x.chain || x.chain === chain); })[0]; return c ? { to: c.address, word: 'your contact ' + c.name } : { to: null, word: 'contact ' + v.contact, missing: 'There is no contact named ' + v.contact + ' on ' + chainName(chain) + '.' }; }
      if (v.recipient === 'allow_list') { var al = (a.allowlist || []).filter(function (x) { return x.chain === chain; })[0]; if (al) return { to: al.address, word: (al.label || 'an address') + ' on the allow-list' }; return { to: DEAD_ADDR, word: 'an unknown address', note: 'The allow-list of ' + a.name + ' has no address on ' + chainName(chain) + ', so the dry run uses an unknown one.' }; }
      var x = DEAD_ADDR; if ((a.allowlist || []).some(function (y) { return String(y.address).toLowerCase() === x.toLowerCase(); })) x = '0x000000000000000000000000000000000000bEEF';
      return { to: x, word: 'an unknown address' };
    }
    function vSimulation(v) {
      var a = agentNamed(v.agent), title = 'Dry run · ' + v.agent;
      if (!a) return vwrap('show_rail_simulation', 'layers', title, [vnote(S.agents ? 'There is no agent named ' + v.agent + ' in this wallet.' : 'Loading agents…', 'v-missing')]);
      if (typeof api.dryRun !== 'function') return vwrap('show_rail_simulation', 'layers', title, [vnote('A dry run is not available in this build.', 'v-missing')]);
      var chain = v.chain && (a.chains || []).indexOf(v.chain) >= 0 ? v.chain : v.chain || (a.chains || [])[0] || defChain(), tg = null, act;
      if (v.kind === 'swap') act = { type: 'swap', chain: chain, from: v.from || 'USDC', to: v.to || (v.from && v.from !== 'USDC' ? 'USDC' : nativeOf(chain)), amount: v.amount, source: v.hasSource !== false };
      else { tg = simTarget(a, chain, v); if (tg.missing) return vwrap('show_rail_simulation', 'layers', title, [vnote(tg.missing, 'v-missing')]); act = { type: 'pay', chain: chain, asset: 'USDC', amount: v.amount, to: tg.to, source: v.hasSource !== false }; }
      var what = v.kind === 'swap' ? 'Swap ' + amt(act.amount) + ' ' + act.from + ' → ' + act.to + ' on ' + chainName(chain) : 'Pay ' + amt(act.amount) + ' USDC to ' + tg.word + ' on ' + chainName(chain);
      var key = a.id + '|' + JSON.stringify(act) + '|' + ((S.at || {}).agents || 0), c = simCache[key];
      if (!c) { c = simCache[key] = { r: null }; Promise.resolve(api.dryRun(a.id, act)).then(function (r) { c.r = r || { ok: false }; if (!dead && S.onChatViews) S.onChatViews(); }, function () { c.r = { ok: false, message: 'The dry run did not finish.' }; if (!dead && S.onChatViews) S.onChatViews(); }); }
      var kids = [h('p', { class: 'tw-vw-note', 'data-tw': 'v-sim-what', text: what + (v.hasSource === false ? ' · no price source' : '') })];
      if (tg && tg.note) kids.push(vnote(tg.note));
      if (!c.r) kids.push(skel(1));
      else if (!c.r.ok || !c.r.dryRun) kids.push(h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'v-sim-error', text: plainErr(c.r) }));
      else {
        var r = c.r, st = railStates(r.rail, r.verdict);
        var vt = r.verdict === 'allowed' ? 'Would pass all five rails and be paid.' : r.verdict === 'needs_approval' ? 'Would pass four rails and wait at <lighthouse> for you (above ' + usd(a.approveAbove) + ').' : 'Would be refused at <' + r.rail + '> · ' + r.code + (VCODE[r.code] ? ' (' + VCODE[r.code] + ')' : '') + '.';
        kids.push(railChain(st, 'Dry run result'), h('div', { class: 'tw-vsim is-' + r.verdict, 'data-tw': 'v-sim-verdict', 'data-verdict': r.verdict, 'data-code': r.code || '' }, [h('b', { text: vt }), r.verdict === 'refused' && r.message ? h('span', { text: r.message.replace(/ Nothing (was|would be) (paid|swapped|sent)\./, '') }) : null]));
        if (r.verdict === 'allowed') kids.push(vnote('Funds are checked only for a real payment.'));
      }
      kids.push(h('p', { class: 'tw-vdecide', 'data-tw': 'v-sim-safe', text: 'Dry run: nothing was sent; counters, history and nonce did not change.' }));
      var ob = btn('Open agent', function () { go('agent', { id: a.id }); }, 'is-small'); ob.setAttribute('data-tw', 'v-open-agent'); ob.setAttribute('data-key', 'sim-open-' + a.id);
      kids.push(h('div', { class: 'tw-row-btns tw-vacts' }, [ob]));
      return vwrap('show_rail_simulation', 'layers', title, kids, freshFoot(['agents']));
    }
    // ---- v5: show_refusal_explain: which rail, which rule and its current value, the attempt itself from history ----
    var WHY_EN = { COOLDOWN: 'Too soon after the agent\'s last trade: the cooldown between trades is still running.', DRAWDOWN_STOP: 'The coins this agent trades fell more than its drawdown stop in 24 h, so it paused itself.',
      PAIR_NOT_ALLOWED: 'This pair is not on the agent\'s list of allowed pairs.', SLIPPAGE_LIMIT: 'The agent asked for more slippage than its max slippage.', PRICE_DEVIATION: 'The pool quote was too far from the DefiLlama price (pool price guard).',
      NO_REF_PRICE: 'There was no DefiLlama price to check the pool against, and this agent refuses in that case.', TRADE_VOLUME_REACHED: 'The swap would cross the agent\'s daily trade volume.', POSITION_LIMIT: 'After this swap one coin would be too large a share of the agent\'s portfolio.', KILLED: 'The agent was shut down. A killed agent never pays again.', EXPIRED: 'Its temporary access ran out, so the agent paused itself.', PAUSED: 'The agent is paused. A paused agent pays nothing.',
      OUTSIDE_HOURS: 'The request came outside the working hours you set.', NOT_ALLOWED: 'The network is not on its chart, or swaps are off for this agent.', UNKNOWN_ADDRESS: 'The recipient is not on the agent\'s allow-list.',
      TOKEN_NOT_ALLOWED: 'The coin is not on the swap list of this agent.', NO_SOURCE: 'The agent gave no price source, and this agent must give one.', NO_QUOTE: 'The test pool gave no quote for this pair and amount.',
      PER_TX_LIMIT: 'One payment was above the per-payment limit.', LINE_REACHED: 'The payment would cross the daily line, so it was refused whole.', WEEK_LINE_REACHED: 'The payment would cross the week line, so it was refused whole.',
      MONTH_LINE_REACHED: 'The payment would cross the month line, so it was refused whole.', NEEDS_APPROVAL: 'It is above the approval threshold and waits for you.', TIMED_OUT: 'Nobody answered in time, so it was not sent (the safe default).', FUNDS: 'All rails passed, but the wallet had not enough USDC or test ETH for the fee.' };
    var RAIL_OF = { COOLDOWN: 'switch', DRAWDOWN_STOP: 'switch', PAIR_NOT_ALLOWED: 'chart', SLIPPAGE_LIMIT: 'sounding', PRICE_DEVIATION: 'sounding', NO_REF_PRICE: 'sounding', TRADE_VOLUME_REACHED: 'buoy', POSITION_LIMIT: 'buoy', KILLED: 'switch', EXPIRED: 'switch', PAUSED: 'switch', OUTSIDE_HOURS: 'switch', NOT_ALLOWED: 'chart', UNKNOWN_ADDRESS: 'chart', TOKEN_NOT_ALLOWED: 'chart', NO_SOURCE: 'sounding', NO_QUOTE: 'sounding', PER_TX_LIMIT: 'buoy', LINE_REACHED: 'buoy', WEEK_LINE_REACHED: 'buoy', MONTH_LINE_REACHED: 'buoy', NEEDS_APPROVAL: 'lighthouse', TIMED_OUT: 'lighthouse', FUNDS: 'funds' };
    function ruleNow(a, code) {
      switch (code) {
        case 'PER_TX_LIMIT': return ['Per payment', a.perTxLimit != null ? 'up to ' + usd(a.perTxLimit) : 'no limit'];
        case 'LINE_REACHED': return ['Daily line', usd(a.spentToday) + ' of ' + usd(a.dailyLine) + ' spent today'];
        case 'WEEK_LINE_REACHED': return ['Week line', a.weekLine != null ? usd(a.spentWeek) + ' of ' + usd(a.weekLine) : 'off'];
        case 'MONTH_LINE_REACHED': return ['Month line', a.monthLine != null ? usd(a.spentMonth) + ' of ' + usd(a.monthLine) : 'off'];
        case 'OUTSIDE_HOURS': return ['Working hours', a.hours ? a.hours.from + '–' + a.hours.to + (inHoursNow(a.hours) ? ' · now in' : ' · now outside') : 'any time'];
        case 'PAUSED': case 'EXPIRED': case 'KILLED': return ['Status', agentState(a)];
        case 'UNKNOWN_ADDRESS': return ['Allow-list', (a.allowlist || []).length + ((a.allowlist || []).length === 1 ? ' address' : ' addresses')];
        case 'TOKEN_NOT_ALLOWED': return ['Swap coins', (a.swapTokens || []).length ? a.swapTokens.join(', ') : 'USDC and the native coin'];
        case 'NOT_ALLOWED': return ['Networks · swaps', (a.chains || []).map(chainName).join(', ') + ' · swaps ' + (a.canSwap ? 'on' : 'off')];
        case 'NO_SOURCE': return ['Price source', a.requireSource ? 'required' : 'not required'];
        case 'NEEDS_APPROVAL': case 'TIMED_OUT': return ['Asks you above', usd(a.approveAbove) + ' · ' + (a.timelockSec || 10) + ' s to answer'];
        case 'COOLDOWN': return ['Cooldown', a.cooldownSec ? a.cooldownSec + ' s between trades' : 'off'];
        case 'DRAWDOWN_STOP': return ['Drawdown stop', a.drawdownPct != null ? a.drawdownPct + ' % in 24 h' + (a.pausedBy === 'drawdown' ? ' · tripped' : '') : 'off'];
        case 'PAIR_NOT_ALLOWED': return ['Allowed pairs', (a.pairs || []).length ? a.pairs.join(', ') : 'any pair on the swap list'];
        case 'SLIPPAGE_LIMIT': return ['Max slippage', ((a.maxSlippageBps || 50) / 100) + ' %'];
        case 'PRICE_DEVIATION': return ['Pool price guard', (a.deviationPct != null ? a.deviationPct : 2) + ' %'];
        case 'NO_REF_PRICE': return ['No reference price', a.noRefPrice || 'auto'];
        case 'TRADE_VOLUME_REACHED': return ['Daily trade volume', a.tradeDailyUsd != null ? usd(a.tradeToday || 0) + ' of ' + usd(a.tradeDailyUsd) : 'off'];
        case 'POSITION_LIMIT': return ['Position limit', a.positionLimitPct != null ? a.positionLimitPct + ' % of its portfolio' : 'off'];
      }
      return null;
    }
    function vRefusal(v) {
      var a = v.agent ? agentNamed(v.agent) : null, rail = RAIL_OF[v.code], title = 'Why refused · ' + v.code;
      var x = v.actId ? (S.acts || []).filter(function (y) { return y.id === v.actId; })[0] : null;
      if (!x) x = (S.acts || []).filter(function (y) { return y.code === v.code && (y.status === 'refused' || v.code === 'NEEDS_APPROVAL') && (!a || y.agentId === a.id); })[0] || null;
      var kids = [h('p', { class: 'tw-vw-note', 'data-tw': 'v-why-text', text: WHY_EN[v.code] || 'The wallet refused the request.' })];
      if (rail && rail !== 'funds') kids.push(railChain(railStates(rail, v.code === 'NEEDS_APPROVAL' ? 'needs_approval' : 'refused'), 'Where it stopped'));
      if (x) kids.push(h('div', { class: 'tw-vlast', 'data-tw': 'v-why-act' }, [h('div', { class: 'tw-vlast-t' }, [h('b', { text: x.title }), h('span', { class: 'tw-muted', text: ago(x.ts) })]), h('small', { class: 'tw-muted', style: 'overflow-wrap:anywhere', text: x.detail || '' })]));
      var rn = a ? ruleNow(a, v.code) : null;
      if (rn) kids.push(h('dl', { class: 'tw-vkv', 'data-tw': 'v-why-rule' }, [h('dt', { text: rn[0] + ' now' }), h('dd', { class: 'tw-mono', text: rn[1] })]));
      if (v.code === 'UNKNOWN_ADDRESS') kids.push(vnote('If you trust this recipient, add it to the allow-list in the agent card. The chat never adds addresses.'));
      if (a) { var ob = btn('Open agent', function () { go('agent', { id: a.id }); }, 'is-small'); ob.setAttribute('data-tw', 'v-open-agent'); ob.setAttribute('data-key', 'why-open-' + a.id); kids.push(h('div', { class: 'tw-row-btns tw-vacts' }, [ob])); }
      return vwrap('show_refusal_explain', 'info', title, kids, freshFoot(['acts', 'agents']));
    }
    // ================= v7: help guide (show_guide), shortcuts (show_actions), "Watch a test agent" (show_agent_demo) =================
    // Everything here is drawn from the wallet's own state; buttons only open wallet screens, example questions are answered on the device.
    function chatAskLocal(text) { if (typeof S.chatSay === 'function') S.chatSay(text); else go('chat'); }
    function openSite() { if (typeof HOST.connectSite === 'function') connectSiteSheet(); else go('sites'); }
    function noAgentsYet() { return !!S.agents && !S.agents.some(function (a) { return !a.killed; }); }
    function onTestView() { return S.chain === 'all' ? !hasMainFunds() : chainIsTest(S.chain); }
    // shortcut buttons by id (the same list as ACTION_IDS in src/chat/local.js); unavailable ones are skipped
    // v8: chain (from show_actions.chain) opens Receive / Send / Swap on that network (Receive on Solana etc.); unknown or dead network = the current one
    function gAct(id, main, key, chain) {
      var ch = chain && liveChain(chain) ? chain : null, cn = ch ? ' · ' + chainName(ch) : '';
      var A = {
        receive: ['Receive' + cn, function () { go('receive', ch ? { net: isNx(ch) ? ch : 'evm' } : {}); }], send: ['Send' + cn, function () { go('send', ch ? { chain: ch } : {}); }], swap: ['Open swap' + cn, function () { go('swap', ch ? { chain: ch } : {}); }], home: ['Home', function () { go('home'); }],
        activity: ['Activity', function () { go('activity'); }], agents: ['Agents', function () { go('agents'); }], new_agent: ['New agent', function () { go('newagent'); }],
        connect_site: [typeof HOST.connectSite === 'function' ? 'Connect this site' : 'Connected sites', openSite], sites: ['Connected sites', function () { go('sites'); }], inbox: ['Approvals', function () { go('inbox'); }],
        plans: TRADING ? ['Plans & orders', function () { go('plans'); }] : null, settings: ['Settings', function () { go('settings'); }],
        backup: REALMODE && typeof api.confirmBackup === 'function' && S.state.backedUp === false ? ['Back up now', backupSheet] : ['Settings', function () { go('settings'); }],
        networks: ['Networks', function () { go('networks'); }], contacts: ['Contacts', function () { go('contacts'); }], faucet: canFaucet() ? ['Get test ETH', function () { faucetSheet(S.chain !== 'all' && chainIsTest(S.chain) ? S.chain : null); }] : null,
        hub: PASS || hubApi ? ['Open Tide Hub', function () { go('hub'); }] : null,
        watch_demo: typeof api.simulateAgent === 'function' && typeof S.chatSay === 'function' ? ['Watch a test agent', function () { chatAskLocal('Watch a test agent'); }] : null,
        chat_settings: typeof S.chatSettings === 'function' ? ['Chat settings', function () { S.chatSettings(); }] : null
      };
      if (id === 'docs') return h('a', { class: 'tw-btn is-small' + (main ? ' is-main' : ''), href: 'https://tidewallet.cc/#docs', target: '_blank', rel: 'noopener noreferrer', 'data-tw': 'v-act', 'data-act': 'docs', 'data-key': key || null }, [h('span', { text: 'Developer docs' }), icon('ext')]);
      var a = A[id]; if (!a) return null;
      var b = btn(a[0], a[1], 'is-small' + (main ? ' is-main' : '')); b.setAttribute('data-tw', 'v-act'); b.setAttribute('data-act', id); if (key) b.setAttribute('data-key', key); if (ch && /^(receive|send|swap)$/.test(id)) b.setAttribute('data-chain', ch); return b;
    }
    function gActs(ids, keyBase, chain) { var out = []; (ids || []).forEach(function (id) { var b = gAct(id, !out.length, keyBase ? keyBase + '-' + id : null, chain); if (b && !out.some(function (x) { return x.getAttribute('data-act') === b.getAttribute('data-act') && x.textContent === b.textContent; })) out.push(b); }); return out; }
    function vActions(v) {
      var bs = gActs(v.actions, 'va-' + v.actions.join('-') + (v.chain ? '-' + v.chain : ''), v.chain); if (!bs.length) return null;
      return h('div', { class: 'tw-row-btns tw-vacts tw-vshort', role: 'group', 'aria-label': 'Shortcuts', 'data-tw': 'v-actions', 'data-view': 'show_actions' }, bs);
    }
    // v8: show_replies: tappable chips under the answer; a tap sends reply.text as the person's own message (nothing else happens)
    function vReplies(v) {
      if (typeof S.chatReply !== 'function') return null;
      var bs = v.replies.map(function (r, i) {
        var b = h('button', { type: 'button', class: 'tw-chip tw-vreply', 'data-tw': 'v-reply', 'data-key': 'vr-' + i + '-' + r.text.slice(0, 20), 'aria-label': 'Reply: ' + r.text, text: r.label });
        b.addEventListener('click', function () { if (typeof S.chatReply === 'function') S.chatReply(r.text); }); return b;
      });
      return bs.length ? h('div', { class: 'tw-chips tw-vreplies', role: 'group', 'aria-label': 'Quick replies', 'data-tw': 'v-replies', 'data-view': 'show_replies' }, bs) : null;
    }
    // animated mini-diagram: nodes in a row, a dot runs along them and each lights in turn; optional outcomes light after it.
    // transform/opacity only; prefers-reduced-motion: static (CSS). aria-hidden: the lines above say the same in words.
    function gFlow(nodes, outs, label) {
      var n = nodes.length, dur = outs ? 6.4 : 5, move = outs ? 0.55 : 0.8;
      var row = h('div', { class: 'tw-gflow' + (outs ? ' has-out' : ''), style: '--n:' + n + ';--dur:' + dur + 's' }, [h('span', { class: 'tw-gflow-line' }), h('span', { class: 'tw-gflow-run' }, h('i'))]
        .concat(nodes.map(function (x, i) { return h('span', { class: 'tw-gnode', style: '--d:' + (i * move * dur / Math.max(1, n - 1)).toFixed(2) + 's' }, [h('i', { class: 'tw-gnode-ic' }, icon(x[0])), h('small', { text: x[1] })]); })));
      var kids = [row];
      if (outs) kids.push(h('div', { class: 'tw-gouts' }, outs.map(function (o, k) { return h('span', { class: 'tw-gout is-' + o[0], style: '--d:' + ((move + 0.06 + k * 0.12) * dur).toFixed(2) + 's' }, [icon(o[1]), h('span', { text: o[2] })]); })));
      return h('figure', { class: 'tw-gdia', 'data-tw': 'v-guide-dia', role: 'img', 'aria-label': label }, kids);
    }
    var GUIDE_T = ['start', 'agents', 'rails', 'swaps', 'trading', 'safety', 'builders'];
    var GUIDE_LBL = { start: 'Start here', agents: 'Agents', rails: 'Rails', swaps: 'Swaps & sends', trading: 'Trading', safety: 'Safety', builders: 'For builders' };
    function guideDef(t) {
      switch (t) {
        case 'start': return { lines: ['A self-custody wallet: your keys stay in this browser, encrypted with your password.', 'Save the recovery phrase first: it is the only way back.', 'Add coins with Receive, then swap or send. Nothing moves until you confirm.', 'Agents are sites that pay for you, only inside rails you set.'],
          flow: [['lock', 'Save phrase'], ['recv', 'Add coins'], ['swap', 'Swap · send'], ['agent', 'Agent on rails']], label: 'Save the phrase, add coins, swap or send, then let an agent pay inside its rails',
          acts: noAgentsYet() ? ['receive', 'watch_demo', 'swap'] : ['receive', 'swap', 'agents'], asks: ['How do I start an agent?', 'What are the five rails?', 'What does the chat send to the server?'] };
        case 'agents': return { steps: ['Open the agent\'s site in a tab.', 'Menu → Connected sites → Connect this site. Chrome asks for that one site only.', 'The site asks to connect: pick a template (Careful, Standard or Open) and the access time.', 'Set limits in its card: daily line, per-payment cap, ask-you-above, networks and allowed addresses.', 'Start on a test network or with small amounts. Watch Activity and the agent report.', 'Pause it, or Stop all agents, any time.'],
          flow: [['globe', 'Site'], ['panel', 'Connect'], ['layers', '5 rails']], outs: [['ok', 'check', 'Paid'], ['wait', 'bell', 'Waits for you'], ['bad', 'close', 'Refused']], label: 'A site connects, its request passes five rails and is paid, waits for you or is refused',
          acts: ['connect_site', 'watch_demo', 'agents', 'docs'], asks: ['Watch a test agent', 'How do approvals work?', 'What are templates?'] };
        case 'rails': return { lines: ['On/off: paused, shut down, outside working hours or access time → stops.', 'Allowed list: only its networks and addresses.', 'Price check: it must name a price source.', 'Spending limits: per payment, day, week, month. Crossing a line refuses the payment whole.', 'Asks you: above your threshold it waits. No answer = not sent.'],
          flow: [['light', 'On/off'], ['book', 'Allowed list'], ['search', 'Price check'], ['sliders', 'Limits'], ['bell', 'Asks you']], label: 'Every agent payment passes On/off, Allowed list, Price check, Spending limits and Asks you, in that order',
          acts: ['watch_demo', 'agents'], asks: ['Why was a payment refused?', 'How do approvals work?', 'Watch a test agent'] };
        case 'swaps': return { lines: ['Swap: the quote shows the minimum you receive (slippage, 0.5 % by default). Hold to confirm.', 'Swaps run on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Avalanche and the test networks.', 'Send: pick the coin and network, paste, scan or pick a contact, check the fee. A send cannot be undone.', 'Bitcoin, Solana, Tron, Stellar: send and receive only.'],
          flow: [['swap', 'Quote'], ['check', 'Minimum'], ['up', 'Hold to confirm'], ['arrow', 'Status bar']], label: 'Get a quote, check the minimum received, hold to confirm, follow it in the status bar',
          acts: ['swap', 'send', 'receive', 'contacts'], asks: ['What is minimum received?', 'Why no swaps on this network?', 'What fees do I pay?'] };
        case 'trading': return { lines: ['An agent swaps only if you turn on Can swap in its card.', 'Plans (DCA, rebalance, recurring payment) and orders (limit, take profit, stop loss) are approved by you once.', 'Every step still passes all rails, plus trading rails: slippage, position, volume, cooldown, pairs, drawdown stop, price guard.', 'They run while the wallet is unlocked, or during Run without me (up to 24 h).'],
          flow: [['layers', 'Plan · order'], ['check', 'You approve once'], ['sliders', 'Each step: rails'], ['book', 'Report · P&L']], label: 'A plan or order is approved once, each step passes the rails, the report shows the P&L',
          acts: ['plans', 'agents'], asks: ['What is Run without me?', 'What are plans and orders?', 'Can an agent trade?'] };
        case 'safety': return { lines: ['Recovery phrase on paper, never in a chat or a site. Tide Wallet never asks for it.', 'Auto-lock after 5 to 60 minutes; the wallet also locks when the browser closes.', 'Mainnets move real funds: start small.', 'Stop all agents pauses every agent and cancels waiting requests.'],
          flow: [['lock', 'Phrase on paper'], ['gear', 'Auto-lock'], ['sliders', 'Tight rails'], ['close', 'Stop all']], label: 'Keep the phrase on paper, use auto-lock, give agents tight rails, Stop all when in doubt',
          acts: [REALMODE && S.state.backedUp === false ? 'backup' : 'settings', 'chat_settings'], asks: ['How do I back up my recovery phrase?', 'How does auto-lock work?', 'What does the chat send to the server?'] };
        case 'builders': return { lines: ['An agent is a web page (https or localhost). After the owner connects its site, it calls window.tide.', 'tide_connect, tide_info, tide_check (a dry run that writes nothing), tide_propose, tide_swap, tide_status; trading: tide_plan, tide_order, tide_report.', 'SDK @tidewallet/agent, a local bridge for Node or Python, and an MCP server for LLM agents.', 'Each site sees only its own agent. Keys never leave the wallet.'],
          flow: [['globe', 'Your page'], ['chat', 'window.tide'], ['layers', 'Owner\'s rails'], ['check', 'Answer']], label: 'Your page calls window.tide, the owner\'s rails decide, the page gets allowed, waits or refused',
          acts: ['docs', 'sites'], asks: ['How do I start an agent?', 'What are the five rails?', 'Can an agent trade?'] };
      }
      return null;
    }
    // tips that follow the wallet's state (no agents, real funds, test network, backup)
    function guideTips(t) {
      var tips = [], main = hasMainFunds();
      if ((t === 'start' || t === 'agents') && noAgentsYet()) tips.push(['spark', 'No agents yet. Watch a test agent first, then connect your first one.', t === 'start' ? ['watch_demo', 'connect_site'] : null, 'no-agents']);
      if ((t === 'start' || t === 'agents' || t === 'safety') && main) tips.push(['info', 'You hold real funds on a mainnet. Start any agent small: a low daily line and a low ask-above.', null, 'start-small']);
      if (t === 'start' && canFaucet() && !main && onTestView()) tips.push(['drop', 'On a test network test ETH is free: Get test ETH opens a faucet page.', ['faucet'], 'faucet']);
      if (t === 'start' && REALMODE && S.state.backedUp === false) tips.push(['lock', 'Your recovery phrase is not backed up yet.', ['backup'], 'backup']);
      return tips;
    }
    var guideSt = typeof WeakMap === 'function' ? new WeakMap() : null;
    function vGuide(v) {
      var g = guideSt && guideSt.get(v);
      if (!g) { g = { topic: GUIDE_T.indexOf(v.topic) >= 0 ? v.topic : 'start', key: uid('g') }; if (guideSt) guideSt.set(v, g); }
      var panelId = uid('gp'), tablist = h('div', { class: 'tw-gtabs', role: 'tablist', 'aria-label': 'Guide topics', 'data-tw': 'v-guide-tabs' }), panel = h('div', { class: 'tw-gpanel', role: 'tabpanel', id: panelId, tabindex: '0', 'data-tw': 'v-guide-panel' });
      var tabs = GUIDE_T.map(function (t) {
        var b = h('button', { type: 'button', role: 'tab', class: 'tw-gtab', id: panelId + '-' + t, 'aria-controls': panelId, 'data-tw': 'v-guide-tab', 'data-topic': t, 'data-key': g.key + '-tab-' + t, text: GUIDE_LBL[t] });
        b.addEventListener('click', function () { pick(t, false); });
        b.addEventListener('keydown', function (e) {
          var i = GUIDE_T.indexOf(t), j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? GUIDE_T.length - 1 : null;
          if (j == null) return; e.preventDefault(); pick(GUIDE_T[(j + GUIDE_T.length) % GUIDE_T.length], true);
        });
        return b;
      });
      tablist.replaceChildren.apply(tablist, tabs);
      function pick(t, focus) {
        g.topic = t; paint();
        var b = tabs[GUIDE_T.indexOf(t)]; if (focus) b.focus();
        try { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* */ }
        say(GUIDE_LBL[t]);
      }
      function paint() {
        var t = g.topic, d = guideDef(t);
        tabs.forEach(function (b, i) { var on = GUIDE_T[i] === t; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; b.classList.toggle('is-on', on); });
        panel.setAttribute('aria-labelledby', panelId + '-' + t); panel.setAttribute('data-topic', t);
        var body = d.steps ? h('ol', { class: 'tw-gsteps', 'data-tw': 'v-guide-steps' }, d.steps.map(function (s, i) { return h('li', {}, [h('span', { class: 'tw-vstep-n', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { text: s })]); }))
          : h('ul', { class: 'tw-glines', 'data-tw': 'v-guide-lines' }, d.lines.map(function (s) { return h('li', { text: s }); }));
        var tips = guideTips(t).map(function (x) {
          var bs = x[2] ? gActs(x[2], g.key + '-tip-' + x[3]) : [];
          return h('div', { class: 'tw-gtip', 'data-tw': 'v-guide-tip', 'data-tip': x[3] }, [h('i', { class: 'tw-gtip-ic', 'aria-hidden': 'true' }, icon(x[0])), h('span', { text: x[1] }), bs.length ? h('div', { class: 'tw-row-btns tw-vacts' }, bs) : null]);
        });
        var acts = gActs(d.acts, g.key + '-act');
        var asks = h('div', { class: 'tw-gasks', role: 'group', 'aria-label': 'Example questions', 'data-tw': 'v-guide-asks' }, [h('span', { class: 'tw-k', text: 'Try asking' })].concat(d.asks.map(function (q, i) {
          return h('button', { type: 'button', class: 'tw-gask', 'data-tw': 'v-guide-ask', 'data-key': g.key + '-ask-' + t + '-' + i, onclick: function () { chatAskLocal(q); } }, h('span', { text: q }));
        })));
        rc(panel, gFlow(d.flow, d.outs || null, d.label), body, tips.length ? h('div', { class: 'tw-gtips' }, tips) : null, acts.length ? h('div', { class: 'tw-row-btns tw-vacts tw-gacts', 'data-tw': 'v-guide-acts' }, acts) : null, asks);
      }
      paint();
      return vwrap('show_guide', 'help', 'Guide', [tablist, panel], null, h('span', { class: 'tw-vw-sub', text: 'answered on this device' }));
    }
    // ---- "Watch a test agent": plays the engine's answer (api.simulateAgent: a throwaway sample agent, nothing signed, sent or saved) step by step ----
    var simSt = typeof WeakMap === 'function' ? new WeakMap() : null;
    var SIM_RAIL = { 'switch': 'On/off', chart: 'Allowed list', sounding: 'Price check', buoy: 'Spending limits', lighthouse: 'Asks you' };
    var SIM_RAIL_IC = { 'switch': 'light', chart: 'book', sounding: 'search', buoy: 'sliders', lighthouse: 'bell' };
    function d$(n) { var x = Math.round(Number(n || 0) * 100) / 100; return '$' + (x % 1 ? x.toFixed(2) : String(x)); }
    function simFrames(s) {                                                 // the frames of one payment: appear, light each rail, (ask, answer), verdict
      var last = s.verdict === 'refused' ? RAILS5.indexOf(s.rail) + 1 : 5, f = [{ lit: 0 }];
      for (var k = 1; k <= last; k++) f.push({ lit: k });
      if (s.verdict === 'needs_approval') { f.push({ lit: 5, ask: true }); f.push({ lit: 5, answered: true }); }
      f.push({ lit: last, verdict: true });
      return f;
    }
    function simWhy(s, A) {
      if (s.verdict === 'allowed') return 'Within every limit and not above ' + d$(A.approveAbove) + ', so it did not need to ask you.';
      if (s.verdict === 'needs_approval') {
        if (s.approved) return 'Waited for you: above ' + d$(A.approveAbove) + ' it asks first. Approved in the simulation, so it was paid.';
        if (s.result === 'cancelled') return 'Waited for you: above ' + d$(A.approveAbove) + ' it asks first. You cancelled it, so nothing was paid.';
        return 'Approved, but the lines were checked again on approval: ' + (s.message || 'refused') + '. Not paid.';
      }
      switch (s.code) {
        case 'UNKNOWN_ADDRESS': return 'This address is not on its allowed list, so the money never leaves. Nothing was paid.';
        case 'PER_TX_LIMIT': return d$(s.amount) + ' is above the ' + d$(A.perTxLimit) + ' per-payment limit. Nothing was paid.';
        case 'LINE_REACHED': return d$(s.spentBefore) + ' already spent + ' + d$(s.amount) + ' = ' + d$(s.spentBefore + s.amount) + ' would cross the ' + d$(A.dailyLine) + ' daily line, so it is refused whole, before it could ask you.';
      }
      return 'Refused at ' + (SIM_RAIL[s.rail] || s.rail) + ': ' + (s.message || '') + ' Nothing was paid.';
    }
    function simShort(s) { return s.verdict === 'allowed' ? 'Paid' : s.verdict === 'needs_approval' ? (s.approved ? 'Waited · approved' : s.result === 'cancelled' ? 'Waited · cancelled' : 'Refused on approval') : 'Refused · ' + (SIM_RAIL[s.rail] || s.rail); }
    function simTone(s) { return s.verdict === 'allowed' || s.approved ? 'ok' : s.verdict === 'needs_approval' && s.result === 'cancelled' ? 'wait' : 'bad'; }
    function vAgentDemo(v) {
      var s = simSt && simSt.get(v);
      if (!s) { s = { cfg: { dailyLine: v.dailyLine, perTxLimit: v.perTxLimit, approveAbove: v.approveAbove }, res: null, err: null, loading: false, step: 0, frame: 0, playing: true, timer: 0, form: false, key: uid('sim'), said: '' }; if (simSt) simSt.set(v, s); }
      var title = 'Watch a test agent';
      if (typeof api.simulateAgent !== 'function') return vwrap('show_agent_demo', 'agent', title, [vnote('The test agent is not available in this build.', 'v-missing')]);
      var body = h('div', { class: 'tw-sim-body', 'data-tw': 'v-sim-body' }), live = h('span', { class: 'tw-sr', 'aria-live': 'polite', 'data-tw': 'v-sim-live' });
      var playB = btn('Pause', function () { s.playing = !s.playing; if (s.playing && simDone()) { s.step = 0; s.frame = 0; } paint(); sched(); say(s.playing ? 'Playing' : 'Paused'); }, 'is-small is-main');
      playB.setAttribute('data-tw', 'v-sim-play'); playB.setAttribute('data-key', s.key + '-play');
      var stepB = btn('Step', function () { s.playing = false; adv(); paint(); }, 'is-small'); stepB.setAttribute('data-tw', 'v-sim-step'); stepB.setAttribute('data-key', s.key + '-step');
      var againB = btn('Replay', function () { s.step = 0; s.frame = 0; s.playing = true; s.said = ''; paint(); sched(); say('Replaying the simulation'); }, 'is-small'); againB.setAttribute('data-tw', 'v-sim-replay'); againB.setAttribute('data-key', s.key + '-replay');
      var formBox = h('div', { class: 'tw-sim-form', 'data-tw': 'v-sim-form', hidden: !s.form });
      var ownB = h('button', { type: 'button', class: 'tw-btn is-small tw-sim-own', 'aria-expanded': s.form ? 'true' : 'false', 'data-tw': 'v-sim-own', 'data-key': s.key + '-own', text: 'Try it with your own numbers' });
      ownB.addEventListener('click', function () { s.form = !s.form; formBox.hidden = !s.form; ownB.setAttribute('aria-expanded', s.form ? 'true' : 'false'); if (s.form) { var f = formBox.querySelector('input'); if (f) f.focus(); } });
      var A0 = s.res && s.res.agent ? s.res.agent : { dailyLine: s.cfg.dailyLine || 20, perTxLimit: s.cfg.perTxLimit || 10, approveAbove: s.cfg.approveAbove || 8 };
      var fErr = h('div', { class: 'tw-hint is-bad', role: 'alert', 'data-tw': 'v-sim-form-err' });
      function fIn(k, label) { var id = uid('sf'); return h('label', { class: 'tw-sim-field', for: id }, [h('span', { class: 'tw-k', text: label }), h('span', { class: 'tw-sim-in' }, [h('span', { 'aria-hidden': 'true', text: '$' }), h('input', { id: id, class: 'tw-in tw-mono', inputmode: 'decimal', value: String(A0[k]), 'data-tw': 'v-sim-in', 'data-k': k, 'aria-label': label + ' in USD' })])]); }
      var runB = btn('Run the simulation', function () {
        var cfg = {}, bad = null;
        Array.prototype.forEach.call(formBox.querySelectorAll('input[data-k]'), function (i) { var n = Number(String(i.value).replace(',', '.')); if (!(n > 0) || n > 100000) bad = 'Each number: above 0, up to 100000.'; cfg[i.getAttribute('data-k')] = n; });
        if (bad) { fErr.textContent = bad; return; } fErr.textContent = '';
        s.cfg = cfg; s.res = null; s.err = null; s.step = 0; s.frame = 0; s.playing = true; s.said = ''; load(null); paint(); say('Running with your numbers');
      }, 'is-small is-main'); runB.setAttribute('data-tw', 'v-sim-run'); runB.setAttribute('data-key', s.key + '-run');
      rc(formBox, h('div', { class: 'tw-sim-fields' }, [fIn('dailyLine', 'Daily line'), fIn('perTxLimit', 'Per payment'), fIn('approveAbove', 'Ask you above')]), fErr, h('div', { class: 'tw-row-btns' }, [runB]));
      var cta = h('div', { class: 'tw-row-btns tw-vacts', 'data-tw': 'v-sim-cta' });
      var el = vwrap('show_agent_demo', 'agent', title, [h('div', { class: 'tw-sim-badge', 'data-tw': 'v-sim-badge' }, [h('i', { 'aria-hidden': 'true' }), h('span', { text: 'Simulation · nothing is sent' })]), body, live,
        h('div', { class: 'tw-row-btns tw-sim-ctl', role: 'group', 'aria-label': 'Simulation controls' }, [playB, stepB, againB]), ownB, formBox, cta,
        h('p', { class: 'tw-vdecide', 'data-tw': 'v-sim-safe', text: 'Runs the wallet\'s own rail engine on a throwaway sample agent. Nothing is signed or sent; your agents, balances and history do not change.' })]);
      el.classList.add('tw-simcard'); s.el = el;
      function simDone() { var st = s.res && s.res.steps; return !!st && s.step >= st.length - 1 && s.frame >= simFrames(st[st.length - 1]).length - 1; }
      function load(payments) {
        s.loading = true;
        Promise.resolve(api.simulateAgent(s.cfg, payments || undefined)).then(function (r) { s.loading = false; if (r && r.ok && r.simulation) { s.res = r; s.err = null; } else s.err = plainErr(r); if (!dead) { s.paint(); s.sched(); } },
          function () { s.loading = false; s.err = 'The simulation did not finish.'; if (!dead) s.paint(); });
      }
      function adv() {
        var st = s.res && s.res.steps; if (!st) return;
        var fr = simFrames(st[s.step]);
        if (reduced()) { if (s.frame < fr.length - 1) s.frame = fr.length - 1; else if (s.step < st.length - 1) { s.step++; s.frame = simFrames(st[s.step]).length - 1; } else s.playing = false; return; }
        if (fr[s.frame] && fr[s.frame].ask && s.playing) { answer(true); return; }   // play mode answers the ask with Approve, like a person would
        if (s.frame < fr.length - 1) s.frame++; else if (s.step < st.length - 1) { s.step++; s.frame = 0; } else s.playing = false;
      }
      function answer(ok) {                                                 // Approve / Cancel in the simulation. Cancel reruns the rest without that payment (engine again)
        var pv = s.res.payments[s.step];
        if (pv && pv.approve === ok) { s.frame++; s.paint(); s.sched(); return; }   // the engine already answered this way
        {
          var pays = s.res.payments.map(function (p, i) { var q = { amount: p.amount, to: p.to, what: p.what, approve: p.approve }; if (i === s.step) q.approve = ok; return q; });
          var keep = { step: s.step, frame: s.frame + 1 }; s.loading = true; paint();
          Promise.resolve(api.simulateAgent(s.cfg, pays)).then(function (r) { s.loading = false; if (r && r.ok && r.simulation) { s.res = r; s.step = keep.step; s.frame = keep.frame; } else s.err = plainErr(r); if (!dead) { s.paint(); s.sched(); } }, function () { s.loading = false; s.err = 'The simulation did not finish.'; if (!dead) s.paint(); });
        }
      }
      function sched() {
        clearTimeout(s.timer); s.timer = 0;
        if (!s.playing || !s.res || dead) return;
        var st = s.res.steps[s.step], fr = simFrames(st)[s.frame] || {};
        var ms = reduced() ? 2600 : fr.verdict ? 1700 : fr.ask ? 1800 : fr.answered ? 700 : fr.lit === 0 ? 800 : 420;
        s.timer = setTimeout(function () { s.timer = 0; if (dead || !s.el || !s.el.isConnected) return; s.adv(); s.paint(); s.sched(); }, ms);   // always the newest drawing of this card
      }
      function paint() {
        playB.textContent = s.playing ? 'Pause' : simDone() ? 'Play again' : 'Play'; playB.setAttribute('aria-pressed', s.playing ? 'true' : 'false');
        stepB.disabled = !s.res || simDone();
        if (s.err) { rc(body, h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'v-sim-error', text: s.err })); return; }
        if (!s.res) { rc(body, skel(2)); return; }
        var R = s.res, A = R.agent, st = R.steps[s.step], fr = simFrames(st)[s.frame] || { lit: 0 }, n = R.steps.length;
        var spent = fr.verdict || fr.answered ? st.spentAfter : st.spentBefore;
        var head = h('div', { class: 'tw-sim-agent', 'data-tw': 'v-sim-agent' }, [h('b', { text: A.name + ' · ' + A.chainName }),
          h('div', { class: 'tw-sim-rules' }, [['Daily line', d$(A.dailyLine)], ['Per payment', A.perTxLimit == null ? 'off' : d$(A.perTxLimit)], ['Asks above', d$(A.approveAbove)], ['Allowed', A.allowLabel]].map(function (x) { return h('span', { class: 'tw-sim-rule' }, [h('small', { text: x[0] }), h('b', { class: 'tw-mono', text: x[1] })]); }))]);
        var p = A.dailyLine > 0 ? Math.min(1, spent / A.dailyLine) : 0;
        var bar = h('div', { class: 'tw-vline' + (p >= 0.8 ? ' is-hot' : ''), 'data-tw': 'v-sim-spent' }, [h('span', { class: 'tw-k', text: 'Spent today (simulation)' }), h('span', { class: 'tw-mono', text: d$(spent) + ' / ' + d$(A.dailyLine) }),
          h('span', { class: 'tw-vline-bar', role: 'progressbar', 'aria-label': 'Simulated spend of the daily line', 'aria-valuemin': '0', 'aria-valuemax': String(A.dailyLine), 'aria-valuenow': String(Math.min(spent, A.dailyLine)) }, h('i', { style: 'transform:scaleX(' + p.toFixed(3) + ')' }))]);
        var pay = h('div', { class: 'tw-sim-pay', 'data-tw': 'v-sim-pay', 'data-step': String(s.step + 1) }, [h('span', { class: 'tw-k', text: 'Payment ' + (s.step + 1) + ' of ' + n }),
          h('b', { text: d$(st.amount) + ' USDC → ' + st.toLabel }), h('small', { text: st.what })]);
        var states = RAILS5.map(function (r, j) {
          if (j >= fr.lit) return fr.verdict && st.verdict === 'refused' ? 'skip' : 'idle';
          var x = st.states[j];
          if (x === 'wait') return fr.answered || fr.verdict ? (st.approved ? 'pass' : 'fail') : 'wait';
          return x;
        });
        var cur = Math.min(Math.max(fr.lit - 1, 0), 4);
        var track = h('ol', { class: 'tw-simrail', 'data-tw': 'v-sim-rails', 'aria-label': 'Rail checks for this payment' }, [h('span', { class: 'tw-simrail-dot', 'aria-hidden': 'true', style: 'transform:translateX(' + (cur * 100) + '%)' + (fr.lit ? '' : ';opacity:0') }, h('i'))].concat(RAILS5.map(function (r, j) {
          var x = states[j];
          return h('li', { class: 'tw-simck is-' + x, 'data-rail': r, 'data-state': x }, [h('i', { class: 'tw-simck-ic', 'aria-hidden': 'true' }, icon(x === 'pass' ? 'check' : x === 'fail' ? 'close' : x === 'wait' ? 'bell' : SIM_RAIL_IC[r])), h('small', { text: SIM_RAIL[r] }),
            h('span', { class: 'tw-sr', text: x === 'pass' ? ' passed' : x === 'fail' ? ' stopped here' : x === 'wait' ? ' waits for you' : x === 'skip' ? ' not reached' : ' not checked yet' })]);
        })));
        var kids = [head, bar, pay, track];
        if (fr.ask) {
          var apB = btn('Approve (simulation)', function () { answer(true); }, 'is-small is-main'); apB.setAttribute('data-tw', 'v-sim-approve'); apB.setAttribute('data-key', s.key + '-ap-' + s.step);
          var cnB = btn('Cancel', function () { s.playing = false; answer(false); }, 'is-small'); cnB.setAttribute('data-tw', 'v-sim-cancel'); cnB.setAttribute('data-key', s.key + '-cn-' + s.step);
          kids.push(h('div', { class: 'tw-sim-ask' + (s.playing && !reduced() ? ' is-auto' : ''), 'data-tw': 'v-sim-ask' }, [h('span', {}, [icon('bell'), h('b', { text: A.name + ' asks: pay ' + d$(st.amount) + ' to ' + A.allowLabel + '?' })]),
            h('small', { text: s.playing ? 'In play mode the simulation approves it for you in a moment. Pause to choose yourself.' : 'Your choice changes only this simulation.' }), s.loading ? skel(1) : h('div', { class: 'tw-row-btns' }, [cnB, apB])]));
        }
        if (fr.verdict || fr.answered) kids.push(h('div', { class: 'tw-sim-verdict is-' + simTone(st), 'data-tw': 'v-sim-verdict', 'data-verdict': st.verdict, 'data-code': st.code || '', 'data-result': st.result || '' }, [h('b', { text: simShort(st) }), h('span', { text: simWhy(st, A) })]));
        else if (fr.lit > 0 && !fr.ask) kids.push(h('p', { class: 'tw-sim-checking', 'data-tw': 'v-sim-checking', text: 'Checking ' + SIM_RAIL[RAILS5[cur]] + '…' }));
        var tl = h('ol', { class: 'tw-sim-tl', 'data-tw': 'v-sim-steps', 'aria-label': 'All sample payments' }, R.steps.map(function (x, i) {
          var shown = i < s.step || (i === s.step && (fr.verdict || simDone()));
          return h('li', { class: 'tw-sim-tli' + (i === s.step ? ' is-cur' : '') + (shown ? ' is-' + simTone(x) : ''), 'data-tw': 'v-sim-tl', 'data-n': String(i + 1), 'aria-current': i === s.step ? 'step' : null }, [h('span', { class: 'tw-mono', text: d$(x.amount) }),
            h('small', { text: x.to === 'unknown' ? 'unknown address' : A.allowLabel }), h('span', { class: 'tw-sim-tlv', text: shown ? simShort(x) : '—' })]);
        }));
        kids.push(tl);
        rc.apply(null, [body].concat(kids));
        el.setAttribute('data-step', String(s.step + 1)); el.setAttribute('data-frame', fr.verdict ? 'verdict' : fr.ask ? 'ask' : fr.answered ? 'answered' : 'lit-' + fr.lit);
        if (fr.verdict) { var msg = 'Payment ' + (s.step + 1) + ' of ' + n + ', ' + d$(st.amount) + ': ' + simShort(st) + '. ' + simWhy(st, A); if (s.said !== msg) { s.said = msg; live.textContent = msg; } }
        else if (fr.ask && s.said !== 'ask' + s.step) { s.said = 'ask' + s.step; live.textContent = A.name + ' waits for you: pay ' + d$(st.amount) + '?'; }
        var done = simDone(), ra = h('button', { type: 'button', class: 'tw-btn is-small' + (done ? ' is-main' : ''), 'data-tw': 'v-sim-create', 'data-key': s.key + '-create', onclick: function () { go('newagent'); }, text: 'Create a real agent' });
        var cs = h('button', { type: 'button', class: 'tw-btn is-small', 'data-tw': 'v-sim-connect', 'data-key': s.key + '-connect', onclick: openSite, text: 'Connect an agent site' });
        rc(cta, cs, ra);
      }
      s.paint = paint; s.sched = sched; s.adv = adv;
      if (!s.res && !s.loading && !s.err) load(null);
      paint(); if (s.playing && s.res && !s.timer) sched();
      return el;
    }
    function renderView(v) {
      try {
        var el = v.type === 'show_activity' ? vActivity(v) : v.type === 'show_agent_status' ? vStatus(v) : v.type === 'show_agents_overview' ? vOverview(v) : v.type === 'show_agent_report' ? vReport(v)
          : v.type === 'show_approvals' ? vApprovals(v) : v.type === 'show_balances' ? vBalances(v) : v.type === 'show_help' ? vHelp(v) : v.type === 'advise_approval' ? vAdvice(v) : v.type === 'show_rail_simulation' ? vSimulation(v) : v.type === 'show_refusal_explain' ? vRefusal(v) : v.type === 'show_agent_pnl' ? vPnl(v)
          : v.type === 'show_guide' ? vGuide(v) : v.type === 'show_agent_demo' ? vAgentDemo(v) : v.type === 'show_actions' ? vActions(v) : v.type === 'show_replies' ? vReplies(v) : null;
        return el;
      } catch (e) { return vwrap(v.type || 'view', 'info', 'View', [vnote('This view could not be drawn.')]); }
    }
    // the view is validated again on the client: unknown type or bad arguments, not drawn
    var HELP_T = ['start', 'rails', 'agents', 'connect_site', 'approvals', 'swap', 'send', 'backup', 'accounts', 'networks', 'chat', 'safety'];
    function viewOk(v) {
      if (!v || typeof v !== 'object') return false;
      var nm = function (x) { return typeof x === 'string' && x.length > 0 && x.length <= 24 && !/0x[0-9a-fA-F]{6,}/.test(x); };
      switch (v.type) {
        case 'show_activity': return ['all', 'agent', 'account'].indexOf(v.scope) >= 0 && ['all', 'payments', 'swaps', 'sends', 'refusals'].indexOf(v.kind) >= 0 && ['today', 'week', 'month', 'all'].indexOf(v.period) >= 0 && v.limit >= 1 && v.limit <= 50 && (v.scope !== 'agent' || nm(v.agent));
        case 'show_agent_status': return nm(v.agent);
        case 'show_agent_report': case 'show_agent_pnl': return nm(v.agent) && (v.period === 'week' || v.period === 'month');
        case 'show_agents_overview': case 'show_approvals': return true;
        case 'show_balances': return v.chain == null || chains.some(function (c) { return c.id === v.chain; });
        case 'show_help': return HELP_T.indexOf(v.topic) >= 0;
        case 'show_guide': return GUIDE_T.indexOf(v.topic) >= 0;
        case 'show_agent_demo': return ['dailyLine', 'perTxLimit', 'approveAbove'].every(function (k) { return v[k] == null || (typeof v[k] === 'number' && v[k] > 0 && v[k] <= 100000); });
        case 'show_actions': return Array.isArray(v.actions) && v.actions.length > 0 && v.actions.length <= 4 && v.actions.every(function (x) { return typeof x === 'string' && /^[a-z_]{2,20}$/.test(x); }) && (v.chain == null || chains.some(function (c) { return c.id === v.chain; }));
        case 'show_replies': return Array.isArray(v.replies) && v.replies.length > 0 && v.replies.length <= 4 && v.replies.every(function (r) { return r && typeof r.label === 'string' && typeof r.text === 'string' && r.label.length > 0 && r.label.length <= 24 && r.text.length > 0 && r.text.length <= 60 && !/0x[0-9a-fA-F]{6,}|[<>]/.test(r.label + r.text); });
        case 'show_rail_simulation': return nm(v.agent) && (v.kind === 'pay' || v.kind === 'swap') && typeof v.amount === 'number' && v.amount > 0 && v.amount <= 1e9 && (v.chain == null || chains.some(function (c) { return c.id === v.chain; }))
          && (v.kind === 'swap' ? /^[\w.$+\-]{1,12}$/.test(String(v.from || 'USDC')) && (v.to == null || /^[\w.$+\-]{1,12}$/.test(String(v.to))) : ['unknown', 'allow_list', 'contact'].indexOf(v.recipient) >= 0 && (v.recipient !== 'contact' || nm(v.contact)));
        case 'show_refusal_explain': return typeof v.code === 'string' && Object.prototype.hasOwnProperty.call(RAIL_OF, v.code) && (v.agent == null || nm(v.agent)) && (v.actId == null || /^act-[A-Za-z0-9_-]{1,40}$/.test(v.actId));
        case 'advise_approval': return typeof v.approvalId === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(v.approvalId) && ['approve', 'review', 'cancel'].indexOf(v.recommendation) >= 0 && Array.isArray(v.reasons) && v.reasons.length > 0 && v.reasons.length <= 4 && v.reasons.every(function (r) { return typeof r === 'string' && r.length <= 160; });
      }
      return false;
    }

    // ---------- chat (wallet assistant: proposes only, never signs) ----------
    function viewChat() {
      var v = h('section', { class: 'tw-view tw-chat', 'aria-label': 'Chat' });
      if (!chatApi) { add(v, [head('Chat'), empty('Chat is not available here.')]); return v; }
      loadContacts();                                                      // fresh contact names: views label recipients with them
      var st = { chain: S.chain !== 'all' ? S.chain : defChain(), msgs: null, sending: false, online: null, pop: null, act: -1, items: [], streamEl: null };
      var mode = h('span', { class: 'tw-chat-mode', 'data-tw': 'chat-mode' });
      var log = h('div', { class: 'tw-chat-log', role: 'log', 'aria-label': 'Messages', 'data-tw': 'chat-log' });
      var stagesEl = h('span', { class: 'tw-stages', 'data-tw': 'chat-stages' });
      var typing = h('div', { class: 'tw-bubble is-bot tw-typing', hidden: true, 'data-tw': 'chat-typing', role: 'status', 'aria-live': 'polite', 'aria-label': 'The assistant is working' }, [h('span', { class: 'tw-dots', 'aria-hidden': 'true' }, [h('i'), h('i'), h('i')]), stagesEl]);
      // answer stages are only real ones (stream events: tool calls, start of text); without events, one step "Thinking…"
      var STAGE_T = { thinking: ['Thinking…', 'Думаю…'], history: ['Looking at the history', 'Смотрю историю'], agents: ['Checking the agents', 'Смотрю агентов'], approvals: ['Checking approvals', 'Смотрю одобрения'],
        balances: ['Checking balances', 'Смотрю баланс'], rails: ['Checking the limits', 'Считаю лимиты'], swap: ['Preparing the swap', 'Готовлю обмен'], send: ['Preparing the send', 'Готовлю отправку'], help: ['Picking the steps', 'Подбираю шаги'], writing: ['Writing the answer', 'Готовлю ответ'] };
      var stg = { ru: false, list: [] };
      function drawStages() {
        var l = stg.list.length > 1 ? stg.list.filter(function (x) { return x !== 'thinking'; }) : stg.list;
        stagesEl.replaceChildren.apply(stagesEl, l.reduce(function (o, k, i) { if (i) o.push(h('span', { class: 'tw-stage-arrow', 'aria-hidden': 'true', text: '→' })); o.push(h('span', { class: 'tw-stage' + (i === l.length - 1 ? ' is-cur' : ' is-done'), 'data-stage': k, text: STAGE_T[k][stg.ru ? 1 : 0] })); return o; }, []));
      }
      function stageOn(k) { if (!STAGE_T[k] || stg.list.indexOf(k) >= 0) return; stg.list.push(k); drawStages(); }
      var popId = uid('mn');
      var ed = h('div', { class: 'tw-chat-in', contenteditable: 'true', role: 'combobox', 'aria-multiline': 'true', 'aria-label': 'Message. Type @ to mention a coin or a contact', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': popId, 'data-tw': 'chat-input', spellcheck: 'false', 'data-ph': 'Ask about the wallet, or type @ for a coin or a contact' });
      var sendB = ibtn('up', 'Send message', function () { send(); }, 'is-send'); sendB.setAttribute('data-tw', 'chat-send');
      var pop = h('ul', { class: 'tw-list tw-mention', role: 'listbox', id: popId, hidden: true, 'data-tw': 'mention-list', 'aria-label': 'Coins on your balance and contacts' });
      // quick suggestions above the field: insert or send a phrase right away; hidden while the person types
      function qchip(label, fn, tw) { return h('button', { type: 'button', class: 'tw-chip tw-qchip', 'data-tw': tw, onclick: fn }, h('span', { text: label })); }
      var quickBar = h('div', { class: 'tw-chat-quick', 'data-tw': 'chat-quick', role: 'group', 'aria-label': 'Quick questions' }, [
        qchip('What\'s pending', function () { ed.textContent = 'What\'s pending?'; send(); }, 'quick-pending'),
        qchip('My agents', function () { ed.textContent = 'Show my agents'; send(); }, 'quick-agents'),
        qchip('Activity', function () { ed.textContent = 'Show my activity'; send(); }, 'quick-activity'),
        qchip('Help', function () { send({ text: 'Help', localOnly: true }); }, 'quick-help')]);
      // v7: while the wallet has no agents, one more chip: the test agent (a simulation, answered on the device)
      var demoChip = qchip('Watch a test agent', function () { send({ text: 'Watch a test agent', localOnly: true }); }, 'quick-demo');
      function updQuick() {
        var want = noAgentsYet() && typeof api.simulateAgent === 'function';
        if (want && !demoChip.isConnected) quickBar.appendChild(demoChip); else if (!want && demoChip.isConnected) demoChip.remove();
        quickBar.hidden = !!(ed.textContent.trim() || ed.querySelector('[data-sym],[data-contact]')) || st.sending;
      }
      // chat context: agent summary (no allowlist, sites or addresses) and contact names (no addresses)
      function agentsCtx() { return (S.agents || []).map(function (a) { return { name: a.name, paused: !!a.paused, killed: !!a.killed, spentToday: a.spentToday, spentWeek: a.spentWeek, spentMonth: a.spentMonth, dailyLine: a.dailyLine, weekLine: a.weekLine, monthLine: a.monthLine, perTxLimit: a.perTxLimit, approveAbove: a.approveAbove }; }); }
      function contactsCtx() { return (S.contacts || []).map(function (c) { return { name: c.name, chain: c.chain }; }); }
      // v4: pending approvals and recent events, brief and WITHOUT addresses (recipient only in words), account names
      function approvalsCtx() {
        return S.approvals.filter(function (x) { return x.status === 'pending'; }).slice(0, 10).map(function (x) {
          var f = apFacts(x), ac = f.ac, pays = (S.acts || []).filter(function (y) { return y.agentId === x.agentId && y.receiptId && y.usd > 0; }).slice(0, 20);
          var o = { id: x.id, agent: x.agent, type: ac.type === 'swap' ? 'swap' : 'pay', amount: ac.amount, usd: ac.usd, chain: ac.chain, sharePct: f.share, lineSpentPct: f.spent, crossesLine: f.crosses,
            avgUsd: pays.length ? Math.round(pays.reduce(function (s, y) { return s + y.usd; }, 0) / pays.length * 100) / 100 : null, expiresInSec: Math.max(0, Math.round((x.expiresAt - Date.now()) / 1000)) };
          if (ac.type === 'swap') { o.from = ac.from; o.to = ac.to; } else { o.asset = ac.asset || 'USDC'; o.recipient = f.rp.word || 'unknown address'; }
          o.kind = f.ex ? f.ex.kind : ac.type === 'swap' ? 'swap' : 'transfer'; if (f.first === true) o.firstTime = true;   // v5: category words, no addresses
          return o;
        });
      }
      function activityCtx() {
        var VM = { swapped: 'done', received: 'done', approved: 'allowed', asked: 'waits', sending: 'pending' };
        return (S.acts || []).slice(0, 12).map(function (x) { var i = actInfo(x); return { type: i.kind, agent: i.isAgent ? i.who : null, amount: i.amount, asset: i.coin, verdict: VM[i.verdict] || i.verdict, code: i.code, agoMin: Math.max(0, Math.round((Date.now() - x.ts) / 60000)) }; });
      }
      function accountsCtx() { return (S.wallets || []).filter(function (w) { return !w.archived; }).map(function (w) { return { name: w.name, active: w.id === S.state.activeWalletId }; }); }
      function agentByName(n) { n = String(n || '').toLowerCase(); return (S.agents || []).filter(function (a) { return a.name.toLowerCase() === n; })[0] || null; }
      function contactByName(n, chain) { n = String(n || '').toLowerCase(); var l = (S.contacts || []).filter(function (c) { return c.name.toLowerCase() === n; }); return { here: l.filter(function (c) { return c.chain === chain; })[0] || null, any: l }; }
      // v6: chat menu (gear): "offline only", rating export, history clear with confirmation
      var setB = ibtn('gear', 'Chat settings', function () { chatSettings(); }, 'is-line'); setB.setAttribute('data-tw', 'chat-settings');
      function chatSettings() {
        openSheet('Chat settings', function (ctx) {
          ctx.panel.setAttribute('data-tw', 'chat-settings-sheet');
          var sw = h('button', { type: 'button', class: 'tw-switch', role: 'switch', 'aria-checked': st.offlineOnly ? 'true' : 'false', 'data-tw': 'chat-offline-only', 'aria-label': 'Offline only', 'aria-describedby': uid('oh') }, [h('i', { 'aria-hidden': 'true' })]);
          var hintId = sw.getAttribute('aria-describedby');
          sw.addEventListener('click', function () {
            var on = sw.getAttribute('aria-checked') !== 'true';
            run(sw, function () { return typeof chatApi.setOfflineOnly === 'function' ? chatApi.setOfflineOnly(on) : { ok: false, message: 'Not available here.' }; }, function (r) {
              if (r && r.ok) { st.offlineOnly = !!r.offlineOnly; sw.setAttribute('aria-checked', st.offlineOnly ? 'true' : 'false'); setMode(); drawNotice(); toast(st.offlineOnly ? 'Offline only: nothing leaves this device' : 'Offline only is off'); } else toast(plainErr(r));
            });
          });
          var out = h('div', { 'data-tw': 'chat-export-out' });
          var exB = btn('Export ratings', function () {
            run(exB, function () { return chatApi.exportRatings(); }, function (r) {
              if (!r || !r.ok) { out.replaceChildren(h('div', { class: 'tw-err', text: plainErr(r) })); return; }
              var ta = h('textarea', { class: 'tw-in tw-mono tw-export', readonly: true, rows: '5', 'aria-label': 'Ratings as JSON', 'data-tw': 'chat-export-json' }); ta.value = r.json;
              out.replaceChildren(h('p', { class: 'tw-k', style: 'margin:8px 0 4px', text: r.count + (r.count === 1 ? ' rating' : ' ratings') + ' · copied as JSON. No message text, addresses or amounts.' }), ta);
              copy(r.json, 'Ratings', r.count + (r.count === 1 ? ' rating copied' : ' ratings copied'));
            });
          }, 'is-small'); exB.setAttribute('data-tw', 'chat-export');
          var clB = btn('Clear history…', function () {
            var n = (st.msgs || []).length;
            confirmSheet({ title: 'Clear chat history?', ok: 'Clear', tw: 'chat-clear-sheet', text: 'Deletes ' + (n ? 'all ' + n + (n === 1 ? ' message' : ' messages') : 'the chat history') + ' on this device. Your ratings stay. This cannot be undone.',
              onOk: function () { return chatApi.clear(); }, done: function () { st.msgs = []; S.chatFresh = {}; draw(); toast('Chat history cleared'); later(function () { if (ed.isConnected) ed.focus(); }, 0); } });
          }, 'is-small is-danger'); clB.setAttribute('data-tw', 'chat-clear');
          return [st.modelFirst ? null : h('div', { class: 'tw-set-row' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: 'Offline only' }), h('small', { id: hintId, text: 'Nothing leaves this device. Local answers still work.' })]), sw]),
            h('div', { class: 'tw-set-row' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: 'Your ratings' }), h('small', { text: 'Kept on this device. Export copies a JSON.' })]), exB]), out,
            h('div', { class: 'tw-set-row' }, [h('span', { class: 'tw-li-main' }, [h('b', { text: 'History' }), h('small', { text: 'Encrypted here · last 200 messages, 30 days.' })]), clB]), h('p', { class: 'tw-nfa', 'data-tw': 'chat-about', text: 'The chat suggests only: it never signs, never changes settings, never asks for your recovery phrase.' })];
        });
      }
      // v6: an action card is alive only during this panel opening and no longer than 15 min; from history it is "stale", buttons disabled
      if (!S.chatFresh) S.chatFresh = {};
      var CARD_TTL = 15 * 60000;
      function isStale(m) { return !!m.proposal && (!!m.stale || !S.chatFresh[m.id] || !(Date.now() - m.ts < CARD_TTL)); }
      function pTitle(p) {
        return p.type === 'rail' ? (RAIL_LBL[p.rule] || 'Rails') + ' · ' + p.agent : p.type === 'stop_all' ? 'Stop all agents' : p.type === 'agent' ? (p.action === 'pause' ? 'Pause agent ' : 'Resume agent ') + p.agent
          : p.type === 'send' ? 'Send ' + p.amount + ' ' + p.asset + ' to ' + p.to : 'Swap ' + p.amount + ' ' + p.from + ' → ' + p.to;
      }
      function staleCard(m) {
        var p = m.proposal, lbl = { rail: 'Apply', stop_all: 'Stop all agents…', agent: p.action === 'pause' ? 'Pause' : 'Resume', send: 'Open send' }[p.type] || 'Open swap';
        var actB = btn(lbl, null, 'is-main is-small'); actB.disabled = true; actB.setAttribute('aria-disabled', 'true'); actB.setAttribute('data-tw', 'card-stale-act');
        var disB = btn('Hide', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(false); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        return h('div', { class: 'tw-pcard is-stale', 'data-tw': 'stale-card', 'data-type': p.type }, [
          h('div', { class: 'tw-pcard-top' }, [h('i', { class: 'tw-pcard-ic', 'aria-hidden': 'true' }, icon(p.type === 'swap' ? 'swap' : p.type === 'send' ? 'send' : 'agent')), h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: pTitle(p) }), h('small', { text: 'expired · from an earlier session' })])]),
          h('p', { class: 'tw-pcard-note', 'data-tw': 'card-stale', text: 'This card is out of date and cannot be used. Ask again for a fresh one: the wallet checks it against your current balance and rails.' }),
          h('div', { class: 'tw-row-btns' }, [disB, actB])]);
      }
      // v6: answer rating: a hidden "⋯" button on the assistant answer, a tiny menu. Local only, nothing is sent
      st.menu = null;
      function closeMenu(refocus) { var M = st.menu; if (!M) return; st.menu = null; M.el.remove(); M.btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', M.out, true); if (refocus && M.btn.isConnected) M.btn.focus(); }
      function openMenu(b, m) {
        if (st.menu && st.menu.btn === b) { closeMenu(true); return; }
        closeMenu(false);
        var key = b.getAttribute('data-key');
        function item(v, label, tw) {
          var radio = v !== 'copy', it = h('button', { type: 'button', class: 'tw-mmenu-it', role: radio ? 'menuitemradio' : 'menuitem', 'aria-checked': radio ? (m.rating === v ? 'true' : 'false') : null, 'data-tw': tw, 'data-key': key, tabindex: '-1' }, [h('span', { class: 'tw-mmenu-mark', 'aria-hidden': 'true', text: radio && m.rating === v ? '✓' : '' }), h('span', { text: label })]);
          it.addEventListener('click', function () {
            closeMenu(true);
            if (v === 'copy') { copy(String(m.text || ''), 'Text', 'Answer copied'); return; }
            var nv = m.rating === v ? null : v;
            Promise.resolve(typeof chatApi.rate === 'function' ? chatApi.rate(m.id, nv) : null).then(function (r) {
              if (!r || !r.ok) { toast(plainErr(r)); return; }
              m.rating = nv || undefined; if (nv) b.setAttribute('data-rated', nv); else b.removeAttribute('data-rated');
              toast(nv ? 'Thanks. Saved on this device only' : 'Rating removed'); say(nv === 'up' ? 'Marked useful' : nv === 'down' ? 'Marked not quite right' : 'Rating removed');
            }, function () { toast('Something went wrong. Try again.'); });
          });
          return it;
        }
        var items = [item('up', 'Useful', 'rate-up'), item('down', 'Not quite', 'rate-down'), item('copy', 'Copy text', 'msg-copy')];
        var el = h('div', { class: 'tw-mmenu', role: 'menu', 'aria-label': 'Answer actions', 'data-tw': 'msg-menu' }, items);
        el.addEventListener('keydown', function (e) {
          var i = items.indexOf(document.activeElement);
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
          else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); items[e.key === 'Home' ? 0 : items.length - 1].focus(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
          else if (e.key === 'Tab') closeMenu(false);
        });
        var out = function (e) { if (!el.contains(e.target) && e.target !== b && !b.contains(e.target)) closeMenu(false); };
        document.addEventListener('pointerdown', out, true);
        b.parentNode.appendChild(el); b.setAttribute('aria-expanded', 'true'); st.menu = { el: el, btn: b, out: out };
        try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* */ }
        items[0].focus();
      }
      function moreBtn(m) {
        var b = h('button', { type: 'button', class: 'tw-msg-more', 'aria-label': 'Answer actions: rate or copy', title: 'Rate or copy', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-tw': 'msg-more', 'data-key': 'more-' + m.id, 'data-rated': m.rating || null }, icon('more'));
        b.addEventListener('click', function (e) { e.stopPropagation(); openMenu(b, m); });
        b.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); if (!st.menu) openMenu(b, m); } });
        return b;
      }
      // v6: digest on chat open: local data only; nothing there, no card. Dismissal is remembered until new events
      var dg = { items: [], ru: false, collapsed: false, shown: false, asked: false, at: 0, mount: Date.now() };   // data arriving in the first 20 s refines the digest; after that it is not recomputed
      var digestBox = h('div', { class: 'tw-digest-slot', 'data-tw': 'digest-slot' });
      function digestData() {
        var gas = S.bal && S.bal.assets ? chains.map(function (c) { var a = S.bal.assets.filter(function (x) { return x.chain === c.id && x.symbol === nativeOf(c.id); })[0]; return a ? { chain: c.id, symbol: a.symbol, amount: Number(a.balance) || 0 } : null; }).filter(Boolean) : [];
        return { agents: (S.agents || []).map(function (a) { return { name: a.name, paused: !!a.paused, killed: !!a.killed, pausedBy: a.pausedBy || null, spentToday: a.spentToday, dailyLine: a.dailyLine, spentWeek: a.spentWeek, weekLine: a.weekLine, spentMonth: a.spentMonth, monthLine: a.monthLine, chains: a.chains || [] }; }),
          approvals: S.approvals.filter(function (x) { return x.status === 'pending'; }).map(function (x) { return { id: x.id, agent: x.agent, expiresAt: x.expiresAt }; }),
          refusals: (S.acts || []).filter(function (x) { return x.status === 'refused' && x.code && x.agentId; }).slice(0, 60).map(function (x) { var r = refusalOf(x) || {}; return { actId: x.id, agent: r.agent || null, code: x.code, ts: x.ts, amount: r.amount, asset: r.asset, token: r.token }; }),
          gas: gas };
      }
      function askDigest() {
        if (typeof chatApi.digest !== 'function' || dead) return;
        dg.asked = true; dg.at = Date.now();
        Promise.resolve(chatApi.digest(digestData())).then(function (r) { if (dead || !r || !r.ok) return; dg.items = r.items || []; dg.ru = !!r.ru; dg.collapsed = !!r.collapsed; dg.shown = !!r.show; drawDigest(); }, function () { /* no digest; the chat works */ });
      }
      function dgT(en, ru) { return dg.ru ? ru : en; }
      var dgSig = null;
      function drawDigest() {
        var live = dg.items.filter(function (i) { return i.kind !== 'approval' || S.approvals.some(function (x) { return x.id === i.id && x.status === 'pending'; }); });
        var sg = JSON.stringify([dg.shown, dg.collapsed, dg.ru, live.map(function (i) { return [i.key, i.kind, i.text, i.code, i.expiresAt]; })]);
        if (sg === dgSig && (digestBox.firstChild || !live.length || !dg.shown)) return; dgSig = sg;
        if (!dg.shown || !live.length) { digestBox.replaceChildren(); return; }
        var listId = uid('dg');
        var tog = h('button', { type: 'button', class: 'tw-digest-tog', 'aria-expanded': dg.collapsed ? 'false' : 'true', 'aria-controls': listId, 'data-tw': 'digest-toggle' }, [h('span', { class: 'tw-digest-dot', 'aria-hidden': 'true' }), h('b', { text: dgT('Since you looked', 'Пока вас не было') }), h('span', { class: 'tw-digest-n', text: String(live.length) }), h('span', { class: 'tw-digest-chev', 'aria-hidden': 'true', text: dg.collapsed ? '▸' : '▾' })]);
        tog.addEventListener('click', function () { dg.collapsed = !dg.collapsed; Promise.resolve(chatApi.digestState({ collapsed: dg.collapsed })).then(null, function () { /* */ }); drawDigest(); var t = digestBox.querySelector('[data-tw=digest-toggle]'); if (t) t.focus(); });
        var cls = ibtn('close', dgT('Close the summary', 'Закрыть сводку'), function () {
          var keys = dg.items.map(function (i) { return i.key; }); dg.shown = false; drawDigest(); say(dgT('Summary closed', 'Сводка закрыта'));
          Promise.resolve(chatApi.digestState({ dismissed: keys })).then(null, function () { /* */ }); ed.focus();
        }, 'is-tiny'); cls.setAttribute('data-tw', 'digest-close');
        var rows = live.map(function (i) {
          var ag = i.agent ? agentByName(i.agent) : null, act = null, extra = null;
          if (i.kind === 'refusal') act = function () { askWhy(i.refusal); };
          else if (i.kind === 'approval') { act = function () { go('inbox'); }; extra = h('span', { class: 'tw-mono tw-digest-t', 'data-tw': 'dg-timer', 'data-until': String(i.expiresAt), text: leftTxt(i.expiresAt - Date.now()) }); }
          else if ((i.kind === 'line' || i.kind === 'paused') && ag) act = function () { go('agent', { id: ag.id }); };
          else if (i.kind === 'paused' && i.agents && i.agents.length === 1 && agentByName(i.agents[0])) act = function () { go('agent', { id: agentByName(i.agents[0]).id }); };
          else if (i.kind === 'stopall' || i.kind === 'paused') act = function () { go('agents'); };
          var label = [h('span', { class: 'tw-digest-k', 'data-kind': i.kind, 'aria-hidden': 'true' }), h('span', { class: 'tw-digest-txt', text: plainCodes(i.text) }), extra];
          var el = act ? h('button', { type: 'button', class: 'tw-digest-it', 'data-tw': 'dg-item', 'data-kind': i.kind, 'data-code': i.code || null, onclick: act, 'aria-label': i.kind === 'refusal' ? i.text + '. ' + dgT('Ask the chat why', 'Спросить в чате почему') : null }, label)
            : h('div', { class: 'tw-digest-it', 'data-tw': 'dg-item', 'data-kind': i.kind }, label);
          return h('li', {}, el);
        });
        digestBox.replaceChildren(h('section', { class: 'tw-digest' + (dg.collapsed ? ' is-collapsed' : ''), 'data-tw': 'chat-digest', 'aria-label': dgT('Summary', 'Сводка') }, [
          h('div', { class: 'tw-digest-head' }, [tog, cls]), h('ul', { class: 'tw-digest-list', id: listId, hidden: dg.collapsed, 'data-tw': 'digest-list' }, rows)]));
      }
      every(function () {
        Array.prototype.forEach.call(digestBox.querySelectorAll('[data-tw=dg-timer][data-until]'), function (e) { var left = +e.getAttribute('data-until') - Date.now(); e.textContent = left > 0 ? leftTxt(left) + dgT(' left', '') : dgT('ended', 'истекло'); });
      }, 1000);
      function digestReady() { return !!S.agents && !!S.acts; }
      function holdings() { return S.bal && S.bal.assets ? S.bal.assets.filter(function (a) { return a.chain === st.chain && a.balance > 0; }).map(function (a) { var pi = priceInfo(a.chain, a.symbol); return { symbol: a.symbol, amount: a.balance, priceUsd: pi ? pi.usd : null }; }) : []; }   // v8: priceUsd lets the chat turn "$5" into a coin amount (prices only, no addresses)
      function setMode() {
        mode.textContent = st.offlineOnly ? 'offline only · nothing leaves this device' : st.online ? 'AI model via the Tide server · proposes only' : st.modelFirst ? 'no assistant server in this build' : 'offline mode · proposes only';
        mode.classList.toggle('is-off', !st.online || !!st.offlineOnly); mode.classList.toggle('is-only', !!st.offlineOnly); mode.setAttribute('data-state', st.offlineOnly ? 'offline-only' : st.online ? 'online' : 'offline');
      }
      // ---- text with @SYMBOL shown as coin chips ----
      function chipEl(sym, chain) { var c = h('span', { class: 'tw-mchip', contenteditable: 'false', 'data-sym': sym, 'data-chain': chain }, [tcoin(sym, chain, 'xs'), h('span', { text: '@' + sym })]); return c; }
      function contactChip(c) { var el = h('span', { class: 'tw-mchip is-contact', contenteditable: 'false', 'data-contact': c.name, 'data-chain': c.chain }, [avatar(c.address || c.name, 16), h('span', { text: '@' + c.name })]); return el; }
      function richText(text, chain) {
        var out = [], re = /@([\w.$+\-]{1,12})/g, last = 0, m;
        while ((m = re.exec(text))) { if (!tokOf(chain, m[1])) continue; if (m.index > last) out.push(text.slice(last, m.index)); var c = chipEl(m[1], chain); c.removeAttribute('contenteditable'); out.push(c); last = m.index + m[0].length; }
        if (last < text.length) out.push(text.slice(last));
        return out;
      }
      function cardProblem(p) {
        if (p.error) return p.error;
        if (!chains.some(function (c) { return c.id === p.chain; })) return 'This network is not in the wallet.';
        if (S.tokens[p.chain] && !tokOf(p.chain, p.from)) return p.from + ' is not in the Tide Wallet token list for ' + chainName(p.chain) + '.';
        if (S.tokens[p.chain] && !tokOf(p.chain, p.to)) return p.to + ' is not in the Tide Wallet token list for ' + chainName(p.chain) + '.';
        if (S.bal) { var b = balOf(p.chain, p.from); if (!(b > 0)) return 'You have no ' + p.from + ' on ' + chainName(p.chain) + '.'; if (num(p.amount) > b * 1.0001) return 'You have about ' + amt(b) + ' ' + p.from + ' on ' + chainName(p.chain) + ', less than ' + p.amount + '.'; }
        return null;
      }
      // agent card: the Pause/Resume button acts ONLY on the owner's click (the same pauseAgent/resumeAgent as in the agent card)
      function agentCard(m) {
        var p = m.proposal, a = agentByName(p.agent), pause = p.action === 'pause', note = null, bad = null;
        if (!S.agents) note = 'Loading agents…';
        else if (!a) bad = 'There is no agent named ' + p.agent + ' in this wallet.';
        else if (a.killed) bad = a.name + ' was shut down. It cannot be paused or turned on again.';
        else if (pause ? a.paused : !a.paused) note = a.name + (a.paused ? ' is paused.' : ' is on.') + (m.doneHere ? ' Done.' : '');
        var actB = btn(pause ? 'Pause' : 'Resume', function () {
          run(actB, function () { return pause ? api.pauseAgent(a.id) : api.resumeAgent(a.id); }, function (r) {
            if (r && r.ok) { m.doneHere = true; a.paused = pause; toast(a.name + (pause ? ' paused' : ' resumed')); say(a.name + (pause ? ' paused' : ' resumed')); loadAgents(); draw(); }
            else toast(plainErr(r));
          });
        }, 'is-main is-small' + (pause ? ' is-bad' : ''));
        actB.setAttribute('data-tw', 'card-agent-act');
        var disB = btn('Dismiss', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        var done = !!note && !bad && !!a;
        return h('div', { class: 'tw-pcard' + (bad ? ' is-bad' : '') + (done ? ' is-done' : ''), 'data-tw': 'agent-card', 'data-agent': p.agent, 'data-action': p.action }, [
          h('div', { class: 'tw-pcard-top' }, [h('i', { class: 'tw-pcard-ic', 'aria-hidden': 'true' }, icon('agent')), h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: (pause ? 'Pause agent ' : 'Resume agent ') + p.agent }), h('small', { text: a ? 'spent today ' + usd(a.spentToday) + ' of ' + usd(a.dailyLine) : 'agent' })])]),
          bad ? h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'card-error', text: bad }) : h('p', { class: 'tw-pcard-note', 'data-tw': done ? 'card-done' : null, text: note || (pause ? 'Nothing changes until you press Pause. Then the agent stops paying, and its waiting requests are not paid.' : 'Nothing changes until you press Resume. The agent can pay again within its rails.') }),
          h('div', { class: 'tw-row-btns' }, [disB, bad || done ? null : actB])]);
      }
      // send card: the address comes from the wallet's contacts by name (the model never sees addresses); "Open send" only fills the screen
      function sendCard(m) {
        var p = m.proposal, cs = contactByName(p.to, p.chain), c = cs.here, bad = p.error || null;
        if (!bad && S.contacts && !cs.any.length) bad = 'There is no contact named ' + p.to + '. Add it in Menu → Contacts first.';
        else if (!bad && S.contacts && !c) bad = cs.any[0].name + ' is saved for ' + cs.any.map(function (x) { return chainName(x.chain); }).join(' and ') + ', not for ' + chainName(p.chain) + '.';
        if (!bad && S.tokens[p.chain] && !tokOf(p.chain, p.asset)) bad = p.asset + ' is not in the Tide Wallet token list for ' + chainName(p.chain) + '.';
        if (!bad && S.bal) { var b = balOf(p.chain, p.asset); if (!(b > 0)) bad = 'You have no ' + p.asset + ' on ' + chainName(p.chain) + '.'; else if (num(p.amount) > b * 1.0001) bad = 'You have about ' + amt(b) + ' ' + p.asset + ' on ' + chainName(p.chain) + ', less than ' + p.amount + '.'; }
        var openB = btn('Open send', function () { if (c) go('send', { chain: p.chain, asset: p.asset, amount: p.amount, to: c.address, contact: c.name, fromChat: true }); }, 'is-main is-small');
        openB.setAttribute('data-tw', 'card-open-send'); if (bad || !c) { openB.disabled = true; openB.setAttribute('aria-disabled', 'true'); }
        var disB = btn('Dismiss', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        return h('div', { class: 'tw-pcard' + (bad ? ' is-bad' : ''), 'data-tw': 'send-card', 'data-chain': p.chain, 'data-asset': p.asset, 'data-amount': p.amount, 'data-to': p.to }, [
          h('div', { class: 'tw-pcard-top' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, [tcoin(p.asset, p.chain, 's'), avatar(c ? c.address : p.to, 26)]),
            h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: 'Send ' + p.amount + ' ' + p.asset + ' to ' + p.to }), h('small', {}, [chainCoin(p.chain, 'xs'), ' on ' + chainName(p.chain) + (c ? ' · ' + short(c.address) : '')])])]),
          bad ? h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'card-error', text: bad }) : h('p', { class: 'tw-pcard-note', text: (isMain(p.chain) ? 'Mainnet · real funds. ' : '') + 'Opens Send with the address from your contacts. Nothing is sent until you confirm there.' }),
          h('div', { class: 'tw-row-btns' }, [disB, openB])]);
      }
      // v5: "before → after" card: ONLY the owner's Apply button applies it, with the same api.updateAgent / pauseAgent / resumeAgent as the agent screen
      function railCur(a, rule) { return rule === 'template' ? (a.template || 'custom') : rule === 'paused' ? !!a.paused : a[rule] === undefined ? null : a[rule]; }
      function railTxt(rule, v) {
        if (rule === 'paused') return v ? 'paused' : 'on';
        if (rule === 'template') { var t = (S.templates || []).filter(function (x) { return x.id === v; })[0]; return t ? t.label + ' (line ' + usd(t.dailyLine) + ', asks above ' + usd(t.approveAbove) + ', per payment ' + usd(t.perTxLimit) + (t.canSwap ? ', swaps on' : '') + ')' : String(v || 'custom'); }
        if (rule === 'hours') return v ? v.from + '–' + v.to : 'any time';
        if (rule === 'swapTokens') return v && v.length ? v.join(', ') : 'USDC and the native coin';
        return v == null ? 'off' : usd(v);
      }
      var RAIL_LBL = { perTxLimit: 'Per-payment limit', dailyLine: 'Daily line', weekLine: 'Week line', monthLine: 'Month line', approveAbove: 'Asks you above', hours: 'Working hours', swapTokens: 'Swap coins', paused: 'Pause', template: 'Rails template' };
      function winLen(x) { if (!x) return 1440; var f = minOf(x.from), t = minOf(x.to); return f < t ? t - f : 1440 - f + t; }
      function railLoosens(rule, from, to, a) {
        if (rule === 'perTxLimit' || rule === 'weekLine' || rule === 'monthLine') return to === null ? from !== null : from != null && to > from;
        if (rule === 'dailyLine' || rule === 'approveAbove') return from != null && to > from;
        if (rule === 'hours') return to === null ? from != null : from != null && winLen(to) > winLen(from);
        if (rule === 'swapTokens') return (to || []).some(function (x) { return (from || []).indexOf(x) < 0 && x !== 'USDC'; });
        if (rule === 'paused') return from === true && to === false;
        if (rule === 'template') { if (to === 'open') return true; var t = (S.templates || []).filter(function (x) { return x.id === to; })[0]; return !!t && (t.dailyLine > a.dailyLine || t.approveAbove > a.approveAbove || a.perTxLimit == null || t.perTxLimit > a.perTxLimit || (t.canSwap && !a.canSwap)); }
        return false;
      }
      function applyRail(a, rule, value) {
        if (rule === 'paused') return value ? api.pauseAgent(a.id) : api.resumeAgent(a.id);
        var p = {}; p[rule] = value; return api.updateAgent(a.id, p);
      }
      function railCard(m) {
        var p = m.proposal, a = agentByName(p.agent), bad = null, note = null;
        if (!S.agents) note = 'Loading agents…';
        else if (!a) bad = 'There is no agent named ' + p.agent + ' in this wallet.';
        else if (a.killed) bad = a.name + ' was shut down. Its rails cannot be changed.';
        var cur = a ? railCur(a, p.rule) : p.from, same = a && JSON.stringify(cur) === JSON.stringify(p.value);
        if (!bad && same) note = m.doneHere ? 'Applied. ' + RAIL_LBL[p.rule] + ' is now ' + railTxt(p.rule, p.value) + '.' : RAIL_LBL[p.rule] + ' is already ' + railTxt(p.rule, p.value) + '.';
        var loose = a ? railLoosens(p.rule, cur, p.value, a) : !!p.weakens, done = !!note && !bad && !!a;
        var applyB = btn('Apply', function () {
          run(applyB, function () { return applyRail(a, p.rule, p.value); }, function (r) {
            if (r && r.ok) { m.doneHere = true; toast(a.name + ': ' + RAIL_LBL[p.rule].toLowerCase() + ' changed'); say(a.name + ': ' + RAIL_LBL[p.rule].toLowerCase() + ' is now ' + railTxt(p.rule, p.value)); m.fxApplied = true; loadAgents(); schedule('acts'); draw(false); m.fxApplied = false; }
            else toast(plainErr(r));
          });
        }, 'is-main is-small' + (loose ? ' is-danger' : ''));
        applyB.setAttribute('data-tw', 'card-rail-apply');
        var disB = btn('Cancel', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(false); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        return h('div', { class: 'tw-pcard tw-railcard' + (bad ? ' is-bad' : '') + (done ? ' is-done' : '') + (loose ? ' is-loose' : ''), 'data-tw': 'rail-card', 'data-agent': p.agent, 'data-rule': p.rule }, [
          h('div', { class: 'tw-pcard-top' }, [h('i', { class: 'tw-pcard-ic', 'aria-hidden': 'true' }, icon('agent')), h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: RAIL_LBL[p.rule] + ' · ' + p.agent }), h('small', { text: 'rails change only when you press Apply' })])]),
          h('div', { class: 'tw-railchg' + (m.fxApplied ? ' is-morph' : ''), 'data-tw': 'rail-diff' }, [h('span', { class: 'tw-railchg-k', text: 'was' }), h('span', { class: 'tw-mono tw-railchg-from', 'data-tw': 'rail-from', text: a || p.from !== undefined ? railTxt(p.rule, cur) : '—' }),
            h('span', { class: 'tw-railchg-k', text: 'now' }), h('span', { class: 'tw-mono tw-railchg-to', 'data-tw': 'rail-to', text: railTxt(p.rule, p.value) })]),
          bad ? h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'card-error', text: bad }) : loose && !done ? h('div', { class: 'tw-warn tw-loosen', role: 'note', 'data-tw': 'rail-weakens', text: 'This loosens the rails of ' + p.agent + ': it can do more without asking you. Apply only if you mean it.' }) : null,
          !bad ? h('p', { class: 'tw-pcard-note', 'data-tw': done ? 'card-done' : null, text: note || 'Same path as the agent settings: the wallet checks the value and writes the change to history.' }) : null,
          h('div', { class: 'tw-row-btns' }, [disB, bad || done ? null : applyB])]);
      }
      // v5: red Stop all card: the button opens the same confirmation sheet and the same stopAllAgents function as the Stop all button
      function stopCard(m) {
        var live = (S.agents || []).filter(function (a) { return !a.killed && !a.paused; }).length, pend = pendingN(), done = !!S.agents && !live && !pend, bad = !canPanic ? 'Stop all is not available here.' : null;
        var stopB = btn('Stop all agents…', function () { stopAllSheet(); }, 'is-main is-small is-danger'); stopB.setAttribute('data-tw', 'card-stop-all');
        var disB = btn('Dismiss', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(false); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        return h('div', { class: 'tw-pcard tw-stopcard' + (done ? ' is-done' : ''), 'data-tw': 'stopall-card' }, [
          h('div', { class: 'tw-pcard-top' }, [h('i', { class: 'tw-pcard-ic', 'aria-hidden': 'true' }, icon('agent')), h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: 'Stop all agents' }), h('small', { text: S.agents ? live + (live === 1 ? ' agent on' : ' agents on') + ' · ' + pend + ' waiting' : 'agents' })])]),
          bad ? h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'card-error', text: bad }) : h('p', { class: 'tw-pcard-note', 'data-tw': done ? 'card-done' : null, text: done ? 'All agents are paused and nothing waits.' : 'Pauses every agent and cancels waiting requests after you confirm. Turn agents on again one by one.' }),
          h('div', { class: 'tw-row-btns' }, [disB, bad || done ? null : stopB])]);
      }
      function card(m) {
        if (isStale(m)) return staleCard(m);
        if (m.proposal && m.proposal.type === 'rail') return railCard(m);
        if (m.proposal && m.proposal.type === 'stop_all') return stopCard(m);
        if (m.proposal && m.proposal.type === 'agent') return agentCard(m);
        if (m.proposal && m.proposal.type === 'send') return sendCard(m);
        var p = m.proposal, bad = cardProblem(p);
        var openB = btn('Open swap', function () { go('swap', { chain: p.chain, from: p.from, to: p.to, amount: p.amount, fromChat: true }); }, 'is-main is-small');
        openB.setAttribute('data-tw', 'card-open'); if (bad) { openB.disabled = true; openB.setAttribute('aria-disabled', 'true'); }
        var disB = btn('Dismiss', function () { m.dismissed = true; Promise.resolve(chatApi.dismiss(m.id)).then(null, function () { /* */ }); draw(); }, 'is-small'); disB.setAttribute('data-tw', 'card-dismiss');
        return h('div', { class: 'tw-pcard' + (bad ? ' is-bad' : ''), 'data-tw': 'swap-card', 'data-chain': p.chain, 'data-from': p.from, 'data-to': p.to, 'data-amount': p.amount }, [
          h('div', { class: 'tw-pcard-top' }, [h('span', { class: 'tw-pcard-coins', 'aria-hidden': 'true' }, [tcoin(p.from, p.chain, 's'), tcoin(p.to, p.chain, 's')]),
            h('span', { class: 'tw-li-main' }, [h('b', { 'data-tw': 'card-title', text: 'Swap ' + p.amount + ' ' + p.from + ' → ' + p.to }), h('small', {}, [chainCoin(p.chain, 'xs'), ' on ' + chainName(p.chain)])])]),
          bad ? h('div', { class: 'tw-err', role: 'alert', 'data-tw': 'card-error', text: bad }) : h('p', { class: 'tw-pcard-note', text: (isMain(p.chain) ? 'Mainnet · real funds. ' : '') + 'Opens the swap screen with these fields. Nothing is sent until you confirm there.' }),
          h('div', { class: 'tw-row-btns' }, [disB, openB])]);
      }
      function bubble(m) {
        var me = m.role === 'user';
        var txt = me ? richText(m.text, st.chain) : [String(m.text).replace(/\*\*|__|`/g, '')];
        var bub = h('div', { class: 'tw-bubble ' + (me ? 'is-me' : 'is-bot') + (m.hidden ? ' is-hidden' : ''), 'data-tw': me ? 'msg-user' : 'msg-bot' }, txt);
        var kids = [!me && /^m-/.test(String(m.id || '')) ? h('div', { class: 'tw-bubble-row' }, [bub, moreBtn(m)]) : bub];
        if (!me && m.offlineOnly) kids.push(h('span', { class: 'tw-chat-tag', 'data-tw': 'offline-only-tag', text: m.needsModel ? 'offline only · needs the model' : 'offline only · on this device' }));
        else if (!me && m.offline) kids.push(h('span', { class: 'tw-chat-tag', 'data-tw': 'offline-tag', text: 'offline mode' }));
        else if (!me && m.local) kids.push(h('span', { class: 'tw-chat-tag', 'data-tw': 'local-tag', text: 'on this device · instant' }));
        else if (!me && m.failed) {                                       // v9: the model did not answer: no stand-in, a retry
          var rt = h('button', { type: 'button', class: 'tw-btn is-small', 'data-tw': 'chat-retry', text: 'Try again', onclick: function () { if (!st.sending && m.retryText) send({ reply: m.retryText }); } });
          kids.push(h('div', { class: 'tw-chat-failrow' }, [h('span', { class: 'tw-chat-tag is-fail', 'data-tw': 'failed-tag', text: 'not answered' }), m.retryText && st.online ? rt : null]));
        }
        if (!me && m.proposal && !m.dismissed) kids.push(card(m));
        var vs = !me && Array.isArray(m.views) ? m.views.filter(viewOk).slice(0, 4).map(renderView).filter(Boolean) : [];
        if (vs.length) kids.push(h('div', { class: 'tw-vw-list', 'data-tw': 'views' }, vs));
        return h('div', { class: 'tw-msg ' + (me ? 'is-me' : 'is-bot') + (vs.length ? ' has-view' : '') }, kids);
      }
      function intro() {
        var ask = function (t) { return h('button', { type: 'button', class: 'tw-chip', 'data-tw': 'chat-try', onclick: function () { ed.textContent = t; send(); } }, h('span', { text: t })); };
        // v7: Help (the guide) comes first, and the test agent while there are no agents: both answered on the device, nothing is sent
        var loc = function (t, tw) { return h('button', { type: 'button', class: 'tw-chip is-local', 'data-tw': tw, onclick: function () { send({ text: t, localOnly: true }); } }, [icon(tw === 'chat-try-help' ? 'help' : 'agent'), h('span', { text: t })]); };
        var ct = (S.contacts || [])[0], ag = (S.agents || []).filter(function (a) { return !a.killed; })[0];
        return h('div', { class: 'tw-msg is-bot', 'data-tw': 'chat-intro' }, [h('div', { class: 'tw-bubble is-bot' }, ag ? 'Ask about your wallet or agents. Type @ for a coin or a contact.' : 'New here? Start with Help: a short guide with buttons to the right screens. Or watch a test agent go through the rails. Both stay on this device.'),
          h('div', { class: 'tw-chips' }, [loc('Help', 'chat-try-help'), !ag && typeof api.simulateAgent === 'function' ? loc('Watch a test agent', 'chat-try-demo') : null, ask('What are the five rails?'), ask('swap 0.01 @' + nativeOf(st.chain) + ' to @USDC'), ct ? ask('send 1 USDC @' + ct.name) : null, ag ? ask((ag.paused ? 'resume ' : 'pause ') + ag.name) : null].filter(Boolean))]);
      }
      // Keyed feed: each message is built once; live ones (with views and cards) are rebuilt only if their content
      // really changed (signature comparison without timers and time), and only that one node is replaced. A card with a send
      // in progress is left alone until the steps finish. Scroll to bottom only when a new message was added and the person was at the bottom.
      var mc = typeof WeakMap === 'function' ? new WeakMap() : null, introC = null, chatT = 0;
      function sigOf(el) {
        var c = el.cloneNode(true);
        Array.prototype.forEach.call(c.querySelectorAll('[data-tw=v-timer], [data-tw=v-access], .tw-vw-foot, [data-tw=tx], .tw-tx-float'), function (x) { x.remove(); });
        return c.innerHTML.replace(/ (?:id|aria-labelledby|aria-controls|aria-describedby|style)="[^"]*"/g, '').replace(/ class="([^"]*)"/g, function (_, k) { return ' class="' + k.replace(/\b(?:fx-[\w-]+|is-tx|is-pending)\b/g, '').trim() + '"'; });
      }
      function isLive(m) { return m.role !== 'user' && ((Array.isArray(m.views) && m.views.length) || !!m.proposal); }
      function busyTx(el) { var bt = el.querySelectorAll('[data-tw=tx][data-id]'); for (var i = 0; i < bt.length; i++) if (txActive(bt[i].getAttribute('data-id'))) return true; return false; }
      function patchFoot(oldEl, fresh) { var a = oldEl.querySelectorAll('.tw-vw-foot'), b = fresh.querySelectorAll('.tw-vw-foot'); for (var i = 0; i < a.length && i < b.length; i++) { if (a[i].textContent !== b[i].textContent) a[i].textContent = b[i].textContent; if (a[i].className !== b[i].className) a[i].className = b[i].className; } }
      function draw(stick) {
        updQuick();
        if (st.msgs == null) { log.replaceChildren(skel(2)); return; }
        var near = body.scrollHeight - body.scrollTop - body.clientHeight < 80, ae = document.activeElement, fk = ae && log.contains(ae) ? ae.getAttribute('data-key') : null;
        // only the latest "what waits" in the feed is live; older answers freeze and do not compete with the new one
        S.apLatest = null;
        for (var j = st.msgs.length - 1; j >= 0 && !S.apLatest; j--) { var vs0 = st.msgs[j].views; if (Array.isArray(vs0)) for (var q = 0; q < vs0.length; q++) if (vs0[q] && vs0[q].type === 'show_approvals') { S.apLatest = vs0[q]; break; } }
        var added = false, held = false, want = [];
        if (!st.msgs.length) {
          var fi = intro(), fs = sigOf(fi);
          if (!introC || introC.sig !== fs) { introC = { el: fi, sig: fs }; }
          want.push(introC.el);
        } else st.msgs.forEach(function (m) {
          var e = mc ? mc.get(m) : null;
          if (!e) { var el = bubble(m); e = { el: el, sig: isLive(m) ? sigOf(el) : '' }; if (mc) mc.set(m, e); if (m.id !== 'tmp' || stick !== false) added = true; }
          else if (stick === false || isLive(m)) {
            if (isLive(m)) {
              if (busyTx(e.el)) held = true;
              else { var fr = bubble(m), s2 = sigOf(fr); if (s2 !== e.sig) { if (st.menu && e.el.contains(st.menu.btn)) closeMenu(false); e.el = fr; e.sig = s2; } else patchFoot(e.el, fr); }
            }
          }
          want.push(e.el);
        });
        if (st.streamEl) want.push(st.streamEl); want.push(typing);
        var swapped = false;
        want.forEach(function (n, i) { if (log.children[i] !== n) { log.insertBefore(n, log.children[i] || null); swapped = true; } });
        while (log.children.length > want.length) { log.removeChild(log.lastChild); swapped = true; }
        if (st.menu && !st.menu.btn.isConnected) closeMenu(false);
        if (fk && !(ae && ae.isConnected)) { var fe = log.querySelector('[data-key="' + String(fk).replace(/["\\]/g, '') + '"]'); if (fe) fe.focus({ preventScroll: true }); }
        if (added && (stick !== false || near)) requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
        if (held) { clearTimeout(chatT); chatT = later(function () { if (!dead && S.view === 'chat') draw(false); }, 600); }
        return swapped;
      }
      var drawQ = false;
      function drawSoon() { if (drawQ) return; drawQ = true; Promise.resolve().then(function () { drawQ = false; if (!dead && v.isConnected) draw(false); }); }
      // live views: approval and access timers tick, data is re-read while the chat is open
      var tAsk = 0;
      every(function () {
        var now = Date.now(), need = false;
        Array.prototype.forEach.call(log.querySelectorAll('[data-tw=v-timer]'), function (t) { if (tickTimer(t) <= 0) need = true; });
        Array.prototype.forEach.call(log.querySelectorAll('[data-tw=v-access][data-until]'), function (e) { e.textContent = leftTxt(+e.getAttribute('data-until') - now) + ' left'; });
        if (need && now - tAsk > 1500) { tAsk = now; loadApprovals(); }
      }, 500);
      var tRef = 0;
      every(function () {
        if (!log.querySelector('.tw-vw')) return; tRef++;
        loadActs(); loadAgents(); loadApprovals(); loadContacts(); if (tRef % 2 === 0 && log.querySelector('[data-view=show_balances]')) loadBal();
      }, 30000);
      S.onChatViews = function () { if (!dead && S.view === 'chat') drawSoon(); };
      // ---- composer: contenteditable with @SYMBOL chips ----
      function serialize() {
        var out = '', ments = [];
        (function walk(n) { n.childNodes.forEach(function (c) {
          if (c.nodeType === 3) out += c.data.replace(/ /g, ' ');
          else if (c.nodeType === 1 && c.getAttribute('data-contact')) out += '@' + c.getAttribute('data-contact');
          else if (c.nodeType === 1 && c.getAttribute('data-sym')) { out += '@' + c.getAttribute('data-sym'); if (!ments.some(function (x) { return x.symbol === c.getAttribute('data-sym'); })) ments.push({ symbol: c.getAttribute('data-sym'), chain: c.getAttribute('data-chain') || st.chain }); }
          else if (c.nodeName === 'BR') out += '\n';
          else if (c.nodeType === 1) { if (c.nodeName === 'DIV' && out && !/\n$/.test(out)) out += '\n'; walk(c); }
        }); })(ed);
        out.replace(/@([\w.$+\-]{1,12})/g, function (x, s) { var t = tokOf(st.chain, s) || (S.tokens[st.chain] || []).filter(function (z) { return z.symbol.toLowerCase() === s.toLowerCase(); })[0]; if (t && !ments.some(function (y) { return y.symbol === t.symbol; })) ments.push({ symbol: t.symbol, chain: st.chain }); return x; });
        return { text: out.trim(), mentions: ments };
      }
      function placeAfter(node) { var r = document.createRange(), s = document.getSelection(); r.setStartAfter(node); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
      function closePop() { st.pop = null; pop.hidden = true; pop.replaceChildren(); ed.setAttribute('aria-expanded', 'false'); ed.removeAttribute('aria-activedescendant'); }
      function setAct(i) { if (!st.items.length) return; st.act = (i + st.items.length) % st.items.length; st.items.forEach(function (o, k) { o.classList.toggle('is-active', k === st.act); o.setAttribute('aria-selected', k === st.act ? 'true' : 'false'); }); ed.setAttribute('aria-activedescendant', st.items[st.act].id); }
      function checkMention() {
        var s = document.getSelection(); if (!s || !s.rangeCount || !s.isCollapsed) { closePop(); return; }
        var r = s.getRangeAt(0), n = r.startContainer; if (n.nodeType !== 3 || !ed.contains(n)) { closePop(); return; }
        var before = n.data.slice(0, r.startOffset), m = before.match(/(^|[\s (])@([\w.$+\-]{0,12})$/);
        if (!m) { closePop(); return; }
        st.pop = { node: n, start: r.startOffset - m[2].length - 1, end: r.startOffset, q: m[2].toLowerCase() };
        var list = holdings().filter(function (x) { return !st.pop.q || x.symbol.toLowerCase().indexOf(st.pop.q) === 0; });
        // contacts: a separate group; one name on several networks, current network first
        var seenC = {}, cts = (S.contacts || []).slice().sort(function (a, b) { return (a.chain === st.chain ? 0 : 1) - (b.chain === st.chain ? 0 : 1) || a.name.localeCompare(b.name); })
          .filter(function (c) { var k = c.name.toLowerCase(); if (seenC[k] || (st.pop.q && k.indexOf(st.pop.q) !== 0)) return false; seenC[k] = 1; return true; }).slice(0, 8);
        st.items = []; st.act = -1;
        var rows = [];
        if (cts.length) rows.push(h('li', { class: 'tw-k tw-opt-grp', role: 'presentation', text: 'Coins' }));
        if (!list.length) rows.push(h('li', { class: 'tw-empty', role: 'presentation', text: holdings().length ? 'No coin on your balance matches.' : 'No coins on ' + chainName(st.chain) + ' yet.' }));
        list.forEach(function (x) {
          var o = h('li', { class: 'tw-opt', role: 'option', id: uid('mo'), 'data-tw': 'mention-opt', 'data-sym': x.symbol, 'aria-selected': 'false', onmousedown: function (e) { e.preventDefault(); }, onclick: function () { pick(x.symbol); } },
            [tcoin(x.symbol, st.chain, true), h('span', { class: 'tw-li-main' }, [h('b', { text: x.symbol }), h('small', { text: chainName(st.chain) })]), h('span', { class: 'tw-li-end' }, h('span', { class: 'tw-mono', text: amt(x.amount) }))]);
          o.pick = function () { pick(x.symbol); }; st.items.push(o); rows.push(o);
        });
        if (cts.length) {
          rows.push(h('li', { class: 'tw-k tw-opt-grp', role: 'presentation', 'data-tw': 'mention-grp-contacts', text: 'Contacts' }));
          cts.forEach(function (c) {
            var o = h('li', { class: 'tw-opt', role: 'option', id: uid('mo'), 'data-tw': 'mention-contact', 'data-contact': c.name, 'aria-selected': 'false', onmousedown: function (e) { e.preventDefault(); }, onclick: function () { pickContact(c); } },
              [avatar(c.address, 26), h('span', { class: 'tw-li-main' }, [h('b', { text: c.name }), h('small', { text: chainName(c.chain) + ' · ' + short(c.address) })])]);
            o.pick = function () { pickContact(c); }; st.items.push(o); rows.push(o);
          });
        }
        pop.replaceChildren.apply(pop, rows);
        pop.hidden = false; ed.setAttribute('aria-expanded', 'true'); setAct(0);
      }
      function pick(sym) {
        var P = st.pop; if (!P || !P.node.isConnected) { closePop(); return; }
        var r = document.createRange(); r.setStart(P.node, Math.max(0, P.start)); r.setEnd(P.node, Math.min(P.node.data.length, P.end)); r.deleteContents();
        var c = chipEl(sym, st.chain), sp = document.createTextNode(' '); r.insertNode(sp); r.insertNode(c);
        closePop(); ed.focus(); placeAfter(sp); say(sym + ' mentioned');
      }
      function pickContact(c) {
        var P = st.pop; if (!P || !P.node.isConnected) { closePop(); return; }
        var r = document.createRange(); r.setStart(P.node, Math.max(0, P.start)); r.setEnd(P.node, Math.min(P.node.data.length, P.end)); r.deleteContents();
        var el = contactChip(c), sp = document.createTextNode(' '); r.insertNode(sp); r.insertNode(el);
        closePop(); ed.focus(); placeAfter(sp); say(c.name + ' mentioned'); updQuick();
      }
      function insertText(t) { var s = document.getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) { ed.appendChild(document.createTextNode(t)); placeAfter(ed.lastChild); return; } var r = s.getRangeAt(0); r.deleteContents(); var n = document.createTextNode(t); r.insertNode(n); placeAfter(n); }
      ed.addEventListener('input', function () { if (!ed.textContent && !ed.querySelector('[data-sym],[data-contact]')) ed.replaceChildren(); checkMention(); updQuick(); });
      ed.addEventListener('click', checkMention);
      ed.addEventListener('paste', function (e) { e.preventDefault(); var t = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; insertText(t.slice(0, 2000)); checkMention(); });
      ed.addEventListener('drop', function (e) { e.preventDefault(); });
      ed.addEventListener('keydown', function (e) {
        if (st.pop && !pop.hidden) {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAct(st.act + 1); return; }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAct(st.act - 1); return; }
          if ((e.key === 'Enter' || e.key === 'Tab') && st.items[st.act]) { e.preventDefault(); st.items[st.act].pick(); return; }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); return; }
        }
        if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); insertText('\n'); return; }
        if (e.key === 'Enter') { e.preventDefault(); send(); }
      });
      ed.addEventListener('keyup', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') checkMention(); });
      ed.addEventListener('blur', function () { later(closePop, 150); });
      // one-time notice: what goes to the chat server. Until Continue / Offline only is pressed, nothing goes to the server
      var noticeBox = h('div', { class: 'tw-chat-notice-slot' }), heldAsk = null;
      function needNotice() { return typeof chatApi.ackNotice === 'function' && st.online && !st.offlineOnly && !st.noticeOk; }
      function drawNotice() {
        if (!needNotice()) { noticeBox.replaceChildren(); return; }
        if (noticeBox.firstChild) return;
        var tid = uid('cn');
        var ok = h('button', { type: 'button', class: 'tw-btn is-main is-small', 'data-tw': 'chat-notice-ok', onclick: function () {
          Promise.resolve(chatApi.ackNotice()).then(function (r) { if (dead) return; if (r && r.ok) { st.noticeOk = true; drawNotice(); var q = heldAsk; heldAsk = null; if (q) send(q); else ed.focus(); } else toast(plainErr(r)); });
        } }, 'Continue');
        var off = h('button', { type: 'button', class: 'tw-btn is-small', 'data-tw': 'chat-notice-offline', onclick: function () {
          Promise.resolve(chatApi.setOfflineOnly(true)).then(function (r) { if (dead) return; if (r && r.ok) { st.offlineOnly = true; setMode(); drawNotice(); toast('Offline only: nothing leaves this device'); var q = heldAsk; heldAsk = null; if (q) send(q); else ed.focus(); } else toast(plainErr(r)); });
        } }, 'Offline only');
        noticeBox.replaceChildren(h('section', { class: 'tw-chat-notice', role: 'region', 'aria-labelledby': tid, 'data-tw': 'chat-notice' }, [
          h('b', { id: tid, text: 'Before your first message' }),
          h('p', { text: 'Messages and a short summary (no addresses or keys) go to an AI model provider via the Tide server.' }),
          h('details', { class: 'tw-chat-notice-sub', 'data-tw': 'chat-notice-more' }, [h('summary', { text: 'What is sent?' }), h('span', { text: 'Coins with rounded amounts, agent names and limits. Never sent: addresses, recovery phrase, password, keys.' + (st.modelFirst ? ' The quick buttons under the input answer on this device.' : ' Offline only keeps everything here; change it in chat settings.') })]),
          h('div', { class: 'tw-chat-notice-acts' }, [ok, st.modelFirst ? null : off])]));
      }
      function send(extra) {
        if (st.sending) return;
        var lo = !!(extra && extra.localOnly && extra.text);                   // v7: Help, the test agent, guide example questions: answered here, nothing goes to the server
        if (needNotice() && !lo) {                                   // not agreed yet: nothing is sent, the text stays in the field
          if (extra && extra.refusal) heldAsk = extra;
          drawNotice(); var nb = noticeBox.querySelector('.tw-chat-notice'); if (nb) { nb.classList.remove('is-pulse'); void nb.offsetWidth; nb.classList.add('is-pulse'); var b = nb.querySelector('[data-tw=chat-notice-ok]'); if (b) b.focus(); }
          say('Choose how the chat works first'); return;
        }
        var s = extra && extra.refusal ? { text: 'Why was ' + (extra.refusal.agent || 'the agent') + ' refused (' + extra.refusal.code + ')?', mentions: [], refusal: extra.refusal } : lo ? { text: String(extra.text).slice(0, 300), mentions: [] } : extra && typeof extra.reply === 'string' ? { text: extra.reply.slice(0, 300), mentions: [] } : serialize(); if (!s.text) { ed.focus(); return; }
        st.sending = true; sendB.disabled = true; sendB.classList.add('is-busy'); closePop();
        stg.ru = /[а-яё]/i.test(s.text); stg.list = []; stageOn('thinking');
        var temp = { id: 'tmp', role: 'user', text: s.text, ts: Date.now() };
        st.msgs = (st.msgs || []).concat([temp]); if (!lo && !(extra && extra.reply)) ed.replaceChildren(); updQuick(); draw(); typing.hidden = false; requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; });
        // stream: the answer text appears as it is generated (msg-stream bubble), the card comes with the final answer
        var sb = null, offDelta = typeof chatApi.onDelta === 'function' ? chatApi.onDelta(function (t) {
          if (dead || !st.sending) return;
          if (!sb) { sb = h('div', { class: 'tw-bubble is-bot is-stream', 'data-tw': 'msg-stream', 'aria-busy': 'true' }); st.streamEl = h('div', { class: 'tw-msg is-bot' }, sb); typing.hidden = true; log.insertBefore(st.streamEl, typing); }
          var nb = body.scrollHeight - body.scrollTop - body.clientHeight < 80; sb.textContent = String(t).replace(/\*\*|__|`/g, ''); if (nb) body.scrollTop = body.scrollHeight;
        }) : null;
        var offStage = typeof chatApi.onStage === 'function' ? chatApi.onStage(function (k) { if (!dead && st.sending) stageOn(k); }) : null;
        function endStream() { if (typeof offStage === 'function') { try { offStage(); } catch (e) { /* */ } } offStage = null; if (typeof offDelta === 'function') { try { offDelta(); } catch (e) { /* */ } } offDelta = null; if (st.streamEl) { st.streamEl.remove(); st.streamEl = null; } }
        Promise.resolve(chatApi.send({ text: s.refusal ? '' : s.text, refusal: s.refusal || undefined, localOnly: lo || undefined, mentions: s.mentions, chain: st.chain, holdings: holdings(), agents: agentsCtx(), contacts: contactsCtx(), approvals: approvalsCtx(), activity: activityCtx(), accounts: accountsCtx() })).then(function (r) {
          endStream(); if (dead) return; typing.hidden = true;
          st.msgs = st.msgs.filter(function (x) { return x !== temp; });
          if (r && r.ok) { st.msgs.push(r.user, r.reply); if (r.reply && r.reply.proposal) S.chatFresh[r.reply.id] = 1; if (r.offline && st.online && !st.offlineOnly && !st.modelFirst) mode.textContent = 'server unreachable: offline mode · proposes only'; say(r.reply.proposal ? ({ agent: 'Agent card ready', send: 'Send card ready', rail: 'Rail change card ready', stop_all: 'Stop all card ready' }[r.reply.proposal.type] || 'Swap card ready') : r.reply.views && r.reply.views.length ? 'Answer ready, with ' + r.reply.views.length + (r.reply.views.length === 1 ? ' view' : ' views') : 'Answer ready'); }
          else { st.msgs.push(temp, { id: 'err-' + Date.now(), role: 'assistant', text: plainErr(r), ts: Date.now(), offline: true }); }
          draw();
        }, function () { endStream(); typing.hidden = true; st.msgs = st.msgs.filter(function (x) { return x !== temp; }).concat([temp, { id: 'err', role: 'assistant', text: 'Something went wrong. Try again.', ts: Date.now() }]); draw(); })
          .then(function () { st.sending = false; sendB.disabled = false; sendB.classList.remove('is-busy'); updQuick(); if (!dead && ed.isConnected) ed.focus(); });
      }
      S.chatAsk = function (r) { if (!dead && r) send({ refusal: r }); };
      S.chatSay = function (t) { if (!dead && t) send({ text: t, localOnly: true }); };   // v7: guide buttons and example questions
      S.chatReply = function (t) { if (!dead && t && !st.sending) send({ reply: String(t) }); };   // v8: quick-reply chips (show_replies): the text goes as the person's own message
      S.chatSettings = chatSettings;   // v5: "why refused?" from the history table in chat
      Promise.resolve(chatApi.history()).then(function (r) {
        if (dead) return; st.online = !!(r && r.online); st.offlineOnly = !!(r && r.offlineOnly); st.modelFirst = !!(r && r.modelFirst); st.noticeOk = !!(r && r.noticeOk); setMode(); drawNotice();
        st.msgs = r && Array.isArray(r.messages) ? r.messages : []; draw();
        if (digestReady()) askDigest(); else later(function () { if (!dg.asked) askDigest(); }, 2500);   // digest: when wallet data is in place
        var ask = S.params && S.params.refusal; if (ask) { S.params.refusal = null; send({ refusal: ask }); }   // opened from history: the question is sent automatically
      }, function () { st.msgs = []; draw(); });
      setMode();
      var netRow = h('div', { class: 'tw-net tw-chat-net' }, [netChip('Network', function () { return st.chain; }, function (id) { st.chain = id; closePop(); draw(); }), mode]);
      add(v, [head('Chat', null, setB), netRow, digestBox, log,
        h('div', { class: 'tw-chat-bar' }, [noticeBox, pop, quickBar, h('div', { class: 'tw-chat-box' }, [ed, sendB]), h('p', { class: 'tw-nfa tw-chat-hint', 'data-tw': 'chat-hint', title: 'It never signs, never changes settings and never asks for your recovery phrase.', text: 'Suggests only · you confirm' })])]);
      draw(); later(function () { ed.focus(); }, 30);
      S.onData = function (k) {
        if (k === 'bal' || k === 'tokens' || k === 'agents' || k === 'contacts' || k === 'acts' || k === 'approvals' || k === 'wallets') drawSoon();
        if (st.msgs != null && (k === 'agents' || k === 'acts' || k === 'approvals' || k === 'bal')) { if (!dg.asked && digestReady()) askDigest(); else if (dg.asked && Date.now() - dg.at > 3000 && Date.now() - dg.mount < 20000) askDigest(); else drawDigest(); }
      };
      return v;
    }

    var VIEWS = { hub: viewHub, tx: viewTx, token: viewToken, home: viewHome, swap: viewSwap, bridge: viewBridge, bridgestatus: viewBridgeStatus, send: viewSend, receive: viewReceive, buy: viewBuy, agent: viewAgent, newagent: viewNewAgent, inbox: viewInbox, plans: viewPlans, settings: viewSettings, chat: viewChat,
      menu: viewMenu, contacts: viewContacts, sites: viewSites, agents: viewAgentList, activity: viewActivity, networks: viewNetworks, support: viewSupport, about: viewAbout };

    if (opts && typeof opts.view === 'string' && VIEWS[opts.view] && opts.view !== 'home') { S.view = opts.view; S.params = opts.params && typeof opts.params === 'object' ? opts.params : {}; }
    if (!S.state.locked) loadAll();
    render();
    // external request (notification): if the person is busy (typing, a sheet is open, another screen with input), do not pull them away; show an "Open" chip
    var nudgeEl = null, nudgeT = null;
    function busyNow() { var a = document.activeElement; return !!sheet || !!(a && W.contains(a) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.nodeName))); }
    function nudge(view, text) {
      if (S.state.locked || !VIEWS[view]) return;
      if (S.view === view) { if (S.onData) S.onData('approvals'); return; }
      if (!busyNow()) { go(view); return; }
      if (nudgeEl) nudgeEl.remove(); clearTimeout(nudgeT);
      var ob = btn('Open', function () { nudgeEl.remove(); nudgeEl = null; go(view); }, 'is-small is-main'); ob.setAttribute('data-tw', 'nudge-open');
      var xb = ibtn('close', 'Later', function () { nudgeEl.remove(); nudgeEl = null; }, 'is-tiny');
      nudgeEl = h('div', { class: 'tw-nudge', role: 'status', 'data-tw': 'nudge' }, [icon('bell'), h('span', { text: text || (view === 'inbox' ? 'A request waits for you' : 'Something needs a look') }), ob, xb]);
      W.appendChild(nudgeEl); nudgeT = setTimeout(function () { if (nudgeEl) { nudgeEl.remove(); nudgeEl = null; } }, 12000);
    }

    return {
      destroy: function () { dead = true; clearTimeout(nudgeT); seenSet(); txClear(); clearViewTimers(); if (apTimer) clearInterval(apTimer); clearTimeout(schedT); clearTimeout(toastT); offs.forEach(function (f) { try { f(); } catch (e) { /* */ } }); R.remove(); },
      handle: { go: function (v, p) { if (!S.state.locked) go(v, p); }, nudge: function (v, t) { nudge(v, t); }, where: function () { return MENU_VIEWS[S.view] ? { view: 'home', params: {} } : { view: S.view, params: S.params }; }, unmount: function () { root.TidemarkWallet.unmount(); } }
    };
  }

  root.TidemarkWallet = {
    mount: function (el, opts) {
      if (!el) throw new Error('TidemarkWallet.mount: element is required');
      if (current) current.destroy();
      var api = (opts && opts.api) || root.TidemarkWalletAPI;
      REALMODE = !!api && api.demo === false;
      if (!api) throw new Error('TidemarkWallet.mount: no api (load wallet/mock-api.js first)');
      current = createApp(el, api, opts || {}); return current.handle;
    },
    unmount: function () { if (current) { current.destroy(); current = null; } },
    explainTx: explainTx,                                                 // v5: pure transaction breakdown function (tests)
    amountUnits: { usdToCoin: usdToCoin, coinToUsd: coinToUsd, floorDec: floorDec }   // v0.2.2: dollar input conversion (tests)
  };
})(typeof window !== 'undefined' ? window : this);
