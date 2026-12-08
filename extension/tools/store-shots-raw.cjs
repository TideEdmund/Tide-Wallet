// Images for the Chrome Web Store listing -> store/:
//   screenshot-01..05 (1280×800), promo-small-440x280.png, marquee-1400x560.png, icon-128.png.
// Panel frames are taken from the demo page (demo/tidemark-panel-demo.html: the same panel.js + wallet.js, a fake network and sample prices,
// no network calls). The wallet is a normal phrase import (NOT the Skip button), the well-known test phrase "test … junk" (Hardhat address, not a secret).
// Mainnet balances are demo samples (tmDemoFundMainnet), testnets are zeroed so "All networks" shows mainnets only.
// Run: node demo/build-demo.mjs && NODE_PATH=…/node_modules node tools/store-assets.cjs
// Frame fonts (Anton, JetBrains Mono) come from Google Fonts at render time (internet needed); in the PNG they are already baked in.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '..'), DEMO = path.join(ROOT, 'demo/tidemark-panel-demo.html'), OUT = process.argv[2], RAW = path.join(require('os').tmpdir(), 'tide-store-raw');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=JetBrains+Mono:wght@500;700&family=Hanken+Grotesk:wght@400;500&display=block">';
const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="3.5" rx="1" fill="#e8eff4"/><path d="M4.5 15Q8.33 12 12.17 15T19.83 15T27.5 15" fill="none" stroke="#7fe3ff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 24.5Q8.33 18 12.17 24.5T19.83 24.5T27.5 24.5" fill="none" stroke="#2a97b8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BG = 'background:radial-gradient(60% 80% at 30% 120%,rgba(42,151,184,.34),rgba(42,151,184,0) 70%),linear-gradient(180deg,#070c11,#05080b 60%,#03060a);';
// brand waves (as in brand/src/brand.html): layers of sine waves, lighter toward the bottom
function waves(w, h, n, amp, seed) {
  const cols = ['#2a97b8', '#7fe3ff', '#b9c7d1']; let s = '<svg class="wv" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">';
  for (let k = 0; k < n; k++) {
    const y = h * (.18 + k * (.8 / n)), a = amp * (.5 + k / n), f = .006 + k * .0013, ph = seed + k * 1.7; let d = 'M0 ' + y;
    for (let x = 0; x <= w; x += 8) d += ' L' + x + ' ' + (y + a * Math.sin(x * f + ph) + a * .35 * Math.sin(x * f * 2.3 + ph * 1.3)).toFixed(1);
    s += '<path d="' + d + '" fill="none" stroke="' + cols[k % 3] + '" stroke-opacity="' + (.10 + .6 * k / n).toFixed(2) + '" stroke-width="' + (1 + k * .25).toFixed(2) + '"/>';
  }
  return s + '</svg>';
}
const CSS = '*{box-sizing:border-box;margin:0;padding:0}html,body{background:#05080b}.wv{position:absolute;left:0;bottom:0}'
  + '.k{display:flex;gap:14px;align-items:center;font:500 15px "JetBrains Mono",monospace;letter-spacing:.18em;text-transform:uppercase;color:#b9c7d1}.k svg{width:38px;height:38px}'
  + 'h1{font:400 96px/.92 Anton,Impact,sans-serif;text-transform:uppercase;letter-spacing:.01em;color:#e8eff4;margin:30px 0 26px}h1 i{font-style:normal;color:#7fe3ff}'
  + 'p{font:400 21px/1.5 "Hanken Grotesk",Arial,sans-serif;color:#c9d6df;max-width:30ch}';
const SHOTS = [
  ['01-home', 'Your crypto.<br><i>Your keys.</i>', 'One balance across your networks, with prices and 24h change. Keys stay in your browser, encrypted with your password.'],
  ['02-rails', 'Draw the<br><i>line.</i>', 'Every AI agent gets five rails: on/off, allowed addresses, a price source, spending limits, and your approval above a threshold.'],
  ['03-approve', 'Big ones<br><i>wait for you.</i>', 'A payment above your threshold waits for Approve or Cancel, with a countdown. No answer means it is not sent.'],
  ['04-report', 'Every payment.<br><i>On the record.</i>', 'Each agent has a 7-day report: payments, swaps, P&amp;L and every refusal by rail. Plans you approve once stay inside a hard budget.'],
  ['05-chat', 'It proposes.<br><i>You apply.</i>', 'The wallet assistant shows a change as was → now. Nothing changes until you press Apply. It never signs.']
];
function frame(png, h1, sub) {
  return '<!doctype html><meta charset="utf-8">' + FONTS + '<style>' + CSS + 'body{position:relative;overflow:hidden;width:1280px;height:800px;' + BG + '}'
    + '.l{position:absolute;left:84px;top:150px;width:640px}.ph{position:absolute;right:96px;top:16px;width:384px;height:768px;border-radius:20px;overflow:hidden;border:1px solid rgba(185,199,209,.28);box-shadow:0 0 0 8px rgba(127,227,255,.04),0 30px 90px rgba(0,0,0,.65),0 0 120px rgba(42,151,184,.22)}.ph img{display:block;width:384px;height:768px}'
    + '.ln{position:absolute;left:0;width:800px;top:640px;height:1.5px;background:linear-gradient(90deg,rgba(185,199,209,0),rgba(185,199,209,.6) 18%,rgba(185,199,209,.6) 82%,rgba(185,199,209,0))}</style>'
    + waves(1280, 230, 8, 11, 2.1) + '<div class="ln"></div>'
    + '<div class="l"><div class="k">' + MARK + 'Tide Wallet</div><h1>' + h1 + '</h1><p>' + sub + '</p></div>'
    + '<div class="ph"><img src="data:image/png;base64,' + png.toString('base64') + '"></div>';
}

