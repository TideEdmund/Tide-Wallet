// Rails v2 E2E in the built extension (dist/): backup banner, confirmations, Stop all, site connection notification, agent card.
// Spends no money. Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-rails2.cjs
// The backup banner screenshot goes to ../../shots-rails2 (the other rails v2 screenshots come from demo/check-demo.cjs).
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist'), PAGE = fs.readFileSync(path.resolve(__dirname, '../examples/agent.html'));
const RS = path.resolve(__dirname, '../../shots-rails2'); fs.mkdirSync(RS, { recursive: true });
const PW = 'harbour light 42';
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const A = 'http://127.0.0.1:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-r2-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host, URLP = 'chrome-extension://' + id + '/sidepanel.html';
    const open = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push('panel ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); await p.setViewportSize({ width: 400, height: 800 }); await p.goto(URLP); return p; };
    let p = await open(); await p.waitForSelector('.tm-onb');
    // ---------- backup banner: wallet created, panel closed on the words screen ----------
    await p.click('text=Create a new wallet'); const pws = p.locator('input[type=password]');
    await pws.nth(0).fill(PW); await pws.nth(1).fill(PW); await p.click('button:text-is("Continue")'); await p.waitForSelector('.tm-words', { timeout: 60000 });
    const words = await p.$$eval('.tm-words b', b => b.map(x => x.textContent));
    await p.close();
    p = await open(); await p.waitForSelector('.tw-acts', { timeout: 20000 });
    await p.waitForSelector('[data-tw=backup-banner]', { timeout: 5000 }).catch(() => {});
    ok('backup banner: wallet opened without the word check -> "Save your recovery phrase" on the home screen', /Save your recovery phrase/.test(await p.textContent('[data-tw=backup-banner]').catch(() => '')));
    ok('backup flag on disk is false', (await sw.evaluate(async () => (await chrome.storage.local.get('tm.backup'))['tm.backup'])) === false);
    await p.waitForTimeout(600); await p.screenshot({ path: path.join(RS, '11-backup-banner.png') });
    await p.click('[data-tw=backup-open]'); await p.waitForSelector('[data-tw=backup-pw]');
    await p.fill('[data-tw=backup-pw]', 'nope nope nope'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=backup-sheet] .tw-err');
    ok('backup: wrong password refused', /Wrong password/.test(await p.textContent('[data-tw=backup-sheet] .tw-err')));
    await p.fill('[data-tw=backup-pw]', PW); await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=backup-wrote]');
    ok('backup: the same 12 words', (await p.$$eval('[data-tw=backup-sheet] .tm-words b', b => b.map(x => x.textContent))).join(' ') === words.join(' '));
    await p.click('[data-tw=backup-next]'); ok('backup: must tick the box', /Tick the box/.test(await p.textContent('[data-tw=backup-sheet]')));
    await p.check('[data-tw=backup-wrote]'); await p.click('[data-tw=backup-next]'); await p.waitForSelector('[data-tw=backup-word]');
    const ns = await p.$$eval('[data-tw=backup-word]', l => l.map(x => +x.dataset.n));
    for (let k = 0; k < ns.length; k++) await p.fill('[data-tw=backup-word][data-n="' + ns[k] + '"]', k === 0 ? 'wrong' : words[ns[k] - 1]);
    await p.click('[data-tw=backup-confirm]'); ok('backup: a wrong word is refused', /does not match/.test(await p.textContent('[data-tw=backup-sheet]')));
    await p.fill('[data-tw=backup-word][data-n="' + ns[0] + '"]', words[ns[0] - 1]); await p.click('[data-tw=backup-confirm]');
    await p.waitForSelector('[data-tw=backup-sheet]', { state: 'detached' }); await p.waitForTimeout(300);
    ok('backup confirmed: banner gone, flag true', (await p.locator('[data-tw=backup-banner]').count()) === 0 && (await sw.evaluate(async () => (await chrome.storage.local.get('tm.backup'))['tm.backup'])) === true);
    await p.close(); p = await open(); await p.waitForSelector('.tw-acts'); await p.waitForTimeout(500);
    ok('backup: banner stays gone after reopening the panel', (await p.locator('[data-tw=backup-banner]').count()) === 0);

    // ---------- site connection notification with the panel closed: Approve = Careful rails, access for 1 day ----------
    const ag = await ctx.newPage(); ag.on('pageerror', e => errs.push('agent ' + e.message)); await ag.goto(A);
    await p.click('[aria-label=Settings]'); await p.click('[data-tw=menu-sites]'); await p.click('[data-tw=site-connect]');
    await p.fill('[data-tw=site-origin]', A); await p.click('[data-tw=site-allow]'); await p.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
    await ag.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    await p.close(); await ag.waitForTimeout(400);
    const R = (m, q) => ag.evaluate(([m, q]) => window.tide.request({ method: m, params: q }), [m, q]);
    const c = await R('tide_connect', { name: 'Night bot', reason: 'pays for data' }); await ag.waitForTimeout(600);
    const nl = await sw.evaluate(async () => Object.keys(await chrome.notifications.getAll()));
    ok('connect notification: panel closed -> system notification for the site', c.status === 'pending' && nl.includes('tm-cn-' + c.requestId), nl);
    const rr = await sw.evaluate(id => self.tmNotes.button('tm-cn-' + id, 0), c.requestId);
    const inf = await R('tide_info');
    ok('connect notification: Approve -> connected with Careful rails (10 / 5 / 5), access 1 day', rr && rr.ok && inf.connected && inf.agent.dailyLine === 10 && inf.agent.approveAbove === 5 && inf.agent.perTxLimit === 5 && inf.agent.accessUntil > Date.now() + 86000000, inf);
    ok('nets v0.2.2: the notification Approve (no sheet, no real-funds checkbox) keeps the agent on a test network', JSON.stringify(inf.agent.chains) === '["base-sepolia"]', inf.agent.chains);
    ok('connect notification: cleared after the answer', !(await sw.evaluate(async () => Object.keys(await chrome.notifications.getAll()))).some(n => n.startsWith('tm-cn-')));
    const big = await R('tide_propose', { chain: 'base-sepolia', amount: 6, to: '0x' + 'ab'.repeat(20), source: 's' });
    ok('Careful rails in force: no address on the chart yet -> UNKNOWN_ADDRESS', big.code === 'UNKNOWN_ADDRESS', big);

    // ---------- agent card v2 in the real engine ----------
    p = await open(); await p.waitForSelector('.tw-acts');
    await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=agent-name]:text-is("Night bot")'); await p.waitForSelector('[data-tw=tpl-careful]');
    ok('card: Careful highlighted; access countdown ~1 day', await p.getAttribute('[data-tw=tpl-careful]', 'aria-checked') === 'true' && /(23|24) h \d+ min left/.test(await p.textContent('[data-tw=access-left]')), await p.textContent('[data-tw=access-left]'));
    await p.click('[data-tw=acc-forever]'); await p.waitForFunction(() => /until you stop/.test(document.querySelector('[data-tw=access-left]').textContent), null, { timeout: 5000 }).catch(() => {});
    ok('card: access "until I stop" clears the end time', /until you stop/.test(await p.textContent('[data-tw=access-left]')) && (await R('tide_info')).agent.accessUntil === null);
    await p.click('[data-tw=lock-300]'); await p.waitForTimeout(300);
    ok('card: time to answer 5 min -> the site sees timelockSec 300', (await R('tide_info')).agent.timelockSec === 300);
    await p.fill('[data-tw=month-in]', '40'); await p.press('[data-tw=month-in]', 'Enter'); await p.waitForTimeout(300);
    ok('card: month line saved (the site sees it)', (await R('tide_info')).agent.monthLine === 40);
    await p.waitForFunction(() => document.querySelectorAll('[data-tw=report] [data-tw=bar]').length === 7, null, { timeout: 5000 }).catch(() => {});
    ok('card: report with 7 bars and the refusal counted on <chart>', (await p.locator('[data-tw=report] [data-tw=bar]').count()) === 7 && /chart/.test(await p.getAttribute('[data-tw=refusals] .tw-ref.is-hit', 'data-rail')));
    // ---------- Stop all: confirmation, Esc cancels, Enter executes ----------
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=stop-all]');
    await p.click('[data-tw=stop-all]'); await p.waitForSelector('[data-tw=stopall-sheet]'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' });
    ok('Stop all: Esc cancels (agent still on)', (await R('tide_info')).agent.paused === false);
    await p.click('[data-tw=stop-all]'); await p.waitForSelector('[data-tw=stopall-sheet]'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' }); await p.waitForTimeout(400);
    const st = await R('tide_propose', { chain: 'base-sepolia', amount: 1, to: '0x' + 'ab'.repeat(20), source: 's' });
    ok('Stop all: Enter confirms -> agent paused, the site is refused by <switch> PAUSED, badge clear', (await R('tide_info')).agent.paused === true && st.code === 'PAUSED' && await sw.evaluate(() => chrome.action.getBadgeText({})) === '', st);
    // ---------- Kill (hold) -> Remove with confirmation; disconnecting removes the bridge ----------
    await p.click('[data-tw=agent]:has-text("Night bot") button:text-is("Kill")'); await p.check('.tw-sheet [data-tw=confirm-box]'); await p.click('.tw-sheet [data-tw=hold]'); await p.waitForTimeout(600);
    ok('kill: the site loses its bridge registration', (await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)) === 0);
    await p.click('[data-tw=agent-remove]'); await p.waitForSelector('[data-tw=remove-sheet]'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    ok('remove: confirmed with Enter -> agent gone', (await p.locator('[data-tw=agent]:has-text("Night bot")').count()) === 0);
  } catch (e) {
    ok('no crash', false, e.message);
    try { const pg = ctx.pages().find(x => x.url().includes('sidepanel')); if (pg) await pg.screenshot({ path: path.join(os.tmpdir(), 'tm-e2e-r2-fail.png') }); } catch (x) { /* */ }
  }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
