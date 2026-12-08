// DEMO ONLY. Builds one HTML page with a working Tide Wallet panel on a fake network:
//   node demo/build-demo.mjs   ->   demo/tidemark-panel-demo.html
// Inside: wallet.css + panel.css + tide.css + fonts (data:), network logos and ~40 main tokens (data:), wallet.js and the demo/entry.js bundle.
// Production files are not changed. No external resources: a check at the end fails the build if it finds an outbound src=/href=/url().
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), EXT = path.resolve(HERE, '..'), WAL = path.resolve(EXT, '../wallet');
const OUT = path.join(HERE, 'tidemark-panel-demo.html');
const rd = p => fs.readFileSync(p, 'utf8');
const dataUri = p => 'data:' + ({ '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' })[path.extname(p)] + ';base64,' + fs.readFileSync(p).toString('base64');

// ---------- bundle ----------
const r = await build({ entryPoints: [path.join(HERE, 'entry.js')], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome116',
  minify: true, legalComments: 'none', logLevel: 'warning', absWorkingDir: EXT, define: { __DEV__: 'true', __DEMO__: 'true' } });
let js = r.outputFiles[0].text;

// ---------- logos: all networks + selected tokens ----------
const { ALL_CHAINS, TOKENS } = await import(pathToUrl(path.join(EXT, 'src/core/chains.js')));
function pathToUrl(p) { return 'file:///' + p.replace(/\\/g, '/'); }
const logos = {};
for (const c of ALL_CHAINS) if (c.logo) logos[c.logo] = dataUri(path.join(EXT, 'static', c.logo));
const MUST = ['eth', 'usdc', 'pol', 'bnb', 'avax', 'xdai', 'dai', 'link', 'uni', 'aave', 'usdt', 'wbtc', 'weth'];
const score = {};
for (const list of Object.values(TOKENS)) list.forEach((t, i) => { if (!t.logo) return; const k = t.logo; score[k] = (score[k] || 0) + 1000 - Math.min(i, 999) + (t.rank < 1e6 ? 0 : 0); });
const pick = new Set(MUST.map(s => 'logos/tokens/' + s + '.webp').filter(p => fs.existsSync(path.join(EXT, 'static', p))));
for (const k of Object.keys(score).sort((a, b) => score[b] - score[a])) { if (pick.size >= 42) break; pick.add(k); }
for (const k of pick) { const f = path.join(EXT, 'static', k); if (fs.existsSync(f)) logos[k] = dataUri(f); }
// Tide Hub banner slides (static/hub/*.webp): same data: URI path as the logos
for (const f of fs.readdirSync(path.join(EXT, 'static', 'hub'))) if (/\.(webp|png)$/.test(f)) logos['hub/' + f] = dataUri(path.join(EXT, 'static', 'hub', f));
const nTok = Object.keys(logos).filter(k => k.startsWith('logos/tokens/')).length, nCh = Object.keys(logos).filter(k => k.startsWith('logos/') && !k.startsWith('logos/tokens/')).length;

