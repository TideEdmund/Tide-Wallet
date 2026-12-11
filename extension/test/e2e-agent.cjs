// Stage 2 E2E: agent site (examples/agent.html on 127.0.0.1) -> window.tide -> approval in the panel -> rails.
// v2: the window.tide bridge is installed only after "Connect this site" in the panel (chrome.scripting); lighthouse notifications while the panel is closed.
// Spends no money: the test phrase address is nearly empty, an allowed payment hits FUNDS. Run: npm run build && NODE_PATH=… node test/e2e-agent.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist'), PAGE = fs.readFileSync(path.resolve(__dirname, '../examples/agent.html'));
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const PEER = '0x' + 'ab'.repeat(20), PEER2 = '0x' + 'cd'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port, A = 'http://127.0.0.1:' + port, B = 'http://localhost:' + port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ag-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    let panel = await ctx.newPage(); panel.on('pageerror', e => errs.push('panel ' + e.message));
    await panel.setViewportSize({ width: 400, height: 800 });
    await panel.goto('chrome-extension://' + id + '/sidepanel.html'); await panel.waitForSelector('.tm-onb');
    await panel.click('button:text-is("I have a recovery phrase")'); await panel.fill('textarea', PHRASE);
    const pws = panel.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await panel.click('button:text-is("Import")'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });

    const ag = await ctx.newPage(); ag.on('pageerror', e => errs.push('agent ' + e.message));
    const regs = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map(s => s.id + ' ' + s.matches.join(',') + ' ' + (s.world || 'ISOLATED')).sort());
    // ---------- new connection order: without the owner's permission the site has neither the script nor window.tide ----------
    await ag.goto(A); await ag.waitForTimeout(1200);
    ok('v2: a site the owner has not connected gets no window.tide (no static content script)', await ag.evaluate(() => typeof window.tide === 'undefined'));
    ok('v2: no content script is registered yet', (await regs()).length === 0, await regs());
    ok('v2: the manifest has no static content_scripts', await sw.evaluate(() => !chrome.runtime.getManifest().content_scripts));
    ok('v2: example page explains the new order', await ag.isVisible('#howto') && /Connect this site/.test(await ag.textContent('#howto')));
    await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]'); await panel.waitForSelector('[data-tw=site-connect]');
    await panel.click('[data-tw=site-connect]'); await panel.waitForSelector('[data-tw=site-origin]');
    await panel.fill('[data-tw=site-origin]', 'ftp://x'); await panel.click('[data-tw=site-allow]'); await panel.waitForSelector('[data-tw=site-hint].is-bad');
    ok('v2: Connect this site refuses a non-https address', /https/.test(await panel.textContent('[data-tw=site-hint]')));
    await panel.fill('[data-tw=site-origin]', A); await panel.click('[data-tw=site-allow]');
    await panel.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
    await ag.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    ok('v2: Connect this site: window.tide appears in the open tab without a reload', await ag.evaluate(() => window.tide.isTide === true));
    const rg = await regs();
    ok('v2: bridge registered for exactly this origin (MAIN world provider + isolated bridge)', rg.join('|') === ['tm-content ' + A + '/* ISOLATED', 'tm-inpage ' + A + '/* MAIN'].join('|'), rg);
    await panel.waitForSelector('[data-tw=site][data-origin="' + A + '"]');
    ok('v2: Connected sites lists the allowed site before it connects', /waiting for the site to ask/.test(await panel.textContent('[data-tw=site][data-origin="' + A + '"]')));
    await ag.reload(); await ag.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    ok('v2: after a reload the registered script gives window.tide at document_start', await ag.evaluate(() => Object.isFrozen(window.tide)));
    await panel.keyboard.press('Escape'); await panel.waitForSelector('[data-tw=menu]'); await panel.keyboard.press('Escape'); await panel.waitForSelector('.tw-acts');
    const R = (m, p) => ag.evaluate(([m, p]) => window.tide.request({ method: m, params: p }), [m, p]);
    ok('provider: window.tide is frozen and read-only', await ag.evaluate(() => { try { window.tide = 1; } catch (e) { /* */ } return window.tide.isTide === true && Object.isFrozen(window.tide); }));
    ok('unknown method refused', (await R('eth_sendTransaction', {})).code === 'BAD_METHOD');
    ok('not connected: propose refused', (await R('tide_propose', { chain: 'base-sepolia', amount: 1, to: PEER, source: 's' })).code === 'NOT_CONNECTED');
    const c = await R('tide_connect', { name: 'Shop bot', reason: 'buys data feeds' });
    ok('connect: pending until the owner decides', c.status === 'pending' && /^cn-/.test(c.requestId), c);
    { let b = ''; for (let i = 0; i < 30 && b !== '1'; i++) { b = await sw.evaluate(() => chrome.action.getBadgeText({})); if (b !== '1') await panel.waitForTimeout(100); } ok('badge counts the waiting request', b === '1', b); }

    await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    ok('panel: request shows the real origin (from Chrome), name and reason', (await panel.textContent('.tm-origin')) === A && /Shop bot/.test(await panel.textContent('.tm-conn')) && /buys data feeds/.test(await panel.textContent('.tm-conn')));
    const f = panel.locator('.tm-conn input.tw-in');
    await panel.fill('.tm-conn [aria-label="Daily line, USDC"]', '50'); await panel.fill('.tm-conn [aria-label="Ask me above, USDC"]', '20');
    ok('v2 connect sheet: 50 / 20 / 20 is the Standard template, highlighted', await panel.getAttribute('.tm-conn [data-tw=tpl-standard]', 'aria-checked') === 'true');
    await panel.fill('.tm-conn [aria-label="Per payment, USDC"]', '');   // no per-transaction limit: the line and the lighthouse are checked next
    ok('v2 connect sheet: a manual change switches to Custom', await panel.getAttribute('.tm-conn [data-tw=tpl-custom]', 'aria-checked') === 'true' && await panel.getAttribute('.tm-conn [data-tw=tpl-standard]', 'aria-checked') === 'false');
    await panel.fill('.tm-conn [aria-label="Allowed address"]', PEER); await panel.fill('.tm-conn [aria-label="Address label"]', 'feed');
    // v0.2.2: the Network dropdown lists every agent network (official USDC), grouped Test networks / Mainnets (real funds); default a test network
    const cn = await panel.$eval('.tm-conn [data-tw=conn-net]', s => ({ v: s.value, groups: [...s.querySelectorAll('optgroup')].map(g => g.label + ':' + [...g.querySelectorAll('option')].map(o => o.value).join(',')) }));
    const mainG = (cn.groups[1] || '').replace(/^[^:]*:/, '').split(',');
    ok('nets v0.2.2: connect sheet groups Test networks (base-sepolia, sepolia) and Mainnets (real funds); default Base Sepolia; no BNB / Robinhood / MegaETH', cn.v === 'base-sepolia' && cn.groups[0] === 'Test networks:base-sepolia,sepolia' && /^Mainnets \(real funds\):/.test(cn.groups[1]) && ['ethereum', 'base', 'arbitrum'].every(x => mainG.includes(x)) && !mainG.some(x => /^(bnb|robinhood|megaeth)/.test(x)), cn);
    ok('nets v0.2.2: no real-funds note on a test network', await panel.isHidden('.tm-conn [data-tw=conn-real]'));
    await panel.selectOption('.tm-conn [data-tw=conn-net]', 'base');
    ok('nets v0.2.2: picking a mainnet shows the «Real funds» note with the network and the explicit checkbox', await panel.isVisible('.tm-conn [data-tw=conn-real]') && /Real funds · Base \(chain 8453\)/.test(await panel.textContent('.tm-conn [data-tw=conn-real]')) && /spend real USDC inside its limits/.test(await panel.textContent('.tm-conn [data-tw=conn-real]')));
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForTimeout(300);
    ok('nets v0.2.2: Connect on a mainnet without the checkbox is refused in the sheet (nothing connected)', await panel.isVisible('.tm-conn') && /real USDC/.test(await panel.textContent('.tm-conn .tw-hint.is-bad')) && (await R('tide_info')).connected === false);
    await panel.selectOption('.tm-conn [data-tw=conn-net]', 'base-sepolia');
    ok('nets v0.2.2: back to a test network: the note hides', await panel.isHidden('.tm-conn [data-tw=conn-real]'));
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });

    const info = await R('tide_info');
    ok('agent page: connected, sees its own line and allow-list', info.connected && info.agent.name === 'Shop bot' && info.agent.dailyLine === 50 && info.agent.approveAbove === 20 && info.agent.allowlist[0].address.toLowerCase() === PEER, info);
    ok('agent page: sees no keys and no wallet address', !JSON.stringify(info).includes('0xf39F'));
    const p = x => R('tide_propose', { chain: 'base-sepolia', asset: 'USDC', amount: 1, to: PEER, source: 'price feed', what: 'data', ...x });
    ok('<chart>: unknown address refused', (await p({ to: PEER2 })).code === 'UNKNOWN_ADDRESS');
    ok('<chart>: network not on the chart refused', (await p({ chain: 'sepolia' })).code === 'NOT_ALLOWED');
    ok('nets: a new agent gets no mainnet (test network only); a mainnet payment is refused by <chart>, nothing sent', JSON.stringify(info.agent.chains) === '["base-sepolia"]' && (await p({ chain: 'base' })).code === 'NOT_ALLOWED' && (await p({ chain: 'ethereum' })).code === 'NOT_ALLOWED');
    ok('<sounding>: no source refused', (await p({ source: null })).code === 'NO_SOURCE');
    ok('<buoy>: above the line refused whole', (await p({ amount: 60 })).code === 'LINE_REACHED');
    const w = await p({ amount: 25 });
    ok('<lighthouse>: above the threshold waits', w.verdict === 'needs_approval' && !!w.approvalId, w);
    await panel.click('.tw-top .tw-ibtn.is-line'); await panel.waitForSelector('[data-tw=req][data-status=pending]');
    ok('panel inbox: request shows which site asked', new RegExp('from ' + A.replace(/[.:/]/g, '\\$&')).test(await panel.textContent('[data-tw=req][data-status=pending]')));
    await panel.click('[data-tw=req][data-status=pending] [data-tw=cancel]'); await panel.waitForSelector('[data-tw=req][data-status=cancelled]');
    ok('agent page: status follows the owner (cancelled, no receipt)', (await R('tide_status', { approvalId: w.approvalId })).status === 'cancelled');
    const allowed = await p({ amount: 1 });
    ok('all rails pass -> real funds check on the test network (FUNDS, nothing sent)', allowed.verdict === 'refused' && allowed.code === 'FUNDS', allowed);

    const other = await ctx.newPage(); await other.goto(B); await other.waitForTimeout(1000);
    ok('another origin (localhost, same port): no window.tide there at all', await other.evaluate(() => typeof window.tide === 'undefined'));
    await other.close();

    // ---------- lighthouse notifications: panel closed -> system notification with Approve / Cancel ----------
    await panel.close(); await ag.waitForTimeout(400);
    const notes = () => sw.evaluate(async () => Object.keys(await chrome.notifications.getAll()));
    const n1 = await p({ amount: 25 });
    await ag.waitForTimeout(600);
    const nl = await notes();
    ok('v2 notify: panel closed -> notification for the waiting request', n1.verdict === 'needs_approval' && nl.includes('tm-ap-' + n1.approvalId), nl);
    const bd = await sw.evaluate(async () => ({ t: await chrome.action.getBadgeText({}), c: await chrome.action.getBadgeBackgroundColor({}) }));
    ok('v2 badge: red with the number of waiting requests', bd.t === '1' && bd.c[0] === 229 && bd.c[1] === 72 && bd.c[2] === 77, bd);
    const rc = await sw.evaluate(id => self.tmNotes.button('tm-ap-' + id, 1), n1.approvalId);
    ok('v2 notify: Cancel button -> cancel(): not sent, notification gone, badge clear', rc && rc.ok && (await R('tide_status', { approvalId: n1.approvalId })).status === 'cancelled' && !(await notes()).includes('tm-ap-' + n1.approvalId) && await sw.evaluate(() => chrome.action.getBadgeText({})) === '', rc);
    const n2 = await p({ amount: 25 }); await ag.waitForTimeout(400);
    const ra = await sw.evaluate(id => self.tmNotes.button('tm-ap-' + id, 0), n2.approvalId);
    ok('v2 notify: Approve button -> approve(): rails rechecked under guard, then the real funds check (FUNDS, nothing sent)', ra && ra.ok === false && ['FUNDS', 'RPC'].includes(ra.code) && (await R('tide_status', { approvalId: n2.approvalId })).status === 'cancelled', ra);
    const n3 = await p({ amount: 25 }); await ag.waitForTimeout(400);
    const [np] = await Promise.all([ctx.waitForEvent('page', { timeout: 10000 }).catch(() => null), sw.evaluate(id => self.tmNotes.click('tm-ap-' + id), n3.approvalId)]);
    if (np) { panel = np; panel.on('pageerror', e => errs.push('panel ' + e.message)); await panel.setViewportSize({ width: 400, height: 800 }); }
    else { panel = await ctx.newPage(); panel.on('pageerror', e => errs.push('panel ' + e.message)); await panel.setViewportSize({ width: 400, height: 800 }); await panel.goto('chrome-extension://' + id + '/sidepanel.html'); }
    await panel.waitForSelector('[data-tw=req][data-status=pending]', { timeout: 15000 });
    ok('v2 notify: click on the notification opens the wallet on the inbox' + (np ? '' : ' (side panel not available headless: opened by hand)'), !!np && (await panel.locator('[data-tw=inbox]').count()) === 1);
    await panel.click('[data-tw=req][data-status=pending] [data-tw=cancel]'); await panel.waitForSelector('[data-tw=req][data-status=cancelled]');
    ok('v2 notify: answered in the panel -> notification cleared', !(await notes()).some(n => n.startsWith('tm-ap-')));

    await panel.keyboard.press('Escape'); await panel.click('[data-tw=nav-agents]');
    await panel.click('[data-tw=agent-name]:text-is("Shop bot")'); await panel.waitForSelector('[data-tw=sites]');
    ok('agent card lists the connected site', (await panel.textContent('[data-tw=sites]')).includes(A));

    // ---------- tide_swap: agent swap through the rails ----------
    const S = x => R('tide_swap', { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 'pool quote', what: 'gas', ...x });
    const off = await S({});
    ok('tide_swap: Can swap off by default -> <chart> NOT_ALLOWED', off.verdict === 'refused' && off.rail === 'chart' && off.code === 'NOT_ALLOWED', off);
    ok('tide_info: canSwap false, default swap list USDC + ETH', (await R('tide_info')).agent.canSwap === false);
    await panel.click('[data-tw=can-swap]'); await panel.waitForFunction(() => document.querySelector('[data-tw=can-swap]').getAttribute('aria-checked') === 'true');
    await panel.waitForTimeout(300);
    const inf = await R('tide_info');
    ok('owner turns on Can swap: the site sees canSwap and its swap list', inf.agent.canSwap === true && inf.agent.swapTokens['base-sepolia'].sort().join() === 'ETH,USDC' && inf.agent.swapSlippageBps === 50, inf.agent);
    await panel.click('[data-tw=swap-tok][data-sym=ETH]'); await panel.waitForSelector('[data-tw=swap-tok][data-sym=ETH][aria-pressed=false]');
    const tna = await S({});
    ok('coin outside the swap list -> TOKEN_NOT_ALLOWED', tna.code === 'TOKEN_NOT_ALLOWED' && tna.rail === 'chart', tna);
    await panel.click('[data-tw=swap-tok][data-sym=ETH]'); await panel.waitForSelector('[data-tw=swap-tok][data-sym=ETH][aria-pressed=true]');
    ok('tide_swap: no source -> <sounding> NO_SOURCE', (await S({ source: null })).code === 'NO_SOURCE');
    const big = await S({ amount: 60 });
    ok('tide_swap 60 USDC: line 50 -> LINE_REACHED (or RPC without a verdict if the test network did not answer)', big.code === 'LINE_REACHED' || (big.code === 'RPC' && !big.verdict), big);
    console.log('     test network quote ' + (big.code === 'LINE_REACHED' ? 'answered' : 'did NOT answer: RPC'));
    if (big.code === 'LINE_REACHED') {
      const ws = await S({ amount: 25 });
      ok('tide_swap 25 USDC above threshold 20 -> needs_approval; tide_status works for swaps', ws.verdict === 'needs_approval' && (await R('tide_status', { approvalId: ws.approvalId })).status === 'pending', ws);
      await panel.click('.tw-top .tw-ibtn.is-line'); await panel.waitForSelector('[data-tw=req][data-status=pending]');
      ok('panel inbox shows the swap (USDC → ETH)', /25 USDC → ETH/.test(await panel.textContent('[data-tw=req][data-status=pending]')));
      await panel.click('[data-tw=req][data-status=pending] [data-tw=cancel]'); await panel.waitForSelector('[data-tw=req][data-status=cancelled]');
      ok('tide_status: cancelled swap, nothing sent', (await R('tide_status', { approvalId: ws.approvalId })).status === 'cancelled');
      const fu = await S({ amount: 1 });
      ok('all rails pass -> real funds check (FUNDS, nothing swapped)', fu.verdict === 'refused' && fu.code === 'FUNDS', fu);
      await panel.keyboard.press('Escape'); await panel.click('[data-tw=nav-agents]'); await panel.click('[data-tw=agent-name]:text-is("Shop bot")'); await panel.waitForSelector('[data-tw=sites]');
    }
    await panel.waitForSelector('[data-tw=log-swap]', { timeout: 5000 }).catch(() => {});
    ok('agent journal marks swaps separately', await panel.locator('[data-tw=log-swap]').count() >= 2);
    await panel.click('[data-tw=sites] [data-tw=site-disconnect]'); await panel.waitForSelector('[data-tw=disconnect-sheet]');
    ok('v2 disconnect asks first (names the site)', (await panel.textContent('[data-tw=disconnect-sheet]')).includes(A));
    await panel.keyboard.press('Escape'); await panel.waitForSelector('[data-tw=disconnect-sheet]', { state: 'detached' });
    ok('v2 disconnect: Esc keeps the site connected', (await R('tide_info')).connected === true);
    await panel.click('[data-tw=sites] [data-tw=site-disconnect]'); await panel.waitForSelector('[data-tw=disconnect-sheet]'); await panel.click('[data-tw=confirm-yes]');
    await panel.waitForSelector('[data-tw=disconnect-sheet]', { state: 'detached' }); await panel.waitForTimeout(500);
    ok('owner disconnects: the site is cut off', !(await R('tide_info')).connected && (await p({})).code === 'NOT_CONNECTED');
    ok('v2 disconnect removes the script registration and the Chrome access is given back (optional only)', (await regs()).length === 0, await regs());
    ok('v2 after disconnect the site cannot even ask (SITE_NOT_ALLOWED)', (await R('tide_connect', {})).code === 'SITE_NOT_ALLOWED');
    await ag.reload(); await ag.waitForTimeout(1000);
    ok('v2 after disconnect + reload: no window.tide', await ag.evaluate(() => typeof window.tide === 'undefined'));
    const allowAgain = async () => {
      if (!(await panel.isVisible('[data-tw=site-connect]'))) {               // already on the Connected sites screen, otherwise via the menu
        await panel.keyboard.press('Escape'); await panel.waitForTimeout(150); await panel.keyboard.press('Escape'); await panel.waitForTimeout(150);
        await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]');
      }
      await panel.click('[data-tw=site-connect]');
      await panel.fill('[data-tw=site-origin]', A); await panel.click('[data-tw=site-allow]'); await panel.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
      await ag.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    };
    await allowAgain();
    await R('tide_connect', {}); await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    ok('v2 connect sheet: rail templates and access chips', (await panel.locator('.tm-conn [data-tw=tpl-careful]').count()) === 1 && (await panel.locator('.tm-conn [data-tw=acc-1h]').count()) === 1);
    await panel.click('.tm-conn button:text-is("Reject")'); await panel.waitForSelector('.tm-conn', { state: 'detached' });
    ok('owner rejects: still not connected', !(await R('tide_info')).connected && !(await R('tide_info')).pending);
    ok('v2 reject also takes the bridge off the site', (await regs()).length === 0);
    await allowAgain();
    // v0.2.2: a mainnet picked right in the connect sheet, with the explicit checkbox -> the agent's enabled chain is that mainnet; rails unchanged
    await R('tide_connect', { name: 'Main bot' }); await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    await panel.selectOption('.tm-conn [data-tw=conn-net]', 'arbitrum'); await panel.check('.tm-conn [data-tw=conn-real-ok]');
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });
    const mi = await R('tide_info');
    ok('nets v0.2.2: mainnet + «I understand» in the sheet -> connected, agent.chains = [arbitrum], Standard rails 50 / 20', mi.connected && JSON.stringify(mi.agent.chains) === '["arbitrum"]' && mi.agent.dailyLine === 50 && mi.agent.approveAbove === 20, mi.agent);
    ok('nets v0.2.2: the mainnet agent is refused on a test network it did not get (<chart>)', (await R('tide_propose', { chain: 'base-sepolia', asset: 'USDC', amount: 1, to: PEER, source: 's' })).code === 'NOT_ALLOWED');
    await R('tide_disconnect'); await panel.waitForTimeout(300);
    await allowAgain();
    await panel.click('.tw-mhead [aria-label=Back]'); await panel.waitForSelector('[data-tw=menu]');
    await panel.click('[data-tw=lock]'); await panel.waitForSelector('text=Welcome back');
    const c2 = await R('tide_connect', {});
    ok('wallet locked: info says locked; a connect request still waits for the owner', (await R('tide_info')).locked === true && c2.status === 'pending');
  } catch (e) {
    ok('no crash', false, e.message);
    try { const pg = ctx.pages().find(x => x.url().includes('sidepanel')); if (pg) { await pg.screenshot({ path: path.join(os.tmpdir(), 'tm-e2e-agent-fail.png') }); console.log('DIAG', JSON.stringify(await pg.evaluate(() => ({ view: (document.querySelector('.tw-view') || {}).getAttribute && document.querySelector('.tw-view').getAttribute('aria-label'), tab: (document.querySelector('[role=tab][aria-selected=true]') || {}).textContent, agents: [...document.querySelectorAll('[data-tw=agent-name]')].map(x => x.textContent), active: document.activeElement && document.activeElement.outerHTML.slice(0, 80), sheet: !!document.querySelector('.tw-sheet') })))); } } catch (x) { console.log('DIAG failed', x.message); }
  }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
