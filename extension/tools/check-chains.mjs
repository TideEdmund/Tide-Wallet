// Live check of all RPCs of live networks (read-only, signs and sends nothing):
//   eth_chainId = chainId from chains.js, eth_blockNumber grows (two samples with a pause), response latency.
//   node tools/check-chains.mjs            all networks, a table; exit code 1 if any URL failed
//   node tools/check-chains.mjs --gap=8000 pause between block height samples (default 15000 ms: an Ethereum block is ~12 s)
// Run by a person (or CI with network). The extension does not use this script. Bitcoin / Solana / Tron / Stellar nodes: tools/check-nonevm.mjs.
import { CHAINS, SOON } from '../src/core/chains.js';

const GAP = Number((process.argv.find(a => a.startsWith('--gap=')) || '').slice(6)) || 15000;
const TIMEOUT = 15000;

async function rpc(url, method) {
  const t = Date.now();
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }), signal: AbortSignal.timeout(TIMEOUT) });
    const j = await r.json();
    if (j.error) return { err: String(j.error.message || 'error').slice(0, 40), ms: Date.now() - t };
    return { v: j.result, ms: Date.now() - t };
  } catch (e) { return { err: String(e.message || e).slice(0, 40), ms: Date.now() - t }; }
}

const rows = [];
async function one(c, url, role) {
  const id = await rpc(url, 'eth_chainId'), b1 = await rpc(url, 'eth_blockNumber');
  return { c, url, role, id, b1 };
}
const first = await Promise.all(CHAINS.flatMap(c => [one(c, c.rpc, 'main'), one(c, c.rpcFallback[0], 'backup')]));
await new Promise(r => setTimeout(r, GAP));
let bad = 0;
await Promise.all(first.map(async x => {
  const b2 = await rpc(x.url, 'eth_blockNumber');
  const got = x.id.v ? parseInt(x.id.v, 16) : null, h1 = x.b1.v ? parseInt(x.b1.v, 16) : null, h2 = b2.v ? parseInt(b2.v, 16) : null;
  const idOk = got === x.c.chainId, grows = h1 != null && h2 != null && h2 > h1;
  const ok = idOk && grows; if (!ok) bad++;
  rows.push({ net: x.c.name, role: x.role, host: new URL(x.url).host, chainId: got == null ? 'ERR ' + (x.id.err || '') : got + (idOk ? '' : ' (want ' + x.c.chainId + ')'),
    block: h1 == null ? 'ERR ' + (x.b1.err || '') : h1 + ' -> ' + (h2 == null ? 'ERR' : h2), ms: Math.max(x.id.ms, x.b1.ms), ok: ok ? 'ok' : 'FAIL' + (idOk ? ' (block not growing)' : '') });
}));
const order = CHAINS.map(c => c.name);
rows.sort((a, b) => order.indexOf(a.net) - order.indexOf(b.net) || (a.role === 'main' ? -1 : 1));
const cols = ['net', 'role', 'host', 'chainId', 'block', 'ms', 'ok'], w = cols.map(k => Math.max(k.length, ...rows.map(r => String(r[k]).length)));
const line = r => cols.map((k, i) => String(r[k]).padEnd(w[i])).join(' | ');
console.log(line(Object.fromEntries(cols.map(k => [k, k])))); console.log(w.map(n => '-'.repeat(n)).join('-|-'));
rows.forEach(r => console.log(line(r)));
const ms = rows.filter(r => r.ok === 'ok').map(r => r.ms).sort((a, b) => a - b);
console.log('\n' + (rows.length - bad) + '/' + rows.length + ' RPC ok · latency median ' + (ms[Math.floor(ms.length / 2)] || '-') + ' ms, max ' + (ms[ms.length - 1] || '-') + ' ms · block gap ' + GAP + ' ms');
console.log('soon (no RPC on purpose): ' + SOON.map(c => c.name).join(', ') + ' · non-EVM nodes: node tools/check-nonevm.mjs');
process.exit(bad ? 1 : 0);
