// TIDE token state for the site and the wallet: GET /token (public, read-only, cached).
// The address is the one in .env (PASS_TOKEN, the same TIDE address the Tide Pass uses). Empty = { status: 'soon' }.
// The launch stack is found on chain, not configured: each Pons factory is asked getLaunchedToken(token), and only one knows it.
//   Pons v2: a bonding curve per token; progress = curve.realQuoteReserve() / curve.graduationThreshold(); phase 0 curve, 1 swept, 2 Uniswap v4 pool.
//   Pons v3: no curve; the whole supply sits in a locked Uniswap v4 pool from the first block (phase 2, curve = 0x0).
// Pool price: StateView.getSlot0(poolId), poolId = keccak256(abi.encode(currency0, currency1, fee, tickSpacing, hook)).
// Env: PASS_TOKEN, PASS_RPC (comma-separated, tried in order), TIDE_PONS_FACTORIES (optional override "v2:0x…,v3:0x…").
import { getAddress, isAddress, keccak256, encodeAbiParameters } from './lib/evm.mjs';
import { tideSig, testKey } from './tide-sig.mjs';

const ZERO = '0x0000000000000000000000000000000000000000';
const FACTORIES = [['v2', '0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e'], ['v3', '0x134216dE473810945cD63d6c874e7a5c42E64ced']];
const V2_HOOK = '0xE5e702641Ea86F4ae6cC3cDaeD2B886f976Be044';
const STATE_VIEW = '0xF3334192D15450CdD385c8B70e03f9A6bD9E673b';
const SEL = { name: '0x06fdde03', symbol: '0x95d89b41', decimals: '0x313ce567', totalSupply: '0x18160ddd', getLaunchedToken: '0x3cf28b5a', hookOf: '0xc8d5d871',
  realQuoteReserve: '0x4f1f58fd', graduationThreshold: '0x8b0bc501', sellableTokens: '0x808bcddc', getReserves: '0x0902f1ac', getSlot0: '0xc815641c' };
const PHASE = ['curve', 'graduating', 'pool', 'rescued'];
const TTL_MS = 30000, PRICE_TTL_MS = 300000;
const EXPLORER = 'https://robinhoodchain.blockscout.com';
const USD_STABLE = new Set(['USDG', 'USDC', 'USDT']);

const pad = a => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const words = hex => { const h = hex.replace(/^0x/, ''); const w = []; for (let i = 0; i < h.length; i += 64) w.push(h.slice(i, i + 64)); return w; };
const wAddr = w => getAddress('0x' + w.slice(24));
const wUint = w => BigInt('0x' + w);
const wInt = (w, bits) => { const v = BigInt('0x' + w) & ((1n << BigInt(bits)) - 1n); return v >= (1n << BigInt(bits - 1)) ? v - (1n << BigInt(bits)) : v; };
function decString(hex) {                                   // ABI string (or bytes32 for old tokens)
  const h = hex.replace(/^0x/, ''); if (!h) return '';
  try {
    if (h.length === 64) return Buffer.from(h, 'hex').toString('utf8').replace(/\0+$/, '');
    const off = Number(BigInt('0x' + h.slice(0, 64))) * 2, len = Number(BigInt('0x' + h.slice(off, off + 64)));
    return Buffer.from(h.slice(off + 64, off + 64 + len * 2), 'hex').toString('utf8');
  } catch (e) { return ''; }
}
// a BigInt amount with `dec` decimals -> Number (display only)
const num = (v, dec) => Number(v) / 10 ** dec;

