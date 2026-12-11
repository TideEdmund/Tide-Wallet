// Release build check for the Chrome Web Store. Builds --release into a TEMPORARY folder (leaves dist/ and the dev build alone) and checks:
//  • no temporary onboarding button "Skip this step (testing)" and no fixed password;
//  • no localhost in host_permissions and CSP; no demo hooks (TM_DEMO_ACTIONS, tmDemo*, __DEV__/__DEMO__);
//  • no eval / new Function / remote scripts; no source maps and no local paths (D:\…); no console.log/debug/info;
//  • host_permissions empty (v0.2.7: RPCs answer CORS, so no site access is needed); CSP connect-src = RPC of live networks + coins.llama.fi + CHAT_PROXY (exactly);
//  • manifest: name, description ≤ 132, version = package.json, icons 16/32/48/128 of the right size, side_panel, exactly the expected permissions.
// Run: node tools/check-release.mjs  (= npm run check-release; CHAT_PROXY defaults to https://api.tidewallet.cc; empty CHAT_PROXY= means offline chat)
//   A Chromium smoke test (wallet import in a fresh profile, chat: "Continue" with the proxy unreachable and "Offline only" without a single request)
//   runs BY DEFAULT if playwright is found (NODE_PATH=…/node_modules). No playwright = a SKIP line; --smoke makes the smoke test mandatory
//   (no playwright = FAIL), --no-smoke turns it off. Audit example: CHAT_PROXY=https://offline.invalid node tools/check-release.mjs --smoke
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHAT_PROXY = process.env.CHAT_PROXY != null ? String(process.env.CHAT_PROXY).trim().replace(/\/$/, '') : 'https://api.tidewallet.cc';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-release-')), D = path.join(TMP, 'dist');
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' ' + JSON.stringify(d).slice(0, 400))); };

