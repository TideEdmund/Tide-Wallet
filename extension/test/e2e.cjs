// E2E: the built extension (dist/) in Chromium. Create wallet -> phrase -> word check -> wallet -> QR -> lock/unlock -> phrase by password.
// Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e.cjs     (balances are read from real testnets)
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs');
const DIST = path.resolve(__dirname, '../dist');
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host; ok('service worker started', !!id);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    ok('welcome: create and import; ui6: no TESTNET tag, no footer, no «test networks only» lines', /Create a new wallet/.test(await p.textContent('.tm-onb')) && !/TESTNET|test networks only|security audit|no real funds/i.test(await p.evaluate(() => document.body.innerText)) && !(await p.$('.tw-foot')));
    await p.click('text=Create a new wallet');
    const pws = p.locator('input[type=password]');
    await pws.nth(0).fill('short'); await pws.nth(1).fill('short'); await p.click('button:text-is("Continue")');
    ok('weak password refused', /8 or more/.test(await p.textContent('.tw-hint.is-bad')));
    await pws.nth(0).fill('harbour light 42'); await pws.nth(1).fill('harbour light 42'); await p.click('button:text-is("Continue")');
    await p.waitForSelector('.tm-words', { timeout: 60000 });
    const words = await p.$$eval('.tm-words b', b => b.map(x => x.textContent));
    ok('12 words shown', words.length === 12 && words.every(w => /^[a-z]+$/.test(w)), words.length);
    const disk = await sw.evaluate(() => chrome.storage.local.get(null));
    ok('on disk: only the encrypted vault, no phrase', !!disk['tm.vault'] && disk['tm.vault'].kdf === 'pbkdf2-sha256' && !JSON.stringify(disk).includes(words.slice(0, 3).join(' ')));
    await p.click('text=I wrote it down');
    ok('must tick the box', /Tick the box/.test(await p.textContent('.tw-hint.is-bad')));
    await p.check('.tw-cbx input'); await p.click('text=I wrote it down');
    await p.waitForSelector('text=Check your copy');
    ok('wallet not opened before the check', !(await p.$('.tw-acts')));
    const labels = await p.$$eval('.tm-onb label .tw-k', l => l.map(x => +x.textContent.replace(/\D/g, '')));
    const ins = p.locator('.tm-onb input');
    for (let k = 0; k < labels.length; k++) await ins.nth(k).fill(k === 0 ? 'wrong' : words[labels[k] - 1]);
    await p.click('text=Check and open the wallet');
    ok('wrong word refused', /does not match/.test(await p.textContent('.tw-hint.is-bad')));
    await ins.nth(0).fill(words[labels[0] - 1]); await p.click('text=Check and open the wallet');
    await p.waitForSelector('.tw-acts', { timeout: 20000 });
    const home = await p.evaluate(() => ({ acts: [...document.querySelectorAll('.tw-acts .tw-act span')].map(s => s.textContent).join(), tn: /TESTNET|no real funds|\((?:test|demo)\)/i.test(document.body.innerText), foot: !!document.querySelector('.tw-foot:not([hidden])'), demo: (document.body.textContent.match(/.{0,30}DEMO.{0,30}/) || [''])[0] }));
    ok('wallet open: Swap, Send, Receive (no Buy, no Bridge); ui6: no TESTNET pill, no footer strip, no (test) names', home.acts === 'Swap,Send,Receive' && !home.tn && !home.foot && !home.demo, home);
    await p.waitForTimeout(4000);
    ok('balances loaded from the test networks (or an honest error)', await p.evaluate(() => /\$0\.00|\$\d/.test(document.querySelector('[data-tw=total]').textContent) || !!document.querySelector('.tw-err')), await p.textContent('[data-tw=total]'));
    await p.click('[data-tw=act-receive]'); await p.waitForSelector('[data-tw=recv-addr]');
    const addr = await p.textContent('[data-tw=recv-addr]');
    ok('receive: real address and a real QR', /^0x[0-9a-fA-F]{40}$/.test(addr) && await p.evaluate(() => /QR code of your address/.test(document.querySelector('.tw-qr svg').getAttribute('aria-label'))), addr);
    ok('address = first account of the phrase', await sw.evaluate(async () => (await chrome.storage.local.get('tm.accounts'))['tm.accounts'][0].address) === addr);
    // swap: a real quote from a testnet pool; a new wallet has no money -> an honest refusal, nothing signed
    await p.keyboard.press('Escape'); await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
    await p.fill('[data-tw=swap-amt]', '0.001');
    await p.waitForFunction(() => /Cannot swap yet|Review swap|No pool|did not answer/.test(document.querySelector('[data-tw=swap-review]').textContent), null, { timeout: 30000 });
    await p.click('[data-tw=quote-toggle]').catch(() => {});
    const sw2 = await p.evaluate(() => ({ btn: document.querySelector('[data-tw=swap-review]').textContent, dis: document.querySelector('[data-tw=swap-review]').disabled, route: (document.querySelector('[data-tw=quote-details]') || {}).textContent || '', err: [...document.querySelectorAll('[data-tw=q-error]')].map(e => e.textContent).join(' | '), out: document.querySelector('[data-tw=swap-out]').value }));
    ok('swap: real quote from a test pool, no funds -> blocked with the reason', /Uniswap v3 · [0-9.]+% pool/.test(sw2.route) && Number(sw2.out.replace(/,/g, '')) > 0 && sw2.dis && /Not enough ETH/.test(sw2.err), sw2);
    // a service worker restart must neither lose nor expose the session
    await p.keyboard.press('Escape');
    await p.click('[aria-label=Settings]'); await p.click('[data-tw=menu-settings]'); await p.waitForSelector('[data-tw=lock]');
    await p.click('text=Show recovery phrase'); await p.fill('.tw-sheet input[type=password]', 'nope nope nope'); await p.click('.tw-sheet button:text-is("Show")');
    await p.waitForSelector('.tw-sheet .tw-err'); ok('reveal: wrong password refused', /Wrong password/.test(await p.textContent('.tw-sheet .tw-err')));
    await p.fill('.tw-sheet input[type=password]', 'harbour light 42'); await p.click('.tw-sheet button:text-is("Show")');
    await p.waitForSelector('.tw-sheet .tm-words'); ok('reveal: right password shows the same 12 words', (await p.$$eval('.tw-sheet .tm-words b', b => b.map(x => x.textContent))).join(' ') === words.join(' '));
    await p.keyboard.press('Escape');
    await p.click('[data-tw=lock]'); await p.waitForSelector('text=Welcome back');
    ok('lock: session memory wiped', await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).length === 0));
    await p.fill('input[type=password]', 'wrong password'); await p.click('button:text-is("Unlock")');
    ok('unlock: wrong password refused', /Wrong password/.test(await p.textContent('.tw-hint.is-bad')));
    await p.fill('input[type=password]', 'harbour light 42'); await p.click('button:text-is("Unlock")');
    await p.waitForSelector('.tw-acts', { timeout: 20000 }); ok('unlock: wallet back', true);
    await p.reload(); await p.waitForSelector('.tw-acts', { timeout: 20000 });
    ok('panel reopened within auto-lock: still unlocked', true);
    // agent: creation and a rail refusal (no money: the address is not on the chart)
    await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=new-agent]');
    await p.fill('[data-tw=wiz-name]', 'ferry'); await p.click('[data-tw=wiz-next]'); await p.click('[data-tw=wiz-next]'); await p.click('[data-tw=wiz-next]'); await p.click('[data-tw=wiz-next]'); await p.click('[data-tw=wiz-next]');
    await p.waitForSelector('[data-tw=wiz-open]', { timeout: 20000 }); await p.click('[data-tw=wiz-open]');
    await p.waitForSelector('[data-tw=try-go]'); await p.selectOption('[data-tw=try-to]', 'stranger'); await p.click('[data-tw=try-go]');
    await p.waitForSelector('[data-tw=verdict]', { timeout: 20000 });
    ok('agent: unknown address refused by <chart>, nothing sent', (await p.getAttribute('[data-tw=verdict]', 'data-code')) === 'UNKNOWN_ADDRESS');
  } catch (e) { ok('no crash', false, e.message); }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
