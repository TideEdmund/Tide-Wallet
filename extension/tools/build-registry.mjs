// Builds the token and logo registry (run by a person on a developer machine, not in the build and not in the extension).
//   node tools/build-registry.mjs            download lists and logos, write src/core/registry.json and static/logos/**
//   node tools/build-registry.mjs --offline  only check the files already there (no network)
// Sources (licences and links: static/logos/SOURCES.md):
//   * addresses, names, decimals: Uniswap default token list (https://tokens.uniswap.org); for networks it barely covers
//     (Linea, zkSync, Scroll, Gnosis) we add tokenlist.json from the Trust Wallet assets repository (MIT);
//   * logos: Trust Wallet assets (MIT), https://github.com/trustwallet/assets, path blockchains/<network>/assets/<address>/logo.png.
// Everything downloaded is untrusted: the PNG signature and size are checked, data is cleaned, images are recompressed to 64x64
// (PIL, tools/resize-logos.py); SVG and other formats are not accepted. The extension runtime never contacts any of these hosts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getAddress } from 'viem';
import { CHAINS, normalizeToken } from '../src/core/chains.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGOS = path.join(ROOT, 'static/logos');
const REG = path.join(ROOT, 'src/core/registry.json');
const PER_CHAIN = 40;                                  // how many tokens (besides the native coin) per network
const MAX_PNG = 2 * 1024 * 1024;
const UNI = 'https://tokens.uniswap.org';
const TW_RAW = 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/';
const TW_HAS = id => Object.hasOwn(TW, id);
const TW = { ethereum: 'ethereum', base: 'base', arbitrum: 'arbitrum', optimism: 'optimism', polygon: 'polygon', bnb: 'smartchain', avalanche: 'avalanchec', linea: 'linea', zksync: 'zksync', scroll: 'scroll', gnosis: 'xdai' };
const SHOWCASE = CHAINS.filter(c => !c.testnet && TW_HAS(c.id));                // mainnets with a source in Trust Wallet assets
const NATIVE_LOGO = { eth: 'ethereum', pol: 'polygon', bnb: 'smartchain', avax: 'avalanchec', xdai: 'xdai' };   // file key -> Trust Wallet network

// ranks: main coins on top, then well-known ones, then the rest alphabetically
const MAJOR = ['USDC', 'USDT', 'DAI', 'WBTC', 'WETH'];                                   // 2..6 (the network's native coin is always 1)
const POPULAR = ['LINK', 'UNI', 'AAVE', 'ARB', 'OP', 'WPOL', 'WMATIC', 'WBNB', 'WAVAX', 'WXDAI', 'CBBTC', 'STETH', 'WSTETH', 'RETH', 'CBETH', 'WEETH', 'USDE', 'USDS', 'PYUSD', 'FRAX', 'LUSD', 'CRV', 'LDO', 'MKR', 'SNX', 'COMP', 'BAL', 'GRT', 'ENS', 'PEPE', 'SHIB', 'CAKE', 'BTCB', 'USDC.E', 'USDT.E', 'DAI.E'];
const rankOf = (sym, i) => { const u = sym.toUpperCase(); const a = MAJOR.indexOf(u); if (a >= 0) return 2 + a; const b = POPULAR.indexOf(u); return b >= 0 ? 10 + b : 1000 + i; };
const keyOf = sym => sym.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);

const offline = process.argv.includes('--offline');
const log = (...a) => console.log(...a);

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (r.status === 404) return null; if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch (e) { /* once more */ }
    await new Promise(r => setTimeout(r, 400 * (i + 1)));
  }
  return null;
}
const isPng = b => b && b.length > 100 && b.length <= MAX_PNG && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }

