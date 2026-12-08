// Chat v6 E2E in the built extension (dist/, dev build: proxy http://localhost:8787):
// digest on open (empty -> no card; an approval with a timer, refusals by code -> click = breakdown; collapse/close is remembered until new events),
// encrypted history (no message text in storage.local; locked = no history), stale cards after recovery,
// "offline only" mode (the server got not a single request), hidden "⋯" menu (keyboard, Esc, local-only rating, export),
// history clear with confirmation, Erase wipes history and ratings, width 360/400, screenshots in shots-chat4.
// Run: node build.mjs && NODE_PATH=<node_modules with playwright> node test/e2e-chat6.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), PROXY = path.resolve(__dirname, '../../server/chat-proxy/server.mjs');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const SHOTS = path.resolve(__dirname, '../../shots-chat4'); fs.mkdirSync(SHOTS, { recursive: true });
const ALLOW = '0x' + '34'.repeat(20), STRANGER = '0x' + '56'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-chat6-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let srv = null, hits = 0; const seen = [];
  try {
    // the proxy is up the whole time: in "offline only" mode it must not get a single request
    const { createServer } = await import(pathToFileURL(PROXY).href);
    const createStream = async function* (params) { seen.push(params); yield { choices: [{ index: 0, delta: { content: 'Answer from the model.' }, finish_reason: null }] }; yield { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }; };
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    await sw.evaluate(() => chrome.storage.local.set({ 'tm.devChatLocal': true }));   // this suite checks the on-device parser and its cards (dev build only; release is model-first: e2e-chatmodel.cjs)
    srv = createServer({ env: { ALLOWED_ORIGINS: 'chrome-extension://' + id }, log: () => {}, createStream, create: async p => { seen.push(p); return { choices: [{ message: { content: 'Answer from the model.' }, finish_reason: 'stop' }] }; } });
    srv.on('request', r => { if (!String(r.url).startsWith('/hub/')) hits++; });   // the Tide Hub feed (GET /hub/news) is not a chat request
    await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8787, '127.0.0.1', res); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 820 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(1200);
    const call = (m, a) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 9000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [m, a]);
    const local = () => sw.evaluate(() => chrome.storage.local.get(null));
    const toHome = async () => { for (let i = 0; i < 5 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.waitForSelector('[data-tw=act-send]'); };
    const openChat = async () => { await toHome(); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(1500); if (await p.isVisible('[data-tw=chat-notice-ok]')) { await p.click('[data-tw=chat-notice-ok]'); await p.waitForTimeout(200); } };
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    const ask = async t => { const k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 40000 }); return p.locator('.tw-msg.is-bot').last(); };
    const noScroll = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

    // ---------- 1. empty -> no card ----------
    await openChat();
    ok('digest: nothing to say (no agents, no requests) -> no card at all', await p.locator('[data-tw=chat-digest]').count() === 0);

    // ---------- 2. events: two refusals, one request waiting ----------
    const cr = await call('createAgent', [{ name: 'Courier', dailyLine: 50, approveAbove: 10, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: ALLOW, label: 'Depot' }] }]);
    await call('updateAgent', [cr.id, { perTxLimit: 20, timelockSec: 300 }]);
    const r1 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 3, to: STRANGER, source: 'feed', what: 'test' }]);
    const r2 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 35, to: ALLOW, source: 'feed', what: 'big order' }]);
    const r3 = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 15, to: ALLOW, source: 'feed', what: 'order' }]);
    ok('setup: refused UNKNOWN_ADDRESS and PER_TX_LIMIT, one request waits', r1.code === 'UNKNOWN_ADDRESS' && r2.code === 'PER_TX_LIMIT' && r3.verdict === 'needs_approval', [r1.code, r2.code, r3.verdict]);
    await sw.evaluate(() => chrome.storage.local.get('tm.chatDigest').then(o => chrome.storage.local.set({ 'tm.chatDigest': { ...o['tm.chatDigest'], openedAt: 1 } })));   // as if the previous opening was long ago
    await openChat(); await p.waitForSelector('[data-tw=chat-digest]', { timeout: 8000 });
    const kinds = await p.$$eval('[data-tw=dg-item]', l => l.map(x => x.getAttribute('data-kind') + (x.getAttribute('data-code') ? ':' + x.getAttribute('data-code') : '')));
    ok('digest: waiting request with a timer + refusals grouped by code (local data only)', kinds.includes('approval') && kinds.includes('refusal:UNKNOWN_ADDRESS') && kinds.includes('refusal:PER_TX_LIMIT') && /\d+ (min|s) left/.test(await p.textContent('[data-tw=dg-timer]')), kinds);
    ok('digest was built without the server (0 requests to the proxy so far)', hits === 0, hits);
    await p.screenshot({ path: path.join(SHOTS, '01-digest-400.png') });
    await p.click('[data-tw=digest-toggle]');
    ok('digest collapses (aria-expanded=false, list hidden)', (await p.getAttribute('[data-tw=digest-toggle]', 'aria-expanded')) === 'false' && await p.isHidden('[data-tw=digest-list]'));
    await openChat(); await p.waitForSelector('[data-tw=chat-digest]', { timeout: 8000 });
    ok('collapsed state is remembered on the next open', (await p.getAttribute('[data-tw=digest-toggle]', 'aria-expanded')) === 'false');
    await p.click('[data-tw=digest-toggle]');
    let k = await botN(); await p.click('[data-tw=dg-item][data-code=PER_TX_LIMIT]'); await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 20000 });
    ok('click a refusal in the digest -> explanation in the chat (show_refusal_explain), on the device', await p.locator('.tw-msg.is-bot').last().locator('[data-view=show_refusal_explain]').count() === 1 && hits === 0);
    await p.click('[data-tw=digest-close]'); await p.waitForTimeout(300);
    ok('close -> digest gone', await p.locator('[data-tw=chat-digest]').count() === 0);
    await openChat();
    ok('closed digest stays closed while nothing new happens', await p.locator('[data-tw=chat-digest]').count() === 0);
    await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 2, to: STRANGER, source: 'feed', what: 'again' }]);
    await sw.evaluate(() => chrome.storage.local.get('tm.chatDigest').then(o => chrome.storage.local.set({ 'tm.chatDigest': { ...o['tm.chatDigest'], openedAt: Date.now() - 11 * 60000, since: Date.now() - 60000 } })));
    await openChat(); await p.waitForSelector('[data-tw=chat-digest]', { timeout: 8000 });
    ok('a new refusal -> the digest comes back', await p.locator('[data-tw=dg-item][data-code=UNKNOWN_ADDRESS]').count() === 1);

    // ---------- 3. history is encrypted; cards from history go stale ----------
    await call('chat.setOfflineOnly', [true]); await openChat();                 // cards via local parsing (the proxy here answers without cards)
    let m = await ask('set Courier per-payment limit to 30 USDC');
    ok('fresh rail card: Apply is active', await m.locator('[data-tw=card-rail-apply]:not([disabled])').count() === 1);
    m = await ask('swap 0.0001 @ETH to @USDC');
    const disk = JSON.stringify(await local()), enc = (await local())['tm.chat'];
    ok('history encrypted in storage.local: AES-GCM blob, no message text anywhere', enc && enc.alg === 'aes-gcm' && !/per-payment limit to 30|swap 0\.0001|Why was Courier/.test(disk), Object.keys(await local()));
    await call('chat.setOfflineOnly', [false]);
    await p.reload(); await p.waitForSelector('.tw-acts', { timeout: 20000 }); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(1200);
    const stale = await p.$$eval('[data-tw=stale-card]', l => l.map(x => x.getAttribute('data-type')));
    ok('after reopening: history restored, the rail and swap cards are stale, action buttons disabled, no Apply', stale.includes('rail') && stale.includes('swap') && await p.locator('[data-tw=card-rail-apply]').count() === 0 && await p.locator('[data-tw=card-open]').count() === 0
      && await p.locator('[data-tw=card-stale-act]:not([disabled])').count() === 0 && await p.locator('[data-tw=msg-user]').count() >= 3, stale);
    await p.screenshot({ path: path.join(SHOTS, '02-stale-cards.png') });
    await call('lock');
    const lk = await call('chat.history');
    ok('locked wallet: history unavailable (LOCKED, no messages)', lk.code === 'LOCKED' && lk.messages.length === 0 && (await call('chat.send', [{ text: 'hi' }])).code === 'LOCKED');
    await p.waitForSelector('input[type=password]'); await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]');
    // ux8: unlock returns to the screen the person was on (the chat), not to Home
    await p.waitForSelector('[data-tw=chat-input]', { timeout: 30000 }); ok('unlock: back on the chat screen, not thrown to Home', await p.locator('[data-tw=chat-input]').count() === 1 && await p.locator('.tw-acts').count() === 0);

    // ---------- 4. "⋯" menu: hidden, keyboard, local-only rating ----------
    await openChat();
    const more = p.locator('[data-tw=msg-more]').last();
    const op0 = await more.evaluate(e => getComputedStyle(e).opacity);
    ok('"⋯" hidden by default (opacity 0), labelled, menu closed', op0 === '0' && (await more.getAttribute('aria-haspopup')) === 'menu' && /rate or copy/i.test(await more.getAttribute('aria-label')) && await p.locator('[data-tw=msg-menu]').count() === 0, op0);
    await more.hover(); await p.waitForTimeout(250);
    ok('"⋯" shows on hover', Number(await more.evaluate(e => getComputedStyle(e).opacity)) > 0.5);
    await more.focus(); await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=msg-menu]');
    ok('keyboard: Enter opens the menu, focus on "Useful", aria-expanded=true, role=menu', (await p.evaluate(() => document.activeElement.getAttribute('data-tw'))) === 'rate-up' && (await more.getAttribute('aria-expanded')) === 'true' && (await p.getAttribute('[data-tw=msg-menu]', 'role')) === 'menu');
    await p.keyboard.press('ArrowDown'); const f2 = await p.evaluate(() => document.activeElement.getAttribute('data-tw'));
    await p.screenshot({ path: path.join(SHOTS, '03-menu-400.png') });
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    ok('ArrowDown moves to "Not quite"; Esc closes and returns focus to "⋯"', f2 === 'rate-down' && await p.locator('[data-tw=msg-menu]').count() === 0 && (await p.evaluate(() => document.activeElement.getAttribute('data-tw'))) === 'msg-more');
    const h0 = hits;
    await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    const ex = await call('chat.exportRatings'), j = JSON.parse(ex.json || '{}');
    ok('rating saved locally (category + tool, no text) and sent nowhere', ex.ok && j.count === 1 && j.items[0].rating === 'down' && typeof j.items[0].category === 'string' && !/Courier|USDC|0x/.test(ex.json) && hits === h0, { j, hits, h0 });
    ok('ratings encrypted in storage too', !!(await local())['tm.chatRatings'] && !JSON.stringify((await local())['tm.chatRatings']).includes('down'));

    // ---------- 5. chat settings: export, "offline only" ----------
    await p.click('[data-tw=chat-settings]'); await p.waitForSelector('[data-tw=chat-settings-sheet]');
    await p.click('[data-tw=chat-export]'); await p.waitForSelector('[data-tw=chat-export-json]');
    ok('settings → Export ratings: JSON for the developer in the sheet', JSON.parse(await p.inputValue('[data-tw=chat-export-json]')).kind === 'tide-wallet-chat-ratings');
    await p.click('[data-tw=chat-offline-only]'); await p.waitForFunction(() => document.querySelector('[data-tw=chat-offline-only]').getAttribute('aria-checked') === 'true');
    await p.screenshot({ path: path.join(SHOTS, '04-settings-offline-400.png') });
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=chat-settings-sheet]', { state: 'detached' });
    ok('offline only: small indicator in the chat header', (await p.getAttribute('[data-tw=chat-mode]', 'data-state')) === 'offline-only' && /offline only/.test(await p.textContent('[data-tw=chat-mode]')));
    const hOff = hits, sOff = seen.length;
    m = await ask('What will the weather be in Paris tomorrow?');
    ok('offline only: a model question -> polite offline note with local hints', await m.locator('[data-tw=offline-only-tag]').count() === 1 && /Offline-only mode is on/.test(await m.textContent()));
    m = await ask('Show my agents');
    ok('offline only: local views still work', await m.locator('[data-view=show_agents_overview]').count() === 1);
    m = await ask('swap 0.0001 @ETH to @USDC');
    ok('offline only: cards still work', await m.locator('[data-tw=swap-card]').count() === 1);
    await openChat(); m = await ask('explain how the lighthouse rail decides, in two sentences');
    ok('offline only: ZERO requests reached the proxy (and the setting survives reopening)', hits === hOff && seen.length === sOff, { hits, hOff });
    await call('chat.setOfflineOnly', [false]); await openChat();
    m = await ask('What will the weather be in Paris tomorrow?');
    ok('control: offline only off -> the same question reaches the proxy', seen.length === sOff + 1 && hits > hOff, { seen: seen.length, sOff });

    for (const w of [360, 400]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(250);
      await p.locator('[data-tw=msg-more]').last().focus(); await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=msg-menu]');
      ok('no horizontal scroll at ' + w + ' px (digest, stale cards, open menu)', await noScroll());
      await p.screenshot({ path: path.join(SHOTS, '05-chat-' + w + '.png') }); await p.keyboard.press('Escape');
    }
    await p.setViewportSize({ width: 400, height: 820 });

    // ---------- 5b. v8 views in the wallet (offline only, local router): quick replies; network on Receive / Send buttons ----------
    {
      const was = await call('chat.settings'); await call('chat.setOfflineOnly', [true]);   // local router: the views come from src/chat/local.js
      await toHome(); await openChat();
      const m1 = await ask('swap ETH');
      const reps = await m1.locator('[data-tw=v-replies] [data-tw=v-reply]').allTextContents();
      ok('v8 show_replies: «swap ETH» -> quick-reply chips under the question', reps.length >= 1, { reps, txt: await m1.textContent(), html: (await m1.innerHTML()).slice(0, 600) });
      if (reps.length) {
        const k = await botN(); await m1.locator('[data-tw=v-reply]').first().click();
        await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 20000 }).catch(() => {});
        const lastUser = await p.evaluate(() => { const u = [...document.querySelectorAll('[data-tw=msg-user]')]; return u.length ? u[u.length - 1].textContent.trim() : ''; });
        ok('v8 show_replies: a tap sends the chip text as the own message of the person and gets an answer', lastUser.includes(reps[0].trim()) && (await botN()) > k, { lastUser, chip: reps[0] });
      }
      const m2 = await ask('swap 0.1 SOL to USDC');
      const rb = m2.locator('[data-tw=v-actions] [data-act=receive][data-chain=solana]');
      ok('v8 show_actions with chain: «swap SOL» -> a Receive button bound to Solana', await rb.count() === 1, await m2.locator('[data-tw=v-actions]').innerHTML().catch(() => ''));
      if (await rb.count()) { await rb.click(); await p.waitForSelector('[data-tw=recv-addr]', { timeout: 8000 }).catch(() => {}); ok('v8 show_actions with chain: Receive opens the Solana address', await p.getAttribute('[data-tw=recv-addr]', 'data-net').catch(() => null) === 'solana'); }
      if (was && was.offlineOnly === false) await call('chat.setOfflineOnly', [false]);
      await openChat();
    }

    // ---------- 6. history clear; Erase wipes history and ratings ----------
    await p.click('[data-tw=chat-settings]'); await p.click('[data-tw=chat-clear]'); await p.waitForSelector('[data-tw=chat-clear-sheet]');
    ok('Clear history asks first', /cannot be undone/.test(await p.textContent('[data-tw=chat-clear-sheet]')) && !!(await local())['tm.chat']);
    await p.click('[data-tw=confirm-yes]'); await p.waitForTimeout(400);
    ok('Clear: history gone (storage and screen), ratings kept', !(await local())['tm.chat'] && (await call('chat.history')).messages.length === 0 && await p.locator('[data-tw=chat-intro]').count() === 1 && JSON.parse((await call('chat.exportRatings')).json).count === 1);
    await ask('Show my agents');
    const er = await call('eraseWallet', ['ERASE']); await p.waitForTimeout(500);
    const left = Object.keys(await local());
    ok('Erase wallet: chat history, ratings, settings, digest state all gone', er.ok && !left.some(x => /^tm\.chat/.test(x)), left);
  } catch (e) { ok('no crash', false, e.message); }
  if (srv) { srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
