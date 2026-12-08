// DEMO ONLY. A fake network for the panel demo page: the same client shape as viem PublicClient (like chain() in test/engine.test.js),
// but it lives in page memory and never touches the network. All balances and prices below are SAMPLES, not market data.
// Any new address on Base Sepolia / Sepolia "magically" receives test ETH, USDC and a few tokens on its first balance request.
// Transactions are real in shape: the engine signs them with the phrase key, the signature is verified here (recoverTransactionAddress),
// calldata is decoded (transfer / approve / multicall(exactInputSingle, unwrapWETH9)), and a block is "mined" after 2-3 seconds.
import { parseTransaction, recoverTransactionAddress, decodeFunctionData, erc20Abi, keccak256, parseUnits, parseEther } from 'viem';
import { CHAINS, LIVE_CHAINS, TOKENS, DEX, normalizeToken } from '../src/core/chains.js';
import { ROUTER_ABI } from '../src/core/engine.js';

const ADDRESS_THIS = '0x0000000000000000000000000000000000000002';

// ---- samples: extra testnet tokens (addresses and logos from the mainnet registry; the tokens themselves are made up for the demo) ----
// [symbol, sample USD price, starting balance]
const EXTRA = [['DAI', 1, '40'], ['LINK', 14, '12'], ['UNI', 7.5, '25'], ['AAVE', 160, '0.8']];
const SRC = { 'base-sepolia': ['base', 'ethereum'], sepolia: ['ethereum'] };
const ETH_USD = 3100, START_ETH = '0.5', START_USDC = '250';
// sample reference prices and 24 h changes for the demo (the engine shows them as "sample price"); not in the extension
export const DEMO_PRICES = { ETH: { usd: ETH_USD, ch24: 1.72 }, DAI: { usd: 1, ch24: 0.01 }, LINK: { usd: 14, ch24: -2.35 }, UNI: { usd: 7.5, ch24: 3.08 }, AAVE: { usd: 160, ch24: -0.84 } };
// in the demo AAVE has a pool only to WETH: AAVE -> USDC directly is "no pool" (like ETH -> USDT for the owner); a swap via ETH works
const NO_POOL = ['AAVE'];

export function addDemoTokens() {
  for (const c of CHAINS) {
    const list = TOKENS[c.id]; if (!list || list.some(t => t.demo)) continue;
    let rank = 10;
    for (const [sym] of EXTRA) {
      const src = (SRC[c.id] || []).map(id => (TOKENS[id] || []).find(t => t.symbol === sym)).find(Boolean); if (!src) continue;
      const t = normalizeToken({ symbol: sym, name: src.name + ' (demo)', decimals: src.decimals, address: src.address, logo: src.logo, rank: rank++ });
      if (t && !list.some(x => x.address && x.address.toLowerCase() === t.address.toLowerCase())) { t.demo = true; list.push(t); }
    }
  }
}

