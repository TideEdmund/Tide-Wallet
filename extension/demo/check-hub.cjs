// Tide Hub + Tide Pass in the demo panel (demo/tidemark-panel-demo.html). Run: NODE_PATH=…/node_modules node demo/check-hub.cjs
const { chromium } = require('playwright'); const path = require('path');
const FILE = 'file:///' + path.resolve(__dirname, 'tidemark-panel-demo.html').split(path.sep).join('/');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium' });
  async function open(q, vp) {
    const ctx = await br.newContext({ viewport: vp || { width: 400, height: 800 } }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(FILE + q); await p.waitForSelector('.tm-onb');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")'); await p.waitForSelector('[data-tw=act-swap]'); await p.waitForTimeout(1200);
    return { p, ctx, errs };
  }
  const hs = p => p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.tw-body')].map(b => b.scrollWidth - b.clientWidth)));
  try {
    // ---- before launch: "soon" ----
    let { p, ctx, errs } = await open('?pass=soon');
    ok(await p.isVisible('[data-tw=hub-ad]'), 'soon: banner under the network picker');
    ok(await p.evaluate(() => { const n = document.querySelector('[data-tw=net-pick]'), a = document.querySelector('[data-tw=hub-ad]'); return n && a && a.getBoundingClientRect().top > n.getBoundingClientRect().bottom - 1; }), 'banner sits under the networks');
    await p.waitForSelector('.tw-hubcar'); ok((await p.locator('[data-tw=hub-slide]').count()) === 3 && /Tide Pass/.test(await p.getAttribute('[data-tw=hub-slide]', 'aria-label')), 'soon: banner = 3 image slides, labelled');
    ok(!(await p.$('[data-tw=pass-badge]')), 'soon: no holder ring');
    await p.click('[data-tw=hub-ad]'); await p.waitForSelector('[data-tw=pass-soon]');
    ok(/Soon/.test(await p.textContent('[data-tw=pass-soon]')), 'soon: pass card says Soon');
    ok((await p.$$('[data-tw^=tier-]')).length === 3, 'soon: three tiers listed');
    ok(await p.isVisible('[data-tw=hub-feed] [data-tw=post-rel-0\\.2\\.2]'), 'feed: release 0.2.2');
    ok(!(await p.$('[data-tw=hub-feed] .tw-post.is-early')), 'feed: no early post without a Tide link');
    ok(await p.isDisabled('[data-tw=theme-abyss]'), 'soon: Abyss theme locked');
    ok(!/financial advice/i.test(await p.textContent('.tw-view')), 'no disclaimer lines in the Hub (About only)');
    ok(/no payouts, no yield, no fee share/.test(await p.textContent('.tw-view')), 'Hub states: product features only');
    ok(await hs(p) <= 0, 'soon: no horizontal scroll');
    await p.click('.tw-head [aria-label=Back]'); await p.waitForSelector('[data-tw=hub-ad]');
    await p.click('[data-tw=hub-ad-close]'); await p.waitForTimeout(300);
    ok(!(await p.$('[data-tw=hub-ad]')), 'close hides the banner');
    await p.reload(); await p.waitForSelector('.tm-onb'); await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")'); await p.waitForSelector('[data-tw=net-pick]'); await p.waitForTimeout(1500);
    ok(!(await p.$('[data-tw=hub-ad]')), 'the closed banner stays closed after a reload');
    ok(errs.length === 0, 'soon: no console errors ' + JSON.stringify(errs.slice(0, 2)));
    await ctx.close();

    // ---- a Current holder ----
    ({ p, ctx, errs } = await open('?pass=current'));
    await p.waitForSelector('[data-tw=pass-badge]');
    ok(/Current/.test(await p.getAttribute('[data-tw=pass-badge]', 'title')), 'current: holder ring on the avatar');
    ok(/Tide Pass Current/.test(await p.getAttribute('[data-tw=acc-pill], .tw-top button[aria-label^="Account"]', 'aria-label') || ''), 'current: tier in the account label');
    ok((await p.$$eval('[data-tw=hub-slide] img', l => l.every(i => i.naturalWidth > 0))), 'current: slide images load (embedded in the demo)');
    await p.click('[data-tw=hub-ad]'); await p.waitForSelector('[data-tw=pass-card]');
    ok((await p.getAttribute('[data-tw=pass-card]', 'data-tier')) === 'current', 'current: tier on the card');
    ok(/0\.23%/.test(await p.textContent('[data-tw=pass-share]')), 'current: share of supply');
    ok(await p.isVisible('.tw-pass-bar'), 'current: progress to Tide');
    ok(!(await p.isDisabled('[data-tw=theme-coral]')) && await p.isDisabled('[data-tw=theme-gold]'), 'current: Coral open, Gold locked');
    await p.click('[data-tw=theme-coral]');
    ok((await p.getAttribute('.tw-root', 'data-theme')) === 'coral', 'theme applied to the wallet');
    ok(/255, 176, 138/.test(await p.evaluate(() => getComputedStyle(document.querySelector('.tw-root')).getPropertyValue('--tw-live-rgb'))), 'theme recolours the accent');
    await p.click('[data-tw=pass-link]'); await p.waitForSelector('[data-tw=pass-linked]');
    ok(await p.isDisabled('[data-tw=vote-bridge]'), 'current: cannot vote (Tide tier only)');
    ok(await hs(p) <= 0, 'current: no horizontal scroll');
    await ctx.close();

    // ---- a Tide holder at 360 px ----
    ({ p, ctx, errs } = await open('?pass=tide', { width: 360, height: 760 }));
    await p.click('[data-tw=hub-ad]'); await p.waitForSelector('[data-tw=pass-card][data-tier=tide]');
    ok(/Top tier/.test(await p.textContent('[data-tw=pass-card]')), 'tide: top tier text');
    await p.click('[data-tw=pass-link]'); await p.waitForSelector('[data-tw=pass-linked]');
    await p.waitForSelector('[data-tw=hub-feed] .tw-post.is-early');
    ok(true, 'tide: early post after linking');
    await p.click('[data-tw=vote-bridge]'); await p.waitForSelector('[data-tw=vote-bridge].is-mine');
    ok(/42/.test(await p.textContent('[data-tw=vote-bridge]')), 'tide: vote counted');
    await p.click('[data-tw=theme-gold]'); ok((await p.getAttribute('.tw-root', 'data-theme')) === 'gold', 'tide: Gold theme');
    ok(await hs(p) <= 0, 'tide 360 px: no horizontal scroll');
    const small = await p.evaluate(() => [...document.querySelectorAll('.tw-view button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 32).map(b => b.getAttribute('data-tw') || b.textContent).slice(0, 5));
    ok(small.length === 0, 'tide: buttons are at least 32 px tall ' + JSON.stringify(small));
    await p.click('[data-tw=pass-unlink]'); await p.waitForSelector('[data-tw=pass-link]');
    ok(true, 'tide: unlink');
    ok(errs.length === 0, 'tide: no console errors ' + JSON.stringify(errs.slice(0, 2)));
    await ctx.close();

    // ---- reduced motion: the carousel does not turn by itself ----
    const rctx = await br.newContext({ viewport: { width: 400, height: 800 }, reducedMotion: 'reduce' }); const rp = await rctx.newPage();
    await rp.goto(FILE + '?pass=current'); await rp.waitForSelector('.tm-onb'); await rp.click('[data-tw=onb-skip]'); await rp.click('button:text-is("Open the wallet")'); await rp.waitForSelector('[data-tw=hub-ad]');
    await rp.waitForSelector('.tw-hubcar'); await rp.mouse.move(2, 2); await rp.waitForTimeout(5800);
    ok((await rp.getAttribute('.tw-hubcar', 'data-slide')) === '1', 'reduced motion: slides do not turn by themselves');
    await rctx.close();
  } catch (e) { fail++; console.log('FAIL exception', e.message.split('\n')[0]); }
  await br.close();
  console.log(pass + ' passed, ' + fail + ' failed'); if (fail) process.exit(1);
})();