function verifyOffline() {
  const reg = JSON.parse(fs.readFileSync(REG, 'utf8')); let bad = 0, n = 0;
  for (const [cid, list] of Object.entries(reg.chains)) for (const t of list) { n++; if (t.logo && !fs.existsSync(path.join(ROOT, 'static', t.logo))) { bad++; log('missing logo', cid, t.symbol, t.logo); } }
  for (const c of SHOWCASE) if (!fs.existsSync(path.join(ROOT, 'static', c.logo))) { bad++; log('missing chain logo', c.id); }
  log('registry tokens', n, bad ? 'PROBLEMS ' + bad : 'ok'); process.exit(bad ? 1 : 0);
}
if (offline) verifyOffline();

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-registry-'));
const rawChains = path.join(work, 'raw-chains'), rawTokens = path.join(work, 'raw-tokens');
fs.mkdirSync(rawChains); fs.mkdirSync(rawTokens);

// 1. lists
log('fetching token lists…');
const uni = JSON.parse((await get(UNI) || Buffer.from('{}')).toString() || '{}');
if (!Array.isArray(uni.tokens) || uni.tokens.length < 100) { console.error('Uniswap list unavailable or empty'); process.exit(1); }
const twList = {};
for (const c of SHOWCASE) { const b = await get(TW_RAW + TW[c.id] + '/tokenlist.json'); try { twList[c.id] = b ? JSON.parse(b.toString()).tokens || [] : []; } catch (e) { twList[c.id] = []; } }

// 2. network and native coin logos
log('fetching chain logos…');
const chainPng = {};
// network mark when Trust Wallet's info/logo.png is outdated: Polygon = the current purple POL mark (POL asset on Ethereum, same repository)
const CHAIN_LOGO_OVERRIDE = { polygon: 'ethereum/assets/0x455e53CBB86018Ac2B8092FdCd39d8444aFFC3F6/logo.png' };
for (const c of SHOWCASE) {
  const b = await get(TW_RAW + (CHAIN_LOGO_OVERRIDE[c.id] || TW[c.id] + '/info/logo.png'));
  if (!isPng(b)) { console.error('no chain logo for', c.id); process.exit(1); }
  chainPng[c.id] = b; fs.writeFileSync(path.join(rawChains, c.id + '.png'), b);
}
fs.writeFileSync(path.join(rawChains, 'sepolia.png'), chainPng.ethereum);          // testnets have no logos of their own: the main network's mark
fs.writeFileSync(path.join(rawChains, 'base-sepolia.png'), chainPng.base);
for (const [key, tw] of Object.entries(NATIVE_LOGO)) { const id = Object.keys(TW).find(k => TW[k] === tw); fs.writeFileSync(path.join(rawTokens, key + '.png'), chainPng[id]); }