(async () => {
  if (!fs.existsSync(DEMO)) throw new Error('build the demo first: node demo/build-demo.mjs');
  const br = await chromium.launch({ headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'] });
  const p = await br.newPage({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const raw = {};
  const vis = () => p.evaluate(() => (document.getElementById('app').innerText.match(/\bdemo\b|testnet|sepolia|\(test\)|sample|\.example|story|Skip this step/gi) || []));
  const shot = async (k, hide) => {
    await p.evaluate(h => { const a = document.activeElement; if (a && a.blur) a.blur(); if (h) { const st = document.createElement('style'); st.id = 'shot-hide'; st.textContent = h + '{display:none!important}'; document.head.appendChild(st); } }, hide || '');
    await p.waitForTimeout(800); raw[k] = await p.screenshot();
    console.log(k.padEnd(12), 'visible words:', JSON.stringify(await vis()));
    await p.evaluate(() => { const s = document.getElementById('shot-hide'); if (s) s.remove(); });
  };
  const quiet = () => p.waitForFunction(() => !document.querySelector('.tw-toast:not([hidden])'), null, { timeout: 15000 }).catch(() => {});
  const top = () => p.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); });
  const HIDE = '.tmd-notes, [data-tw=story-bar]';
  await p.goto('file:///' + DEMO.replace(/\\/g, '/') + '?chain=base&sea=gl'); await p.waitForSelector('.tm-onb');
  await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
  const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
  await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(2000);
  await p.evaluate(() => { tmDemoFundMainnet('ethereum', { native: '0.42', USDC: '1250' }); tmDemoFundMainnet('arbitrum', { native: '0.15', USDC: '310' }); tmDemoEmptyTestnets(); });
  await p.click('[aria-label=Settings]'); await p.click('.tw-mrow[data-tw=lock]'); await p.waitForSelector('text=Welcome back');
  await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]'); await p.waitForSelector('[data-tw=net-pick]', { timeout: 20000 });
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=all]'); await p.waitForTimeout(3500);
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base]'); await p.waitForTimeout(1500);
  const seed = await p.evaluate(() => tmDemoSeed()); if (!seed.ok) throw new Error('seed: ' + JSON.stringify(seed));
  await p.waitForTimeout(1200); await quiet();
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=all]'); await p.waitForTimeout(3500);
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(800); await top(); await quiet(); await shot('01-home', HIDE);
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base]'); await p.waitForTimeout(1500);
  await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=agent-name]:text-is("Shopping bot")'); await p.waitForTimeout(1200);
  await quiet(); await shot('02-rails', HIDE);
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(600);
  await p.click('.tw-top .tw-ibtn.is-line'); await p.waitForSelector('[data-tw=req][data-status=pending]', { timeout: 10000 });
  await p.waitForTimeout(1500); await quiet(); await shot('03-approve', HIDE);
  await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
  const n0 = await p.locator('[data-tw=msg-bot]').count();
  await p.click('[data-tw=chat-input]'); await p.keyboard.type('set Shopping bot daily line to 150 USDC'); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter');
  await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0, { timeout: 20000 }); await p.waitForSelector('[data-tw=rail-card]', { timeout: 10000 });
  await p.waitForTimeout(800); await quiet(); await shot('05-chat', HIDE + ', .tw-toast');
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(600);
  await p.evaluate(() => { window.TM_STORY_SPEED = 1; tmDemoTrading(); });
  await p.waitForFunction(() => !!globalThis.tmDemoTradingDone, null, { timeout: 180000 });
  await p.waitForFunction(() => !document.querySelector('.tw-sheet'), null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(3000); await quiet();
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(600); await p.click('[data-tw=nav-agents]'); await p.waitForTimeout(600);
  await p.click('[data-tw=agent-name]:text-is("Shopping bot")'); await p.waitForTimeout(800);
  await p.click('[data-tw=agent-tab-report]'); await p.waitForTimeout(1500);
  await p.waitForTimeout(1500); await top(); await quiet();
  console.log('04 state:', JSON.stringify(await p.evaluate(() => ({ sheet: !!document.querySelector('.tw-sheet'), toast: !!document.querySelector('.tw-toast:not([hidden])'), local: /localhost|127\.0\.0\.1/.test(document.getElementById('app').innerText), head: (document.querySelector('[data-tw=agent-name], .tw-ag-name, h2') || {}).innerText }))));
  await shot('04-report', HIDE + ', .tw-toast');
  if (errs.length) console.log('page errors:', errs.join(' | '));
  for (const k in raw) fs.writeFileSync(path.join(OUT, 'raw-' + k + '.png'), raw[k]);
  await br.close(); console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
