// Mainnet prices from DefiLlama (coins.llama.fi) and token registry checks. No network: DefiLlama and RPC are fakes.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine, llamaCoin, llamaCoins, llamaUrls, llamaSane, parseLlama, cleanLlama, LLAMA_ORIGIN, LLAMA_CHUNK, DEPEG } from '../src/core/engine.js';
import { CHAINS, TOKENS, LIVE_CHAINS } from '../src/core/chains.js';

const PHRASE = 'test test test test test test test test test test test junk';
const PHRASE2 = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
const PW = 'correct horse 1';
const MAINNETS = CHAINS.filter(c => !c.testnet);

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
// RPC without pools (the quote fails), balances from bal (the same answer for any network)
function rpcOf(bal) {
  return () => ({
    getChainId: async () => 1, getBalance: async () => bal, readContract: async () => bal,
    multicall: async ({ contracts }) => contracts.map(() => ({ status: 'success', result: bal })),
    simulateContract: async () => { throw new Error('no pool'); }
  });
}
// fake DefiLlama: price per coin from table (else no record), 24h from pct; down = the network does not answer
function fakeLlama(table = {}, pct = {}) {
  const st = { urls: [], opts: [], down: false };
  st.fetch = async (url, o) => {
    st.urls.push(url); st.opts.push(o);
    if (st.down) throw new Error('fetch failed');
    const u = new URL(url), m = u.pathname.match(/^\/(prices\/current|percentage)\/(.+)$/), coins = {};
    for (const id of decodeURIComponent(m[2]).split(',')) {
      const k = id.toLowerCase();
      if (m[1] === 'percentage') { if (pct[k] != null) coins[id] = pct[k]; }
      else if (table[k]) coins[id] = { price: table[k][0], symbol: 'X', timestamp: 1_764_000_000 - 60, ...(table[k][1] === undefined ? { confidence: 0.99 } : table[k][1] === null ? {} : { confidence: table[k][1] }) };
    }
    const body = JSON.stringify({ coins });
    return { ok: true, status: 200, text: async () => body };
  };
  return st;
}
async function setup(o = {}) {
  const store = mem(), session = mem(); let t = 1_764_000_000_000;
  const E = createEngine({ store, session, rpc: rpcOf(o.bal ?? 0n), now: () => t, kdfIterations: 1000, ...o });
  return { E, store, clock: { add: ms => { t += ms; }, get: () => t } };
}
const coin = (cid, sym) => llamaCoin(CHAINS.find(c => c.id === cid), TOKENS[cid].find(t => t.symbol === sym)).toLowerCase();

test('llama: coin ids — natives via coingecko id, tokens via chain:address, test networks never', () => {
  const eth = CHAINS.find(c => c.id === 'ethereum'), bs = CHAINS.find(c => c.id === 'base-sepolia');
  assert.equal(llamaCoin(eth, TOKENS.ethereum[0]), 'coingecko:ethereum');
  assert.equal(llamaCoin(eth, TOKENS.ethereum.find(t => t.symbol === 'USDC')), 'ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48');
  for (const t of TOKENS['base-sepolia']) assert.equal(llamaCoin(bs, t), null);
  for (const c of MAINNETS) assert.ok(llamaCoin(c, TOKENS[c.id][0]), 'native coin of ' + c.id + ' has a DefiLlama id');
  const all = llamaCoins();
  assert.ok(all.length > 250 && all.every(x => !/sepolia/i.test(x)));
  assert.deepEqual(all, [...new Set(all)].sort(), 'sorted, no repeats');
  const u = llamaUrls(all);
  assert.equal(u.length, Math.ceil(all.length / LLAMA_CHUNK));
  assert.ok(u.every(x => x.prices.startsWith(LLAMA_ORIGIN + '/prices/current/') && x.pct.startsWith(LLAMA_ORIGIN + '/percentage/') && x.pct.endsWith('?period=24h') && x.prices.length < 4000));
});

