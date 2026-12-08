// Chat v5 E2E in the built extension (dist/, dev build: proxy http://localhost:8787):
// local-first (simple requests without the server), "before → after" card (Apply / Cancel = the same updateAgent, a history record),
// dry run without side effects, red Stop all card (confirmation sheet, the same stopAllAgents), approval breakdown,
// click on a refusal in history -> explanation + rail card, answer stages from stream events (stubbed model), width 360/400.
// Run: node build.mjs && NODE_PATH=<node_modules with playwright> node test/e2e-chat5.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), PROXY = path.resolve(__dirname, '../../server/chat-proxy/server.mjs');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const SHOTS = path.resolve(__dirname, '../../shots-chat3'); fs.mkdirSync(SHOTS, { recursive: true });
const ALLOW = '0x' + '34'.repeat(20), STRANGER = '0x' + '56'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-chat5-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let srv = null;
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    await sw.evaluate(() => chrome.storage.local.set({ 'tm.devChatLocal': true }));   // this suite checks the on-device parser and its cards (dev build only; release is model-first: e2e-chatmodel.cjs)
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 820 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(1200);
    const call = (m, a) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 9000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [m, a]);
    const storage = async () => { const all = await sw.evaluate(() => chrome.storage.local.get(null)); delete all['tm.chat']; delete all['tm.balSnaps']; return JSON.stringify(Object.keys(all).sort().map(k => [k, all[k]])); };   // balSnaps: last balance read (incoming detection), a read cache that changes when a network answers late, not wallet state
    const toHome = async () => { for (let i = 0; i < 5 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.waitForSelector('[data-tw=act-send]'); };
    // ---------- data: Courier (limit 20, asks above 10), two refusals, one request waiting ----------
    const cr = await call('createAgent', [{ name: 'Courier', dailyLine: 50, approveAbove: 10, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: ALLOW, label: 'Depot' }] }]);
    await call('updateAgent', [cr.id, { perTxLimit: 20, timelockSec: 300 }]);
    const r1 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 3, to: STRANGER, source: 'feed', what: 'test' }]);
    const r2 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 35, to: ALLOW, source: 'feed', what: 'big order' }]);
    const r3 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 15, to: ALLOW, source: 'feed', what: 'order' }]);
    ok('setup: refused UNKNOWN_ADDRESS and PER_TX_LIMIT, one request waits', r1.code === 'UNKNOWN_ADDRESS' && r2.code === 'PER_TX_LIMIT' && r3.verdict === 'needs_approval', [r1.code, r2.code, r3.verdict]);
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(800); if (await p.isVisible('[data-tw=chat-notice-ok]')) { await p.click('[data-tw=chat-notice-ok]'); await p.waitForTimeout(200); }
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    const ask = async t => { const k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 40000 }); return p.locator('.tw-msg.is-bot').last(); };

    // ---------- 1. local-first ----------
    let t0 = Date.now(), m = await ask('Show my agents'); const dt = Date.now() - t0;
    ok('local-first: "Show my agents" answered on the device (tag), agents table, ' + dt + ' ms', await m.locator('[data-tw=local-tag]').count() === 1 && await m.locator('[data-view=show_agents_overview] [data-agent=Courier]').count() === 1 && dt < 3000, dt);
    m = await ask('что ждёт одобрения');
    ok('local-first RU: approvals view with the waiting request', await m.locator('[data-tw=local-tag]').count() === 1 && await m.locator('[data-view=show_approvals] [data-tw=v-req][data-status=pending]').count() === 1);
    await p.screenshot({ path: path.join(SHOTS, '01-local-first.png') });

    // ---------- 2. approval breakdown ----------
    m = await ask('should I approve it?');
    const exKind = await m.locator('[data-view=advise_approval] [data-tw=v-explain]').getAttribute('data-kind').catch(() => null);
    ok('approval explained in plain words: transfer to Depot (allow-list), first time by local history', exKind === 'transfer' && /Transfer of 15 USDC to Depot/.test(await m.locator('[data-view=advise_approval] [data-tw=v-explain]').textContent()) && await m.locator('[data-view=advise_approval] [data-tw=v-first]').count() === 1, exKind);
    ok('advice: first time -> review (not approve), owner decides', (await m.locator('[data-tw=v-rec]').getAttribute('data-rec')) === 'review' && /впервые|never paid this address/.test(await m.locator('[data-tw=v-reasons]').textContent()));
    const ex = await p.evaluate(() => {
      const E = window.TidemarkWallet.explainTx, pad = h => h.padStart(64, '0');
      return { unl: E({ type: 'pay', asset: 'USDC', data: '0x095ea7b3' + pad('ab'.repeat(20)) + 'f'.repeat(64) }, { rp: { kind: 'unknown' } }), lim: E({ type: 'pay', asset: 'USDC', decimals: 6, data: '0x095ea7b3' + pad('ab'.repeat(20)) + pad((5000000).toString(16)) }, { rp: { kind: 'unknown' } }),
        call: E({ type: 'pay', data: '0x12345678' + pad('1') }, { rp: { kind: 'unknown' }, first: true }), swap: E({ type: 'swap', from: 'USDC', to: 'ETH', amount: 5 }, { native: 'ETH' }) };
    });
    ok('explainTx: unlimited approve / approve with amount / unknown contract call / swap with exact allowance', ex.unl.kind === 'approve_unlimited' && /UNLIMITED/.test(ex.unl.title) && ex.lim.kind === 'approve' && /up to 5 USDC/.test(ex.lim.title) && ex.call.kind === 'contract_call' && /0x12345678/.test(ex.call.title) && /call to this contract/.test(ex.call.lines.join(' ')) && ex.swap.kind === 'swap' && /exactly 5 USDC, not an unlimited/.test(ex.swap.lines.join(' ')), ex);

    // ---------- 3. rail change: Cancel and Apply ----------
    m = await ask('set Courier per-payment limit to 30 USDC');
    ok('rail card "was → now": $20.00 → $30.00, loosening warning, nothing changed yet', await m.locator('[data-tw=rail-card][data-rule=perTxLimit]').count() === 1 && (await m.locator('[data-tw=rail-from]').textContent()) === '$20.00' && (await m.locator('[data-tw=rail-to]').textContent()) === '$30.00'
      && await m.locator('[data-tw=rail-weakens]').count() === 1 && (await call('listAgents')).find(a => a.name === 'Courier').perTxLimit === 20);
    await p.screenshot({ path: path.join(SHOTS, '02-rail-card-loosens.png') });
    await m.locator('[data-tw=rail-card] [data-tw=card-dismiss]').click(); await p.waitForTimeout(300);
    ok('Cancel: card gone, limit still 20', await m.locator('[data-tw=rail-card]').count() === 0 && (await call('listAgents')).find(a => a.name === 'Courier').perTxLimit === 20);
    m = await ask('set Courier per-payment limit to 30 USDC');
    const h0 = (await call('getActivity', [80])).length;
    await m.locator('[data-tw=card-rail-apply]').click(); await m.locator('[data-tw=card-done]').waitFor({ timeout: 10000 });
    const acts = await call('getActivity', [80]), row = acts.find(a => /Courier: rails changed/.test(a.title));
    ok('Apply: the same updateAgent path -> limit 30, history row "per-payment limit 20 USDC → 30 USDC"', (await call('listAgents')).find(a => a.name === 'Courier').perTxLimit === 30 && acts.length === h0 + 1 && row && /per-payment limit 20 USDC → 30 USDC/.test(row.detail), row);
    m = await ask('снизь Courier лимит на платёж до 25');
    ok('tightening (RU): no loosening warning', await m.locator('[data-tw=rail-card]').count() === 1 && await m.locator('[data-tw=rail-weakens]').count() === 0);
    await m.locator('[data-tw=card-rail-apply]').click(); await m.locator('[data-tw=card-done]').waitFor({ timeout: 10000 });
    ok('Apply -> limit 25', (await call('listAgents')).find(a => a.name === 'Courier').perTxLimit === 25);

    // ---------- 4. dry run: nothing changes ----------
    const s0 = await storage();
    m = await ask('what if Courier sends 30 USDC to an unknown address?');
    await m.locator('[data-tw=v-sim-verdict]').waitFor({ timeout: 10000 });
    ok('dry run: unknown address -> refused at <chart> UNKNOWN_ADDRESS', (await m.locator('[data-tw=v-sim-verdict]').getAttribute('data-code')) === 'UNKNOWN_ADDRESS' && (await m.locator('[data-view=show_rail_simulation] [data-rail=chart]').getAttribute('data-state')) === 'fail');
    await p.screenshot({ path: path.join(SHOTS, '03-dry-run.png') });
    m = await ask('что будет, если Courier заплатит 26 USDC на адрес из списка разрешённых?'); await m.locator('[data-tw=v-sim-verdict]').waitFor({ timeout: 10000 });
    const v26 = await m.locator('[data-tw=v-sim-verdict]').getAttribute('data-code');
    m = await ask('what if Courier pays 15 USDC to an allow-list address?'); await m.locator('[data-tw=v-sim-verdict]').waitFor({ timeout: 10000 });
    const v15 = await m.locator('[data-tw=v-sim-verdict]').getAttribute('data-verdict');
    ok('dry run: 26 to the allow-list -> PER_TX_LIMIT; 15 -> waits for approval', v26 === 'PER_TX_LIMIT' && v15 === 'needs_approval', [v26, v15]);
    ok('dry run changed nothing in storage (agents, counters, history, approvals, receipts)', (await storage()) === s0);

    // ---------- 5. click on a refusal in history ----------
    await toHome(); await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=act-row]');
    // ux2: a history row opens the transaction detail screen; the "why" button lives there
    const refRows = () => p.locator('[data-tw=act-row]', { hasText: 'Courier was stopped' });
    for (let i = 0, n = await refRows().count(); i < n; i++) {
      await refRows().nth(i).click(); await p.waitForSelector('[data-tw=tx-detail]');
      if (await p.locator('[data-tw=tx-detail] [data-tw=why-refusal][data-code=PER_TX_LIMIT]').count()) break;
      await p.click('[data-tw=tx-detail] .tw-head .tw-ibtn'); await p.waitForSelector('[data-tw=act-row]');
    }
    await p.click('[data-tw=tx-detail] [data-tw=why-refusal][data-code=PER_TX_LIMIT]');
    await p.waitForSelector('[data-view=show_refusal_explain]', { timeout: 20000 }); m = p.locator('.tw-msg.is-bot').last();
    ok('refusal click -> chat opens with the question and the explanation (rail <buoy>, rule now)', /Why was Courier refused \(PER_TX_LIMIT, 35 USDC\)\?/.test(await p.locator('[data-tw=msg-user]').last().textContent()) && (await m.locator('[data-view=show_refusal_explain] [data-rail=buoy]').getAttribute('data-state')) === 'fail' && /up to \$25\.00/.test(await m.locator('[data-tw=v-why-rule]').textContent()));
    ok('refusal explained: fitting rail card 25 → 35 with a loosening warning (nothing changed)', (await m.locator('[data-tw=rail-to]').textContent()) === '$35.00' && await m.locator('[data-tw=rail-weakens]').count() === 1 && (await call('listAgents')).find(a => a.name === 'Courier').perTxLimit === 25);
    await p.screenshot({ path: path.join(SHOTS, '04-refusal-explained.png') });
    m = await ask('show refusals of Courier');
    const nb = await botN(); await m.locator('[data-tw=v-why]').first().click(); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, nb, { timeout: 20000 });
    ok('refusal in the chat table -> click the verdict -> explanation', await p.locator('.tw-msg.is-bot').last().locator('[data-view=show_refusal_explain]').count() === 1);

    // ---------- 6. stages from stream events (stubbed model) ----------
    const { createServer } = await import(pathToFileURL(PROXY).href);
    const chunk = (delta, fin = null) => ({ choices: [{ index: 0, delta, finish_reason: fin }] }); const seen = [];
    const createStream = async function* (params) {
      seen.push(params); const wait = ms => new Promise(r => setTimeout(r, ms));
      await wait(600);
      yield chunk({ tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'show_activity', arguments: '{"scope":"agent","agent":"Courier","type":"refusals"}' } }] }); await wait(900);
      yield chunk({ tool_calls: [{ index: 1, id: 'b', type: 'function', function: { name: 'propose_rail_change', arguments: '{"agent":"Courier","rule":"weekLine",' } }] }); await wait(900);
      yield chunk({ tool_calls: [{ index: 1, function: { arguments: '"amount_usd":300}' } }] });
      for (const w of 'Courier was refused twice. Here is a card for a week line; it loosens nothing that exists today.'.split(' ')) { yield chunk({ content: w + ' ' }); await wait(60); }
      yield chunk({}, 'tool_calls');
    };
    srv = createServer({ env: { ALLOWED_ORIGINS: 'chrome-extension://' + id }, log: () => {}, createStream });
    await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8787, '127.0.0.1', res); });
    const k0 = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type('explain why Courier keeps being refused and add a week line'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-tw=chat-typing]:not([hidden])'); const th = await p.textContent('[data-tw=chat-stages]');
    await p.waitForFunction(() => /Looking at the history/.test((document.querySelector('[data-tw=chat-stages]') || {}).textContent || ''), null, { timeout: 15000 });
    await p.waitForFunction(() => /Checking the limits/.test((document.querySelector('[data-tw=chat-stages]') || {}).textContent || ''), null, { timeout: 15000 });
    const stTxt = await p.textContent('[data-tw=chat-stages]'), hT = await p.evaluate(() => document.querySelector('[data-tw=chat-typing]').getBoundingClientRect().height);
    await p.screenshot({ path: path.join(SHOTS, '05-stages.png') });
    ok('stages: first "Thinking…", then real ones from the stream "Looking at the history → Checking the limits"', /Thinking…/.test(th) && /Looking at the history\s*→\s*Checking the limits/.test(stTxt) && !/Thinking/.test(stTxt), [th, stTxt]);
    await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, k0, { timeout: 30000 }); m = p.locator('.tw-msg.is-bot').last();
    ok('server tool propose_rail_change -> card week line off → $300.00 (a new line tightens: no warning) + activity view', await m.locator('[data-tw=rail-card][data-rule=weekLine]').count() === 1 && (await m.locator('[data-tw=rail-to]').textContent()) === '$300.00' && await m.locator('[data-tw=rail-weakens]').count() === 0 && await m.locator('[data-view=show_activity]').count() === 1);
    const body = JSON.stringify(seen[0] || {});
    ok('request to the server: no addresses (allow-list, stranger); approval as words with kind and first_time', !body.toLowerCase().includes(ALLOW.slice(2, 14)) && !body.toLowerCase().includes(STRANGER.slice(2, 14)) && /kind transfer; recipient: on allow-list; first_time/.test(body), body.slice(-700));
    ok('typing bubble height is stable (reserved two lines): ' + Math.round(hT) + ' px', hT > 30 && hT < 90, hT);
    t0 = Date.now(); m = await ask('Show my activity');
    ok('with the proxy up, a simple request still never reaches it (local-first)', seen.length === 1 && await m.locator('[data-tw=local-tag]').count() === 1 && Date.now() - t0 < 3000, seen.length);
    srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); srv = null;

    // ---------- 7. Stop all: red card + the same confirmation sheet ----------
    m = await ask('стоп всё');
    ok('stop all card: red, nothing stopped before the press', await m.locator('[data-tw=stopall-card]').count() === 1 && !(await call('listAgents')).some(a => a.paused));
    await p.screenshot({ path: path.join(SHOTS, '06-stop-all-card.png') });
    await m.locator('[data-tw=card-stop-all]').click(); await p.waitForSelector('[data-tw=stopall-sheet]');
    ok('press -> the same confirm sheet as the Stop all button; still nothing stopped', !(await call('listAgents')).some(a => a.paused) && (await call('listApprovals')).some(x => x.status === 'pending'));
    await p.click('[data-tw=confirm-yes]'); await p.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' });
    await p.waitForTimeout(500);
    const ags = await call('listAgents'), aps = await call('listApprovals');
    ok('confirm -> stopAllAgents: every agent paused, waiting request cancelled, card says done', ags.every(a => a.paused) && !aps.some(x => x.status === 'pending') && await m.locator('[data-tw=card-done]').count() === 1);

    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(250); ok('no horizontal scroll at ' + w + ' px (chat with v5 cards)', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
    await p.setViewportSize({ width: 360, height: 800 }); await p.screenshot({ path: path.join(SHOTS, '07-360.png') });
  } catch (e) { ok('no crash', false, e.message); }
  if (srv) srv.close();
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
