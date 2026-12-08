// "Run without me" trading session E2E: the agent site places a DCA plan -> the owner approves -> "Run without me" in the card -> sheet:
// duration, password (a wrong one is refused) -> session: "▶" badge, banner on home, line in the card -> Lock -> lock screen with the banner ->
// a plan step with the wallet locked (tradeTick with the key from the lease; the test phrase address is empty, so the step hits the rails or FUNDS;
// nothing is sent) and a system notification -> End on the lock screen -> badge cleared, no lease -> Activity: start and end.
// Frames: shots-session/. Run: npm run build && NODE_PATH=… node test/e2e-session.cjs (about 2 minutes: waits for the once-a-minute plan step)
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist'), PAGE = fs.readFileSync(path.resolve(__dirname, '../examples/agent.html'));
const SHOTS = path.resolve(__dirname, '../../shots-session'); fs.mkdirSync(SHOTS, { recursive: true });
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const PEER = '0x' + 'ab'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const A = 'http://localhost:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ss-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const panel = await ctx.newPage(); panel.on('pageerror', e => errs.push('panel ' + e.message));
    await panel.setViewportSize({ width: 400, height: 860 });
    const shot = async n => { await panel.waitForTimeout(450); await panel.screenshot({ path: path.join(SHOTS, n + '.png') }); };
    await panel.goto('chrome-extension://' + id + '/sidepanel.html'); await panel.waitForSelector('.tm-onb');
    await panel.click('button:text-is("I have a recovery phrase")'); await panel.fill('textarea', PHRASE);
    const pws = panel.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await panel.click('button:text-is("Import")'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });
    const ag = await ctx.newPage(); ag.on('pageerror', e => errs.push('agent ' + e.message));
    await ag.goto(A);
    await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]'); await panel.waitForSelector('[data-tw=site-connect]');
    await panel.click('[data-tw=site-connect]'); await panel.waitForSelector('[data-tw=site-origin]');
    await panel.fill('[data-tw=site-origin]', A); await panel.click('[data-tw=site-allow]'); await panel.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
    await ag.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    await panel.keyboard.press('Escape'); await panel.waitForSelector('[data-tw=menu]'); await panel.keyboard.press('Escape'); await panel.waitForSelector('.tw-acts');
    const R = (m, p) => ag.evaluate(([m, p]) => window.tide.request({ method: m, params: p }), [m, p]);
    await R('tide_connect', { name: 'Trader', reason: 'DCA while I am away' });
    await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    await panel.click('.tm-conn [data-tw=tpl-open]');
    await panel.fill('.tm-conn [aria-label="Allowed address"]', PEER); await panel.fill('.tm-conn [aria-label="Address label"]', 'feed');
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });
    const pl = await R('tide_plan', { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1 }, schedule: { everySec: 60 }, maxRuns: 20, budget: 3, source: 'DefiLlama', what: 'e2e session DCA' });
    ok('tide_plan waits for the owner', pl.verdict === 'needs_approval', pl);
    await panel.click('.tw-top .tw-ibtn.is-line'); await panel.waitForSelector('[data-tw=tcard][data-kind=plan][data-status=pending]');
    ok('a pending plan has no "Run without me" yet (only running ones)', await panel.locator('[data-tw=tcard][data-status=pending] [data-tw=session-start]').count() === 0);
    await panel.bringToFront(); await panel.click('[data-tw=tcard][data-kind=plan] [data-tw=trade-approve]');
    await panel.click('[data-tw=nav-agents]'); await panel.waitForSelector('[data-tw=open-plans]'); await panel.click('[data-tw=open-plans]');
    await panel.waitForSelector('[data-tw=plans] [data-tw=tcard][data-status=active] [data-tw=session-start]', { timeout: 15000 });
    ok('running plan card: "Waits while the wallet is locked" + Run without me', /Waits while the wallet is locked/.test(await panel.textContent('[data-tw=tcard][data-status=active] [data-tw=tcard-session]')));
    await panel.waitForTimeout(600); await panel.evaluate(() => { const e = document.querySelector('[data-tw=tcard][data-status=active] [data-tw=tcard-session]'); if (e) e.scrollIntoView({ block: 'center' }); }); await shot('01-card-run-without-me');
    await panel.click('[data-tw=tcard][data-status=active] [data-tw=session-start]'); await panel.waitForSelector('[data-tw=session-sheet]');
    const sh = await panel.textContent('[data-tw=session-sheet]');
    ok('sheet: 1 h / 4 h / 8 h / until the plan ends, covers 1, honest limits (Chrome open, computer awake, malware out of scope, never the phrase)',
      await panel.locator('[data-tw=session-len] .tw-chip').count() === 4 && /Covers the 1 plan or order/.test(sh) && /minimised/.test(sh) && /awake/.test(sh) && /Malware/.test(sh) && /Never the recovery phrase/.test(sh) && /24 h at most/.test(sh), sh.slice(0, 500));
    ok('sheet: 4 hours is picked by default', (await panel.getAttribute('[data-tw=session-len-4]', 'aria-checked')) === 'true');
    await panel.click('[data-tw=session-len-1]');
    await panel.fill('[data-tw=session-pw]', 'not my password'); await panel.click('[data-tw=session-go]'); await panel.waitForSelector('[data-tw=session-error]');
    ok('wrong password: refused, no session, the field is cleared', /Wrong password/.test(await panel.textContent('[data-tw=session-error]')) && (await panel.inputValue('[data-tw=session-pw]')) === '' && (await sw.evaluate(() => chrome.action.getBadgeText({}))) !== '▶');
    await panel.fill('[data-tw=session-pw]', PW); await shot('02-sheet');
    await panel.click('[data-tw=session-go]'); await panel.waitForSelector('[data-tw=session-sheet]', { state: 'detached', timeout: 20000 });
    await panel.waitForSelector('[data-tw=tcard-session].is-on', { timeout: 10000 });
    ok('card: "Runs without you until HH:MM" with End', /Runs without you until \d\d:\d\d/.test(await panel.textContent('[data-tw=tcard-session].is-on')) && await panel.locator('[data-tw=tcard-session].is-on [data-tw=session-end]').count() === 1);
    await panel.waitForTimeout(800); await panel.evaluate(() => { const e = document.querySelector('[data-tw=tcard-session].is-on'); if (e) e.scrollIntoView({ block: 'center' }); }); await shot('03-card-in-session');
    ok('toolbar badge: ▶ (distinct colour) and a title with the end time', await sw.evaluate(() => chrome.action.getBadgeText({})) === '▶'
      && (await sw.evaluate(() => chrome.action.getBadgeBackgroundColor({}))).join() === '31,158,143,255' && /agents trading until \d\d:\d\d/.test(await sw.evaluate(() => chrome.action.getTitle({}))));
    const lease = await sw.evaluate(() => chrome.storage.session.get('tm.lease').then(o => o['tm.lease']));
    ok('lease in session memory: one account key, the plan id, no phrase', lease && Object.keys(lease.keys).length === 1 && lease.planIds.length === 1 && !JSON.stringify(lease).includes('test test') && !('m' in lease), lease && Object.keys(lease));
    ok('the agent page has no access to session memory', await ag.evaluate(() => typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.session));
    await panel.bringToFront(); await panel.click('[data-tw=nav-home]'); await panel.waitForSelector('[data-tw=session-banner]'); await panel.waitForTimeout(1500);
    ok('home: "Agents trading until HH:MM · End"', /Agents trading until \d\d:\d\d/.test(await panel.textContent('[data-tw=session-banner]')) && /1 plan or order on 1 account/.test(await panel.textContent('[data-tw=session-banner]')));
    await shot('04-home-banner');
    // Lock = the same as auto-lock: the phrase is erased, the lease lives
    await panel.bringToFront(); await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=lock]');
    await panel.waitForSelector('[data-tw=unlock]'); await panel.waitForSelector('[data-tw=lock-session] [data-tw=session-banner]'); await panel.waitForTimeout(300);
    ok('lock screen: session banner with End; the password field keeps the focus', /Agents trading until/.test(await panel.textContent('[data-tw=lock-session]')) && await panel.evaluate(() => document.activeElement && document.activeElement.type === 'password'));
    await shot('05-lock-screen-banner');
    const sess = await sw.evaluate(() => chrome.storage.session.get(null).then(o => Object.keys(o)));
    ok('locked: tm.secret is gone, tm.lease stays', !sess.includes('tm.secret') && sess.includes('tm.lease'), sess);
    ok('locked: the agent site gets LOCKED (lease does not open the wallet)', (await R('tide_plans', {})).code === 'LOCKED');
    // a plan step with the wallet locked: the next run a minute after the first
    await panel.waitForTimeout(62000);
    const t = await sw.evaluate(() => self.tmTrade.tick());
    ok('locked tradeTick works in session mode (the step ran now or on the minute alarm)', t && t.session === true && t.waiting === 0, t);
    const notes = await sw.evaluate(() => chrome.notifications.getAll().then(o => Object.keys(o)));
    ok('a system notification for the step (done or refused)', notes.some(n => n.startsWith('tm-ss-')), notes);
    await panel.click('[data-tw=lock-session] [data-tw=session-end]');
    await panel.waitForFunction(() => !document.querySelector('[data-tw=lock-session] [data-tw=session-banner]'), null, { timeout: 10000 });
    ok('End on the lock screen: banner gone, badge cleared, lease wiped', await sw.evaluate(() => chrome.action.getBadgeText({})) === '' && !(await sw.evaluate(() => chrome.storage.session.get(null).then(o => Object.keys(o)))).includes('tm.lease'));
    const t2 = await sw.evaluate(() => self.tmTrade.tick());
    ok('after End: locked tick runs nothing', t2 && t2.locked === true, t2);
    await panel.fill('input[type=password]', PW); await panel.click('[data-tw=unlock]'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });
    const acts = await panel.evaluate(() => new Promise(res => { const p = chrome.runtime.connect({ name: 'tm-panel' }); p.onMessage.addListener(m => { if (m.id === 99) { res(m.r); p.disconnect(); } }); p.postMessage({ id: 99, method: 'getActivity', args: [80] }); }));
    const tl = acts.map(a => a.title);
    ok('Activity: session started and ended (ended by you, step count)', tl.includes('Trading session started') && acts.some(a => a.title === 'Trading session ended' && /ended by you/.test(a.detail) && /step\(s\) ran/.test(a.detail)), tl.slice(0, 8));
    const P = (await R('tide_plans', {})).plans[0];
    ok('the plan is still running after the session (it waits for the owner, not cancelled); nothing was spent', P.status === 'active' && P.spent === 0 && (P.history.length >= 2 || (P.history[0] && P.history[0].n >= 2)), P);
  } catch (e) {
    ok('no crash', false, e.message);
    try { const pg = ctx.pages().find(x => x.url().includes('sidepanel')); if (pg) await pg.screenshot({ path: path.join(os.tmpdir(), 'tm-e2e-session-fail.png') }); } catch (x) { /* */ }
  }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})();