test('llama: the request does not depend on balances or account, and carries no wallet address', async () => {
  const runs = [];
  for (const [phrase, bal] of [[PHRASE, 0n], [PHRASE2, 10n ** 20n]]) {
    const L = fakeLlama();
    const { E } = await setup({ priceFetch: L.fetch, bal });
    await E.importVault(phrase, PW);
    const b = await E.getBalances(); assert.ok(Array.isArray(b.assets));
    if (bal) assert.ok(b.assets.length > 10, 'second wallet holds many coins'); else assert.equal(b.assets.length, 0);
    await E.getPrices();
    const addrs = (await E.listWallets()).map(w => w.address.toLowerCase());
    for (const u of L.urls) for (const a of addrs) { assert.ok(!u.toLowerCase().includes(a.slice(2)), 'wallet address in URL'); }
    assert.ok(L.opts.every(o => o.credentials === 'omit' && o.referrerPolicy === 'no-referrer' && !o.body && !o.headers), 'no cookies, no referrer, no body');
    assert.ok(L.urls.every(u => new URL(u).origin === LLAMA_ORIGIN));
    runs.push(L.urls);
  }
  assert.deepEqual(runs[0], runs[1], 'same URLs for an empty and a full wallet');
  assert.equal(runs[0].length, 2 * llamaUrls(llamaCoins()).length, 'one batch per chunk: prices + 24h');
});

test('llama: mainnet price and 24h from DefiLlama, cached 60 s; test networks keep peg/pool and never ask DefiLlama for their coins', async () => {
  const L = fakeLlama({ 'coingecko:ethereum': [1650.5], [coin('ethereum', 'LINK')]: [14.2] }, { 'coingecko:ethereum': -1.18, [coin('ethereum', 'LINK')]: 2.5 });
  const { E, clock } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
  let r = await E.getPrices();
  assert.deepEqual(r.prices.ethereum.ETH, { usd: 1650.5, ch24: -1.18, src: 'llama', at: 1_764_000_000_000 - 60000, stale: false });
  assert.equal(r.prices.base.ETH.src, 'llama'); assert.equal(r.prices.arbitrum.ETH.usd, 1650.5);   // ETH on all networks is one coin, coingecko:ethereum
  assert.equal(r.prices.ethereum.LINK.usd, 14.2); assert.equal(r.prices.ethereum.LINK.ch24, 2.5);
  assert.equal(r.prices.ethereum.UNI.usd, null);                                               // not at DefiLlama and not native -> "—"
  assert.deepEqual(r.prices['base-sepolia'].USDC, { usd: 1, ch24: null, src: 'peg' });
  assert.notEqual(r.prices['base-sepolia'].ETH.src, 'llama'); assert.notEqual(r.prices.sepolia.ETH.src, 'llama');
  assert.ok(L.urls.every(u => !/sepolia/i.test(u) && !u.includes('0x036CbD53842c5426634e7929541eC2318f3dCF7e') && !u.includes('0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238')), 'test USDC never asked');
  const n = L.urls.length; clock.add(30000); await E.getPrices(); assert.equal(L.urls.length, n, 'cached within 60 s');
  clock.add(31000); await E.getPrices(); assert.equal(L.urls.length, 2 * n, 'asked again after 60 s');
});

test('llama: test networks only (no mainnets) -> DefiLlama is never called', async () => {
  const L = fakeLlama({ 'coingecko:ethereum': [1650] });
  const keep = CHAINS.splice(0, CHAINS.length, ...CHAINS.filter(c => c.testnet));
  try {
    const { E } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
    const r = await E.getPrices();
    assert.equal(L.urls.length, 0); assert.equal(r.prices['base-sepolia'].USDC.src, 'peg');
  } finally { CHAINS.splice(0, CHAINS.length, ...keep); }
});

