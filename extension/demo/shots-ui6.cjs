// ui6: 360 and 400 px screenshots (onboarding, home, account menu, settings, swap) of the demo panel + horizontal scroll measurements.
// Run: NODE_PATH=<node_modules with playwright> node demo/shots-ui6.cjs [outDir]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = path.resolve(__dirname, 'tidemark-panel-demo.html');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'shots-ui6'));
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///' + FILE.replace(/\\/g, '/');
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium' });
  for (const W of [360, 400]) {
    const ctx = await br.newContext({ viewport: { width: W, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const hs = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const shot = async n => { await p.waitForTimeout(450); await p.screenshot({ path: path.join(OUT, W + '-' + n + '.png') }); console.log(W, n, 'hscroll', await hs()); };
    await p.goto(URL0); await p.waitForSelector('.tm-onb');
    await shot('1-onboarding');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('.tw-top .tw-cap [data-tw=evm-stack]');
    await p.waitForTimeout(800);
    await shot('2-home');
    const m = await p.evaluate(() => { const c = document.querySelector('.tw-top .tw-cap'), s = c.querySelector('.tw-cap-txt small'), n = c.querySelector('[data-tw=acc-nets]');
      const r = x => x.getBoundingClientRect(); return { cap: Math.round(r(c).width), addrClipped: s.scrollWidth > s.clientWidth + 1, addr: s.textContent, addrRight: Math.round(r(s).right), netsLeft: Math.round(r(n).left), capH: Math.round(r(c).height) }; });
    console.log(W, 'pill', JSON.stringify(m));
    await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-menu]');
    await shot('3-account-menu');
    await p.click('[data-tw=eco-copy]'); await shot('3b-account-menu-copied');
    await p.keyboard.press('Escape');
    await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=menu]');
    await shot('4-menu');
    await p.click('[data-tw=menu-settings]'); await p.waitForTimeout(300);
    await shot('5-settings');
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    await p.click('[data-tw=nav-home]').catch(() => {});
    await p.click('.tw-acts .tw-act:has-text("Swap")'); await p.waitForTimeout(600);
    await shot('6-swap');
    console.log(W, 'errors', JSON.stringify(errs));
    await ctx.close();
  }
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