// ---------- styles ----------
const fonts = rd(path.join(EXT, 'static/fonts.css')).replace(/url\("fonts\/([^"]+)"\)/g, (m, f) => 'url("' + dataUri(path.join(EXT, 'static/fonts', f)) + '")');
const css = [fonts, rd(path.join(WAL, 'wallet.css')), rd(path.join(EXT, 'static/panel.css')), rd(path.join(EXT, 'static/tide.css'))].join('\n');
const demoCss = `
/* DEMO frame: panel column 400px (ui6: no DEMO bar on top; Sample agents is in the wallet menu). Production CSS above is unchanged. */
html, body { height: 100%; }
body { margin: 0; overflow-x: hidden; overflow-y: auto; background: #05070a; }
/* DEMO: lighthouse system notification (in the extension, chrome.notifications with the panel closed) */
/* there is room only to the right of the panel column (>= 1040 px); on a narrow screen the panel is open anyway, the notification does not cover it */
@media (max-width: 1039px) { .tmd-notes { display: none !important; } }
.tmd-notes { position: fixed; z-index: 50; left: calc(50% + 216px); bottom: 24px; display: grid; gap: 8px; width: min(340px, calc(50vw - 232px)); pointer-events: none; }
.tmd-note { pointer-events: auto; padding: 10px 12px 12px; border-radius: 12px; background: #f2f4f7; color: #11161e; box-shadow: 0 10px 40px rgba(0, 0, 0, .55); font: 13px/1.35 "Hanken Grotesk", system-ui, sans-serif; }
.tmd-note-h { display: flex; justify-content: space-between; gap: 8px; font: 600 10px "JetBrains Mono", monospace; letter-spacing: .06em; text-transform: uppercase; color: #5b6573; }
.tmd-note-t { display: block; margin-top: 6px; font-size: 14px; }
.tmd-note-m { margin: 2px 0; overflow-wrap: anywhere; }
.tmd-note-c { display: block; color: #5b6573; font-size: 12px; }
.tmd-note-btns { display: flex; gap: 8px; margin-top: 10px; }
.tmd-note-b { flex: 1; min-height: 36px; border-radius: 8px; border: 1px solid #c5ccd6; background: #fff; color: #11161e; font: 600 13px system-ui, sans-serif; cursor: pointer; }
.tmd-note-b.is-main { background: #11161e; border-color: #11161e; color: #fff; }
.tm-app { width: min(400px, 100%); margin: 0 auto; height: 100vh; height: 100dvh; min-height: 440px;
  box-shadow: -1px 0 0 rgba(232, 237, 242, .08), 1px 0 0 rgba(232, 237, 242, .08), 0 0 80px rgba(0, 0, 0, .6); }
`;

// ---------- page ----------
const esc = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tide Wallet panel demo</title>
<meta name="description" content="Tide Wallet side panel running on a simulated test network. Demo: no real funds, no network requests.">
<style>
${css}
${demoCss}
</style>
</head>
<body>
<div id="tm-sea-css" aria-hidden="true" hidden></div>
<canvas id="tm-sea" aria-hidden="true"></canvas>
<div id="app" class="tm-app" aria-live="polite"></div>
<script>window.TM_DEMO_LOGOS=${JSON.stringify(logos)};</script>
<script>
${esc(rd(path.join(WAL, 'wallet.js')))}
</script>
<script>
${esc(js)}
</script>
</body>
</html>
`;

// ---------- checks ----------
const bad = [];
if (!html.trimEnd().endsWith('</html>')) bad.push('does not end with </html>');
const markup = html.replace(/<script>[\s\S]*?<\/script>/g, '<script></script>').replace(/<style>[\s\S]*?<\/style>/g, '<style></style>');
for (const m of markup.matchAll(/\s(src|href)\s*=\s*["']?([^"'\s>]+)/gi)) if (!/^(data:|#)/.test(m[2])) bad.push('external ' + m[1] + '=' + m[2]);
if (/<script[^>]*\ssrc=/i.test(html) || /<link[^>]*\shref=/i.test(html)) bad.push('script src / link href present');
for (const m of css.matchAll(/url\(\s*["']?([^"')]+)/g)) if (!/^data:/.test(m[1])) bad.push('css url() not data: ' + m[1].slice(0, 60));
if (/@import/.test(css)) bad.push('@import in css');
const size = Buffer.byteLength(html);
if (size > 6 * 1024 * 1024) bad.push('size ' + size + ' > 6 MB');
if (bad.length) { console.error('DEMO BUILD FAILED\n' + bad.join('\n')); process.exit(1); }
fs.writeFileSync(OUT, html);
const kb = n => Math.round(n / 1024) + ' KB';
console.log('demo ok · ' + OUT + ' · ' + kb(size) + ' (' + (size / 1048576).toFixed(2) + ' MB) · js ' + kb(js.length) + ' · wallet.js ' + kb(rd(path.join(WAL, 'wallet.js')).length) +
  ' · logos ' + nCh + ' chains + ' + nTok + ' tokens = ' + kb(JSON.stringify(logos).length) + (size > 2.5 * 1048576 ? ' · WARNING above 2.5 MB target' : ''));
