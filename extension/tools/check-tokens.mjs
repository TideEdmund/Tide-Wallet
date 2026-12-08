// Live on-chain token check (read-only: eth_chainId, eth_getCode, eth_call symbol()/decimals(); signs and sends nothing).
//   node tools/check-tokens.mjs                    testnets: all pinned tokens; mainnets: official USDC (Circle)
//   node tools/check-tokens.mjs --registry         all tokens of all live mainnets (registry.json + pinned USDC):
//                                                  code at the address is not empty, symbol() and decimals() match, the address is checksummed
//   node tools/check-tokens.mjs --registry --write the same + write a check mark (verified: date) and the source into registry.json,
//                                                  and remove tokens that failed (no code / different symbol or decimals / no answer)
//   node tools/check-tokens.mjs --registry --json=out.json   table in JSON (network, token, address, status, source)
//   node tools/check-tokens.mjs --registry --write --from=out.json   write the result of a saved run without new requests
//   --only=avalanche,linea  only these networks · --fallback-first  fallback RPC first (the primary hit a rate limit)
// RPC: from chains.js (primary, fallback on failure); own node: RPC_<chainId>=https://… . The token source (source field in registry.json)
// is determined from the public lists the registry is built from (tools/build-registry.mjs): Uniswap default token list and Trust Wallet tokenlist.
// The script is repeatable: without --write it changes nothing; with --write it changes only registry.json. Run by a person; the extension does not use it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http, fallback, erc20Abi, getAddress, parseAbi, hexToString } from 'viem';
import { CHAINS, TOKENS, USDC_SOURCE } from '../src/core/chains.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REG = path.join(ROOT, 'src/core/registry.json');
const argv = process.argv.slice(2), has = f => argv.includes(f), val = k => (argv.find(a => a.startsWith(k + '=')) || '').slice(k.length + 1);
const TODAY = new Date().toISOString().slice(0, 10);
const B32 = parseAbi(['function symbol() view returns (bytes32)']);
// symbol comparison: case, the .e bridge suffix and "₮" (Tether's USD₮0 = USDT0) are not distinguished
const norm = s => String(s || '').replace(/\u20ae/g, 'T').toUpperCase().replace(/\.E$/, '');
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout ' + ms + ' ms')), ms))]);
const ONLY = val('--only') ? val('--only').split(',') : null;
// Fixes from the live check on 2026-11-28: the contract renamed its symbol (same address, address source is the registry list;
// the new name is confirmed by the contract's symbol() and the project's official announcement). Applied with --write.
export const FIXES = {
  'ethereum:0xe95a203b1a91a908f9b9ce46459d101078c2c3cb': { symbol: 'ankrETH', name: 'Ankr Staked ETH', source: 'symbol() on chain; Ankr renamed aETHc to ankrETH (ankr.com/docs/liquid-staking/eth/overview)' },
  'ethereum:0x1a7e4e63778b4f12a199c062f3efdd288afcbce8': { symbol: 'EURA', name: 'EURA (ex agEUR)', source: 'symbol() on chain; Angle Protocol renamed agEUR to EURA (docs.angle.money)' },
  'arbitrum:0xfa5ed56a203466cbbc2430a43c66b9d8723528e7': { symbol: 'EURA', name: 'EURA (ex agEUR)', source: 'symbol() on chain; Angle Protocol renamed agEUR to EURA (docs.angle.money)' },
  'bnb:0x12f31b73d812c6bb0d735a218c086d44d5fe5f89': { symbol: 'EURA', name: 'EURA (ex agEUR)', source: 'symbol() on chain; Angle Protocol renamed agEUR to EURA (docs.angle.money)' },
  'polygon:0xe0b52e49357fd4daf2c15e02058dce6bc0057db4': { symbol: 'EURA', name: 'EURA (ex agEUR)', source: 'symbol() on chain; Angle Protocol renamed agEUR to EURA (docs.angle.money)' },
  'avalanche:0xaec8318a9a59baeb39861d10ff6c7f7bf1f96c57': { symbol: 'EURA', name: 'EURA (ex agEUR)', source: 'symbol() on chain; Angle Protocol renamed agEUR to EURA (docs.angle.money)' },
  'polygon:0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270': { symbol: 'WPOL', name: 'Wrapped POL', source: 'symbol() on chain; Polygon MATIC -> POL migration (polygon.technology); same address as Uniswap v3 WETH9 on Polygon (chains.js DEX)' },
  'polygon:0xc2132d05d31c914a87c6611c10748aeb04b58e8f': { symbol: 'USDT0', name: 'USDT0 (Tether, ex USDT)', source: 'symbol() on chain; Tether upgraded Polygon USDT to USDT0 in place (usdt0.to)' },
  'bnb:0x2170ed0880ac9a755fd29b2688956bd959f933f8': { symbol: 'ETH', name: 'Binance-Peg Ethereum', source: 'symbol()/name() on chain (Binance-Peg ETH, not WETH9); address from Uniswap default token list' }
};
// Remove: token identity is questionable or registry data is wrong (see the check report).
export const REMOVE = {
  'base:0xb38266e0e9d9681b77aeb0a280e98131b953f865': 'symbol() is "DOVU[base]": not the DOVU in the registry, bad symbol format',
  'base:0xb008bdcf9cdff9da684a190941dc3dca8c2cdd44': 'decimals() is 8, registry said 18 (amounts would be off by 1e10); DefiLlama has no price',
  'polygon:0x8a037dbca8134ffc72c362e394e35e0cad618f85': 'symbol() is EUROC: a bridged EUROC, not Circle EURC (Circle lists no EURC on Polygon)',
  'avalanche:0x442f7f22b1ee2c842beaff52880d4573e9201158': 'symbol() is WBNB, registry said BNB: bridged token of unclear origin',
  'avalanche:0x8b82a291f83ca07af22120aba21632088fc92931': 'symbol() is WETH (Wormhole-bridged), registry said ETH: a second WETH next to WETH.e on Avalanche',
  'avalanche:0xa41a6c7e25ddd361343e8cb8cfa579bbe5eedb7a': 'symbol() is BUSD, registry said BUSDbs: a second BUSD on the same network (duplicate)'
};
let bad = 0;
const rows = [];

