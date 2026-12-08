// Chat help v7 E2E in the built extension (dist/, dev build: proxy http://localhost:8787 runs and counts requests):
// Help and "Watch a test agent" answered on the device even before the first-message notice (0 requests), the guide card
// (tabs by mouse and keyboard, animated diagram, state tips, buttons to the right screens, example questions answered locally),
// the simulation (verdicts per step, Pause / Step / Replay, Approve / Cancel in the simulation, own numbers, aria-live),
// nothing touches real agents or history, 44 px targets, no horizontal scroll at 360 / 400, reduced motion = static.
// Run: node build.mjs && NODE_PATH=<node_modules with playwright> node test/e2e-chathelp.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), PROXY = path.resolve(__dirname, '../../server/chat-proxy/server.mjs');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-chathelp-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let srv = null, hits = 0;
  try {
    const { createServer } = await import(pathToFileURL(PROXY).href);
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    await sw.evaluate(() => chrome.storage.local.set({ 'tm.devChatLocal': true }));   // this suite checks the on-device parser and its cards (dev build only; release is model-first: e2e-chatmodel.cjs)
    srv = createServer({ env: { ALLOWED_ORIGINS: 'chrome-extension://' + id }, log: () => {}, create: async () => ({ choices: [{ message: { content: 'Answer from the model.' }, finish_reason: 'stop' }] }) });
    srv.on('request', r => { if (!String(r.url).startsWith('/hub/')) hits++; });   // the Tide Hub feed (GET /hub/news) is not a chat request
    await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8787, '127.0.0.1', res); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 820 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(1200);
    const call = (m, a) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 9000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [m, a]);
    const toHome = async () => { for (let i = 0; i < 5 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.waitForSelector('[data-tw=act-send]'); };
    const openChat = async () => { await toHome(); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(1200); };
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    const waitBot = k => p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 20000 });
    const noScroll = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const small = sel => p.evaluate(s => [...document.querySelectorAll(s)].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => b.textContent.trim().slice(0, 24) + ':' + Math.round(b.getBoundingClientRect().height)), sel);

    // ---------- 1. brand-new wallet: Help first, test agent suggested, both local before the notice ----------
    await openChat();
    const intro = await p.$$eval('[data-tw=chat-intro] button', l => l.map(x => x.getAttribute('data-tw')));
    ok('new wallet: the empty chat suggests Help first, then Watch a test agent', intro[0] === 'chat-try-help' && intro[1] === 'chat-try-demo', intro);
    ok('new wallet: quick chips add Watch a test agent while there are no agents', await p.locator('[data-tw=quick-demo]').count() === 1);
    ok('first-message notice is shown (nothing acked yet)', await p.isVisible('[data-tw=chat-notice]'));
    let k = await botN(); await p.click('[data-tw=chat-try-help]'); await waitBot(k);
    let m = p.locator('.tw-msg.is-bot').last(), g = p.locator('[data-view=show_guide]').first();
    ok('Help -> the guide card, answered on the device, 0 requests to the proxy (even before the notice)', await g.count() === 1 && hits === 0 && await m.locator('[data-tw=local-tag]').count() === 1, hits);
    const tabs = await g.locator('[data-tw=v-guide-tab]').evaluateAll(l => l.map(x => x.textContent));
    ok('guide topics: Start here · Agents · Rails · Swaps & sends · Trading · Safety · For builders', tabs.join('|') === 'Start here|Agents|Rails|Swaps & sends|Trading|Safety|For builders', tabs);
    ok('Start here: lines, an animated diagram (aria-hidden parts, role=img with a label), example questions', await g.locator('[data-tw=v-guide-lines] li').count() >= 3 && await g.locator('[data-tw=v-guide-dia][role=img][aria-label]').count() === 1 && await g.locator('[data-tw=v-guide-ask]').count() === 3);
    const anim = await g.locator('.tw-gflow-run').evaluate(e => getComputedStyle(e).animationName);
    ok('diagram animates with transform/opacity keyframes', anim === 'tw-grun', anim);
    const tips = await g.locator('[data-tw=v-guide-tip]').evaluateAll(l => l.map(x => x.getAttribute('data-tip')));
    ok('state tips: no agents -> watch a test agent + connect; real funds -> start small, never together with the faucet tip', tips.includes('no-agents') && !(tips.includes('start-small') && tips.includes('faucet')), tips);
    const acts = await g.locator('[data-tw=v-guide-acts] [data-act]').evaluateAll(l => l.map(x => x.getAttribute('data-act')));
    ok('Start here buttons: Receive first; Get test ETH is never the main button', acts[0] === 'receive' && !acts.includes('faucet'), acts);
    // keyboard: arrows move between tabs (roving tabindex)
    await g.locator('[data-tw=v-guide-tab][data-topic=start]').focus(); await p.keyboard.press('ArrowRight');
    ok('keyboard: ArrowRight selects Agents and focuses it', await g.locator('[data-tw=v-guide-tab][data-topic=agents]').getAttribute('aria-selected') === 'true' && await p.evaluate(() => document.activeElement.getAttribute('data-topic')) === 'agents');
    const steps = await g.locator('[data-tw=v-guide-steps] li').evaluateAll(l => l.map(x => x.textContent));
    ok('Agents: the six launch steps in the right order (site → Connect this site → template + access → limits → start small → pause)', steps.length === 6 && /agent's site/.test(steps[0]) && /Connect this site/.test(steps[1]) && /Careful, Standard or Open/.test(steps[2]) && /daily line, per-payment cap, ask-you-above/.test(steps[3]) && /test network or with small amounts/.test(steps[4]) && /Stop all/.test(steps[5]), steps);
    ok('Agents diagram: Site → Connect → 5 rails → Paid / Waits for you / Refused', (await g.locator('.tw-gout').evaluateAll(l => l.map(x => x.textContent))).join('|') === 'Paid|Waits for you|Refused');
    await p.keyboard.press('End'); ok('keyboard: End -> For builders with the docs link', await g.locator('[data-tw=v-guide-tab][data-topic=builders]').getAttribute('aria-selected') === 'true' && await g.locator('a[data-act=docs][href="https://tidewallet.cc/#docs"][target=_blank]').count() === 1);
    await g.locator('[data-tw=v-guide-tab][data-topic=rails]').click();
    k = await botN(); await g.locator('[data-tw=v-guide-ask]').first().click(); await waitBot(k);
    m = p.locator('.tw-msg.is-bot').last();
    ok('example question -> instant local answer with a button, still 0 requests', /refusal means nothing was sent/i.test(await m.locator('[data-tw=msg-bot]').textContent()) && await m.locator('[data-tw=v-actions] [data-act=activity]').count() === 1 && hits === 0, hits);
    ok('guide card keeps its tab after a new message redraws the chat (Rails)', await g.locator('[data-tw=v-guide-tab][data-topic=rails]').getAttribute('aria-selected') === 'true');

    // ---------- 2. the test agent ----------
    const agentsBefore = JSON.stringify(await call('listAgents')), actsBefore = (await call('getActivity')).length;
    k = await botN(); await p.click('[data-tw=quick-demo]'); await waitBot(k);
    m = p.locator('.tw-msg.is-bot').last(); const card = p.locator('[data-view=show_agent_demo]').first();
    await card.locator('[data-tw=v-sim-steps]').waitFor();
    ok('test agent: labelled "Simulation · nothing is sent", 0 requests', /Simulation · nothing is sent/.test(await card.locator('[data-tw=v-sim-badge]').textContent()) && hits === 0, hits);
    await card.locator('[data-tw=v-sim-play]').click();
    ok('Pause: the button says Play, aria-pressed=false', (await card.locator('[data-tw=v-sim-play]').textContent()) === 'Play' && await card.locator('[data-tw=v-sim-play]').getAttribute('aria-pressed') === 'false');
    const to = async (step, frame) => { for (let i = 0; i < 50; i++) { if (await card.getAttribute('data-step') === String(step) && await card.getAttribute('data-frame') === frame) return true; await card.locator('[data-tw=v-sim-step]').click(); await p.waitForTimeout(60); } return false; };
    const verdict = () => card.locator('[data-tw=v-sim-verdict]').evaluate(e => [e.getAttribute('data-verdict'), e.getAttribute('data-code'), e.getAttribute('data-result')]);
    const rails = () => card.locator('[data-tw=v-sim-rails] li').evaluateAll(l => l.map(x => x.getAttribute('data-state')).join(' '));
    await to(1, 'verdict');
    ok('step 1: $3 to Café -> Paid, five checkpoints green', JSON.stringify(await verdict()) === '["allowed","",""]' && await rails() === 'pass pass pass pass pass', [await verdict(), await rails()]);
    ok('aria-live announces the step verdict', /Payment 1 of 5, \$3: Paid/.test(await card.locator('[data-tw=v-sim-live]').textContent()));
    ok('Step walks the rails one by one (the step before lit 3 of 5)', await to(2, 'lit-3') && await rails() === 'pass pass pass idle idle', await rails());
    await to(2, 'ask');
    ok('step 2: $9 -> waits for you (amber Asks you), Approve / Cancel in the simulation', await rails() === 'pass pass pass pass wait' && await card.locator('[data-tw=v-sim-approve]').count() === 1 && await card.locator('[data-tw=v-sim-cancel]').count() === 1);
    await card.locator('[data-tw=v-sim-cancel]').click(); await p.waitForFunction(() => document.querySelector('[data-view=show_agent_demo]:last-of-type') && !document.querySelector('.tw-msg:last-child [data-tw=v-sim-ask] .tw-skel'), null, { timeout: 8000 }).catch(() => {});
    await to(2, 'verdict');
    ok('Cancel in the simulation: not paid, the engine reruns the rest (step 2 cancelled)', JSON.stringify(await verdict()) === '["needs_approval","NEEDS_APPROVAL","cancelled"]' && /\$3 \/ \$20/.test(await card.locator('[data-tw=v-sim-spent]').textContent()), [await verdict(), await card.locator('[data-tw=v-sim-spent]').textContent()]);
    await card.locator('[data-tw=v-sim-replay]').click(); await card.locator('[data-tw=v-sim-play]').click();
    ok('Replay starts again from payment 1', await card.getAttribute('data-step') === '1');
    await to(2, 'ask'); await card.locator('[data-tw=v-sim-approve]').click(); await to(2, 'verdict');
    ok('Approve in the simulation: approved, spent $12 of $20 (simulation only)', JSON.stringify(await verdict()) === '["needs_approval","NEEDS_APPROVAL","approved in simulation"]' && /\$12 \/ \$20/.test(await card.locator('[data-tw=v-sim-spent]').textContent()), await verdict());
    await to(3, 'verdict'); ok('step 3: $5 to an unknown address -> Refused · Allowed list (UNKNOWN_ADDRESS)', (await verdict())[1] === 'UNKNOWN_ADDRESS' && await rails() === 'pass fail skip skip skip', [await verdict(), await rails()]);
    await to(4, 'verdict'); ok('step 4: $12 -> Refused · per-payment limit (PER_TX_LIMIT)', (await verdict())[1] === 'PER_TX_LIMIT' && await rails() === 'pass pass pass fail skip');
    await to(5, 'verdict'); ok('step 5: $9 after $12 spent -> Refused · daily line (LINE_REACHED, 12 + 9 = 21 > 20)', (await verdict())[1] === 'LINE_REACHED' && /\$21 would cross the \$20 daily line/.test(await card.locator('[data-tw=v-sim-verdict]').textContent()));
    ok('end: Step disabled, Play again, CTAs Create a real agent (main) + Connect an agent site', await card.locator('[data-tw=v-sim-step]').isDisabled() && (await card.locator('[data-tw=v-sim-play]').textContent()) === 'Play again' && /is-main/.test(await card.locator('[data-tw=v-sim-create]').getAttribute('class')) && await card.locator('[data-tw=v-sim-connect]').count() === 1);
    const timeline = await card.locator('[data-tw=v-sim-tl]').evaluateAll(l => l.map(x => x.querySelector('.tw-sim-tlv').textContent));
    ok('timeline of all five payments with short verdicts', timeline.join('|') === 'Paid|Waited · approved|Refused · Allowed list|Refused · Spending limits|Refused · Spending limits', timeline);
    // own numbers
    await card.locator('[data-tw=v-sim-own]').click();
    ok('Try it with your own numbers: the form opens (aria-expanded), first field focused', await card.locator('[data-tw=v-sim-own]').getAttribute('aria-expanded') === 'true' && await p.evaluate(() => document.activeElement.getAttribute('data-k')) === 'dailyLine');
    await card.locator('[data-tw=v-sim-in][data-k=dailyLine]').fill('-3'); await card.locator('[data-tw=v-sim-run]').click();
    ok('bad number -> a plain error, nothing rerun', /above 0/.test(await card.locator('[data-tw=v-sim-form-err]').textContent()));
    await card.locator('[data-tw=v-sim-in][data-k=dailyLine]').fill('50'); await card.locator('[data-tw=v-sim-in][data-k=perTxLimit]').fill('20'); await card.locator('[data-tw=v-sim-in][data-k=approveAbove]').fill('4');
    await card.locator('[data-tw=v-sim-run]').click(); await card.locator('[data-tw=v-sim-agent]').waitFor(); await card.locator('[data-tw=v-sim-play]').click();
    ok('own numbers: the agent shows them', /\$50/.test(await card.locator('[data-tw=v-sim-agent]').textContent()) && /\$20/.test(await card.locator('[data-tw=v-sim-agent]').textContent()) && /\$4/.test(await card.locator('[data-tw=v-sim-agent]').textContent()));
    await to(4, 'ask'); ok('own numbers: $12 now waits for you instead of a per-payment refusal (the engine decides)', await rails() === 'pass pass pass pass wait');
    ok('the simulation changed nothing real: agents, history, 0 requests', JSON.stringify(await call('listAgents')) === agentsBefore && (await call('getActivity')).length === actsBefore && hits === 0, hits);
    // playing on its own: one payment passes within a few seconds
    ok('typed messages still wait for the first-message notice (it is still there)', await p.isVisible('[data-tw=chat-notice]'));
    await p.click('[data-tw=chat-notice-ok]'); await p.waitForTimeout(200);
    k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type('покажи тестового агента'); await p.keyboard.press('Enter'); await waitBot(k);
    const c2 = p.locator('[data-view=show_agent_demo]').last();
    await p.waitForFunction(() => { const c = [...document.querySelectorAll('[data-view=show_agent_demo]')].pop(); return c && c.getAttribute('data-step') === '2'; }, null, { timeout: 15000 });
    ok('RU "покажи тестового агента" -> the simulation plays by itself (reached payment 2)', await c2.count() === 1 && hits === 0);
    ok('Mode note: a local tag, not the model', await p.locator('.tw-msg.is-bot').last().locator('[data-tw=local-tag]').count() === 1);

    // ---------- 3. buttons open the right screens ----------
    k = await botN(); await p.click('[data-tw=quick-help]'); await waitBot(k);
    g = p.locator('[data-view=show_guide]').last();
    await g.locator('[data-tw=v-guide-tab][data-topic=agents]').click(); await g.locator('[data-tw=v-guide-acts] [data-act=agents]').click(); await p.waitForSelector('[data-tw=new-agent]', { timeout: 5000 });
    ok('guide Agents button -> Agents tab', true);
    await openChat();
    k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type('how does auto-lock work?'); await p.keyboard.press('Enter'); await waitBot(k);
    if (await p.isVisible('[data-tw=chat-notice-ok]')) { await p.click('[data-tw=chat-notice-ok]'); await waitBot(k); }
    await p.locator('.tw-msg.is-bot').last().locator('[data-tw=v-actions] [data-act=settings]').click(); await p.waitForTimeout(400);
    ok('local answer "auto-lock" -> Settings button opens Settings (Auto-lock after)', /Auto-lock after/.test(await p.textContent('.tw-win, body')));
    await openChat();
    // ---------- 4. layout: 44 px, no horizontal scroll at 360 / 400, reduced motion ----------
    const bad = await small('.tw-vw button, .tw-vw a.tw-btn, [data-tw=v-actions] button, [data-tw=chat-quick] button');
    ok('touch targets >= 44 px in the guide, the simulation, shortcuts and quick chips', bad.length === 0, bad.slice(0, 6));
    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(250); ok('no horizontal scroll at ' + w + ' with the guide and the simulation', await noScroll()); }
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(100);
    const rm = await p.evaluate(() => { const r = document.querySelector('.tw-gflow-run'), gl = document.querySelector('.tw-gnode-ic'); return { run: r ? getComputedStyle(r).display : 'none', glow: gl ? getComputedStyle(gl, '::after').animationName : 'none' }; });
    ok('prefers-reduced-motion: the running dot is hidden and the glows are static', rm.run === 'none' && rm.glow === 'none', rm);
    ok('no page errors', errs.length === 0, errs);
  } catch (e) { fail++; console.log('FAIL exception ' + (e && e.stack || e)); }
  finally { if (srv) { srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); } await ctx.close(); }
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
