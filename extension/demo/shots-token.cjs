// Token page screenshots (400x800 and 360x800, dpr 2) of the demo panel + horizontal scroll and touch-target checks.
// Run: NODE_PATH=<node_modules with playwright> node demo/shots-token.cjs [outDir]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = path.resolve(__dirname, 'tidemark-panel-demo.html');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'shots-token'));
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///' + FILE.replace(/\\/g, '/') + '?sea=gl&mainnet=1';
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const report = [];
  for (const W of [400, 360]) {
    const ctx = await br.newContext({ viewport: { width: W, height: 800 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const hs = () => p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.tw-body')].map(b => b.scrollWidth - b.clientWidth)));
    const small = () => p.evaluate(() => [...document.querySelectorAll('[data-tw=token-page] button, [data-tw=token-page] a')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { tw: b.dataset.tw || b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.w < 44 || x.h < 44));
    const shot = async (n, o = {}) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, W + '-' + n + '.png') }); report.push([W, n, 'hscroll', await hs(), 'small', JSON.stringify(await small())].join(' ')); };
    const home = async () => { await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token]'); };
    const open = async (chain, sym) => {
      await home(); const sel = '[data-tw=token][data-chain="' + chain + '"][data-sym="' + sym + '"]';
      if (!(await p.$(sel))) { await p.click('[role=switch]:has-text("Hide zero")'); await p.waitForSelector(sel); }
      await p.$eval(sel, e => e.scrollIntoView({ block: 'center' })); await p.click(sel); await p.waitForSelector('[data-tw=token-page]');
      await p.waitForSelector('[data-tw=tk-chart], [data-tw=tk-chart-na], [data-tw=tk-chart-test]', { timeout: 8000 }).catch(() => {});
    };
    const range = async r => { await p.click('[data-tw=tk-range][data-range="' + r + '"]'); await p.waitForSelector('[data-tw=tk-chart], [data-tw=tk-chart-na]'); await p.waitForTimeout(200); };
    const bottom = async n => { await p.evaluate(() => { const b = document.querySelector('.tw-body'); b.scrollTop = b.scrollHeight; }); await shot(n); await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; }); };
    await p.goto(URL0); await p.waitForSelector('.tm-onb');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('.tw-top .tw-cap [data-tw=evm-stack]'); await p.waitForTimeout(1200);
    if (W === 400) {
      await open('solana', 'SOL'); await shot('1-sol-1d');
      // scrub: hover in the middle of the chart shows the tooltip
      const bb = await p.$eval('[data-tw=tk-chart]', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.62, y: r.top + r.height / 2 }; });
      await p.mouse.move(bb.x, bb.y); await shot('1b-sol-1d-scrub'); await p.mouse.move(5, 5);
      await bottom('1c-sol-details');
      report.push('aria ' + await p.$eval('[data-tw=tk-chart]', e => e.getAttribute('aria-label')));
      await open('base', 'ETH'); await range('1W'); await shot('2-eth-base-1w');
      await open('base', 'USDC'); await range('1D'); await shot('3-usdc-base'); await bottom('3b-usdc-details');
      await open('bitcoin', 'BTC'); await shot('4-btc-nonevm'); await bottom('4b-btc-details');
      // balance hidden: the eye on Home, then the SOL page
      await home(); await p.click('.tw-bal-num .tw-ibtn'); await open('solana', 'SOL'); await bottom('5-balance-hidden');
      await home(); await p.click('.tw-bal-num .tw-ibtn');
      // chart unavailable: the demo price service stops answering for charts
      await p.evaluate(() => { globalThis.tmDemoChartDown = true; });
      await open('tron', 'TRX'); await range('3M'); await shot('6-chart-unavailable');
      await p.evaluate(() => { globalThis.tmDemoChartDown = false; });
      await open('base-sepolia', 'ETH'); await shot('7-testnet-no-chart');
    } else {
      await open('solana', 'SOL'); await shot('8-sol-360'); await range('All'); await shot('8b-sol-360-all'); await bottom('8c-sol-360-details');
      await open('stellar', 'USDC'); await shot('9-stellar-usdc-360');
    }
    report.push(W + ' errors ' + JSON.stringify(errs));
    await ctx.close();
  }
  await br.close();
  console.log(report.join('\n'));
})().catch(e => { console.error(e); process.exit(1); });