const clientOf = (c, urls) => createPublicClient({ transport: fallback(urls.map(u => http(u, { timeout: 15000, retryCount: 1, retryDelay: 600 }))) });
async function symbolOf(pc, a) {
  const b32 = async () => hexToString(await pc.readContract({ address: a, abi: B32, functionName: 'symbol' })).replace(/\0+$/, '');   // MKR and others: bytes32
  let s; try { s = String(await pc.readContract({ address: a, abi: erc20Abi, functionName: 'symbol' })); } catch (e) { return b32(); }
  if (/^(0x)?[0-9a-f]{64}$/i.test(s)) return hexToString('0x' + s.replace(/^0x/, '')).replace(/\0+$/, '');   // bytes32 returned as a string
  return s;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

async function checkChain(c, tokens, srcOf) {
  const urls = process.env['RPC_' + c.chainId] ? [process.env['RPC_' + c.chainId]] : has('--fallback-first') ? [...(c.rpcFallback || []), c.rpc] : [c.rpc, ...(c.rpcFallback || [])];
  const pc = clientOf(c, urls);
  let id; try { id = await withTimeout(pc.getChainId(), 30000); } catch (e) { console.log(c.name, 'ERR', e.shortMessage || e.message); bad++; tokens.forEach(t => rows.push({ chain: c.id, symbol: t.symbol, address: t.address, status: 'rpc', note: 'network did not answer' })); return; }
  if (id !== c.chainId) { console.log(c.name, 'WRONG CHAIN ID', id); bad++; return; }
  await pool(tokens, 4, async t => {
    const row = { chain: c.id, symbol: t.symbol, address: t.address, decimals: t.decimals, status: 'ok', note: '', source: srcOf(c, t) };
    try { await withTimeout((async () => {
      if (t.rawAddress != null && t.rawAddress !== getAddress(t.rawAddress)) { row.status = 'checksum'; row.note = 'stored address is not checksummed: ' + t.rawAddress; }
      const code = await pc.getCode({ address: t.address });
      if (!code || code === '0x') { row.status = 'no_code'; row.note = 'no contract at this address'; }
      else {
        const [s, d] = await Promise.all([symbolOf(pc, t.address), pc.readContract({ address: t.address, abi: erc20Abi, functionName: 'decimals' })]);
        row.chainSymbol = s; row.chainDecimals = Number(d);
        if (Number(d) !== t.decimals) { row.status = 'mismatch'; row.note = 'decimals ' + d + ' (registry ' + t.decimals + ')'; }
        else if (norm(s) !== norm(t.symbol)) { row.status = 'mismatch'; row.note = 'symbol ' + JSON.stringify(s) + ' (registry ' + t.symbol + ')'; }
      }
      const k = c.id + ':' + t.address.toLowerCase();
      if (FIXES[k] && row.status === 'mismatch' && norm(row.chainSymbol) === norm(FIXES[k].symbol)) { row.status = 'fix'; row.fix = FIXES[k]; row.note += ' -> ' + FIXES[k].symbol; }
      if (REMOVE[k]) { row.status = 'remove'; row.note = REMOVE[k]; }
    })(), 60000);
    } catch (e) { row.status = 'error'; row.note = String(e.shortMessage || e.message || e).split('\n')[0].slice(0, 80); }
    rows.push(row);
    if (row.status !== 'ok' && row.status !== 'fix' && row.status !== 'remove') bad++;
    console.log((row.status === 'ok' ? 'ok        ' : row.status.toUpperCase().padEnd(10)) + c.id.padEnd(10) + ' ' + t.symbol.padEnd(9) + ' ' + t.address + (row.note ? '  ' + row.note : ''));
  });
}

if (has('--registry')) {
  const reg = JSON.parse(fs.readFileSync(REG, 'utf8'));
  // sources the registry is built from: address found in a list -> that list is the source (the last known one if lists are unavailable)
  const uni = new Set(), tw = {};
  try { const j = await (await fetch('https://tokens.uniswap.org', { signal: AbortSignal.timeout(30000) })).json(); for (const t of j.tokens || []) uni.add(t.chainId + ':' + String(t.address).toLowerCase()); } catch (e) { console.log('Uniswap list unavailable: sources keep their previous value'); }
  const TW = { ethereum: 'ethereum', base: 'base', arbitrum: 'arbitrum', optimism: 'optimism', polygon: 'polygon', bnb: 'smartchain', avalanche: 'avalanchec', linea: 'linea', zksync: 'zksync' };
  for (const [id, slug] of Object.entries(TW)) { tw[id] = new Set(); try { const j = await (await fetch('https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/' + slug + '/tokenlist.json', { signal: AbortSignal.timeout(30000) })).json(); for (const t of j.tokens || []) tw[id].add(String(t.address).toLowerCase()); } catch (e) { /* no list */ } }
  const rawOf = (cid, a) => ((reg.chains[cid] || []).find(x => String(x.address).toLowerCase() === a.toLowerCase()) || null);
  const srcOf = (c, t) => {
    if (c.usdc && c.usdc.address.toLowerCase() === t.address.toLowerCase()) return USDC_SOURCE;
    if (uni.has(c.chainId + ':' + t.address.toLowerCase())) return 'Uniswap default token list (tokens.uniswap.org)';
    if (tw[c.id] && tw[c.id].has(t.address.toLowerCase())) return 'Trust Wallet assets tokenlist (github.com/trustwallet/assets)';
    const r = rawOf(c.id, t.address); return (r && r.source) || 'unknown';
  };
  if (val('--from')) rows.push(...JSON.parse(fs.readFileSync(val('--from'), 'utf8')));   // write the result of a previous run (--json) without asking the network again
  else for (const c of CHAINS.filter(x => !x.testnet && (!ONLY || ONLY.includes(x.id)))) {
    const list = TOKENS[c.id].filter(t => !t.native).map(t => { const r = rawOf(c.id, t.address); return { ...t, rawAddress: r ? r.address : null }; });
    if (list.length) await checkChain(c, list, srcOf);
  }
  // the same address under different symbols on one network (the registry does not allow it, but lists are untrusted)
  const seen = {};
  for (const r of rows) { const k = r.chain + ':' + r.address.toLowerCase(); if (seen[k]) { r.status = 'duplicate'; r.note = 'same address as ' + seen[k]; bad++; } else seen[k] = r.symbol; }
  const sum = rows.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
  console.log('\nsummary:', JSON.stringify(sum), 'of', rows.length);
  if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(rows, null, 1));
  if (has('--write')) {
    let removed = 0, marked = 0, kept = 0;
    for (const [cid, list] of Object.entries(reg.chains)) {
      const c = CHAINS.find(x => x.id === cid && !x.testnet);
      if (!c) continue;                                                     // the network is not live (Scroll, Gnosis): its tokens are not used
      reg.chains[cid] = list.filter(raw => {
        let a; try { a = getAddress(String(raw.address)); } catch (e) { removed++; return false; }
        const r = rows.find(x => x.chain === cid && x.address.toLowerCase() === a.toLowerCase());
        if (!r) return true;                                                // did not reach the check (a same-name token was dropped on load)
        if (r.status === 'checksum') { raw.address = a; r.status = 'ok'; }
        if (r.status === 'fix') { raw.symbol = r.fix.symbol; raw.name = r.fix.name; raw.fixed = r.fix.source; }
        else if (r.status === 'remove') { removed++; console.log('removed', cid, raw.symbol, raw.address, r.note); return false; }
        else if (r.status !== 'ok') { kept++; console.log('NOT CHANGED (retry later):', cid, raw.symbol, raw.address, r.status, r.note); return true; }   // a network failure is no reason to remove
        raw.address = a; raw.source = r.source; raw.verified = TODAY; marked++; return true;
      });
    }
    reg.verifiedAt = TODAY;
    reg.verifiedBy = 'tools/check-tokens.mjs --registry (eth_getCode, symbol(), decimals() on the network RPC)';
    fs.writeFileSync(REG, JSON.stringify(reg, null, 1) + '\n');
    console.log('registry.json: marked', marked, 'removed', removed, 'unchecked (network)', kept);
  }
} else {
  const srcOf = (c, t) => (c.usdc && c.usdc.address === t.address ? c.usdc.source : 'chains.js');
  for (const c of CHAINS) await checkChain(c, TOKENS[c.id].filter(t => !t.native && (c.testnet || (c.usdc && t.address === c.usdc.address))), srcOf);
}
process.exit(bad ? 1 : 0);
