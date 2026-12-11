// E2E: Tide Hub in the real extension (dist). No chat server is running here, so bg.js serves the copy bundled at build time;
// TIDE is not live (pass.js PASS_TOKEN null): the pass says Soon and reads no chain. Run: npm run build && NODE_PATH=<…> node test/e2e-hub.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs');
const DIST = path.resolve(__dirname, '../dist');
const NSLIDES = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../server/chat-proxy/hub/news.json'), 'utf8')).slides.filter(x => x.id !== 'tide-live').length;   // the bundled feed decides how many (the launch slide waits for a verified live TIDE)
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [], hosts = new Set();
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    ctx.on('request', r => { try { hosts.add(new URL(r.url()).host); } catch (e) { /* data: */ } });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
    await p.waitForSelector('[data-tw=hub-ad]', { timeout: 15000 });
    ok('banner under the network picker', await p.evaluate(() => { const n = document.querySelector('[data-tw=net-pick]'), a = document.querySelector('[data-tw=hub-ad]'); return a.getBoundingClientRect().top >= n.getBoundingClientRect().bottom - 1; }));
    await p.waitForSelector('.tw-hubcar', { timeout: 15000 });
    ok('banner: image carousel from the bundled feed, ' + NSLIDES + ' slides', await p.locator('[data-tw=hub-slide]').count() === NSLIDES);
    ok('0.3.0: no launch slide before this wallet has verified TIDE live', await p.locator('[data-tw=hub-slide] img[src$="slide-4.webp"]').count() === 0);
    ok('banner: slides are images inside the package', (await p.$$eval('[data-tw=hub-slide] img', l => l.map(i => i.naturalWidth > 0 && new URL(i.src).protocol === 'chrome-extension:'))).every(Boolean));
    ok('banner: each slide has a readable label', /Tide Pass/.test(await p.getAttribute('[data-tw=hub-slide]:first-child', 'aria-label')));
    await p.mouse.move(2, 2); await p.waitForTimeout(5800);
    ok('banner: turns by itself', (await p.getAttribute('.tw-hubcar', 'data-slide')) !== '1');
    await p.click('[data-tw=hub-dot]:nth-child(' + NSLIDES + ')'); await p.waitForTimeout(300);
    ok('banner: dots pick a slide', (await p.getAttribute('.tw-hubcar', 'data-slide')) === String(NSLIDES));
    const box = await p.$eval('[data-tw=hub-ad-close]', b => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    ok('banner: close is 44 px', box[0] >= 44 && box[1] >= 44, box);
    await p.click('[data-tw=hub-slide][aria-hidden=false]'); await p.waitForSelector('[data-tw=pass-soon]', { timeout: 15000 });
    ok('pass: Soon (TIDE not live)', /Soon/.test(await p.textContent('[data-tw=pass-soon]')));
    await p.waitForSelector('[data-tw=hub-feed] .tw-post');
    ok('feed: release 0.2.2 from the bundled copy', await p.locator('[data-tw=post-rel-0\\.2\\.2]').count() === 1);
    ok('feed: offline note', await p.locator('[data-tw=hub-offline]').count() === 1);
    ok('feed: no early post offline', await p.locator('.tw-post.is-early').count() === 0);
    ok('no link button before launch', await p.locator('[data-tw=pass-link]').count() === 0);
    const st = await sw.evaluate(async () => (await chrome.storage.local.get('tm.pass'))['tm.pass'] || null);
    ok('no pass read before launch (nothing cached)', st === null, st);
    ok('no console errors', errs.length === 0, errs);
  } catch (e) { fail++; console.log('FAIL exception', e.message); }
  finally { await ctx.close(); console.log('\n' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0); }
})();
