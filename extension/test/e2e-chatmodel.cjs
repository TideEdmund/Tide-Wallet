// Chat v9 "model first" E2E in the built extension (dist/, dev build: the real chat server module on http://localhost:8787 with a fake model):
// no offline mode, free questions go to the model, only the quick chips stay on the device, server down = "not answered" + Try again.
// Run: node build.mjs && NODE_PATH=<node_modules with playwright> node test/e2e-chatmodel.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), PROXY = path.resolve(__dirname, '../../server/chat-proxy/server.mjs');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-chatmodel-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let srv = null, chats = 0, asked = [];
  try {
    const { createServer } = await import(pathToFileURL(PROXY).href);
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const start = () => new Promise((res, rej) => {
      srv = createServer({ env: { ALLOWED_ORIGINS: 'chrome-extension://' + id }, log: () => {}, create: async prm => { asked.push(prm.messages[prm.messages.length - 1].content); return { choices: [{ message: { content: 'Answer from the model.' }, finish_reason: 'stop' }] }; } });
      srv.on('request', r => { if (String(r.url).startsWith('/chat') && r.method === 'POST') chats++; });
      srv.once('error', rej); srv.listen(8787, '127.0.0.1', res);
    });
    await start();
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 820 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(1200);
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(1000);
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    const waitBot = k => p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k, { timeout: 30000 });
    const lastBot = () => p.locator('.tw-msg.is-bot').last();
    const type = async t => { const k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter');
      await p.waitForTimeout(150); if (await p.isVisible('[data-tw=chat-notice-ok]').catch(() => false)) { await p.click('[data-tw=chat-notice-ok]'); await p.click('[data-tw=chat-input]'); await p.keyboard.press('Enter'); } await waitBot(k); await p.waitForTimeout(400); };

    ok('mode label: the model via the Tide server', /AI model via the Tide server/.test(await p.textContent('.tw-chat-net')), await p.textContent('.tw-chat-net'));
    await p.click('[data-tw=chat-settings]'); await p.waitForSelector('[data-tw=chat-settings-sheet]');
    ok('chat settings: no "Offline only" switch', await p.locator('[data-tw=chat-offline-only]').count() === 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);

    let n = chats; await type('swap 0.1 ETH to USDC');
    ok('a swap request goes to the model', chats === n + 1 && /Answer from the model/.test(await lastBot().textContent()), { chats, n });
    n = chats; await type('какой у меня баланс?');
    ok('a balance question goes to the model', chats === n + 1);
    n = chats; await type('how do I start an agent so it pays for data?');
    ok('a how-to in own words goes to the model', chats === n + 1);
    ok('no "offline" tags anywhere', await p.locator('[data-tw=offline-tag], [data-tw=offline-only-tag]').count() === 0);

    n = chats; await p.click('[data-tw=quick-pending]'); await waitBot(await botN() - 1).catch(() => {}); await p.waitForTimeout(800);
    ok('quick chip "What\'s pending" answers on the device', chats === n && await lastBot().locator('[data-tw=local-tag]').count() === 1, { chats, n });

    // the server goes away: honest failure, then Try again works when it is back
    srv.closeAllConnections(); await new Promise(r => srv.close(r)); srv = null;
    await type('what is the Tide line?');
    ok('server down: "not answered" tag, no stand-in answer', await lastBot().locator('[data-tw=failed-tag]').count() === 1 && await lastBot().locator('[data-tw=swap-card], [data-tw=views]').count() === 0, await lastBot().textContent());
    ok('server down: Try again button', await lastBot().locator('[data-tw=chat-retry]').count() === 1);
    await start(); asked = []; n = chats;
    const k1 = await botN(); await lastBot().locator('[data-tw=chat-retry]').click(); await waitBot(k1); await p.waitForTimeout(400);
    ok('Try again asks the model the same question', chats === n + 1 && asked.some(t => /Tide line/.test(t)) && /Answer from the model/.test(await lastBot().textContent()), asked);
    n = chats; const k0 = await botN(); await p.click('[data-tw=quick-help]'); await waitBot(k0); await p.waitForTimeout(500);
    ok('Help chip answers on the device', chats === n);
    ok('no console errors', errs.length === 0, errs);
  } catch (e) { fail++; console.log('FAIL exception', e.message.split('\n')[0]); }
  finally { if (srv) srv.close(); await ctx.close(); console.log('\n' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0); }
})();
