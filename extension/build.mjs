// Builds the extension into dist/: bg.js (ESM, service worker), panel.js (IIFE), wallet.js/css from ../wallet, static files.
// Post-build checks: no eval / new Function / remote scripts in the package; CSP connect-src and host_permissions = RPC from chains.js + EXTRA_HOSTS (+ CHAT_PROXY in CSP).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { LIVE_CHAINS as CHAINS, ALL_CHAINS, TOKENS } from './src/core/chains.js';   // all live networks: EVM RPC and non-EVM nodes (Bitcoin, Solana, Tron, Stellar)
import { LLAMA_ORIGIN } from './src/core/engine.js';

// Non-RPC hosts: an explicit list (approved by the owner). Mainnet prices: DefiLlama coins API (no wallet address, batched by registry).
// The chat server (CHAT_PROXY) is added to connect-src separately below. No other non-RPC hosts may be in the manifest.
export const EXTRA_HOSTS = ['https://coins.llama.fi'];
if (EXTRA_HOSTS.join() !== [LLAMA_ORIGIN].join()) { console.error('EXTRA_HOSTS must match engine LLAMA_ORIGIN: ' + LLAMA_ORIGIN); process.exit(1); }

// --out=<dir>: build somewhere other than dist/ (tools/check-release.mjs builds the release into a temp folder and leaves the dev build alone)
const OUT_ARG = process.argv.find(a => a.startsWith('--out='));
const D = path.resolve(OUT_ARG ? OUT_ARG.slice(6) : 'dist');
// ---- chat server URL (our proxy to the model; the API key only on the server) ----
// dev (default): http://localhost:8787. Production: node build.mjs --release with CHAT_PROXY=https://… ; without CHAT_PROXY the chat answers only the quick buttons and the guide.
const RELEASE = process.argv.includes('--release') || process.env.TIDE_RELEASE === '1';
let CHAT_PROXY = process.env.CHAT_PROXY != null ? String(process.env.CHAT_PROXY).trim().replace(/\/$/, '') : (RELEASE ? '' : 'http://localhost:8787');
if (CHAT_PROXY) {
  let u; try { u = new URL(CHAT_PROXY); } catch (e) { console.error('CHAT_PROXY is not a URL: ' + CHAT_PROXY); process.exit(1); }
  const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (u.origin !== CHAT_PROXY || !(u.protocol === 'https:' || local) || /[*]/.test(CHAT_PROXY)) { console.error('CHAT_PROXY must be a bare origin, https (or http://localhost for dev): ' + CHAT_PROXY); process.exit(1); }
  if (RELEASE && local) { console.error('--release with a localhost CHAT_PROXY: set CHAT_PROXY=https://… or leave it empty (offline chat)'); process.exit(1); }
}
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
const common = { bundle: true, platform: 'browser', target: 'chrome116', legalComments: 'eof', minify: false, sourcemap: false, logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/bg.js'], outfile: path.join(D, 'bg.js'), format: 'esm', minifySyntax: RELEASE, define: { __CHAT_PROXY__: JSON.stringify(CHAT_PROXY), __DEMO__: 'false', __DEV__: JSON.stringify(!RELEASE) } });
// __DEV__: the temporary onboarding button "Skip this step (testing)" exists only in dev; in --release the branch is stripped (minifySyntax folds false ? … : null, tree-shaking removes the functions).
// __DEMO__: the demo page's "Sample agents" hook is always false in the extension package (demo/build-demo.mjs sets true).
await build({ ...common, entryPoints: ['src/panel.js'], outfile: path.join(D, 'panel.js'), format: 'iife', minifySyntax: RELEASE, define: { __DEV__: JSON.stringify(!RELEASE), __DEMO__: 'false' } });
for (const f of ['inpage', 'content']) await build({ ...common, entryPoints: ['src/' + f + '.js'], outfile: path.join(D, f + '.js'), format: 'iife' });
for (const f of ['wallet.js', 'wallet.css']) fs.copyFileSync(path.resolve('../wallet', f), path.join(D, f));
// ---- dev-only test hooks (0.2.9, A2 end-to-end run): never in --release; tools/check-release.mjs also checks the release key and RPCs ----
// TIDE_TEST_PUBKEY=<64 hex>: the wallet checks the TIDE address signature against a throwaway test key, so a stand-in token can be signed
//   without the owner's real key (signing a stranger's token with the real key would make it "official" forever).
// TIDE_TEST_RH_RPC=http://localhost:<port>/<path>: Robinhood Chain reads go to a local relay (it forwards to the real chain and can
//   shadow one balance). Must be on the CHAT_PROXY origin, which is already in connect-src.
{
  const TP = process.env.TIDE_TEST_PUBKEY, TR = process.env.TIDE_TEST_RH_RPC;
  if ((TP || TR) && RELEASE) { console.error('TIDE_TEST_PUBKEY / TIDE_TEST_RH_RPC are dev-only: not with --release'); process.exit(1); }
  const bgp = path.join(D, 'bg.js'); let bg = fs.readFileSync(bgp, 'utf8');
  if (TP) {
    const { TIDE_SIGN_PUBKEY } = await import('./src/core/pass.js');
    if (!/^[0-9a-f]{64}$/.test(TP) || !bg.includes(TIDE_SIGN_PUBKEY)) { console.error('TIDE_TEST_PUBKEY: 64 hex, and the real key must be in bg.js'); process.exit(1); }
    bg = bg.split(TIDE_SIGN_PUBKEY).join(TP); console.log('TEST BUILD: TIDE signature key = test key ' + TP.slice(0, 8) + '…');
  }
  if (TR) {
    const rh = CHAINS.find(c => c.id === 'robinhood'), u = new URL(TR);
    if (!CHAT_PROXY || u.origin !== CHAT_PROXY) { console.error('TIDE_TEST_RH_RPC must be on the CHAT_PROXY origin (' + CHAT_PROXY + ')'); process.exit(1); }
    for (const x of [rh.rpc, ...(rh.rpcFallback || [])]) bg = bg.split(JSON.stringify(x)).join(JSON.stringify(TR));
    console.log('TEST BUILD: Robinhood Chain RPC = ' + TR);
  }
  if (TP || TR) fs.writeFileSync(bgp, bg);
}
fs.cpSync('static', D, { recursive: true });
// logos/index.json is a build-time list for the logo check below; the wallet never reads it, so it stays out of the package
// (the Chrome Web Store also refuses a zip with a second file named manifest.json)
fs.rmSync(path.join(D, 'logos', 'index.json'), { force: true });
// CSP connect-src: exactly one extra address, the chat server (if set); no wildcards
{
  const mp = path.join(D, 'manifest.json'), m0 = JSON.parse(fs.readFileSync(mp, 'utf8'));
  if (CHAT_PROXY) m0.content_security_policy.extension_pages = m0.content_security_policy.extension_pages.replace(/connect-src ([^;]*)/, (x, l) => 'connect-src ' + l.trim() + ' ' + CHAT_PROXY);
  // dev build (not --release): localhost goes straight into host_permissions, so an agent on localhost connects without a Chrome dialog (e2e, development).
  // The site script is still installed only after "Connect this site". In --release localhost is optional only, via a permission request.
  if (!RELEASE) m0.host_permissions = [...m0.host_permissions, 'http://localhost/*', 'http://127.0.0.1/*'];
  fs.writeFileSync(mp, JSON.stringify(m0, null, 2));
}

// --- package checks ---
const bad = [];
for (const f of fs.readdirSync(D).filter(f => f.endsWith('.js'))) {
  const s = fs.readFileSync(path.join(D, f), 'utf8');
  if (/\beval\s*\(/.test(s)) bad.push(f + ': eval(');
  if (/new\s+Function\s*\(/.test(s)) bad.push(f + ': new Function(');
  if (/<script[^>]+src=["']https?:/i.test(s) || /importScripts\(\s*['"]https?:/.test(s)) bad.push(f + ': remote script');
}
const man = JSON.parse(fs.readFileSync(path.join(D, 'manifest.json'), 'utf8'));
const csp = man.content_security_policy.extension_pages;
for (const c of CHAINS) for (const u of [c.rpc, ...(c.rpcFallback || [])]) {          // primary and fallback RPCs
  const o = new URL(u).origin;
  if (!csp.includes(o)) bad.push('CSP connect-src misses ' + o);
}
const connect = ((csp.match(/connect-src ([^;]*)/) || [])[1] || '').trim().split(/\s+/);
// content script only on connected sites: no static content_scripts; bg.js registers it (chrome.scripting) with the owner's permission
if (man.content_scripts) bad.push('manifest has static content_scripts: the bridge must be registered per connected site');
for (const p of ['notifications', 'scripting', 'storage', 'sidePanel', 'alarms']) if (!man.permissions.includes(p)) bad.push('permission missing: ' + p);
for (const p of ['tabs', '<all_urls>', 'webRequest', 'cookies', 'history']) if (man.permissions.includes(p)) bad.push('permission not wanted: ' + p);
// v0.2.7: no host_permissions in the release. Every RPC, DefiLlama and the chat server answer CORS for the extension origin, so the wallet
// needs no site access to call them, and Chrome's install dialog lists no sites. Where it may connect is CSP connect-src (checked here).
// Dev: only localhost (an agent page connects without the Chrome dialog in e2e tests).
const DEV_HP = RELEASE ? [] : ['http://localhost/*', 'http://127.0.0.1/*'];
if ([...(man.host_permissions || [])].sort().join() !== [...DEV_HP].sort().join()) bad.push('host_permissions must be ' + (RELEASE ? 'empty in a release (network reach = CSP connect-src)' : 'only localhost in dev') + ': ' + (man.host_permissions || []).join(' '));
for (const h of EXTRA_HOSTS) { if (connect.filter(x => x === h).length !== 1) bad.push('CSP connect-src must list ' + h + ' exactly once'); if (new URL(h).origin !== h || !h.startsWith('https://')) bad.push('extra host must be a bare https origin: ' + h); }
if ((man.optional_host_permissions || []).sort().join() !== ['http://127.0.0.1/*', 'http://localhost/*', 'https://*/*'].join()) bad.push('optional_host_permissions must be https://*/*, http://localhost/*, http://127.0.0.1/*');
if (CHAINS.some(c => (c.rpcFallback || []).length !== 1)) bad.push('every live network needs exactly one fallback RPC');
for (const h of connect) if (!CHAINS.some(c => [c.rpc, ...(c.rpcFallback || [])].some(u => new URL(u).origin === h)) && h !== CHAT_PROXY && !EXTRA_HOSTS.includes(h)) bad.push('CSP connect-src has a host that is neither an RPC in chains.js, an EXTRA_HOSTS entry nor CHAT_PROXY: ' + h);
if (CHAT_PROXY && connect.filter(h => h === CHAT_PROXY).length !== 1) bad.push('CSP connect-src must list CHAT_PROXY exactly once');
if (/\*/.test(connect.join(' '))) bad.push('CSP connect-src has a wildcard');
const bgSrc = fs.readFileSync(path.join(D, 'bg.js'), 'utf8');
if (/__CHAT_PROXY__/.test(bgSrc)) bad.push('bg.js: __CHAT_PROXY__ was not replaced');
for (const s of Object.values(man.icons)) if (!fs.existsSync(path.join(D, s))) bad.push('missing icon ' + s);
// --- logos: formats, size, presence of every file named by networks and registry tokens ---
const LG = path.join(D, 'logos'), LIMIT = 1.5 * 1024 * 1024;
const LOGO_INDEX = path.join('static', 'logos', 'index.json');
if (!fs.existsSync(LOGO_INDEX)) bad.push('static/logos/index.json is missing (node tools/build-registry.mjs)');
else {
  let total = 0;
  for (const f0 of fs.readdirSync(LG, { recursive: true })) {
    const f = f0.split(path.sep).join('/');
    const p = path.join(LG, f0); if (!fs.statSync(p).isFile()) continue;
    if (f === 'SOURCES.md') continue;
    if (!/^(chains|tokens)[\/][a-z0-9][a-z0-9._-]*\.(png|svg|webp)$/.test(f)) { bad.push('logos: unexpected file ' + f); continue; }
    total += fs.statSync(p).size;
  }
  if (total > LIMIT) bad.push('logos weigh ' + Math.round(total / 1024) + ' KB, limit ' + LIMIT / 1024 + ' KB');
  const lm = JSON.parse(fs.readFileSync(LOGO_INDEX, 'utf8'));
  for (const v of [...Object.values(lm.chains || {}), ...Object.values(lm.tokens || {})]) if (!fs.existsSync(path.join(D, v))) bad.push('logos/index.json names a missing logo ' + v);
  for (const c of ALL_CHAINS) { if (!c.logo || !fs.existsSync(path.join(D, c.logo))) bad.push('missing chain logo ' + c.id + ' ' + c.logo); }
  for (const [cid, list] of Object.entries(TOKENS)) for (const t of list) if (t.logo && !fs.existsSync(path.join(D, t.logo))) bad.push('missing token logo ' + cid + ' ' + t.symbol + ' ' + t.logo);
  var logoKB = Math.round(total / 1024);
}
if (bad.length) { console.error('BUILD CHECK FAILED\n' + bad.join('\n')); process.exit(1); }
const size = fs.readdirSync(D, { recursive: true }).filter(f => fs.statSync(path.join(D, f)).isFile()).reduce((a, f) => a + fs.statSync(path.join(D, f)).size, 0);
console.log('chat proxy: ' + (CHAT_PROXY || 'none (offline chat)') + (RELEASE ? ' · release' : ' · dev'));
console.log('dist ok · logos ' + logoKB + ' KB · ' + Math.round(size / 1024) + ' KB · ' + fs.readdirSync(D).join(', '));