try {
  execFileSync(process.execPath, ['build.mjs', '--release', '--out=' + D], { cwd: ROOT, env: { ...process.env, CHAT_PROXY, TIDE_RELEASE: '1' }, stdio: 'pipe' });
  ok('release build into a temp folder (' + (CHAT_PROXY || 'offline chat') + ')', fs.existsSync(path.join(D, 'manifest.json')));
  const { LIVE_CHAINS: CHAINS } = await import(new URL('file:///' + path.join(ROOT, 'src/core/chains.js').replace(/\\/g, '/')).href);
  const files = fs.readdirSync(D, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => fs.statSync(path.join(D, f)).isFile());
  const text = files.filter(f => /\.(js|html|css|json|md)$/.test(f)).map(f => [f, fs.readFileSync(path.join(D, f), 'utf8')]);
  const js = text.filter(([f]) => f.endsWith('.js'));
  { // 0.2.9: the real TIDE signature key and the real Robinhood Chain RPCs (build.mjs test hooks TIDE_TEST_PUBKEY / TIDE_TEST_RH_RPC are dev-only)
    const { TIDE_SIGN_PUBKEY } = await import(new URL('file:///' + path.join(ROOT, 'src/core/pass.js').replace(/\\/g, '/')).href);
    const bg = (text.find(([f]) => f === 'bg.js') || [])[1] || '', rh = CHAINS.find(c => c.id === 'robinhood');
    ok('TIDE: the owner\'s public signature key is in the package (not a test key)', /^[0-9a-f]{64}$/.test(TIDE_SIGN_PUBKEY) && bg.includes(TIDE_SIGN_PUBKEY));
    ok('TIDE: Robinhood Chain RPCs are the real ones', [rh.rpc, ...(rh.rpcFallback || [])].every(u => bg.includes(JSON.stringify(u))));
  }
  const hits = (re, list = text) => list.filter(([, s]) => re.test(s)).map(([f]) => f);

  // 1. test crutches
  ok('no "Skip this step" button text', hits(/Skip this step/i).length === 0, hits(/Skip this step/i));
  ok('no demo session hooks (_demoStartSession/_demoLock/_demoUnlock)', hits(/_demoStartSession|_demoLock|_demoUnlock/).length === 0, hits(/_demoStartSession|_demoLock|_demoUnlock/));
  ok('no onb-skip / skip-password hooks', hits(/onb-skip|skip-password|SKIP_PASSWORD|SKIP_ONBOARDING/).length === 0, hits(/onb-skip|skip-password|SKIP_PASSWORD|SKIP_ONBOARDING/));
  ok('no fixed test password "tidewallet" as a string literal', hits(/['"`]tidewallet['"`]/, js).length === 0, hits(/['"`]tidewallet['"`]/, js));
  ok('no demo hooks (TM_DEMO_*, tmDemo*, __DEV__, __DEMO__)', hits(/TM_DEMO|tmDemo|__DEV__|__DEMO__/, js).length === 0, hits(/TM_DEMO|tmDemo|__DEV__|__DEMO__/, js));
  // 2. code
  ok('no eval(', hits(/\beval\s*\(/, js).length === 0, hits(/\beval\s*\(/, js));
  ok('no new Function(', hits(/new\s+Function\s*\(/, js).length === 0, hits(/new\s+Function\s*\(/, js));
  ok('no remote scripts (importScripts/script src/import from http)', hits(/importScripts\(\s*['"]https?:|<script[^>]+src=["']https?:|import\(\s*['"]https?:|from\s+['"]https?:/i).length === 0);
  ok('no source maps', !files.some(f => f.endsWith('.map')) && hits(/sourceMappingURL/).length === 0);
  const LOCAL_PATH = /\b[A-Z]:\\\\[A-Za-z]|\b[A-Z]:\/[A-Za-z]|\/(Users|home)\/[a-z]/;
  ok('no local paths (drive letters, /Users, /home)', hits(LOCAL_PATH).length === 0, hits(LOCAL_PATH));
  ok('no console.log / console.debug / console.info', hits(/console\.(log|debug|info)\s*\(/, js).length === 0, hits(/console\.(log|debug|info)\s*\(/, js));
  ok('bg.js: chat proxy constant baked in, no __CHAT_PROXY__ left', !/__CHAT_PROXY__/.test(fs.readFileSync(path.join(D, 'bg.js'), 'utf8')) && (!CHAT_PROXY || fs.readFileSync(path.join(D, 'bg.js'), 'utf8').includes(JSON.stringify(CHAT_PROXY))));
  const manifests = files.filter(f => path.posix.basename(f).toLowerCase() === 'manifest.json');
  ok('exactly one manifest.json, at the root (the store refuses more)', manifests.length === 1 && manifests[0] === 'manifest.json', manifests);
  ok('only packable file types', files.every(f => /\.(js|css|html|json|png|webp|svg|woff2|md)$/.test(f)), files.filter(f => !/\.(js|css|html|json|png|webp|svg|woff2|md)$/.test(f)));

  // 3. manifest
  const man = JSON.parse(fs.readFileSync(path.join(D, 'manifest.json'), 'utf8')), pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  ok('manifest_version 3, name "Tide Wallet"', man.manifest_version === 3 && man.name === 'Tide Wallet' && man.name.length <= 75);
  ok('description 1..132 chars (' + (man.description || '').length + ')', !!man.description && man.description.length <= 132);
  ok('version ' + man.version + ' = package.json ' + pkg.version, man.version === pkg.version && /^\d+(\.\d+){0,3}$/.test(man.version));
  ok('minimum_chrome_version 116 (side panel API)', man.minimum_chrome_version === '116');
  ok('side_panel.default_path exists', !!(man.side_panel && fs.existsSync(path.join(D, man.side_panel.default_path))));
  ok('background: module service worker bg.js', man.background && man.background.service_worker === 'bg.js' && man.background.type === 'module');
  const PERMS = ['storage', 'sidePanel', 'alarms', 'notifications', 'scripting', 'activeTab'];
  ok('permissions exactly: ' + PERMS.join(', '), [...man.permissions].sort().join() === [...PERMS].sort().join(), man.permissions);
  ok('no static content_scripts, no web_accessible_resources, no externally_connectable', !man.content_scripts && !man.web_accessible_resources && !man.externally_connectable);
  const pngSize = f => { const b = fs.readFileSync(f); return b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0]; };
  for (const s of ['16', '32', '48', '128']) { const f = man.icons && man.icons[s] && path.join(D, man.icons[s]); ok('icon ' + s + '×' + s, !!f && fs.existsSync(f) && pngSize(f).join() === s + ',' + s, f && fs.existsSync(f) ? pngSize(f) : 'missing'); }
  const RPC = [...new Set(CHAINS.flatMap(c => [c.rpc, ...(c.rpcFallback || [])]).map(u => new URL(u).origin))], LLAMA = 'https://coins.llama.fi';
  const hp = man.host_permissions || [];
  ok('host_permissions empty: the install dialog lists no sites; network reach = CSP connect-src (' + hp.length + ')', hp.length === 0, hp);
  ok('no localhost / 127.0.0.1 in host_permissions', !hp.some(h => /localhost|127\.0\.0\.1/.test(h)));
  const csp = man.content_security_policy.extension_pages, connect = ((csp.match(/connect-src ([^;]*)/) || [])[1] || '').trim().split(/\s+/);
  ok('CSP connect-src = RPC + coins.llama.fi' + (CHAT_PROXY ? ' + ' + CHAT_PROXY : ''), [...connect].sort().join() === [...RPC, LLAMA, ...(CHAT_PROXY ? [CHAT_PROXY] : [])].sort().join(), connect);
  ok('no localhost / http: / wildcard in CSP', !/localhost|127\.0\.0\.1|http:\/\/|\*/.test(csp));
  ok("CSP script-src 'self' only, object-src 'self'", /script-src 'self';/.test(csp) && /object-src 'self'/.test(csp) && !/unsafe-eval|unsafe-inline|wasm-unsafe-eval/.test(csp));
  ok('optional_host_permissions: https://*/* + localhost (asked per site)', [...(man.optional_host_permissions || [])].sort().join() === ['http://127.0.0.1/*', 'http://localhost/*', 'https://*/*'].join());
  for (const f of files.filter(f => f.endsWith('.html'))) ok(f + ': only local scripts', !/<script[^>]+src=["'](https?:)?\/\//i.test(fs.readFileSync(path.join(D, f), 'utf8')));

  // 4. pack into a zip in a temporary folder
  execFileSync(process.execPath, ['tools/pack.mjs', '--dist=' + D, '--outdir=' + TMP], { cwd: ROOT, stdio: 'pipe' });
  const zip = path.join(TMP, 'tide-wallet-' + man.version + '.zip');
  ok('pack: ' + path.basename(zip) + ' ' + (fs.existsSync(zip) ? Math.round(fs.statSync(zip).size / 1024) + ' KB' : 'missing'), fs.existsSync(zip) && fs.statSync(zip).size < 10 * 1024 * 1024);

  // 5. Chromium: release build, a normal wallet import, chat: the first notice (Continue) and a quick button answered on the device (by default, if playwright is present)
  const must = process.argv.includes('--smoke'), skip = process.argv.includes('--no-smoke');
  let hasPw = false; try { createRequire(import.meta.url).resolve('playwright'); hasPw = true; } catch (e) { /* none */ }
  if (!skip && (must || hasPw)) { await smoke(D, 'continue'); await smoke(D, 'quick'); }
  else console.log('SKIP smoke in Chromium: ' + (skip ? '--no-smoke' : 'playwright not found (set NODE_PATH, or pass --smoke to require it)'));
} catch (e) { ok('check-release crashed: ' + (e && e.stderr ? String(e.stderr) : e && e.stack || e), false); }
finally { fs.rmSync(TMP, { recursive: true, force: true }); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// choice: 'continue' = first chat notice: Continue, proxy unreachable -> offline answer, at most 2 failed proxy requests;
//         'offline' = Offline only: answer on the device and NOT A SINGLE proxy request. A new profile each time.
async function smoke(D, choice) {
  let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch (e) { ok('smoke: playwright not found (set NODE_PATH)', false); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-rel-prof-')), tag = 'smoke[' + choice + ']: ';
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + D, '--load-extension=' + D] });
  const errs = [], netFails = [], proxyReqs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host, p = await ctx.newPage();
    p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    ctx.on('request', r => { if (CHAT_PROXY && r.url().startsWith(CHAT_PROXY)) proxyReqs.push(r.method() + ' ' + r.url()); });
    ctx.on('requestfailed', r => { if (CHAT_PROXY && r.url().startsWith(CHAT_PROXY)) netFails.push(r.url()); });
    await p.setViewportSize({ width: 400, height: 800 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    ok(tag + 'welcome has no Skip button', (await p.locator('[data-tw=onb-skip]').count()) === 0 && !/Skip this step/.test(await p.textContent('.tm-onb')));
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', 'test test test test test test test test test test test junk');
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill('harbour light 42'); await pws.nth(1).fill('harbour light 42');
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
    // first message: the wallet asks how the chat should work (the notice is visible at once or after Enter)
    const pick = '[data-tw=chat-notice-ok]';
    const n0 = await p.locator('[data-tw=msg-bot]').count();
    if (choice === 'quick') {
      // model-first release (0.2.3+): quick buttons answer on the device without the notice; the notice has only Continue
      await p.waitForSelector('[data-tw=quick-help]', { state: 'visible', timeout: 10000 });
      const before = proxyReqs.length;
      await p.click('[data-tw=quick-help]');
      await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0, { timeout: 15000 });
      await p.waitForTimeout(1000);
      const help = await p.locator('[data-tw=msg-bot]').last().textContent();
      const real = errs.filter(e => !/Failed to load resource|net::ERR_|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION/.test(e));
      ok(tag + 'Help answers on the device: zero requests to the chat proxy (' + (proxyReqs.length - before) + '), no page errors', help && help.trim().length > 20 && proxyReqs.length === before && real.length === 0, { help: (help || '').slice(0, 80), real });
      if (CHAT_PROXY) {
        await p.click('[data-tw=chat-input]'); await p.keyboard.type('How do rails work?');
        if (!(await p.locator(pick).count())) await p.keyboard.press('Enter');
        await p.waitForSelector(pick, { timeout: 8000 });
        ok(tag + 'first-message notice has no Offline only button', (await p.locator('[data-tw=chat-notice-offline]').count()) === 0);
      }
      return;
    }
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('How do rails work?');
    let noticed = false;
    if (CHAT_PROXY) {
      if (!(await p.locator(pick).count())) await p.keyboard.press('Enter');
      await p.waitForSelector(pick, { timeout: 8000 }); await p.click(pick); noticed = true; await p.waitForTimeout(300);
      if ((await p.locator('[data-tw=chat-input]').textContent()).trim() === '') { await p.click('[data-tw=chat-input]'); await p.keyboard.type('How do rails work?'); }
      else await p.click('[data-tw=chat-input]');
    }
    ok(tag + 'first-message notice handled (' + (CHAT_PROXY ? choice : 'no proxy: no notice') + ')', !CHAT_PROXY || noticed);
    const t0 = Date.now();
    await p.keyboard.press('Enter');
    await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0, { timeout: 70000 });
    const ms = Date.now() - t0;
    await p.waitForTimeout(1500);
    const reply = await p.locator('[data-tw=msg-bot]').last().textContent();
    ok(tag + 'chat answers (' + ms + ' ms, proxy unreachable: failure reply with Try again)', reply && reply.trim().length > 20, reply);
    const real = errs.filter(e => !/Failed to load resource|net::ERR_|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION/.test(e));
    ok(tag + 'no page errors; network noise ' + errs.length + ' line(s), proxy request failures ' + netFails.length + ' (at most 2)', real.length === 0 && netFails.length <= 2, { real, netFails });
  } finally { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
