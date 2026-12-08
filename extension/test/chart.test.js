// Token page price chart: DefiLlama /chart (coins.llama.fi). No network: DefiLlama is a fake.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, chartPlan, chartUrl, parseChart, CHART_RANGES, CHART_ALL_START, CHART_MAX_POINTS, LLAMA_ORIGIN } from '../src/core/engine.js';
import { CHAINS, TOKENS } from '../src/core/chains.js';

const PHRASE = 'test test test test test test test test test test test junk';
const PW = 'correct horse 1';
const T0 = 1_764_000_000_000;

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const rpc = () => ({ getChainId: async () => 1, getBalance: async () => 10n ** 18n, readContract: async () => 10n ** 18n, multicall: async ({ contracts }) => contracts.map(() => ({ status: 'success', result: 10n ** 18n })), simulateContract: async () => { throw new Error('no pool'); } });
// fake DefiLlama /chart: a gentle wave from `start`, `span` points every `period`; down = no answer; conf = confidence field
function fakeChart(o = {}) {
  const st = { urls: [], opts: [], down: false, conf: 0.99 };
  const SEC = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '2w': 1209600 };
  st.fetch = async (url, op) => {
    st.urls.push(url); st.opts.push(op);
    if (st.down) throw new Error('fetch failed');
    const u = new URL(url), m = u.pathname.match(/^\/chart\/(.+)$/);
    if (!m) return { ok: true, status: 200, text: async () => JSON.stringify({ coins: {} }) };
    const id = decodeURIComponent(m[1]), start = +u.searchParams.get('start'), span = +u.searchParams.get('span'), sec = SEC[u.searchParams.get('period')];
    const prices = []; for (let i = 0; i < span; i++) prices.push({ timestamp: start + i * sec, price: 100 + 5 * Math.sin(i / 4) });
    const body = JSON.stringify({ coins: { [id]: { symbol: 'X', confidence: st.conf, prices } } });
    return { ok: true, status: 200, text: async () => body };
  };
  return st;
}
async function setup(o = {}) {
  let t = T0; const E = createEngine({ store: mem(), session: mem(), rpc, now: () => t, kdfIterations: 1000, ...o });
  return { E, clock: { add: ms => { t += ms; } } };
}

test('chart: range -> period/span mapping, start rounded to the period, at most 500 points', () => {
  const exp = { '1D': ['15m', 96, 900], '1W': ['1h', 168, 3600], '1M': ['4h', 180, 14400], '3M': ['1d', 90, 86400], '1Y': ['1d', 365, 86400] };
  for (const [r, [period, span, sec]] of Object.entries(exp)) {
    const p = chartPlan(r, T0);
    assert.equal(p.period, period, r); assert.equal(p.span, span + 1, r);
    assert.equal(p.start % sec, 0, r + ' start on a period boundary');
    assert.ok(T0 / 1000 - p.start >= span * sec && T0 / 1000 - p.start < (span + 1) * sec, r + ' covers the range');
  }
  const all = chartPlan('All', T0);
  assert.equal(all.period, '2w'); assert.equal(all.start, CHART_ALL_START); assert.ok(all.span > 200 && all.span <= CHART_MAX_POINTS);
  assert.equal(chartPlan('All', T0 + 50 * 365 * 864e5).span, CHART_MAX_POINTS, 'capped at the DefiLlama maximum');
  assert.equal(chartPlan('5Y', T0), null);
  assert.equal(chartPlan('1D', T0).ttl, 60000); assert.equal(chartPlan('1W', T0).ttl, 600000);
  assert.deepEqual(Object.keys(CHART_RANGES), ['1D', '1W', '1M', '3M', '1Y', 'All']);
  // same window -> same URL (nothing user-specific, cache friendly)
  assert.equal(chartUrl('coingecko:solana', chartPlan('1D', T0)), chartUrl('coingecko:solana', chartPlan('1D', T0 + 100000)));
  assert.match(chartUrl('base:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', chartPlan('1W', T0)), /^https:\/\/coins\.llama\.fi\/chart\/base:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913\?start=\d+&span=169&period=1h$/);
});

test('chart: parseChart cleans untrusted data (sorted, finite, > 0, unique, confidence)', () => {
  const j = { coins: { 'coingecko:solana': { confidence: 0.99, prices: [{ timestamp: 30, price: 3 }, { timestamp: 10, price: 1 }, { timestamp: 20, price: -2 }, { timestamp: 10, price: 9 }, { timestamp: 'x', price: 1 }, { timestamp: 40, price: 'NaN' }, null, { timestamp: 50, price: 5 }] } } };
  assert.deepEqual(parseChart(j, 'coingecko:solana'), [[10000, 1], [30000, 3], [50000, 5]]);
  assert.equal(parseChart({ coins: { 'coingecko:solana': { confidence: 0.5, prices: j.coins['coingecko:solana'].prices } } }, 'coingecko:solana'), null, 'low confidence');
  assert.equal(parseChart({ coins: {} }, 'coingecko:solana'), null);
  assert.equal(parseChart({ coins: { 'coingecko:solana': { prices: [{ timestamp: 1, price: 1 }] } } }, 'coingecko:solana'), null, 'one point is not a chart');
  assert.equal(parseChart(null, 'x'), null);
});