test('llama: depeg rule — official USDC stays $1 within 2 %, shows the real price beyond', async () => {
  const usdc = coin('ethereum', 'USDC');
  for (const [p, expect] of [[0.9995, 'peg'], [0.985, 'peg'], [0.97, 'llama'], [1.05, 'llama']]) {
    const L = fakeLlama({ [usdc]: [p] }, { [usdc]: -0.4 });
    const { E } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
    const u = (await E.getPrices()).prices.ethereum.USDC;
    assert.equal(u.src, expect, String(p));
    if (expect === 'peg') { assert.equal(u.usd, 1); assert.equal(u.ch24, -0.4); } else { assert.equal(u.usd, p); assert.equal(u.depeg, true); }
  }
  assert.equal(DEPEG, 0.02);
  // a depeg outside PRICE_BAND (0.9–1.1) is a suspicious price, dropped: peg stays
  const L = fakeLlama({ [usdc]: [0.5] }); const { E } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
  assert.equal((await E.getPrices()).prices.ethereum.USDC.src, 'peg');
});

test('llama: sanity — confidence < 0.9, zero/negative and out-of-band prices are dropped', async () => {
  assert.equal(llamaSane('LINK', 14, 0.5).why, 'low_confidence');
  assert.equal(llamaSane('LINK', 14, 0.9).usd, 14);
  assert.equal(llamaSane('LINK', 14, null).usd, 14, 'no confidence field -> accepted');
  assert.equal(llamaSane('LINK', 0, 0.99).why, 'bad_price');
  assert.equal(llamaSane('LINK', -3, 0.99).why, 'bad_price');
  assert.equal(llamaSane('LINK', NaN, 0.99).why, 'bad_price');
  assert.equal(llamaSane('ETH', 50, 0.99).why, 'absurd');
  assert.equal(llamaSane('WETH', 90000, 0.99).why, 'absurd');
  assert.equal(llamaSane('USDT', 1.3, 0.99).why, 'absurd');
  const L = fakeLlama({ 'coingecko:ethereum': [1650, 0.4], [coin('ethereum', 'LINK')]: [-1], [coin('ethereum', 'DAI')]: [1, null] });
  const { E } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
  const r = await E.getPrices();
  assert.notEqual(r.prices.ethereum.ETH.src, 'llama', 'low confidence ETH is not shown');
  assert.equal(r.prices.ethereum.LINK.usd, null); assert.equal(r.prices.ethereum.LINK.why, 'bad_price');
  assert.equal(r.prices.ethereum.DAI.usd, 1); assert.equal(r.prices.ethereum.DAI.src, 'llama');
});

test('llama: network error -> last known prices marked stale; nothing known -> «—»', async () => {
  const link = coin('ethereum', 'LINK');
  const L = fakeLlama({ [link]: [14] }, { [link]: 1 });
  const { E, store, clock } = await setup({ priceFetch: L.fetch }); await E.importVault(PHRASE, PW);
  let r = await E.getPrices(); assert.equal(r.prices.ethereum.LINK.stale, false);
  const saved = (await store.get(['tm.llamaPrices']))['tm.llamaPrices'];
  assert.ok(saved && Number.isFinite(saved.at) && saved.coins[link].usd === 14, 'last known prices saved with a timestamp');
  assert.ok(!JSON.stringify(saved).toLowerCase().includes('f39fd6e51aad88f6f4ce6ab8827279cfffb92266'), 'no wallet address stored with prices');
  L.down = true; clock.add(61000);
  r = await E.getPrices(); assert.equal(r.prices.ethereum.LINK.usd, 14); assert.equal(r.prices.ethereum.LINK.stale, true);
  // a new service worker start: memory is empty, storage is not
  const E2 = createEngine({ store, session: mem(), rpc: rpcOf(0n), now: () => clock.get(), kdfIterations: 1000, priceFetch: L.fetch });
  const r2 = await E2.getPrices(); assert.equal(r2.prices.ethereum.LINK.usd, 14); assert.equal(r2.prices.ethereum.LINK.stale, true);
  // nothing known and the network is silent: no price
  const L3 = fakeLlama(); L3.down = true;
  const { E: E3 } = await setup({ priceFetch: L3.fetch }); await E3.importVault(PHRASE, PW);
  const r3 = await E3.getPrices(); assert.equal(r3.ok, true); assert.equal(r3.prices.ethereum.LINK.usd, null); assert.equal(r3.prices.ethereum.USDC.src, 'peg');
});

