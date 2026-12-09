/* Tide Wallet: DEMO mock API (window.TidemarkWalletAPI). No network, no keys, no money.
   Shapes follow the EngineDex server (BridgeQuote, BridgeOption, transfer options) so a real adapter can replace this file.
   Everything here is sample data and every UI must say DEMO. Not financial advice. */
(function (root) {
  'use strict';

  var CHAINS = [
    { id: 'ethereum', name: 'Ethereum', chainId: 1, symbol: 'ETH', gasUsd: 3.2, family: 'evm' },
    { id: 'base', name: 'Base', chainId: 8453, symbol: 'ETH', gasUsd: 0.02, family: 'evm' },
    { id: 'arbitrum', name: 'Arbitrum', chainId: 42161, symbol: 'ETH', gasUsd: 0.05, family: 'evm' },
    { id: 'optimism', name: 'OP', chainId: 10, symbol: 'ETH', gasUsd: 0.03, family: 'evm' },
    { id: 'polygon', name: 'Polygon', chainId: 137, symbol: 'POL', gasUsd: 0.01, family: 'evm' }
  ];
  // sample prices, DEMO only
  var TOK = {
    ETH: { symbol: 'ETH', name: 'Ether', decimals: 18, price: 3200, ch24: 1.72 },
    WETH: { symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, price: 3200, ch24: 1.72 },
    USDC: { symbol: 'USDC', name: 'USD Coin', decimals: 6, price: 1, ch24: 0 },
    USDT: { symbol: 'USDT', name: 'Tether USD', decimals: 6, price: 1, ch24: 0.01 },
    DAI: { symbol: 'DAI', name: 'Dai', decimals: 18, price: 1, ch24: -0.02 },
    ARB: { symbol: 'ARB', name: 'Arbitrum', decimals: 18, price: 1.1, ch24: -3.4 },
    OP: { symbol: 'OP', name: 'Optimism', decimals: 18, price: 2.1, ch24: 2.15 },
    POL: { symbol: 'POL', name: 'POL', decimals: 18, price: 0.55, ch24: -1.1 },
    // landing profile only (create({landing:true})): more EVM networks and the four non-EVM ones, sample prices
    BNB: { symbol: 'BNB', name: 'BNB', decimals: 18, price: 610, ch24: 0.8 },
    AVAX: { symbol: 'AVAX', name: 'Avalanche', decimals: 18, price: 34, ch24: -2.2 },
    BTC: { symbol: 'BTC', name: 'Bitcoin', decimals: 8, price: 96000, ch24: 1.1 },
    SOL: { symbol: 'SOL', name: 'Solana', decimals: 9, price: 180, ch24: 2.6 },
    TRX: { symbol: 'TRX', name: 'Tron', decimals: 6, price: 0.25, ch24: 0.4 },
    XLM: { symbol: 'XLM', name: 'Stellar Lumens', decimals: 7, price: 0.38, ch24: -0.9 }
  };
  var CHAIN_TOKENS = {
    ethereum: ['ETH', 'WETH', 'USDC', 'USDT', 'DAI'], base: ['ETH', 'WETH', 'USDC', 'DAI'],
    arbitrum: ['ETH', 'WETH', 'USDC', 'USDT', 'ARB'], optimism: ['ETH', 'WETH', 'USDC', 'OP'],
    polygon: ['POL', 'USDC', 'USDT', 'WETH'],
    bnb: ['BNB', 'USDC', 'USDT'], avalanche: ['AVAX', 'USDC'],
    bitcoin: ['BTC'], solana: ['SOL', 'USDC'], tron: ['TRX', 'USDT'], stellar: ['XLM', 'USDC']
  };
  var BASE_CHAINS = CHAINS;
  var LAND_CHAINS = [
    { id: 'bnb', name: 'BNB Chain', chainId: 56, symbol: 'BNB', gasUsd: 0.04, family: 'evm' },
    { id: 'avalanche', name: 'Avalanche', chainId: 43114, symbol: 'AVAX', gasUsd: 0.03, family: 'evm' },
    { id: 'bitcoin', name: 'Bitcoin', chainId: null, symbol: 'BTC', gasUsd: 0.9, family: 'bitcoin', nonEvm: true, addressHint: 'bc1…', re: /^bc1[02-9ac-hj-np-z]{11,71}$/ },
    { id: 'solana', name: 'Solana', chainId: null, symbol: 'SOL', gasUsd: 0.002, family: 'solana', nonEvm: true, addressHint: 'base58', re: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ },
    { id: 'tron', name: 'Tron', chainId: null, symbol: 'TRX', gasUsd: 0.35, family: 'tron', nonEvm: true, addressHint: 'T…', re: /^T[1-9A-HJ-NP-Za-km-z]{33}$/ },
    { id: 'stellar', name: 'Stellar', chainId: null, symbol: 'XLM', gasUsd: 0.001, family: 'stellar', nonEvm: true, addressHint: 'G…', memo: true, re: /^G[A-Z2-7]{55}$/ }
  ];
  var ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
  var r = function (n, d) { var k = Math.pow(10, d == null ? 6 : d); return Math.round(n * k) / k; };
  var lc = function (s) { return String(s || '').toLowerCase(); };
  var chainById = function (id) { return CHAINS.filter(function (c) { return c.id === id; })[0] || null; };

  function err(code, message, extra) { var e = { ok: false, code: code, message: message }; if (extra) for (var k in extra) e[k] = extra[k]; return e; }
  function sleepMs(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  function create(opts) {
    opts = opts || {};
    var now = opts.now || function () { return Date.now(); };
    var latency = opts.latency == null ? [350, 800] : opts.latency; // number or [min,max]
    var seed = opts.seed == null ? 7 : opts.seed;
    var timelockSec = opts.timelockSec == null ? 10 : opts.timelockSec;
    var bridgeSpeed = opts.bridgeSpeed == null ? 0.05 : opts.bridgeSpeed; // real seconds per quoted second
    var S, listeners = {}, busy = false, idc = 1, timer = null;
    // landing profile: the specimen on the site (more networks, three sample agents, two waiting requests, a local sample assistant)
    var LAND = !!opts.landing;
    var CHAINS = LAND ? BASE_CHAINS.concat(LAND_CHAINS) : BASE_CHAINS;
    var chainById = function (id) { return CHAINS.filter(function (c) { return c.id === id; })[0] || null; };
    if (LAND && opts.timelockSec == null) timelockSec = 60;

    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function pickFrom(abc, n) { var o = ''; for (var i = 0; i < n; i++) o += abc.charAt(Math.floor(rnd() * abc.length)); return o; }
    function nxAddrs() { var b58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; return { bitcoin: 'bc1q' + pickFrom('023456789acdefghjklmnpqrstuvwxyz', 38), solana: pickFrom(b58, 44), tron: 'T' + pickFrom(b58, 33), stellar: 'G' + pickFrom('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', 55) }; }
    function lat() { var l = Array.isArray(latency) ? latency[0] + rnd() * (latency[1] - latency[0]) : latency; return l > 0 ? sleepMs(l) : Promise.resolve(); }
    function uid(p) { return p + '-' + (idc++); }
    function hex(n) { var s = ''; for (var i = 0; i < n; i++) s += Math.floor(rnd() * 16).toString(16); return s; }
    function emit(ev, data) { (listeners[ev] || []).slice().forEach(function (f) { try { f(data); } catch (e) { /* a listener must not break the API */ } }); }

    function fresh() {
      var w1 = { id: 'w1', name: 'Main', address: '0x' + hex(40), kind: 'account', archived: false };
      var w2 = { id: 'w2', name: 'Treasury', address: '0x' + hex(40), kind: 'account', archived: false };
      var bal = { w1: {}, w2: {} };
      CHAINS.forEach(function (c) { bal.w1[c.id] = {}; bal.w2[c.id] = {}; });
      bal.w1.ethereum = { ETH: 1.25, USDC: 2400, DAI: 150, USDT: 0, WETH: 0 };
      bal.w1.base = { ETH: 0.4, USDC: 820, DAI: 0, WETH: 0 };
      bal.w1.arbitrum = { ETH: 0.2, USDC: 300, USDT: 0, WETH: 0, ARB: 120 };
      bal.w1.optimism = { ETH: 0.05, USDC: 90, WETH: 0, OP: 40 };
      bal.w1.polygon = { POL: 500, USDC: 60, USDT: 0, WETH: 0 };
      bal.w2.base = { ETH: 2, USDC: 5000, DAI: 0, WETH: 0 };
      bal.w2.ethereum = { ETH: 0.5, USDC: 1000, DAI: 0, USDT: 0, WETH: 0 };
      if (LAND) {
        w1.addresses = nxAddrs(); w2.addresses = nxAddrs();
        bal.w1.bnb = { BNB: 0.6, USDC: 140 }; bal.w1.avalanche = { AVAX: 8, USDC: 75 };
        bal.w1.bitcoin = { BTC: 0.0125 }; bal.w1.solana = { SOL: 3.2, USDC: 45 }; bal.w1.tron = { TRX: 1800, USDT: 60 }; bal.w1.stellar = { XLM: 950 };
        bal.w1.base.USDC = 1240;
      }
      return {
        locked: true, mode: 'calm', activeWalletId: 'w1', demo: true,
        wallets: [w1, w2], bal: bal,
        quotes: {}, activity: [], bridges: [], approvals: [], receipts: [], agents: [
          mkAgent('ferry-07', { dailyLine: 90, spentToday: 40, approveAbove: 50, chains: ['base', 'arbitrum'], allowlist: [{ chain: 'base', address: '0x' + hex(40), label: 'data-feed.eth' }, { chain: 'arbitrum', address: '0x' + hex(40), label: 'compute-hub.eth' }] }),
          mkAgent('scout-03', { dailyLine: 25, spentToday: 0, approveAbove: 25, chains: ['base'], allowlist: [{ chain: 'base', address: '0x' + hex(40), label: 'map-tiles.eth' }] })
        ], agentsRunning: false
      };
    }
    function landAgents() {
      var shop = mkAgent('Shopping bot', { dailyLine: 100, spentToday: 38, approveAbove: 40, chains: ['base', 'arbitrum'], allowlist: [{ chain: 'base', address: '0x' + hex(40), label: 'shop-checkout.eth' }, { chain: 'arbitrum', address: '0x' + hex(40), label: 'gift-cards.eth' }] });
      var night = mkAgent('Night watch', { dailyLine: 400, spentToday: 120, approveAbove: 150, chains: ['base', 'ethereum'], allowlist: [{ chain: 'base', address: '0x' + hex(40), label: 'savings-vault.eth' }] });
      var res = mkAgent('Research', { dailyLine: 25, spentToday: 0, approveAbove: 25, chains: ['base'], allowlist: [{ chain: 'base', address: '0x' + hex(40), label: 'data-feed.eth' }] }); res.paused = true;
      return [shop, night, res];
    }
    // landing: history and two waiting requests, dated from the first unlock
    function landSeed() {
      if (!LAND || S.seeded) return; S.seeded = true;
      var shop = S.agents[0], night = S.agents[1], t = now(), k = 0;
      function past(a, min) { a.id = uid('act'); a.ts = t - min * 60000; S.activity.push(a); }
      past({ kind: 'agent', title: 'Shopping bot paid 18 USDC', detail: 'order #1 on Base', usd: 18, status: 'done', agentId: shop.id }, 14);
      past({ kind: 'agent', title: 'Shopping bot paid 20 USDC', detail: 'shipping on Base', usd: 20, status: 'done', agentId: shop.id }, 52);
      past({ kind: 'agent', title: 'Night watch paid 120 USDC', detail: 'weekly savings on Base', usd: 120, status: 'done', agentId: night.id }, 190);
      past({ kind: 'agent', title: 'Research was stopped', detail: 'unknown address · chart · Unknown address. Nothing was paid.', usd: 0, status: 'refused', agentId: S.agents[2].id }, 260);
      past({ kind: 'swap', title: 'Swapped ETH to USDC', detail: '0.1 ETH to 319.2 USDC on Base', usd: 320, status: 'done', chain: 'base', hash: '0x' + hex(64) }, 600);
      past({ kind: 'receive', title: 'Received BTC', detail: '0.0125 BTC on Bitcoin', usd: 1200, status: 'done', chain: 'bitcoin', hash: hex(64) }, 1500);
      [[shop, 55, 'order #2, desk lamp'], [night, 200, 'monthly savings']].forEach(function (x) {
        var a = x[0], to = (a.allowlist[0] || {}).address, act = { type: 'pay', chain: a.chains[0], asset: 'USDC', amount: x[1], usd: x[1], to: to, source: 'price feed', what: x[2] };
        S.approvals.unshift({ id: uid('ap'), agentId: a.id, agent: a.name, action: act, createdAt: t - (++k) * 20000, expiresAt: t + 300000, status: 'pending' });
      });
    }
    function mkAgent(name, p) {
      return {
        id: uid('ag'), name: name, model: 'demo-agent', walletId: 'w1', dailyLine: p.dailyLine, spentToday: p.spentToday || 0,
        approveAbove: p.approveAbove, requireSource: true, chains: p.chains || ['base'], allowlist: p.allowlist || [],
        paused: false, killed: false, createdAt: now()
      };
    }
    S = fresh(); if (LAND) S.agents = landAgents();

    // ---------- helpers ----------
    function needUnlocked() { return S.locked ? err('LOCKED', 'Wallet is locked. Unlock to continue (demo: any 4+ character PIN).') : null; }
    function wallet(id) { return S.wallets.filter(function (w) { return w.id === id; })[0] || null; }
    function agent(id) { return S.agents.filter(function (a) { return a.id === id; })[0] || null; }
    function balOf(wid, chain, sym) { return ((S.bal[wid] || {})[chain] || {})[sym] || 0; }
    function setBal(wid, chain, sym, v) { S.bal[wid] = S.bal[wid] || {}; S.bal[wid][chain] = S.bal[wid][chain] || {}; S.bal[wid][chain][sym] = r(v, 8); }
    function price(sym) { return TOK[sym] ? TOK[sym].price : 0; }
    function usdOf(sym, amt) { return r(price(sym) * amt, 4); }
    function pushActivity(a) { a.id = uid('act'); a.ts = now(); S.activity.unshift(a); if (S.activity.length > 100) S.activity.pop(); emit('activity', a); return a; }
    function hasToken(chain, sym) { return (CHAIN_TOKENS[chain] || []).indexOf(sym) >= 0; }
    function nativeOf(chain) { var c = chainById(chain); return c ? c.symbol : null; }
    function snapshot() { return JSON.parse(JSON.stringify({ locked: S.locked, mode: S.mode, activeWalletId: S.activeWalletId, demo: true, agentsRunning: S.agentsRunning })); }
    function guard(fn) { // one execute at a time, protects from double clicks
      if (busy) return Promise.resolve(err('BUSY', 'Another action is still running.'));
      busy = true;
      return lat().then(fn).then(function (v) { busy = false; return v; }, function (e) { busy = false; return err('BAD_ARG', String(e && e.message || e)); });
    }

    // ---------- reads ----------
    var API = {
      demo: true, chains: CHAINS.slice(),
      getState: function () { return snapshot(); },
      unlock: function (pin) { if (typeof pin !== 'string' || pin.length < 4) return Promise.resolve(err('BAD_ARG', 'PIN needs at least 4 characters (demo).')); return lat().then(function () { S.locked = false; landSeed(); emit('state', snapshot()); return { ok: true }; }); },
      lock: function () { S.locked = true; stopSim(); emit('state', snapshot()); return { ok: true }; },
      setMode: function (m) { if (m !== 'calm' && m !== 'volatile') return err('BAD_ARG', 'mode: calm | volatile'); S.mode = m; emit('state', snapshot()); return { ok: true, mode: m }; },
      setActiveWallet: function (id) { if (!wallet(id)) return err('BAD_ARG', 'Unknown wallet.'); S.activeWalletId = id; emit('state', snapshot()); return { ok: true }; },
      listWallets: function () { var l = needUnlocked(); if (l) return Promise.resolve(l); return lat().then(function () { return S.wallets.map(function (w) { var o = { id: w.id, name: w.name, address: w.address, kind: w.kind, archived: w.archived, totalUsd: totalUsd(w.id) }; if (w.addresses) o.addresses = JSON.parse(JSON.stringify(w.addresses)); return o; }); }); },
      createWallet: function (name) {
        var l = needUnlocked(); if (l) return Promise.resolve(l);
        name = String(name == null ? '' : name).trim().slice(0, 24) || 'Account ' + (S.wallets.filter(function (w) { return w.kind === 'account'; }).length + 1);
        return lat().then(function () { var w = { id: uid('w'), name: name, address: '0x' + hex(40), kind: 'account', archived: false }; S.wallets.push(w); S.bal[w.id] = {}; CHAINS.forEach(function (c) { S.bal[w.id][c.id] = {}; }); emit('state', snapshot()); return { ok: true, id: w.id, address: w.address }; });
      },
      // v0.2.6: add an existing wallet. The demo never takes a real recovery phrase or key: only { sample: true } for those; watching an address works.
      importAccount: function (i) {
        var l = needUnlocked(); if (l) return Promise.resolve(l); i = i || {};
        var kind = String(i.kind || ''), addr;
        if (['phrase', 'key', 'watch'].indexOf(kind) < 0) return Promise.resolve(err('BAD_ARG', 'Choose how to add the wallet: recovery phrase, private key or watch an address.'));
        if (kind === 'watch') { addr = String(i.address || '').trim(); if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return Promise.resolve(err('BAD_ARG', 'Enter an EVM address: 0x and 40 letters or digits.')); }
        else { if (i.sample !== true) return Promise.resolve(err('DEMO', 'The demo never takes a real recovery phrase or key. Use the sample.')); addr = '0x' + hex(40); }
        var dup = S.wallets.filter(function (w) { return lc(w.address) === lc(addr); })[0];
        if (dup) return Promise.resolve(err('DUPLICATE', 'This address is already in your wallet as ' + dup.name + '.'));
        var k = kind === 'phrase' ? 'imported-phrase' : kind === 'key' ? 'imported-key' : 'watch';
        var name = String(i.name == null ? '' : i.name).trim().slice(0, 24) || (kind === 'phrase' ? 'Imported' : kind === 'key' ? 'Key' : 'Watch') + ' ' + (S.wallets.filter(function (w) { return w.kind === k; }).length + 1);
        return lat().then(function () {
          var w = { id: uid('w'), name: name, address: addr, kind: k, archived: false }; S.wallets.push(w); S.bal[w.id] = {}; CHAINS.forEach(function (c) { S.bal[w.id][c.id] = {}; });
          S.activeWalletId = w.id; emit('state', snapshot()); return { ok: true, id: w.id, name: name, address: addr, kind: k };
        });
      },
      removeAccount: function (id) {
        var l = needUnlocked(); if (l) return Promise.resolve(l);
        var w = wallet(id); if (!w) return Promise.resolve(err('BAD_ARG', 'Unknown account.'));
        if (w.kind === 'account') return Promise.resolve(err('NOT_ALLOWED', 'Accounts of your recovery phrase cannot be removed. You can rename them.'));
        S.wallets = S.wallets.filter(function (x) { return x.id !== id; });
        if (S.activeWalletId === id) S.activeWalletId = S.wallets[0].id;
        emit('state', snapshot()); return Promise.resolve({ ok: true });
      },
      listChains: function () { return CHAINS.map(function (c) { var o = { id: c.id, name: c.name, chainId: c.chainId, symbol: c.symbol, family: c.family }; if (c.nonEvm) { o.nonEvm = true; o.agentOk = false; o.addressHint = c.addressHint; o.memo = !!c.memo; o.reserve = 0; } return o; }); },
      listTokens: function (chain, query) {
        if (!chainById(chain)) return Promise.resolve([]);
        var q = lc(query);
        return Promise.resolve((CHAIN_TOKENS[chain] || []).map(function (s) { return { symbol: s, name: TOK[s].name, decimals: TOK[s].decimals, priceUsd: TOK[s].price, change24h: TOK[s].ch24, native: s === nativeOf(chain) }; })
          .filter(function (t) { return !q || lc(t.symbol).indexOf(q) >= 0 || lc(t.name).indexOf(q) >= 0; }));
      },
      getBalances: function (walletId) {
        var l = needUnlocked(); if (l) return Promise.resolve(l);
        var w = wallet(walletId || S.activeWalletId); if (!w) return Promise.resolve(err('BAD_ARG', 'Unknown wallet.'));
        return lat().then(function () {
          var assets = [];
          CHAINS.forEach(function (c) { (CHAIN_TOKENS[c.id] || []).forEach(function (s) { var b = balOf(w.id, c.id, s); if (b > 0) assets.push({ chain: c.id, chainName: c.name, symbol: s, balance: b, usd: usdOf(s, b), priceUsd: TOK[s].price, change24h: TOK[s].ch24 }); }); });
          return { walletId: w.id, assets: assets, totalUsd: r(assets.reduce(function (a, x) { return a + x.usd; }, 0), 2), demoPrices: true };
        });
      },
      getPortfolio: function () { var l = needUnlocked(); if (l) return Promise.resolve(l); return lat().then(function () { return { wallets: S.wallets.map(function (w) { return { id: w.id, name: w.name, totalUsd: totalUsd(w.id) }; }), totalUsd: r(S.wallets.reduce(function (a, w) { return a + totalUsd(w.id); }, 0), 2), demoPrices: true }; }); },
      // token page chart (DEMO): a deterministic sample curve around the sample price (same coin + range + time window = same points). Not market data.
      getPriceChart: function (i) {
        i = i || {}; var c = chainById(i.chain), s = i.symbol, R = { '1D': [900, 96], '1W': [3600, 168], '1M': [14400, 180], '3M': [86400, 90], '1Y': [86400, 365], 'All': [1209600, 250] }[i.range || '1D'];
        if (!c || (CHAIN_TOKENS[c.id] || []).indexOf(s) < 0) return Promise.resolve(err('BAD_ARG', 'Unknown token.'));
        if (!R) return Promise.resolve(err('BAD_ARG', 'Range: 1D, 1W, 1M, 3M, 1Y or All.'));
        var t = TOK[s], end = Math.floor(now() / 1000 / R[0]) * R[0], sd = 0, pts = [], k;
        for (k = 0; k < s.length; k++) sd = (sd * 31 + s.charCodeAt(k)) % 997;
        var amp = t.price === 1 ? 0.0008 : 1, W = [[10800, 0.006], [216000, 0.02], [3456000, 0.08], [51840000, 0.4]];
        var n = function (ts) { return W.reduce(function (a, w, j) { return a + w[1] * amp * Math.sin(ts / w[0] * 6.283 + (sd + j * 17) % 6.283); }, 0); }, n0 = n(end), tr = Math.log(1 + t.ch24 / 100);
        for (k = R[1]; k >= 0; k--) { var ts = end - k * R[0], d = Math.max(-1, Math.min(0, (ts - end) / 86400)); pts.push([ts * 1000, r(t.price * Math.exp(n(ts) - n0 + (amp === 1 ? tr * d : 0)), 8)]); }
        return lat().then(function () { return { ok: true, chain: c.id, symbol: s, range: i.range || '1D', points: pts, from: pts[0][0], to: pts[pts.length - 1][0], source: 'demo', at: now() }; });
      },
      getActivity: function (limit) { var l = needUnlocked(); if (l) return Promise.resolve(l); return Promise.resolve(S.activity.slice(0, limit || 50)); },
      on: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return function () { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); }; },
      reset: function () { stopSim(); S = fresh(); if (LAND) S.agents = landAgents(); busy = false; emit('state', snapshot()); return { ok: true }; }
    };
    function totalUsd(wid) { var t = 0; CHAINS.forEach(function (c) { (CHAIN_TOKENS[c.id] || []).forEach(function (s) { t += usdOf(s, balOf(wid, c.id, s)); }); }); return r(t, 2); }

    // ---------- swap ----------
    function buildSwap(i) {
      var w = wallet(i.walletId || S.activeWalletId); if (!w) return err('BAD_ARG', 'Unknown wallet.');
      if (!chainById(i.chain)) return err('BAD_ARG', 'Unknown network.');
      if (chainById(i.chain).nonEvm) return err('NO_DEX', 'Swaps on ' + chainById(i.chain).name + ' are not in the wallet yet: send and receive only.', { reason: 'nonevm' });
      if (!hasToken(i.chain, i.from) || !hasToken(i.chain, i.to)) return err('BAD_ARG', 'Token is not on this network.');
      if (i.from === i.to) return err('BAD_ARG', 'Pick two different tokens.');
      var amt = Number(i.amount); if (!(amt > 0) || !isFinite(amt)) return err('BAD_ARG', 'Enter an amount above zero.');
      var slip = i.slippageBps == null ? 50 : Number(i.slippageBps); if (!(slip >= 1 && slip <= 1000)) return err('BAD_ARG', 'Slippage 1 to 1000 bps.');
      // demo: no direct ETH <-> USDT pool on Ethereum and Arbitrum (go through USDC); small-cap pools run dry above $50k
      var pair = [i.from, i.to].sort().join('/');
      if (pair === 'ETH/USDT' && (i.chain === 'ethereum' || i.chain === 'arbitrum')) return err('NO_ROUTE', 'No pool for ' + i.from + ' → ' + i.to + ' on ' + chainById(i.chain).name + '. This pair cannot be swapped directly.', { reason: 'no_pool' });
      if ((['ARB', 'OP', 'POL'].indexOf(i.from) >= 0 || ['ARB', 'OP', 'POL'].indexOf(i.to) >= 0) && usdOf(i.from, amt) > 50000) return err('NO_ROUTE', 'The ' + i.from + '/' + i.to + ' pool has too little liquidity for this amount. Try a smaller one.', { reason: 'liquidity' });
      var usd = usdOf(i.from, amt), impact = Math.min(0.05, usd / 2000000), fee = 0.003;
      var rate = (price(i.from) / price(i.to)) * (1 - fee) * (1 - impact);
      var receive = r(amt * rate, 8), gasUsd = chainById(i.chain).gasUsd;
      var q = {
        id: uid('q'), kind: 'swap', at: now(), ttlSec: 30, walletId: w.id, chain: i.chain, from: i.from, to: i.to, amount: amt,
        rate: r(rate, 8), receive: receive, receiveMin: r(receive * (1 - slip / 10000), 8), receiveUsd: usdOf(i.to, receive), valueUsd: usd, slippageBps: slip,
        priceImpactPct: r(impact * 100, 4), fee: { protocolUsd: r(usd * fee, 4), gasUsd: gasUsd, totalUsd: r(usd * fee + gasUsd, 4) },
        route: [{ name: 'Pool A (demo)', share: 70 }, { name: 'Pool B (demo)', share: 30 }], needsApproval: i.from !== nativeOf(i.chain),
        warnings: [], errors: []
      };
      var bal = balOf(w.id, i.chain, i.from);
      if (amt > bal) q.errors.push('Not enough ' + i.from + ' (' + bal + ' available).');
      if (i.from === nativeOf(i.chain) && amt + gasUsd / TOK[i.from].price > bal) q.errors.push('Keep a little ' + i.from + ' for network fees.');
      if (balOf(w.id, i.chain, nativeOf(i.chain)) * price(nativeOf(i.chain)) < gasUsd && i.from !== nativeOf(i.chain)) q.errors.push('No ' + nativeOf(i.chain) + ' for network fees.');
      if (impact > 0.01) q.warnings.push('Large price impact.');
      if (S.mode === 'volatile') q.warnings.push('Market is moving fast: price may change before it settles.');
      return q;
    }
    API.swapQuote = function (i) {
      var l = needUnlocked(); if (l) return Promise.resolve(l); var ww = wallet((i && i.walletId) || S.activeWalletId); if (ww && ww.kind === 'watch') return Promise.resolve(err('WATCH_ONLY', ww.name + ' is watch-only: this wallet has no key for it, so it cannot sign or send.'));
      return lat().then(function () { var q = buildSwap(i || {}); if (q.ok === false) return q; S.quotes[q.id] = q; return q; });
    };
    API.swapExecute = function (quoteId) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      return guard(function () {
        var q = S.quotes[quoteId]; if (!q) return err('BAD_ARG', 'Unknown quote. Ask for a new one.');
        if (q.errors.length) return err('BAD_ARG', q.errors[0]);
        if (now() - q.at > q.ttlSec * 1000) { delete S.quotes[quoteId]; return err('QUOTE_EXPIRED', 'Quote expired. Ask for a new one.'); }
        var got = q.receive;
        if (S.mode === 'volatile') { var move = (rnd() - 0.4) * 0.02; got = r(q.receive * (1 + move), 8); }
        if (got < q.receiveMin) { delete S.quotes[quoteId]; return err('SLIPPAGE', 'Price moved past your slippage limit. Nothing was swapped.'); }
        if (q.amount > balOf(q.walletId, q.chain, q.from)) return err('FUNDS', 'Not enough ' + q.from + '.');
        setBal(q.walletId, q.chain, q.from, balOf(q.walletId, q.chain, q.from) - q.amount);
        setBal(q.walletId, q.chain, q.to, balOf(q.walletId, q.chain, q.to) + got);
        var gasSym = nativeOf(q.chain), gasNative = r(q.fee.gasUsd / price(gasSym), 8);
        setBal(q.walletId, q.chain, gasSym, Math.max(0, balOf(q.walletId, q.chain, gasSym) - gasNative));
        delete S.quotes[quoteId];
        var tx = '0x' + hex(64);
        pushActivity({ kind: 'swap', title: 'Swapped ' + q.from + ' to ' + q.to, detail: q.amount + ' ' + q.from + ' to ' + got + ' ' + q.to + ' on ' + chainById(q.chain).name, usd: q.valueUsd, status: 'done', hash: tx, chain: q.chain });
        return { ok: true, hash: tx, sent: q.amount, received: got, fee: q.fee };
      });
    };

    // ---------- bridge (shapes follow EngineDex BridgeQuote / BridgeOption) ----------
    function routeDefs() { return [{ key: 'fastlane', name: 'Fastlane (demo)', feePct: 0.0045, dur: 40 }, { key: 'thrift', name: 'Thrift (demo)', feePct: 0.0012, dur: 360 }, { key: 'middle', name: 'Middle (demo)', feePct: 0.0025, dur: 120 }]; }
    function buildBridge(i, rd) {
      var w = wallet(i.walletId || S.activeWalletId); if (!w) return err('BAD_ARG', 'Unknown wallet.');
      var fc = chainById(i.fromChain), tc = chainById(i.toChain);
      if (!fc || !tc) return err('BAD_ARG', 'Unknown network.');
      if (fc.id === tc.id) return err('BAD_ARG', 'Pick two different networks.');
      var sym = i.asset; if (!hasToken(fc.id, sym)) return err('BAD_ARG', 'Token is not on the source network.');
      var toSym = i.toAsset || sym; if (!hasToken(tc.id, toSym)) return err('BAD_ARG', 'Token is not on the destination network.');
      var amt = Number(i.amount); if (!(amt > 0) || !isFinite(amt)) return err('BAD_ARG', 'Enter an amount above zero.');
      var usd = usdOf(sym, amt), proto = usd * rd.feePct, gasUsd = fc.gasUsd + 0.2;
      var receive = r((usd - proto) / price(toSym), 8), loss = r((1 - (usdOf(toSym, receive) - 0) / usd) * 100 + gasUsd / usd * 100, 4);
      var q = {
        id: uid('bq'), kind: 'bridge', at: now(), ttlSec: 45, provider: 'demo', bridge: rd.key, durationSec: rd.dur,
        from: { walletId: w.id, name: w.name, address: w.address, chain: fc.id, chainName: fc.name, symbol: sym, decimals: TOK[sym].decimals, balance: balOf(w.id, fc.id, sym) },
        to: { walletId: w.id, name: w.name, address: w.address, chain: tc.id, chainName: tc.name, symbol: toSym, decimals: TOK[toSym].decimals, watchOnly: false },
        amount: amt, receive: receive, receiveMin: r(receive * 0.995, 8), receiveUsd: usdOf(toSym, receive), valueUsd: usd, lossPct: loss,
        fee: { protocolUsd: r(proto, 4), gasNative: r(gasUsd / price(fc.symbol), 8), gasUsd: gasUsd, totalUsd: r(proto + gasUsd, 4), symbol: fc.symbol },
        needsApproval: sym !== fc.symbol, nativeAfter: 0, warnings: [], errors: [], walletId: w.id
      };
      if (amt > q.from.balance) q.errors.push('Not enough ' + sym + ' on ' + fc.name + '.');
      if (loss > 5) q.errors.push('Loss above 5 percent. Pick a larger amount or another route.');
      if (S.mode === 'volatile') q.warnings.push('Bridges are slower than usual right now.');
      return q;
    }
    API.bridgeCompare = function (i) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      return lat().then(function () {
        var opts = routeDefs().map(function (rd) { var q = buildBridge(i || {}, rd); if (q.ok === false) return { key: rd.key, name: rd.name, quote: null, error: q.message }; S.quotes[q.id] = q; return { key: rd.key, name: rd.name, quote: q, error: q.errors[0] || null }; });
        var ok = opts.filter(function (o) { return o.quote && !o.error; });
        if (ok.length) {
          ok.slice().sort(function (a, b) { return b.quote.receive - a.quote.receive; })[0].best = true;
          ok.slice().sort(function (a, b) { return a.quote.durationSec - b.quote.durationSec; })[0].fastest = true;
        }
        if (opts.length && opts.every(function (o) { return !o.quote; })) return err('BAD_ARG', opts[0].error);
        return opts;
      });
    };
    API.bridgeExecute = function (quoteId) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      return guard(function () {
        var q = S.quotes[quoteId]; if (!q || q.kind !== 'bridge') return err('BAD_ARG', 'Unknown quote. Ask for a new one.');
        if (q.errors.length) return err('BAD_ARG', q.errors[0]);
        if (now() - q.at > q.ttlSec * 1000) { delete S.quotes[quoteId]; return err('QUOTE_EXPIRED', 'Quote expired. Ask for a new one.'); }
        if (q.amount > balOf(q.walletId, q.from.chain, q.from.symbol)) return err('FUNDS', 'Not enough ' + q.from.symbol + '.');
        setBal(q.walletId, q.from.chain, q.from.symbol, balOf(q.walletId, q.from.chain, q.from.symbol) - q.amount);
        var gs = nativeOf(q.from.chain); setBal(q.walletId, q.from.chain, gs, Math.max(0, balOf(q.walletId, q.from.chain, gs) - q.fee.gasNative));
        var b = { id: uid('br'), quoteId: quoteId, status: 'pending', detail: 'Waiting for the destination network', walletId: q.walletId, from: q.from.chain, to: q.to.chain, symbol: q.to.symbol, receive: q.receive, bridge: q.bridge, startedAt: now(), doneAt: now() + q.durationSec * 1000 * bridgeSpeed, credited: false, sendingTx: '0x' + hex(64) };
        S.bridges.unshift(b); delete S.quotes[quoteId];
        pushActivity({ kind: 'bridge', title: 'Bridge ' + q.from.symbol + ' to ' + q.to.chainName, detail: q.amount + ' ' + q.from.symbol + ' from ' + q.from.chainName + ' to ' + q.to.chainName, usd: q.valueUsd, status: 'pending', bridgeId: b.id, hash: b.sendingTx });
        return { ok: true, id: b.id, sendingTx: b.sendingTx };
      });
    };
    API.bridgeStatus = function (id) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      var b = S.bridges.filter(function (x) { return x.id === id; })[0]; if (!b) return Promise.resolve(err('BAD_ARG', 'Unknown bridge.'));
      if (b.status === 'pending' && now() >= b.doneAt) {
        b.status = 'done'; b.detail = 'Arrived'; b.receivingTx = '0x' + hex(64);
        if (!b.credited) { b.credited = true; setBal(b.walletId, b.to, b.symbol, balOf(b.walletId, b.to, b.symbol) + b.receive); }
        S.activity.forEach(function (a) { if (a.bridgeId === b.id) a.status = 'done'; });
        emit('bridge', { id: b.id, status: 'done' });
      }
      return Promise.resolve({ id: b.id, status: b.status, detail: b.detail, sendingTx: b.sendingTx, receivingTx: b.receivingTx || null, receivedAmount: b.status === 'done' ? b.receive : null });
    };
    API.listBridges = function () { var l = needUnlocked(); if (l) return Promise.resolve(l); return Promise.resolve(S.bridges.map(function (b) { return { id: b.id, status: b.status, from: b.from, to: b.to, symbol: b.symbol, receive: b.receive }; })); };

    // ---------- transfer ----------
    API.transferQuote = function (i) {
      var l = needUnlocked(); if (l) return Promise.resolve(l); var ww = wallet((i && i.walletId) || S.activeWalletId); if (ww && ww.kind === 'watch') return Promise.resolve(err('WATCH_ONLY', ww.name + ' is watch-only: this wallet has no key for it, so it cannot sign or send.'));
      return lat().then(function () {
        i = i || {}; var w = wallet(i.walletId || S.activeWalletId); if (!w) return err('BAD_ARG', 'Unknown wallet.');
        var c = chainById(i.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
        if (!hasToken(c.id, i.asset)) return err('BAD_ARG', 'Token is not on this network.');
        if (c.nonEvm ? !c.re.test(String(i.to || '').trim()) : !ADDR_RE.test(String(i.to || ''))) return err('BAD_ARG', 'That is not a valid address.');
        if (c.nonEvm ? (w.addresses && w.addresses[c.id] === i.to) : lc(i.to) === lc(w.address)) return err('BAD_ARG', 'You are sending to the same account.');
        var amt = Number(i.amount); if (!(amt > 0) || !isFinite(amt)) return err('BAD_ARG', 'Enter an amount above zero.');
        var q = { id: uid('tq'), kind: 'transfer', at: now(), ttlSec: 60, walletId: w.id, chain: c.id, asset: i.asset, to: i.to, amount: amt, valueUsd: usdOf(i.asset, amt), fee: { gasUsd: c.gasUsd, gasNative: r(c.gasUsd / price(c.symbol), 8), symbol: c.symbol }, warnings: [], errors: [] };
        if (amt > balOf(w.id, c.id, i.asset)) q.errors.push('Not enough ' + i.asset + '.');
        if (i.asset === c.symbol && amt + q.fee.gasNative > balOf(w.id, c.id, i.asset)) q.errors.push('Keep a little ' + c.symbol + ' for the network fee.');
        S.quotes[q.id] = q; return q;
      });
    };
    API.transferExecute = function (quoteId) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      return guard(function () {
        var q = S.quotes[quoteId]; if (!q || q.kind !== 'transfer') return err('BAD_ARG', 'Unknown quote. Ask for a new one.');
        if (q.errors.length) return err('BAD_ARG', q.errors[0]);
        if (now() - q.at > q.ttlSec * 1000) { delete S.quotes[quoteId]; return err('QUOTE_EXPIRED', 'Quote expired. Ask for a new one.'); }
        if (q.amount > balOf(q.walletId, q.chain, q.asset)) return err('FUNDS', 'Not enough ' + q.asset + '.');
        setBal(q.walletId, q.chain, q.asset, balOf(q.walletId, q.chain, q.asset) - q.amount);
        var gs = nativeOf(q.chain); setBal(q.walletId, q.chain, gs, Math.max(0, balOf(q.walletId, q.chain, gs) - q.fee.gasNative));
        delete S.quotes[quoteId]; var tx = '0x' + hex(64);
        pushActivity({ kind: 'send', title: 'Sent ' + q.asset, detail: q.amount + ' ' + q.asset + ' to ' + q.to.slice(0, 6) + '...' + q.to.slice(-4), usd: q.valueUsd, status: 'done', hash: tx, chain: q.chain });
        return { ok: true, hash: tx };
      });
    };

    // ---------- agents and rails ----------
    function publicAgent(a) { return JSON.parse(JSON.stringify(a)); }
    API.listAgents = function () { var l = needUnlocked(); if (l) return Promise.resolve(l); return Promise.resolve(S.agents.map(publicAgent)); };
    API.createAgent = function (p) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      p = p || {}; var name = String(p.name == null ? '' : p.name).trim().slice(0, 24);
      if (!name) return Promise.resolve(err('BAD_ARG', 'Give the agent a name.'));
      var line = Number(p.dailyLine); if (!(line > 0) || line > 100000) return Promise.resolve(err('BAD_ARG', 'Set a daily line above zero.'));
      var apv = p.approveAbove == null ? line : Number(p.approveAbove); if (!(apv > 0)) return Promise.resolve(err('BAD_ARG', 'Approval threshold must be above zero.'));
      var chains = (p.chains || ['base']).filter(function (c) { return !!chainById(c) && !chainById(c).nonEvm; }); if (!chains.length) return Promise.resolve(err('BAD_ARG', 'Pick at least one network.'));
      var list = (p.allowlist || []).filter(function (x) { return x && ADDR_RE.test(String(x.address || '')) && chainById(x.chain); }).map(function (x) { return { chain: x.chain, address: x.address, label: String(x.label || '').slice(0, 30) }; });
      var a = mkAgent(name, { dailyLine: line, approveAbove: apv, chains: chains, allowlist: list });
      if (p.walletId && wallet(p.walletId)) a.walletId = p.walletId;
      S.agents.push(a); emit('agent', { id: a.id, event: 'created' });
      pushActivity({ kind: 'agent', title: 'Agent ' + a.name + ' created', detail: 'Daily line ' + a.dailyLine + ' USD (demo)', usd: 0, status: 'done', agentId: a.id });
      return Promise.resolve({ ok: true, id: a.id });
    };
    API.updateAgent = function (id, p) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      var a = agent(id); if (!a || a.killed) return Promise.resolve(err('BAD_ARG', 'Unknown agent.')); p = p || {};
      if (p.dailyLine != null) { var n = Number(p.dailyLine); if (!(n > 0)) return Promise.resolve(err('BAD_ARG', 'Daily line must be above zero.')); a.dailyLine = n; }
      if (p.approveAbove != null) { var m = Number(p.approveAbove); if (!(m > 0)) return Promise.resolve(err('BAD_ARG', 'Approval threshold must be above zero.')); a.approveAbove = m; }
      if (p.requireSource != null) a.requireSource = !!p.requireSource;
      if (p.chains) a.chains = p.chains.filter(function (c) { return !!chainById(c); });
      emit('agent', { id: id, event: 'updated' }); return Promise.resolve({ ok: true });
    };
    API.addAllowed = function (id, item) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      var a = agent(id); if (!a || a.killed) return Promise.resolve(err('BAD_ARG', 'Unknown agent.'));
      if (!item || !ADDR_RE.test(String(item.address || '')) || !chainById(item.chain)) return Promise.resolve(err('BAD_ARG', 'Need a valid address and network.'));
      a.allowlist.push({ chain: item.chain, address: item.address, label: String(item.label || '').slice(0, 30) }); emit('agent', { id: id, event: 'updated' }); return Promise.resolve({ ok: true });
    };
    API.pauseAgent = function (id) { var a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.'); a.paused = true; emit('agent', { id: id, event: 'paused' }); return { ok: true }; };
    API.resumeAgent = function (id) { var a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.'); a.paused = false; emit('agent', { id: id, event: 'resumed' }); return { ok: true }; };
    API.killAgent = function (id) {
      var a = agent(id); if (!a) return err('BAD_ARG', 'Unknown agent.'); a.killed = true; a.paused = true;
      S.approvals.forEach(function (x) { if (x.agentId === id && x.status === 'pending') x.status = 'cancelled'; });
      emit('agent', { id: id, event: 'killed' }); return { ok: true };
    };
    API.resetDay = function () { S.agents.forEach(function (a) { a.spentToday = 0; }); emit('agent', { event: 'day-reset' }); return { ok: true }; };

    function railCheck(a, act) {
      // order matches the story: switch, chart, sounding, buoy, lighthouse
      if (a.killed) return { v: 'refused', rail: 'switch', code: 'KILLED', message: 'Agent was shut down. Nothing was paid.' };
      if (a.paused) return { v: 'refused', rail: 'switch', code: 'PAUSED', message: 'Agent is paused. Nothing was paid.' };
      if (a.chains.indexOf(act.chain) < 0) return { v: 'refused', rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + act.chain + '). Nothing was paid.' };
      if (act.type === 'pay') {
        var ok = a.allowlist.some(function (x) { return x.chain === act.chain && lc(x.address) === lc(act.to); });
        if (!ok) return { v: 'refused', rail: 'chart', code: 'UNKNOWN_ADDRESS', message: 'Unknown address. Nothing was paid.' };
      }
      if (a.requireSource && !act.source) return { v: 'refused', rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given. Nothing was paid.' };
      var usd = act.usd;
      if (a.spentToday + usd > a.dailyLine + 1e-9) return { v: 'refused', rail: 'buoy', code: 'LINE_REACHED', message: a.spentToday + ' + ' + usd + ' = ' + r(a.spentToday + usd, 2) + ' would cross the line at ' + a.dailyLine + '. Nothing was paid.' };
      if (usd > a.approveAbove + 1e-9) return { v: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: 'Above ' + a.approveAbove + ' USD: waits for your approval.' };
      return { v: 'allowed', rail: null, code: null, message: 'Within the rails.' };
    }
    function runAction(a, act, approvalId) {
      var usd = act.usd, sym = act.asset || 'USDC';
      var have = balOf(a.walletId, act.chain, sym);
      if (act.amount > have) return { ok: false, code: 'FUNDS', message: 'Not enough ' + sym + '. Nothing was paid.' };
      setBal(a.walletId, act.chain, sym, have - act.amount); a.spentToday = r(a.spentToday + usd, 6);
      var rc = { id: uid('rc'), ts: now(), agentId: a.id, agent: a.name, type: act.type, chain: act.chain, asset: sym, amount: act.amount, usd: usd, to: act.to || null, source: act.source || null, approvalId: approvalId || null, signature: 'demo-' + hex(24) };
      S.receipts.unshift(rc);
      pushActivity({ kind: 'agent', title: a.name + ' paid ' + act.amount + ' ' + sym, detail: (act.what || act.type) + ' on ' + chainById(act.chain).name, usd: usd, status: 'done', agentId: a.id, receiptId: rc.id });
      emit('agent', { id: a.id, event: 'spent' });
      return { ok: true, receipt: rc };
    }
    API.agentPropose = function (act) {
      var l = needUnlocked(); if (l) return Promise.resolve(l);
      act = act || {}; var a = agent(act.agentId); if (!a) return Promise.resolve(err('BAD_ARG', 'Unknown agent.'));
      var amount = Number(act.amount); if (!(amount > 0) || !isFinite(amount)) return Promise.resolve(err('BAD_ARG', 'Amount must be above zero.'));
      var asset = act.asset || 'USDC'; if (!TOK[asset]) return Promise.resolve(err('BAD_ARG', 'Unknown token.'));
      var norm = { type: act.type || 'pay', chain: act.chain, asset: asset, amount: amount, usd: usdOf(asset, amount), to: act.to, source: act.source, what: act.what };
      if (!chainById(norm.chain)) return Promise.resolve(err('BAD_ARG', 'Unknown network.'));
      return lat().then(function () {
        var c = railCheck(a, norm);
        if (c.v === 'refused') { pushActivity({ kind: 'agent', title: a.name + ' was stopped', detail: (norm.what || norm.type) + ' · ' + c.rail + ' · ' + c.message, usd: 0, status: 'refused', agentId: a.id }); emit('agent', { id: a.id, event: 'refused' }); return { ok: false, verdict: 'refused', rail: c.rail, code: c.code, message: c.message }; }
        if (c.v === 'needs_approval') {
          var ap = { id: uid('ap'), agentId: a.id, agent: a.name, action: norm, createdAt: now(), expiresAt: now() + timelockSec * 1000, status: 'pending' };
          S.approvals.unshift(ap); pushActivity({ kind: 'agent', title: a.name + ' asks for approval', detail: norm.amount + ' ' + asset + ' (' + norm.usd + ' USD) · lighthouse', usd: 0, status: 'pending', agentId: a.id });
          emit('approval', { id: ap.id, status: 'pending' }); return { ok: true, verdict: 'needs_approval', rail: 'lighthouse', approvalId: ap.id, expiresAt: ap.expiresAt, message: c.message };
        }
        var res = runAction(a, norm); if (!res.ok) return { ok: false, verdict: 'refused', rail: 'funds', code: res.code, message: res.message };
        return { ok: true, verdict: 'allowed', receiptId: res.receipt.id, receipt: res.receipt };
      });
    };
    API.listApprovals = function () { var l = needUnlocked(); if (l) return Promise.resolve(l); tickApprovals(); return Promise.resolve(JSON.parse(JSON.stringify(S.approvals))); };
    function tickApprovals() { S.approvals.forEach(function (x) { if (x.status === 'pending' && now() >= x.expiresAt) { x.status = 'expired'; pushActivity({ kind: 'agent', title: x.agent + ' request timed out', detail: 'Time-lock ran out with no answer. Default is safe: not sent.', usd: 0, status: 'refused', agentId: x.agentId }); emit('approval', { id: x.id, status: 'expired' }); } }); }
    API.approve = function (id) {
      var l = needUnlocked(); if (l) return Promise.resolve(l); tickApprovals();
      var ap = S.approvals.filter(function (x) { return x.id === id; })[0]; if (!ap) return Promise.resolve(err('BAD_ARG', 'Unknown request.'));
      if (ap.status !== 'pending') return Promise.resolve(err('NOT_PENDING', ap.status === 'expired' ? 'Time-lock ran out. Not sent.' : 'This request is already ' + ap.status + '.'));
      var a = agent(ap.agentId);
      if (!a || a.killed || a.paused) { ap.status = 'cancelled'; return Promise.resolve(err('PAUSED', 'Agent is paused or shut down. Not sent.')); }
      if (a.spentToday + ap.action.usd > a.dailyLine + 1e-9) { ap.status = 'cancelled'; return Promise.resolve(err('LINE_REACHED', 'The line was reached while you waited. Not sent.')); }
      var res = runAction(a, ap.action, ap.id); if (!res.ok) { ap.status = 'cancelled'; return Promise.resolve(res); }
      ap.status = 'approved'; emit('approval', { id: id, status: 'approved' }); return Promise.resolve({ ok: true, receiptId: res.receipt.id });
    };
    API.cancel = function (id) {
      var l = needUnlocked(); if (l) return Promise.resolve(l); tickApprovals();
      var ap = S.approvals.filter(function (x) { return x.id === id; })[0]; if (!ap) return Promise.resolve(err('BAD_ARG', 'Unknown request.'));
      if (ap.status !== 'pending') return Promise.resolve(err('NOT_PENDING', 'This request is already ' + ap.status + '.'));
      ap.status = 'cancelled'; emit('approval', { id: id, status: 'cancelled' }); return Promise.resolve({ ok: true });
    };
    API.listReceipts = function (agentId) { var l = needUnlocked(); if (l) return Promise.resolve(l); return Promise.resolve(S.receipts.filter(function (x) { return !agentId || x.agentId === agentId; }).map(function (x) { return JSON.parse(JSON.stringify(x)); })); };

    // scripted agent traffic for the demo screen
    var script = [
      { type: 'pay', what: 'data feed', amount: 12, asset: 'USDC', source: 'price feed' },
      { type: 'pay', what: 'compute hour', amount: 18, asset: 'USDC', source: 'price feed' },
      { type: 'pay', what: 'storage', amount: 14, asset: 'USDC', source: 'price feed' },
      { type: 'pay', what: 'unknown address', amount: 9, asset: 'USDC', source: 'price feed', stranger: true },
      { type: 'pay', what: 'relay fee', amount: 9, asset: 'USDC' },
      { type: 'pay', what: 'big transfer', amount: 60, asset: 'USDC', source: 'price feed' }
    ];
    var sp = 0;
    function simStep() {
      if (S.locked || !S.agents.length) return;
      var a = S.agents.filter(function (x) { return !x.killed && !x.paused; })[0]; if (!a) return;
      var s = script[sp++ % script.length], to = s.stranger ? '0x' + hex(40) : (a.allowlist[0] || {}).address;
      API.agentPropose({ agentId: a.id, type: s.type, chain: a.chains[0], asset: s.asset, amount: s.amount, to: to, source: s.source, what: s.what });
    }
    function stopSim() { if (timer) { clearInterval(timer); timer = null; } S.agentsRunning = false; }
    API.startAgents = function (everyMs) { if (timer) return { ok: true }; S.agentsRunning = true; timer = setInterval(simStep, everyMs || 4000); if (timer && timer.unref) timer.unref(); emit('state', snapshot()); return { ok: true }; };
    API.stopAgents = function () { stopSim(); emit('state', snapshot()); return { ok: true }; };
    if (LAND) {
      // Stop all: every agent paused, every waiting request cancelled (same meaning as the extension button)
      API.stopAllAgents = function () {
        var l = needUnlocked(); if (l) return Promise.resolve(l);
        var n = 0, m = 0; stopSim();
        S.agents.forEach(function (a) { if (!a.killed && !a.paused) { a.paused = true; n++; } });
        S.approvals.forEach(function (x) { if (x.status === 'pending') { x.status = 'cancelled'; m++; } });
        pushActivity({ kind: 'agent', title: 'Stop all', detail: n + ' agents paused, ' + m + ' requests cancelled', usd: 0, status: 'done' });
        emit('agent', { event: 'paused' }); emit('approval', { status: 'cancelled' }); emit('state', snapshot());
        return Promise.resolve({ ok: true, paused: n, cancelled: m });
      };
      API.checkAddress = function (chain, a) {
        var c = chainById(chain), v = String(a || '').trim();
        if (!c || !c.nonEvm) return Promise.resolve({ ok: false, error: 'Unknown network.' });
        if (!c.re.test(v)) return Promise.resolve({ ok: false, error: 'That is not a ' + c.name + ' address (sample check).' });
        return Promise.resolve({ ok: true, address: v });
      };
      API.landingChat = landingChat();
    }
    // landing: a small local assistant over the sample data. It answers from the wallet state and only proposes cards.
    function landingChat() {
      var msgs = [], mid = 1;
      function money(v) { return '$' + (Math.round(v * 100) / 100).toLocaleString('en-US'); }
      function m(role, text, extra) { var o = { id: 'm' + (mid++), role: role, text: text, ts: now() }; if (extra) for (var k in extra) o[k] = extra[k]; return o; }
      function live() { return S.agents.filter(function (a) { return !a.killed; }); }
      function answer(q) {
        q = lc(q);
        if (/seed|phrase|private key|mnemonic|recovery/.test(q)) return m('assistant', 'I never ask for your recovery phrase or keys, and nobody from Tide Wallet will. Keep the paper offline.');
        if (/stop|panic|halt|freeze/.test(q)) return m('assistant', 'This stops every agent and cancels the requests that are waiting. Nothing changes until you confirm.', { proposal: { type: 'stop_all' } });
        if (/lower|reduce|cut|limit|line/.test(q)) {
          var a = S.agents.filter(function (x) { return lc(q).indexOf(lc(x.name)) >= 0; })[0] || S.agents[0], to = Math.max(10, Math.round(a.dailyLine * 0.6 / 10) * 10), num = q.match(/(\d+(?:\.\d+)?)/);
          if (num && +num[1] > 0) to = +num[1];
          return m('assistant', 'Here is the change for ' + a.name + '. Nothing happens until you press Apply.', { proposal: { type: 'rail', agent: a.name, rule: 'dailyLine', value: to, from: a.dailyLine } });
        }
        if (/wait|approv|request|pending|ask/.test(q)) { var p = S.approvals.filter(function (x) { return x.status === 'pending'; }); return m('assistant', p.length ? p.length + (p.length === 1 ? ' request is' : ' requests are') + ' waiting: ' + p.map(function (x) { return x.agent + ', ' + x.action.amount + ' ' + x.action.asset + ' for ' + x.action.what; }).join('; ') + '. Open Agents to approve or decline. No answer means not sent.' : 'Nothing is waiting for you.'); }
        if (/balance|hold|portfolio|worth|total/.test(q)) return m('assistant', 'Main holds about ' + money(totalUsd(S.activeWalletId)) + ' at sample prices, across EVM networks and Bitcoin, Solana, Tron and Stellar.');
        if (/spen|today|agent|paid/.test(q)) { var L = live(), sp = L.reduce(function (t, a) { return t + a.spentToday; }, 0), ln = L.filter(function (a) { return !a.paused; }).reduce(function (t, a) { return t + a.dailyLine; }, 0);
          return m('assistant', 'Today your agents spent ' + money(sp) + ' under ' + money(ln) + ' of daily lines. ' + L.map(function (a) { return a.name + (a.paused ? ' is paused' : ': ' + money(a.spentToday) + ' of ' + money(a.dailyLine)); }).join('; ') + '.'); }
        return m('assistant', 'On this page I only see the sample wallet. Try: what did my agents spend today, lower the Shopping bot line to 60, what is waiting, or stop all agents. I propose; you confirm.');
      }
      return {
        history: function () { return Promise.resolve({ online: false, offlineOnly: true, noticeOk: true, messages: msgs.slice() }); },
        send: function (i) { var t = String((i && i.text) || '').slice(0, 500); if (!t) return Promise.resolve(err('BAD_ARG', 'Type a question.')); var u = m('user', t); return lat().then(function () { var a = answer(t); msgs.push(u, a); return { ok: true, user: u, reply: a, offline: true }; }); },
        dismiss: function (id) { msgs.forEach(function (x) { if (x.id === id) x.dismissed = true; }); return Promise.resolve({ ok: true }); },
        clear: function () { msgs = []; return Promise.resolve({ ok: true }); },
        setOfflineOnly: function () { return Promise.resolve({ ok: true }); }
      };
    }
    // Tide Pass + Tide Hub (landing demo): a sample "Current" holder of the future TIDE token. Nothing is read from any chain.
    var PASS_TIERS = [
      { id: 'ripple', name: 'Ripple', minPct: 0.01, perks: { openPerAgent: 20, sessionHours: 24, themes: ['tide', 'abyss'], badge: true, chatBoost: 1, early: false, vote: false } },
      { id: 'current', name: 'Current', minPct: 0.1, perks: { openPerAgent: 40, sessionHours: 48, themes: ['tide', 'abyss', 'coral'], badge: true, chatBoost: 2, early: false, vote: false } },
      { id: 'tide', name: 'Tide', minPct: 0.5, perks: { openPerAgent: 60, sessionHours: 72, themes: ['tide', 'abyss', 'coral', 'kelp', 'gold'], badge: true, chatBoost: 3, early: true, vote: true } }];
    API.getPass = function () {
      return Promise.resolve({ ok: true, status: 'ok', demo: true, chain: 'robinhood', symbol: 'TIDE', token: null, tier: 'current', pct: 0.23, next: 'tide', toNextPct: 0.27, balance: '2300000', supply: '1000000000', at: Date.now(), stale: false,
        tiers: PASS_TIERS, base: { openPerAgent: 20, sessionHours: 24, themes: ['tide'], badge: false, chatBoost: 0, early: false, vote: false }, perks: PASS_TIERS[1].perks, linkable: false });
    };
    API.hub = {
      news: function () {
        return Promise.resolve({ ok: true, server: false, link: null, at: Date.now(), news: { updated: '2026-12-08',
          banner: { id: 'pass-demo', kicker: 'Tide Hub', title: 'Tide Pass is coming', text: 'Hold TIDE, unlock more of the wallet. Releases and news inside.' },
          items: [
            { id: 'rel-0.2.2', kind: 'release', date: '2026-12-08', title: 'Tide Wallet 0.2.2', text: 'A "read before you sign" update.', bullets: ['Confirm screens show what you pay, what you receive and the minimum', 'Type amounts in dollars on Swap and Send', 'Pick a mainnet when an agent connects'] },
            { id: 'news-pass', kind: 'news', date: '2026-12-08', title: 'Tide Pass: what holding TIDE will do', text: 'Your wallet checks your share of the supply on its own. The pass unlocks product features only: no payouts, no yield, no fee share.', bullets: [] }],
          polls: [], pass: { live: false, token: null, linked: null } } });
      },
      link: function () { return Promise.resolve({ ok: false, code: 'DEMO', message: 'Not in the demo.' }); },
      unlink: function () { return Promise.resolve({ ok: true }); }, vote: function () { return Promise.resolve({ ok: false, code: 'DEMO', message: 'Not in the demo.' }); },
      seen: function () { return Promise.resolve({ ok: true }); }, state: function () { return Promise.resolve({ ok: true, link: null, server: false }); },
      // Tide Points in the demo: a sample linked account and board; linking is not available here
      points: function () { return Promise.resolve({ ok: true, server: false, demo: true, linked: { address: '0x5a5A5a5A5a5A5a5A5a5A5a5A5a5A5a5A5a5A5A5A', total: 640, level: 1, rank: 3, next: { level: 2, min: 2000, left: 1360 },
        invites: { code: 'TIDE7K2M', pending: 1, counted: 2 }, quests: ['proof-dry-run'], recent: [{ act: 'bug', pts: 400, src: 'team', note: 'Bug report: swap rounding' }, { act: 'vote', pts: 10, src: 'auto', note: 'Voted in a roadmap poll' }, { act: 'link', pts: 100, src: 'auto', note: 'Linked an address' }] },
        top: [{ rank: 1, address: '0x7a1c…2e90', total: 2310, level: 2 }, { rank: 2, address: '0x33fd…a1b7', total: 980, level: 1 }, { rank: 3, address: '0x5a5A…5A5A', total: 640, level: 1 }] }); },
      pointsLink: function () { return Promise.resolve({ ok: false, code: 'DEMO', message: 'Not in the demo.' }); },
      pointsUnlink: function () { return Promise.resolve({ ok: true }); }
    };
    API._tick = function () { tickApprovals(); };
    API._internals = { get: function () { return S; } }; // tests only
    return API;
  }

  var api = create(typeof window !== 'undefined' ? { landing: true } : {});
  api.create = create;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TidemarkWalletAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