// Mainnets in the demo are empty by default (like a new address on a real network). mainnetSeed (?mainnet=1 on the demo page): a sample
// balance on Base to show the mainnet send confirmation screen. These numbers are also made up; nothing goes anywhere.
export const DEMO_MAINNET_SEED = { base: { native: '0.02', USDC: '25' } };
export function createFakeNet(opts = {}) {
  const mineMs = opts.mineMs || (() => 2000 + Math.floor(Math.random() * 1000));
  const nets = {}, mseed = opts.mainnetSeed || {};
  function net(c) {
    if (nets[c.id]) return nets[c.id];
    const d = DEX[c.id] || null, weth = d ? d.weth.toLowerCase() : '-', price = { [weth]: ETH_USD }, dec = { [weth]: 18 }, start = {};
    const ms = c.testnet ? null : mseed[c.id] || null;
    for (const t of TOKENS[c.id]) {
      if (t.native) continue;
      const a = t.address.toLowerCase(); dec[a] = t.decimals;
      if (t.symbol === 'USDC') { price[a] = 1; if (c.testnet) start[a] = parseUnits(START_USDC, 6); else if (ms && ms.USDC) start[a] = parseUnits(ms.USDC, t.decimals); }
      const x = EXTRA.find(e => e[0] === t.symbol); if (x && t.demo) { price[a] = x[1]; start[a] = parseUnits(x[2], t.decimals); }
    }
    const startNative = c.testnet ? parseEther(START_ETH) : ms && ms.native ? parseEther(ms.native) : 0n;
    return (nets[c.id] = { c, d, weth, router: d ? d.router.toLowerCase() : '-', price, dec, start, startNative, bal: new Map(), allow: new Map(), seeded: new Set(), nonce: new Map(), txs: new Map(), logs: [] });
  }
  const K = (tok, who) => tok + ':' + who.toLowerCase();
  function seed(N, who) {
    // only the first wallet of the network (account 1) gets starting coins; new accounts start empty, as on a real network
    const w = who.toLowerCase(); if (N.seeded.has(w)) return; const first = N.seeded.size === 0; N.seeded.add(w); if (!first) return;
    if (N.startNative) N.bal.set(K('native', w), (N.bal.get(K('native', w)) || 0n) + N.startNative);
    for (const a in N.start) N.bal.set(K(a, w), (N.bal.get(K(a, w)) || 0n) + N.start[a]);
  }
  // pool quote: sample price, tier fee and volume impact (the bigger the trade, the worse the price)
  const FEE = { 500: [0.9995, 1.0, 400000], 3000: [0.997, 1.004, 1500000], 10000: [0.99, 0.985, 200000] };
  function quoteOut(N, tin, tout, raw, fee) {
    tin = tin.toLowerCase(); tout = tout.toLowerCase();
    const pin = N.price[tin], pout = N.price[tout], f = FEE[fee];
    if (!pin || !pout || !f || tin === tout) throw new Error('no pool');
    const sym = a => (TOKENS[N.c.id].find(t => t.address && t.address.toLowerCase() === a) || {}).symbol;
    if ((NO_POOL.includes(sym(tin)) && tout !== N.weth) || (NO_POOL.includes(sym(tout)) && tin !== N.weth)) throw new Error('no pool');
    const usd = Number(raw) / 10 ** N.dec[tin] * pin, keep = 1 - usd / f[2];
    if (!(keep > 0.05)) throw new Error('not enough liquidity');
    const out = usd * f[0] * f[1] * keep / pout, dd = N.dec[tout];
    return parseUnits(out.toFixed(Math.min(dd, 12)), dd);
  }
  // transaction execution on a snapshot of balances; dry = check only (estimateGas)
  function run(N, tx, from, dry) {
    const st = new Map(), al = new Map();
    const get = k => st.has(k) ? st.get(k) : (N.bal.get(k) || 0n), put = (k, v) => st.set(k, v);
    const gal = k => al.has(k) ? al.get(k) : (N.allow.get(k) || 0n);
    const move = (tok, a, b, v) => { if (get(K(tok, a)) < v) throw new Error('transfer amount exceeds balance'); put(K(tok, a), get(K(tok, a)) - v); if (b) put(K(tok, b), get(K(tok, b)) + v); };
    const to = String(tx.to || '').toLowerCase(), value = tx.value || 0n;
    let routerEth = 0n; const held = {};
    if (value > 0n) { if (to === N.router) { move('native', from, null, value); routerEth = value; } else move('native', from, to, value); }
    if (tx.data && tx.data !== '0x') {
      if (to === N.router) {
        const m = decodeFunctionData({ abi: ROUTER_ABI, data: tx.data });
        const calls = m.functionName === 'multicall' ? m.args[1] : [tx.data];
        for (const cd of calls) {
          const x = decodeFunctionData({ abi: ROUTER_ABI, data: cd });
          if (x.functionName === 'exactInputSingle') {
            const p = x.args[0], tin = p.tokenIn.toLowerCase(), tout = p.tokenOut.toLowerCase();
            if (tin === N.weth && routerEth >= p.amountIn) routerEth -= p.amountIn;
            else {
              const ak = K(tin, from) + ':' + N.router;
              if (gal(ak) < p.amountIn) throw new Error('STF: allowance too low');
              al.set(ak, gal(ak) - p.amountIn); move(tin, from, null, p.amountIn);
            }
            const out = quoteOut(N, tin, tout, p.amountIn, p.fee);
            if (out < p.amountOutMinimum) throw new Error('Too little received');
            if (p.recipient.toLowerCase() === ADDRESS_THIS) held[tout] = (held[tout] || 0n) + out;
            else put(K(tout, p.recipient), get(K(tout, p.recipient)) + out);
          } else if (x.functionName === 'unwrapWETH9') {
            const v = held[N.weth] || 0n; if (v < x.args[0]) throw new Error('Insufficient WETH9');
            held[N.weth] = 0n; put(K('native', x.args[1]), get(K('native', x.args[1])) + v);
          }
        }
      } else if (N.dec[to] != null) {
        const x = decodeFunctionData({ abi: erc20Abi, data: tx.data });
        if (x.functionName === 'transfer') move(to, from, x.args[0], x.args[1]);
        else if (x.functionName === 'approve') al.set(K(to, from) + ':' + x.args[0].toLowerCase(), x.args[1]);
      }
    }
    if (!dry) { st.forEach((v, k) => N.bal.set(k, v)); al.forEach((v, k) => N.allow.set(k, v)); }
  }
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const lag = () => delay(40 + Math.floor(Math.random() * 120));          // a small "network" response delay

  const rpc = c => {
    const N = net(c);
    return {
      getChainId: async () => c.chainId,
      getBalance: async ({ address }) => { await lag(); seed(N, address); return N.bal.get(K('native', address)) || 0n; },
      readContract: async ({ address, functionName, args }) => {
        await lag(); const tok = address.toLowerCase();
        if (functionName === 'allowance') return N.allow.get(K(tok, args[0]) + ':' + args[1].toLowerCase()) || 0n;
        if (functionName === 'balanceOf') { seed(N, args[0]); return N.bal.get(K(tok, args[0])) || 0n; }
        if (functionName === 'getL1FeeUpperBound') return 30_000_000_000n;     // OP Stack: sample L1 data fee
        throw new Error('demo net: ' + functionName + ' is not simulated');
      },
      simulateContract: async ({ functionName, args }) => {
        await lag();
        if (functionName !== 'quoteExactInputSingle') throw new Error('demo net: not simulated');
        const q = args[0]; return { result: [quoteOut(N, q.tokenIn, q.tokenOut, q.amountIn, q.fee), 0n, 0, 0n] };
      },
      estimateFeesPerGas: async () => ({ maxFeePerGas: 1_500_000_000n, maxPriorityFeePerGas: 100_000_000n }),
      getGasPrice: async () => 1_000_000_000n,
      estimateGas: async ({ account, to, value, data }) => {
        await lag(); const from = typeof account === 'string' ? account : account.address;
        run(N, { to, value: value || 0n, data }, from, true);              // an error here = "the transaction will revert"
        return !data ? 21000n : String(to).toLowerCase() === N.router ? 168000n : 52000n;
      },
      getTransactionCount: async ({ address }) => N.nonce.get(address.toLowerCase()) || 0,
      sendRawTransaction: async ({ serializedTransaction }) => {
        await lag();
        const tx = parseTransaction(serializedTransaction), from = (await recoverTransactionAddress({ serializedTransaction })).toLowerCase();
        if (tx.chainId !== c.chainId) throw new Error('invalid chain id');
        const n = N.nonce.get(from) || 0; if (tx.nonce !== n) throw new Error('nonce too low');
        const maxFee = tx.gas * (tx.maxFeePerGas != null ? tx.maxFeePerGas : tx.gasPrice);
        if ((N.bal.get(K('native', from)) || 0n) < maxFee + (tx.value || 0n)) throw new Error('insufficient funds for gas * price + value');
        N.nonce.set(from, n + 1);
        const hash = keccak256(serializedTransaction);
        const rec = { status: 'pending', receipt: null, waiters: [] }; N.txs.set(hash, rec);
        setTimeout(() => {                                                 // "block": execute, charge the fee, return a receipt
          let status = 'success';
          try { run(N, tx, from, false); } catch (e) { status = 'reverted'; }
          const used = tx.gas * 7n / 10n, fee = used * ((tx.maxFeePerGas != null ? tx.maxFeePerGas : tx.gasPrice) * 8n / 10n), k = K('native', from), b = N.bal.get(k) || 0n;
          N.bal.set(k, b > fee ? b - fee : 0n);
          rec.status = status; rec.receipt = { status, transactionHash: hash, gasUsed: used, effectiveGasPrice: (tx.maxFeePerGas != null ? tx.maxFeePerGas : tx.gasPrice) * 8n / 10n, blockNumber: BigInt(Date.now() / 2000 | 0) };
          rec.waiters.splice(0).forEach(f => f(rec.receipt));
        }, mineMs());
        return hash;
      },
      waitForTransactionReceipt: ({ hash }) => {
        const rec = N.txs.get(hash); if (!rec) return Promise.reject(new Error('Transaction not found'));
        return rec.receipt ? Promise.resolve(rec.receipt) : new Promise(r => rec.waiters.push(r));
      },
      getBlockNumber: async () => BigInt(Date.now() / 2000 | 0),
      // Transfer logs exist only for demo "incoming" credits (receive()); enough for the wallet to find the hash of an incoming token
      getLogs: async ({ address, args, fromBlock, toBlock }) => { await lag(); const a = String(address || '').toLowerCase(), to = args && args.to ? String(args.to).toLowerCase() : null;
        return N.logs.filter(l => l.address === a && (!to || l.args.to.toLowerCase() === to) && (fromBlock == null || l.blockNumber >= fromBlock) && (toBlock == null || l.blockNumber <= toBlock)); },
      getTransactionReceipt: async ({ hash }) => { const rec = N.txs.get(hash); return rec && rec.receipt ? rec.receipt : null; },
      getTransaction: async ({ hash }) => { await lag(); return N.txs.has(hash) ? { hash, blockNumber: N.txs.get(hash).receipt ? N.txs.get(hash).receipt.blockNumber : null } : null; }   // for settling the send outcome (engine.send)
    };
  };
  // DEMO ONLY: a sample mainnet balance for addresses that already got test coins (check-demo button, mainnet send screen)
  function fundMainnet(chain, amounts) {
    const c = CHAINS.find(x => x.id === chain && !x.testnet); if (!c) return false;
    const N = net(c), who = new Set(); Object.values(nets).forEach(x => x.seeded.forEach(w => who.add(w)));
    if (amounts === 'clear') { N.bal.clear(); return true; }                 // remove the sample (the demo goes back to test coins only)
    const a = amounts || DEMO_MAINNET_SEED[chain] || { native: '0.02' }, u = TOKENS[c.id].find(t => t.symbol === 'USDC' && !t.native);
    for (const w of who) { N.seeded.add(w); N.bal.set(K('native', w), (N.bal.get(K('native', w)) || 0n) + parseEther(a.native || '0')); if (u && a.USDC) N.bal.set(K(u.address.toLowerCase(), w), (N.bal.get(K(u.address.toLowerCase(), w)) || 0n) + parseUnits(a.USDC, u.decimals)); }
    return who.size > 0;
  }
  // DEMO ONLY ("Play trading story"): a coin's sample price changes by script, both in testnet pools and in the reference snapshot
  // (DEMO_PRICES: the demo engine uses it as the testnet reference price instead of DefiLlama). Pool and reference move together,
  // so the pool vs "DefiLlama" check (PRICE_DEVIATION) passes in the story. ch24 is the 24 h change for the drawdown stop.
  function setPrice(sym, usd, ch24) {
    if (!(usd > 0)) return false;
    for (const c of CHAINS) {
      if (!c.testnet) continue; const N = net(c);
      const a = sym === 'ETH' || sym === 'WETH' ? N.weth : ((TOKENS[c.id] || []).find(t => t.symbol === sym && t.address) || {}).address;
      if (a) N.price[String(a).toLowerCase()] = usd;
    }
    if (DEMO_PRICES[sym]) { DEMO_PRICES[sym].usd = usd; if (ch24 != null) DEMO_PRICES[sym].ch24 = ch24; }
    return true;
  }
  // DEMO ONLY: coins arrive "from outside" (another wallet): the balance grows; a token credit also leaves a Transfer log with a made-up hash
  function receive(chainId, sym, who, amount) {
    const c = CHAINS.find(x => x.id === chainId); if (!c) return null; const N = net(c), t = TOKENS[c.id].find(x => x.symbol === sym); if (!t) return null;
    const w = who.toLowerCase(); seed(N, w); const v = parseUnits(String(amount), t.decimals), tok = t.native ? 'native' : t.address.toLowerCase();
    N.bal.set(K(tok, w), (N.bal.get(K(tok, w)) || 0n) + v);
    const hash = keccak256(new TextEncoder().encode('demo-in:' + chainId + ':' + sym + ':' + w + ':' + Date.now() + ':' + Math.random()));
    if (!t.native) N.logs.push({ address: tok, transactionHash: hash, blockNumber: BigInt(Date.now() / 2000 | 0), args: { from: '0x' + '5e'.repeat(20), to: who, value: v } });
    return { hash: t.native ? null : hash };
  }
  return { rpc, nets, fundMainnet, setPrice, receive };
}