// 3. tokens by network
const keyOwner = {};                                                                // logo file -> symbol, so different symbols do not share a file
const registry = { version: 1, generatedAt: new Date().toISOString().slice(0, 10), sources: ['Uniswap default token list (tokens.uniswap.org)', 'Trust Wallet assets (MIT)'], chains: {} };
const report = [];
for (const c of SHOWCASE) {
  const cand = new Map();
  const add = r => { try { const a = getAddress(String(r.address)); const t = normalizeToken({ symbol: r.symbol, name: r.name, decimals: r.decimals, address: a }); if (t && !cand.has(t.address.toLowerCase())) cand.set(t.address.toLowerCase(), t); } catch (e) { /* bad address */ } };
  uni.tokens.filter(t => t.chainId === c.chainId).forEach(add);
  (twList[c.id] || []).forEach(add);
  const arr = [...cand.values()].sort((a, b) => a.symbol.toLowerCase() < b.symbol.toLowerCase() ? -1 : 1).map((t, i) => ({ ...t, rank: rankOf(t.symbol, i) }));
  arr.sort((a, b) => a.rank - b.rank || (a.symbol.toLowerCase() < b.symbol.toLowerCase() ? -1 : 1));
  const taken = new Set([c.symbol]), picked = [];
  for (const t of arr) {
    if (picked.length >= PER_CHAIN) break;
    if (taken.has(t.symbol)) { report.push('dup symbol ' + c.id + ' ' + t.symbol + ' ' + t.address + ' (skipped)'); continue; }
    const key = keyOf(t.symbol); if (!key) continue;
    let logo = null;
    if (keyOwner[key] === t.symbol || (NATIVE_LOGO[key] && t.symbol.toLowerCase() === key)) logo = 'logos/tokens/' + key + '.webp';   // already downloaded / native coin mark
    else if (NATIVE_LOGO[key]) { /* another symbol with the same file name: no logo */ }
    else if (keyOwner[key] === undefined) {
      const b = await get(TW_RAW + TW[c.id] + '/assets/' + t.address + '/logo.png');
      if (isPng(b)) { fs.writeFileSync(path.join(rawTokens, key + '.png'), b); keyOwner[key] = t.symbol; logo = 'logos/tokens/' + key + '.webp'; }
    }
    if (!logo && t.rank >= 1000) continue;                                          // ordinary tokens without a logo have no place in the list
    taken.add(t.symbol); picked.push({ symbol: t.symbol, name: t.name, decimals: t.decimals, address: t.address, logo, rank: t.rank });
  }
  registry.chains[c.id] = picked;
  log(c.id.padEnd(10), picked.length, 'tokens,', picked.filter(t => t.logo).length, 'logos');
}
// pinned testnet tokens must have logos too: ETH (present) and USDC (from mainnet)
if (!fs.existsSync(path.join(rawTokens, 'usdc.png'))) {
  const u = registry.chains.ethereum.find(t => t.symbol === 'USDC');
  const b = u && await get(TW_RAW + 'ethereum/assets/' + u.address + '/logo.png');
  if (isPng(b)) fs.writeFileSync(path.join(rawTokens, 'usdc.png'), b); else { console.error('no USDC logo'); process.exit(1); }
}
// the native coin of main networks takes its logo by key: ETH, POL, BNB, AVAX, xDAI (files already placed above)
// 4. recompression
fs.rmSync(path.join(LOGOS, 'chains'), { recursive: true, force: true }); fs.rmSync(path.join(LOGOS, 'tokens'), { recursive: true, force: true });
for (const [dir, fmt] of [['chains', 'png'], ['tokens', 'webp']]) {
  const r = spawnSync('python', ['-I', path.join(ROOT, 'tools/resize-logos.py'), dir === 'chains' ? rawChains : rawTokens, path.join(LOGOS, dir), fmt, '64'], { encoding: 'utf8' });
  if (r.status !== 0) { console.error('resize failed', r.stderr || r.stdout); process.exit(1); }
  log(dir, r.stdout.trim());
}
// a token whose file failed stays without a logo
for (const list of Object.values(registry.chains)) for (const t of list) if (t.logo && !fs.existsSync(path.join(ROOT, 'static', t.logo))) t.logo = null;
fs.writeFileSync(REG, JSON.stringify(registry, null, 1) + '\n');

// 5. logo index (build.mjs checks it against the files; not shipped in the package)
const files = d => fs.readdirSync(path.join(LOGOS, d)).sort();
const man = { chains: Object.fromEntries(files('chains').map(f => [path.basename(f, '.png'), 'logos/chains/' + f])), tokens: Object.fromEntries(files('tokens').map(f => [path.basename(f, '.webp'), 'logos/tokens/' + f])) };
const bytes = [...files('chains').map(f => 'chains/' + f), ...files('tokens').map(f => 'tokens/' + f)].reduce((a, f) => a + fs.statSync(path.join(LOGOS, f)).size, 0);
man.bytes = bytes; man.generatedAt = registry.generatedAt;
fs.writeFileSync(path.join(LOGOS, 'index.json'), JSON.stringify(man, null, 1) + '\n');
log('logos total', Math.round(bytes / 1024), 'KB;', report.length ? '\n' + report.join('\n') : 'no duplicates');
log('major tokens to eyeball (symbol / chain / address):');
for (const [cid, list] of Object.entries(registry.chains)) for (const t of list.filter(t => t.rank <= 6)) log(' ', t.symbol.padEnd(5), cid.padEnd(10), t.address);
log('NEXT: node tools/check-tokens.mjs --registry --write  (live check: code, symbol, decimals; marks source + verified, test/prices.test.js requires it)');
fs.rmSync(work, { recursive: true, force: true });