test('chart: mainnet coin -> points from DefiLlama, cached (60 s 1D, 10 min others), request has only the coin id', async () => {
  const L = fakeChart(); const { E, clock } = await setup({ priceFetch: L.fetch });
  await E.importVault(PHRASE, PW);
  let r = await E.getPriceChart({ chain: 'solana', symbol: 'SOL', range: '1D' });
  assert.equal(r.ok, true); assert.equal(r.source, 'DefiLlama'); assert.equal(r.range, '1D'); assert.ok(r.points.length > 90);
  assert.equal(r.from, r.points[0][0]); assert.equal(r.to, r.points.at(-1)[0]); assert.ok(!r.stale);
  assert.equal(L.urls.length, 1); assert.ok(L.urls[0].startsWith(LLAMA_ORIGIN + '/chart/coingecko:solana?'));
  clock.add(30000); await E.getPriceChart({ chain: 'solana', symbol: 'SOL', range: '1D' }); assert.equal(L.urls.length, 1, 'cached within 60 s');
  clock.add(31000); await E.getPriceChart({ chain: 'solana', symbol: 'SOL', range: '1D' }); assert.equal(L.urls.length, 2, 'asked again after 60 s');
  await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1W' }); assert.equal(L.urls.length, 3);
  clock.add(5 * 60000); await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1W' }); assert.equal(L.urls.length, 3, '1W cached 10 min');
  clock.add(6 * 60000); await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1W' }); assert.equal(L.urls.length, 4);
  // two parallel asks = one request
  await Promise.all([E.getPriceChart({ chain: 'base', symbol: 'USDC', range: '1M' }), E.getPriceChart({ chain: 'base', symbol: 'USDC', range: '1M' })]); assert.equal(L.urls.length, 5);
  assert.ok(L.urls[4].includes('/chart/base:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913?'), 'ERC-20 by chain:address');
  // privacy: no wallet address (EVM or non-EVM) in any URL; no cookies, no referrer, no body
  const ws = await E.listWallets(); const addrs = ws.flatMap(w => [w.address, ...Object.values(w.addresses || {})]).filter(a => typeof a === 'string' && a.length > 20);
  assert.ok(addrs.length >= 1);
  for (const u of L.urls) { assert.equal(new URL(u).origin, LLAMA_ORIGIN); for (const a of addrs) assert.ok(!u.toLowerCase().includes(a.toLowerCase().replace(/^0x/, '')), 'wallet address in ' + u); assert.deepEqual([...new URL(u).searchParams.keys()], ['start', 'span', 'period']); }
  assert.ok(L.opts.every(o => o.credentials === 'omit' && o.referrerPolicy === 'no-referrer' && !o.body && !o.headers));
});

test('chart: failure -> ok:false (no crash); last good chart comes back marked stale; test networks and unknown coins never ask', async () => {
  const L = fakeChart(); const { E, clock } = await setup({ priceFetch: L.fetch });
  L.down = true;
  let r = await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1D' });
  assert.equal(r.ok, false); assert.equal(r.code, 'RPC'); assert.match(r.message, /Chart unavailable/);
  L.down = false; r = await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1D' }); assert.equal(r.ok, true);
  clock.add(61000); L.down = true; r = await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1D' });
  assert.equal(r.ok, true); assert.equal(r.stale, true, 'last good chart, marked stale');
  L.down = false; L.conf = 0.3; clock.add(61000); r = await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1D' }); assert.equal(r.stale, true, 'low-confidence answer is not used');
  const n = L.urls.length;
  r = await E.getPriceChart({ chain: 'base-sepolia', symbol: 'ETH', range: '1D' }); assert.equal(r.ok, false); assert.equal(r.code, 'TESTNET'); assert.match(r.message, /test networks/);
  r = await E.getPriceChart({ chain: 'stellar', symbol: 'USDC', range: '1D' }); assert.equal(r.code, 'NO_CHART', 'DefiLlama has no Stellar token ids');
  r = await E.getPriceChart({ chain: 'ethereum', symbol: 'NOPE', range: '1D' }); assert.equal(r.code, 'BAD_ARG');
  r = await E.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '7Y' }); assert.equal(r.code, 'BAD_ARG');
  r = await E.getPriceChart({ chain: 'nowhere', symbol: 'ETH', range: '1D' }); assert.equal(r.code, 'BAD_ARG');
  assert.equal(L.urls.length, n, 'none of these reached DefiLlama');
  const { E: E2 } = await setup(); assert.equal((await E2.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1D' })).code, 'NO_CHART', 'host without a fetch: no chart');
});

test('chart: tokens carry verified (built-in checked list) and natives do not', async () => {
  const { E } = await setup();
  const eth = await E.listTokens('ethereum', '');
  assert.equal(eth.find(t => t.symbol === 'ETH').verified, false);
  assert.equal(eth.find(t => t.symbol === 'USDC').verified, true);
  assert.ok(eth.filter(t => !t.native).every(t => t.verified === true));
  assert.equal((await E.listTokens('solana', '')).find(t => t.symbol === 'USDC').verified, true);
  assert.ok(CHAINS.length && TOKENS.ethereum.length);
});
