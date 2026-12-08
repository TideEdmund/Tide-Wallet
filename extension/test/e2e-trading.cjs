// Trading E2E: an agent site on localhost (window.tide) places a DCA plan and a limit order -> cards in the panel inbox ->
// the owner approves ONCE with a button -> the wallet itself runs the plan step and the price check (rails, alarm/right after approval).
// Spends no money: the test phrase address is empty, so the plan step hits the rails or FUNDS (nothing sent).
// Execution with a real trigger on a fake RPC is in demo/check-demo.cjs ("Play trading story") and test/trading.test.js.
// Run: npm run build && NODE_PATH=… node test/e2e-trading.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist'), PAGE = fs.readFileSync(path.resolve(__dirname, '../examples/agent.html'));
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const PEER = '0x' + 'ab'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const A = 'http://localhost:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tr-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const panel = await ctx.newPage(); panel.on('pageerror', e => errs.push('panel ' + e.message));
    await panel.setViewportSize({ width: 400, height: 860 });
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
    ok('trading methods pass the bridge whitelist (not BAD_METHOD) and need a connection', (await R('tide_plans', {})).code === 'NOT_CONNECTED' && (await R('tide_report', {})).code === 'NOT_CONNECTED');
    const c = await R('tide_connect', { name: 'Trader', reason: 'DCA and a limit order' });
    await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    await panel.click('.tm-conn [data-tw=tpl-open]');                       // Open: swaps on
    await panel.fill('.tm-conn [aria-label="Allowed address"]', PEER); await panel.fill('.tm-conn [aria-label="Address label"]', 'feed');
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });
    const info = await R('tide_info');
    ok('tide_info: swaps on, the Open template trading rails are visible to the agent (1 % slippage, 3 % pool guard, orders up to 25 USD without approval)', c.status === 'pending' && info.agent.canSwap === true && info.agent.trading && info.agent.trading.maxSlippageBps === 100 && info.agent.trading.deviationPct === 3 && info.agent.trading.orderAutoUsd === 25 && info.agent.trading.drawdownPct === 20, info.agent && info.agent.trading);
    const DCA = { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1 }, schedule: { everySec: 60 }, maxRuns: 2, budget: 3, what: 'e2e DCA' };
    const ns = await R('tide_plan', DCA);
    ok('tide_plan without a source: <sounding> NO_SOURCE at once, no plan waits', ns.verdict === 'refused' && ns.rail === 'sounding' && ns.code === 'NO_SOURCE', ns);
    ok('tide_plan: bad schedule is BAD_ARG', (await R('tide_plan', { ...DCA, source: 'x', schedule: { everySec: 5 } })).code === 'BAD_ARG');
    const pl = await R('tide_plan', { ...DCA, source: 'DefiLlama' });
    ok('tide_plan: waits for the owner (needs_approval, planId, 15 min)', pl.verdict === 'needs_approval' && /^pl-/.test(pl.planId) && pl.expiresAt - Date.now() > 14 * 60000, pl);
    const od = await R('tide_order', { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 30, triggerPrice: 1e9, expiresAt: Date.now() + 3600e3, source: 'DefiLlama', what: 'e2e dip' });
    ok('tide_order: waits for the owner (needs_approval, orderId)', od.verdict === 'needs_approval' && /^od-/.test(od.orderId), od);
    ok('badge counts the plan and the order', await sw.evaluate(() => chrome.action.getBadgeText({})) === '2');
    await panel.click('.tw-top .tw-ibtn.is-line'); await panel.waitForSelector('[data-tw=tcard][data-kind=plan][data-status=pending]');
    const card = await panel.textContent('[data-tw=tcard][data-kind=plan]');
    ok('inbox: plan card says what, how much, how often, budget cap, from which site, and the browser-open limit', /Buy ETH with 1 USDC, every minute/.test(card) && /Budget cap\$0\.00 of \$3\.00 used/.test(card) && card.includes('from ' + A) && /browser is open/.test(card), card.slice(0, 400));
    ok('inbox: order card shows the trigger and the size', /ETH ≤ 1,000,000,000 USDC/.test(await panel.textContent('[data-tw=tcard][data-kind=order]')));
    await panel.click('[data-tw=tcard][data-kind=plan] [data-tw=trade-approve]');
    await panel.waitForSelector('[data-tw=tcard][data-kind=order] [data-tw=trade-approve]');
    await panel.click('[data-tw=tcard][data-kind=order] [data-tw=trade-approve]');
    let plans = null;
    for (let i = 0; i < 60; i++) { plans = await R('tide_plans', {}); const x = plans.plans && plans.plans[0]; if (x && x.history.length) break; await ag.waitForTimeout(500); }
    const P = plans.plans[0];
    ok('approved once: the plan is active and the wallet ran the first step right away through the rails', P.status === 'active' && P.history.length >= 1, P);
    ok('nothing was spent on an empty address: the step was skipped (rail or FUNDS), the budget is untouched', P.history[0].status === 'skipped' && P.spent === 0 && P.runs === 0, P.history[0]);
    await ag.waitForTimeout(1500);
    const O = (await R('tide_orders', {})).orders[0];
    ok('approved order (30 USD > 25 without approval): checked at once, then active or stopped by a rail (' + (O.endReason || O.status) + '); never filled from an empty address', (O.status === 'active' || (O.status === 'failed' && /^[A-Z_]+$/.test(O.endReason || ''))) && !O.fill && O.history.length <= 3, O);
    await panel.click('[data-tw=nav-agents]'); await panel.waitForSelector('[data-tw=open-plans]');
    await panel.click('[data-tw=open-plans]'); await panel.waitForSelector('[data-tw=plans] [data-tw=tcard]');
    ok('Agents > Plans & orders: both are listed, with the honest browser-open note', (await panel.locator('[data-tw=plans] [data-tw=tcard]').count()) >= 2 && /browser is open/.test(await panel.textContent('[data-tw=trade-honest]')));
    await panel.click('[data-tw=nav-agents]'); await panel.waitForSelector('[data-tw=agent-open]'); await panel.click('[data-tw=agent-open]'); await panel.waitForSelector('[data-tw=agent-tab-report]');
    await panel.click('[data-tw=agent-tab-report]'); await panel.waitForSelector('[data-tw=pnl-realized]', { timeout: 15000 });
    ok('agent card > Report: tiles, chart and the FIFO note', await panel.isVisible('[data-tw=pnl-chart]') && /FIFO/.test(await panel.textContent('[data-tw=pnl-method]')));
    await panel.click('[data-tw=agent-tab-rails]'); await panel.waitForSelector('[data-tw=trading]');
    ok('agent card > Rails > Trading group with the trading rails', await panel.locator('[data-tw=tr-maxSlippageBps]').count() === 1 && await panel.locator('[data-tw=cool-0]').count() === 1);
    const rep = await R('tide_report', { days: 30 });
    ok('tide_report: own agent only, FIFO, 30-day series', rep.ok && rep.method === 'FIFO' && rep.series.length === 30 && rep.agentId === undefined, rep);
    if (O.status === 'active') ok('tide_order_cancel: the agent cancels its own order', (await R('tide_order_cancel', { orderId: O.id })).status === 'cancelled');
    else ok('tide_order_cancel: a finished order cannot be cancelled', (await R('tide_order_cancel', { orderId: O.id })).code === 'NOT_PENDING');
    await panel.click('[data-tw=nav-agents]'); await panel.waitForSelector('[data-tw=stop-all]');
    await panel.click('[data-tw=stop-all]'); await panel.waitForSelector('[data-tw=stopall-sheet]'); await panel.keyboard.press('Enter'); await panel.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' }); await panel.waitForTimeout(400);
    ok('Stop all agents: the running plan is paused too', (await R('tide_plans', {})).plans[0].status === 'paused');
  } catch (e) {
    ok('no crash', false, e.message);
    try { const pg = ctx.pages().find(x => x.url().includes('sidepanel')); if (pg) await pg.screenshot({ path: path.join(os.tmpdir(), 'tm-e2e-trading-fail.png') }); } catch (x) { /* */ }
  }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
})();