export function createTideToken(env = process.env, opts = {}) {
  const fetchFn = opts.fetch || fetch, now = opts.now || Date.now;
  const token = isAddress(String(env.PASS_TOKEN || '')) ? getAddress(String(env.PASS_TOKEN)) : null;
  const SIG = tideSig(env);
  if (testKey(env) && !opts.quiet) console.error('[tide] TIDE_TEST_PUBKEY is set: signatures are checked against a TEST key (local runs only)');                                            // 0.2.9: wallets trust the address only with this signature
  if (token && !SIG.ok && !opts.quiet) console.error('[tide] PASS_TOKEN_SIG ' + SIG.why + ': wallets will NOT accept ' + token + ' (sign it: node tools/tide-sign.mjs sign <address>)');
  const rpcs = String(env.PASS_RPC || 'https://rpc.mainnet.chain.robinhood.com,https://robinhood.drpc.org').split(',').map(x => x.trim()).filter(x => /^https:\/\//.test(x) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(x));   // http only for a local test relay
  const factories = String(env.TIDE_PONS_FACTORIES || '').trim()
    ? String(env.TIDE_PONS_FACTORIES).split(',').map(x => x.trim().split(':')).filter(p => p.length === 2 && isAddress(p[1])).map(p => [p[0], getAddress(p[1])])
    : FACTORIES;
  let cache = null, inflight = null, ethUsd = null;

  async function rpc(method, params) {
    let last = null;
    for (const url of rpcs) {
      try {
        const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10000) });
        const j = await r.json(); if (!j || typeof j.result !== 'string') throw new Error('rpc');
        return j.result;
      } catch (e) { last = e; }
    }
    throw last || new Error('rpc');
  }
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);

  async function erc20(addr) {
    if (addr === ZERO) return { symbol: 'ETH', decimals: 18 };
    const [s, d] = await Promise.all([call(addr, SEL.symbol), call(addr, SEL.decimals)]);
    return { symbol: decString(s) || '?', decimals: Number(wUint(words(d)[0])) };
  }
  async function launchOf(t) {
    for (const [stack, f] of factories) {
      const w = words(await call(f, SEL.getLaunchedToken + pad(t)));
      if (w.length < 15 || wUint(w[14]) === 0n) continue;              // exists = false: not this factory
      return { stack, factory: f, curve: wAddr(w[1]), pairToken: wAddr(w[4]), graduationThreshold: wUint(w[5]), poolFee: Number(wUint(w[6])),
        tickSpacing: Number(wInt(w[7], 24)), creatorTaxBps: Number(wUint(w[8])), phase: Number(wUint(w[10])), sweptAt: Number(wUint(w[13])) };
    }
    return null;
  }
  async function usdPerEth() {
    if (ethUsd && now() - ethUsd.at < PRICE_TTL_MS) return ethUsd.v;
    try {
      const r = await fetchFn('https://coins.llama.fi/prices/current/coingecko:ethereum', { signal: AbortSignal.timeout(8000) });
      const v = Number((await r.json()).coins['coingecko:ethereum'].price);
      if (v > 0) { ethUsd = { v, at: now() }; return v; }
    } catch (e) { /* no USD figure */ }
    return ethUsd ? ethUsd.v : null;
  }

  async function read() {
    if (!token) return { ok: true, status: 'soon', chain: 'robinhood', chainId: 4663, launchpad: 'Pons' };
    const [n, s, d, ts] = await Promise.all([call(token, SEL.name), call(token, SEL.symbol), call(token, SEL.decimals), call(token, SEL.totalSupply)]);
    const decimals = Number(wUint(words(d)[0])), supply = wUint(words(ts)[0]);
    const out = { ok: true, status: 'live', chain: 'robinhood', chainId: 4663, token, sig: SIG.sig, name: decString(n), symbol: decString(s), decimals, supply: num(supply, decimals),
      links: { explorer: EXPLORER + '/token/' + token, pons: 'https://ponsfamily.com/launchpad/' + token.toLowerCase() } };
    const L = await launchOf(token);
    if (!L) return { ...out, launchpad: null, stage: 'token' };
    const q = await erc20(L.pairToken);
    Object.assign(out, { launchpad: 'Pons', stack: L.stack, stage: PHASE[L.phase] || 'unknown', quote: q.symbol, creatorTaxBps: L.creatorTaxBps });
    let price = null;                                                   // quote per 1 token
    if (L.curve !== ZERO && L.phase === 0) {
      const [rq, g, sell, rv] = await Promise.all([call(L.curve, SEL.realQuoteReserve), call(L.curve, SEL.graduationThreshold), call(L.curve, SEL.sellableTokens), call(L.curve, SEL.getReserves)]);
      const raised = wUint(words(rq)[0]), thr = wUint(words(g)[0]), r = words(rv);
      out.curve = { address: L.curve, raised: num(raised, q.decimals), threshold: num(thr, q.decimals), progress: thr > 0n ? Math.min(1, Number(raised * 1000000n / thr) / 1e6) : 0,
        sellable: num(wUint(words(sell)[0]), decimals) };
      const qr = wUint(r[0]), tr = wUint(r[1]);
      if (tr > 0n) price = num(qr, q.decimals) / num(tr, decimals);
    } else if (L.phase === 2) {
      let hook = V2_HOOK;
      try { const h = words(await call(L.factory, SEL.hookOf + pad(token)))[0]; if (h && wUint(h) !== 0n) hook = wAddr(h); } catch (e) { /* v2 factory: default hook */ }
      const a = L.pairToken.toLowerCase(), b = token.toLowerCase(), c0 = a < b ? L.pairToken : token, c1 = a < b ? token : L.pairToken;
      const poolId = keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint24' }, { type: 'int24' }, { type: 'address' }], [c0, c1, L.poolFee, L.tickSpacing, hook]));
      const w = words(await call(STATE_VIEW, SEL.getSlot0 + poolId.slice(2)));
      const sp = wUint(w[0]);
      if (sp > 0n) {
        const p01 = (Number(sp) / 2 ** 96) ** 2;                        // currency1 per currency0, raw units
        const tokenPerQuoteRaw = c0 === L.pairToken ? p01 : 1 / p01;     // raw token units per raw quote unit
        price = (1 / tokenPerQuoteRaw) * 10 ** (decimals - q.decimals);
      }
      out.pool = { id: poolId, hook, uniswap: 'v4' };
    }
    if (price != null && isFinite(price)) {
      out.price = price; out.marketCap = price * out.supply;
      // Pons pairs a token with ETH or another ERC-20 (seen on Robinhood Chain: USDG, stock tokens like RDDT). USD: ETH via DefiLlama,
      // a USD stablecoin 1:1 (the pair token comes from the Pons factory record, not from the token itself); anything else: no USD figure.
      const u = q.symbol === 'ETH' ? await usdPerEth() : USD_STABLE.has(q.symbol) ? 1 : null;
      if (u) { out.priceUsd = price * u; out.marketCapUsd = out.marketCap * u; }
    }
    return out;
  }

  async function get() {
    if (cache && now() - cache.at < TTL_MS) return cache.data;
    if (!inflight) inflight = read().then(d => { cache = { at: now(), data: { ...d, at: now() } }; return cache.data; })
      .catch(() => (cache ? { ...cache.data, stale: true } : { ok: false, error: 'unavailable', message: 'Token data is not available right now.' }))
      .finally(() => { inflight = null; });
    return inflight;
  }
  return { get, token };
}