test('llama: untrusted answers are cleaned (keys, numbers, stored copy)', () => {
  const p = parseLlama({ coins: { 'coingecko:ethereum': { price: '1650', timestamp: 1, confidence: 0.99 }, 'bad key!': { price: 1 }, 'ethereum:0xAbC': { price: 'x' } } }, { coins: { 'COINGECKO:ETHEREUM': 1.234 } }, 5000);
  assert.deepEqual(p['coingecko:ethereum'], { usd: 1650, conf: 0.99, ts: 1000, ch24: 1.23 });
  assert.equal(p['bad key!'], undefined); assert.equal(p['ethereum:0xabc'].usd, null);
  assert.equal(cleanLlama({ at: 'x', coins: {} }), null);
  assert.deepEqual(cleanLlama({ at: 1, coins: { 'a:b': { usd: 2, ts: 1 }, 'zz': { usd: 1, ts: 1 } } }), { at: 1, coins: { 'a:b': { usd: 2, conf: null, ts: 1, ch24: null } } });
});

test('manifest: CSP connect-src = RPC hosts + non-EVM nodes + coins.llama.fi (chat proxy added only at build); no host_permissions', () => {
  const man = JSON.parse(fs.readFileSync(new URL('../static/manifest.json', import.meta.url), 'utf8'));
  const rpc = [...new Set(LIVE_CHAINS.flatMap(c => [c.rpc, ...(c.rpcFallback || [])]).map(u => new URL(u).origin))];
  const connect = man.content_security_policy.extension_pages.match(/connect-src ([^;]*)/)[1].trim().split(/\s+/);
  assert.deepEqual([...connect].sort(), [...rpc, LLAMA_ORIGIN].sort());
  assert.deepEqual(man.host_permissions, [], 'no host_permissions in the source manifest (v0.2.7): network reach = CSP connect-src');
  const b = fs.readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
  assert.match(b, /export const EXTRA_HOSTS = \['https:\/\/coins\.llama\.fi'\];/, 'build.mjs: explicit list of non-RPC hosts');
  const dist = new URL('../dist/manifest.json', import.meta.url);
  if (fs.existsSync(dist)) {                                                   // after node build.mjs (dev): + CHAT_PROXY in CSP, + localhost in host_permissions
    const d = JSON.parse(fs.readFileSync(dist, 'utf8')), dc = d.content_security_policy.extension_pages.match(/connect-src ([^;]*)/)[1].trim().split(/\s+/);
    const extra = dc.filter(h => !rpc.includes(h));
    assert.ok(extra.includes(LLAMA_ORIGIN) && extra.every(h => h === LLAMA_ORIGIN || /^https?:\/\//.test(h)) && extra.length <= 2, extra.join(' '));
  }
});

test('registry: every mainnet token has a source and a live-check mark', () => {
  const reg = JSON.parse(fs.readFileSync(new URL('../src/core/registry.json', import.meta.url), 'utf8'));
  assert.match(String(reg.verifiedAt), /^\d{4}-\d{2}-\d{2}$/);
  for (const c of MAINNETS) for (const raw of (reg.chains[c.id] || [])) {
    assert.ok(typeof raw.source === 'string' && raw.source.length > 5 && raw.source !== 'unknown', c.id + ' ' + raw.symbol + ': source');
    assert.match(String(raw.verified), /^\d{4}-\d{2}-\d{2}$/, c.id + ' ' + raw.symbol + ': verified');
    assert.match(raw.address, /^0x[0-9a-fA-F]{40}$/);
  }
  for (const c of MAINNETS) if (c.usdc) assert.ok(/circle/i.test(c.usdc.source), c.id + ' USDC source');
});
