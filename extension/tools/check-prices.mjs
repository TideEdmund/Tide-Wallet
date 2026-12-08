// Live check of mainnet prices in DefiLlama (read-only, GET coins.llama.fi, no key; no wallet address in the request).
// Exactly the same batch the extension sends: all registry tokens of all live mainnets (engine.llamaCoins + llamaUrls), in chunks of LLAMA_CHUNK.
//   node tools/check-prices.mjs            table: network, token, price, 24h, confidence, sanity verdict (as in engine.getPrices)
//   node tools/check-prices.mjs --natives  native coins only (all 15 networks)
//   node tools/check-prices.mjs --json=out.json
// Exit code 1 if any native coin of a live mainnet got no price. Run by a person; the extension does not use the script.
import fs from 'node:fs';
import { CHAINS, TOKENS } from '../src/core/chains.js';
import { llamaCoin, llamaCoins, llamaUrls, llamaSane, parseLlama, DEPEG } from '../src/core/engine.js';

const argv = process.argv.slice(2), val = k => (argv.find(a => a.startsWith(k + '=')) || '').slice(k.length + 1);
const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u.slice(0, 80)); return r.json(); };
const coins = llamaCoins(), urls = llamaUrls(coins), t = Date.now(), data = {};
console.log('coins', coins.length, '· requests', urls.length * 2, '(prices + 24h), the same for every user');
for (const u of urls) { const [p, c] = await Promise.all([get(u.prices), get(u.pct).catch(e => (console.log('24h failed:', e.message), null))]); Object.assign(data, parseLlama(p, c, t)); }

const rows = [];
for (const c of CHAINS.filter(x => !x.testnet)) for (const tk of TOKENS[c.id]) {
  if (argv.includes('--natives') && !tk.native) continue;
  const id = llamaCoin(c, tk), L = id ? data[id.toLowerCase()] : null, s = L ? llamaSane(tk.symbol, L.usd, L.conf) : { usd: null, why: id ? 'no_answer' : 'no_llama_chain' };
  let shown = s.usd != null ? 'llama' : '—';
  if (tk.usd) shown = s.usd != null && Math.abs(s.usd / tk.usd - 1) > DEPEG ? 'llama (depeg)' : 'peg $1';
  rows.push({ chain: c.id, token: tk.symbol, native: !!tk.native, coin: id, price: L ? L.usd : null, ch24: L ? L.ch24 : null, confidence: L ? L.conf : null, ageMin: L ? Math.round((t - L.ts) / 60000) : null, verdict: s.why || 'ok', shown });
}
const f = (x, n) => String(x == null ? '—' : x).padEnd(n);
console.log(f('chain', 11) + f('token', 10) + f('price', 16) + f('24h %', 9) + f('conf', 7) + f('age', 7) + f('check', 15) + 'shown');
for (const r of rows) console.log(f(r.chain, 11) + f(r.token + (r.native ? '*' : ''), 10) + f(r.price == null ? null : Number(r.price.toPrecision(8)), 16) + f(r.ch24, 9) + f(r.confidence == null ? null : Math.round(r.confidence * 1000) / 1000, 7) + f(r.ageMin == null ? null : r.ageMin + 'm', 7) + f(r.verdict, 15) + r.shown);
const nat = rows.filter(r => r.native), natBad = nat.filter(r => r.shown === '—');
const sum = rows.reduce((m, r) => (m[r.verdict] = (m[r.verdict] || 0) + 1, m), {});
console.log('\n* native coin. tokens', rows.length, JSON.stringify(sum));
console.log('natives with a price:', nat.length - natBad.length, 'of', nat.length, natBad.length ? '· missing: ' + natBad.map(r => r.chain + ' ' + r.token + ' (' + r.verdict + ')').join(', ') : '');
if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(rows, null, 1));
process.exit(natBad.length ? 1 : 0);