// ---- DEMO ONLY: DefiLlama coins API (coins.llama.fi) answer from local samples; the demo makes no network calls ----
// The same shape as the real API: /prices/current/<coins> -> { coins: { id: { price, symbol, timestamp, confidence } } },
// /percentage/<coins>?period=24h -> { coins: { id: pct } }. Prices are SAMPLES (like DEMO_PRICES), not market data.
const DEMO_NATIVE = { 'coingecko:ethereum': ['ETH', ETH_USD, 1.72], 'coingecko:binancecoin': ['BNB', 600, 0.4], 'coingecko:polygon-ecosystem-token': ['POL', 0.2, -1.1],
  'coingecko:monad': ['MON', 0.05, 2.2], 'coingecko:usd-coin': ['USDC', 1, 0], 'coingecko:avalanche-2': ['AVAX', 20, -0.6], 'coingecko:hyperliquid': ['HYPE', 30, 1.3], 'coingecko:sei-network': ['SEI', 0.2, 0.9],
  'coingecko:bitcoin': ['BTC', 95000, 0.8], 'coingecko:solana': ['SOL', 180, -1.4], 'coingecko:tron': ['TRX', 0.25, 0.3], 'coingecko:stellar': ['XLM', 0.35, 1.9] };
const DEMO_STABLE = ['USDC', 'USDT', 'DAI', 'USDC.E', 'USDT0', 'USDS'];
export function createFakeLlama() {
  const st = { calls: 0, urls: [] };
  const bySym = {};
  for (const c of LIVE_CHAINS) for (const t of TOKENS[c.id] || []) if (t.address && c.llama) bySym[(c.llama + ':' + t.address).toLowerCase()] = t.symbol;
  function sample(id) {
    if (DEMO_NATIVE[id]) { const [s, p, ch] = DEMO_NATIVE[id]; return { s, p, ch }; }
    const s = bySym[id.toLowerCase()]; if (!s) return null;
    const u = s.toUpperCase();
    if (DEMO_STABLE.includes(u)) return { s, p: 1, ch: 0.01 };
    if (u === 'WETH') return { s, p: ETH_USD, ch: 1.72 };
    const d = DEMO_PRICES[s]; return d ? { s, p: d.usd, ch: d.ch24 } : null;
  }
  // DEMO ONLY: /chart/<coin> answers a deterministic SAMPLE curve (seeded waves around the sample price, the last day bends to the sample
  // 24h change), so the token page chart works offline and screenshots repeat. Not market data.
  const PSEC = { m: 60, h: 3600, d: 86400, w: 604800 };
  function seed(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  function curve(id, x, nowS) {
    const sd = seed(id), stable = x.p === 1, amp = stable ? 0.0009 : 1;
    const W = [[10800, 0.006], [39600, 0.01], [216000, 0.02], [777600, 0.04], [3456000, 0.07], [16848000, 0.16], [41472000, 0.22], [126144000, 0.4]];
    const n = ts => W.reduce((s, [per, a], i) => s + a * amp * Math.sin(ts / per * 2 * Math.PI + ((sd >>> (i * 4)) % 628) / 100), 0) + (stable ? 0 : 0.28 * ts / 31536000);   // + slow growth over the years
    const k = Math.log(1 + (Number(x.ch) || 0) / 100), n0 = n(nowS);
    return ts => { const d = Math.max(-1, Math.min(0, (ts - nowS) / 86400)); return x.p * Math.exp(n(ts) - n0 + (stable ? 0 : k * d)); };
  }
  function chartAnswer(id, u) {
    const x = sample(id); if (!x) return { coins: {} };
    const pm = String(u.searchParams.get('period') || '1d').match(/^(\d+)([mhdw])$/i), sec = pm ? +pm[1] * PSEC[pm[2].toLowerCase()] : 86400;
    const nowS = Math.floor(Date.now() / 1000) - 120, start = Math.max(+u.searchParams.get('start') || 0, 1483228800), span = Math.min(500, +u.searchParams.get('span') || 0), f = curve(id.toLowerCase(), x, nowS), prices = [];
    for (let i = 0; i < span; i++) { const ts = start + i * sec; if (ts > nowS) break; prices.push({ timestamp: ts, price: +f(ts).toPrecision(8) }); }
    if (prices.length && nowS - prices[prices.length - 1].timestamp > 60) prices.push({ timestamp: nowS, price: x.p });
    return { coins: { [id]: { symbol: x.s, confidence: 0.99, prices } } };
  }
  async function fetchFn(url) {
    st.calls++; st.urls.push(String(url));
    const u = new URL(String(url)); if (u.origin !== 'https://coins.llama.fi') return { ok: false, status: 404, text: async () => '' };
    const cm = u.pathname.match(/^\/chart\/([^/]+)$/);
    if (cm) { if (globalThis.tmDemoChartDown) return { ok: false, status: 503, text: async () => '' }; const body = JSON.stringify(chartAnswer(decodeURIComponent(cm[1]), u)); return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) }; }
    const m = u.pathname.match(/^\/(prices\/current|percentage)\/(.+)$/); if (!m) return { ok: false, status: 404, text: async () => '' };
    const coins = {}, ts = Math.floor(Date.now() / 1000) - 120;
    for (const id of decodeURIComponent(m[2]).split(',')) { const x = sample(id); if (!x) continue; coins[id] = m[1] === 'percentage' ? x.ch : { price: x.p, symbol: x.s, timestamp: ts, confidence: 0.99 }; }
    const body = JSON.stringify({ coins });
    return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
  }
  return { fetch: fetchFn, stats: st };
}
