// E2E: the temporary "Skip this step (testing)" button on the welcome screen. The wallet is created with SKIP_PASSWORD, the password is shown, unlocking with it works.
// Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-skip.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs');
const DIST = path.resolve(__dirname, '../dist');
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    ok('welcome shows the skip button', await p.locator('[data-tw=onb-skip]').count() === 1);
    await p.click('[data-tw=onb-skip]');
    await p.waitForSelector('[data-tw=skip-password]');
    ok('skip: screen shows the test password', (await p.textContent('[data-tw=skip-password]')) === 'tidewallet');
    await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
    ok('skip: wallet opens', await p.locator('.tw-win:not(.is-locked)').count() === 1);
    await p.waitForTimeout(600);
    ok('skip: wallet reminds to save the recovery phrase', /recovery phrase/i.test(await p.textContent('.tw-win')), (await p.textContent('.tw-win')).slice(0, 300));
    await p.reload(); await p.waitForTimeout(800);
    if (await p.locator('[data-tw=unlock]').count()) {
      await p.fill('input[type=password]', 'tidewallet'); await p.click('[data-tw=unlock]');
      await p.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
      ok('skip: test password unlocks the wallet', true);
    } else ok('skip: wallet still unlocked after reload (session)', await p.locator('.tw-win:not(.is-locked)').count() === 1);
    ok('no console errors', errs.length === 0, errs);
  } catch (e) { fail++; console.log('FAIL exception', e.message); }
  finally { await ctx.close(); console.log('\n' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0); }
})();
