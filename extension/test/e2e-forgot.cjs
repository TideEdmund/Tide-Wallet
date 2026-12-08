// "Forgot password?" E2E: the built extension (dist/) in Chromium. Both paths through the panel UI:
//   1) recovery with the same wallet's phrase (data stays, the new password works, the old one does not), pause after 5 wrong passwords;
//   2) a different phrase -> an honest warning -> replacement (everything erased, the site bridge removed);
//   3) Erase: the word ERASE -> empty storage.local / session, content scripts removed, badge cleared, onboarding with a new phrase.
// Screenshots: ../shots-forgot/. Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-forgot.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist'), SHOTS = path.resolve(__dirname, '../../shots-forgot');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42', NEWPW = 'new harbour 77';
const OTHER = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const BADSUM = 'test test test test test test test test test test test test';
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><title>agent</title><p>agent'); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const A = 'http://127.0.0.1:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fg-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [], logs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { logs.push(m.text()); if (m.type() === 'error') errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    const shot = async n => { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
    const pcall = (method, ...args) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const i = 9000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === i) { res(x.r); port.disconnect(); } }); port.postMessage({ id: i, method: m, args: a }); }), [method, args]);
    const regs = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map(s => s.id));
    const local = () => sw.evaluate(() => chrome.storage.local.get(null));
    const paste = (sel, text) => p.evaluate(([s, t]) => { const el = document.querySelector(s); el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, text]);
    const words = () => p.$$eval('[data-tw=word]', l => l.map(i => i.value));
    const connectSite = async () => {                                    // as the owner: Menu -> Connected sites -> Connect this site
      await p.click('[aria-label=Settings]'); await p.click('[data-tw=menu-sites]'); await p.waitForSelector('[data-tw=site-connect]');
      await p.click('[data-tw=site-connect]'); await p.fill('[data-tw=site-origin]', A); await p.click('[data-tw=site-allow]');
      await p.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
      await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForSelector('.tw-acts');
    };
    const lock = async () => { await pcall('lock'); await p.waitForSelector('text=Welcome back'); };
    // focus is set on the next frame (requestAnimationFrame): wait for it instead of measuring at the same instant (the panel is busy reading 17 networks)
    const openForgot = async () => { await p.click('[data-tw=forgot]'); await p.waitForSelector('.tm-forgot-sheet'); await p.waitForFunction(() => document.activeElement && document.activeElement.closest('.tm-forgot-sheet'), null, { timeout: 3000 }).catch(() => {}); };

    // ---------- wallet with data ----------
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    await connectSite();
    ok('setup: site bridge registered', (await regs()).length === 2, await regs());
    await pcall('createWallet', 'Spare'); await pcall('saveContact', { name: 'Ann', address: '0x' + 'cd'.repeat(20), chain: 'sepolia' }); await pcall('setAutolock', 30);
    const ag = await pcall('createAgent', { name: 'ferry', dailyLine: 20, approveAbove: 5, chains: ['base-sepolia'] }); ok('setup: agent created', ag && ag.ok, ag);
    await sw.evaluate(() => chrome.storage.local.set({ 'tm.chat': [{ role: 'user', text: 'hello' }, { role: 'assistant', text: 'hi' }] }));

    // ---------- unlock screen: a link instead of "remove the extension" ----------
    await lock();
    const lk = await p.evaluate(() => { const f = document.querySelector('[data-tw=forgot]'), r = f.getBoundingClientRect(); return { txt: f.textContent, h: r.height, w: r.width, old: /Remove the extension/.test(document.body.textContent), popup: f.getAttribute('aria-haspopup') }; });
    ok('unlock: "Forgot password?" link, at least 44 px, old "remove the extension" text gone', lk.txt === 'Forgot password?' && lk.h >= 44 && lk.w >= 44 && !lk.old && lk.popup === 'dialog', lk);
    await shot('01-unlock-forgot-link');
    await openForgot();
    const sh = await p.evaluate(() => { const d = document.querySelector('.tm-forgot-sheet'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), label: document.getElementById(d.getAttribute('aria-labelledby')).textContent, opts: [...d.querySelectorAll('.tm-opt b')].map(b => b.textContent), hs: [...d.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().height)), focus: document.activeElement.getAttribute('data-tw') }; });
    ok('sheet: dialog, two choices, focus inside, buttons >= 44 px', sh.role === 'dialog' && sh.modal === 'true' && sh.label === 'Forgot password?' && sh.opts.join('|') === 'Restore with recovery phrase|Erase this wallet' && sh.hs.every(x => x >= 44) && sh.focus === 'forgot-restore', sh);
    await shot('02-forgot-sheet');
    await p.keyboard.press('Escape');
    ok('sheet: Esc closes it, focus back on the link', !(await p.$('.tm-forgot-sheet')) && await p.evaluate(() => document.activeElement.getAttribute('data-tw')) === 'forgot');
    await openForgot(); await p.click('.tw-scrim'); ok('sheet: click on the backdrop closes it', !(await p.$('.tm-forgot-sheet')));

    // ---------- path 1: the same phrase ----------
    await openForgot(); await p.click('[data-tw=forgot-restore]'); await p.waitForSelector('[data-tw=word]');
    const wf = await p.evaluate(() => { const i = document.querySelector('[data-tw=word]'); return { n: document.querySelectorAll('[data-tw=word]').length, masked: getComputedStyle(i).webkitTextSecurity, type: i.type, focus: document.activeElement === i }; });
    ok('restore: 12 word fields, masked by default (not type=password), first one focused', wf.n === 12 && wf.masked === 'disc' && wf.type === 'text' && wf.focus, wf);
    await paste('[data-tw=word][data-i="0"]', BADSUM);
    await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW); await p.click('[data-tw=restore-go]');
    ok('restore: bad checksum refused in the panel', /checksum/.test(await p.textContent('.tw-hint.is-bad')), await p.textContent('.tw-hint.is-bad'));
    await p.fill('[data-tw=word][data-i="10"]', 'tezt'); await p.focus('[data-tw=word][data-i="11"]');
    ok('restore: unknown word flagged with its number', /Word 11 is not a recovery phrase word/.test(await p.textContent('[data-tw=words-status]')) && await p.getAttribute('[data-tw=word][data-i="10"]', 'aria-invalid') === 'true');
    await paste('[data-tw=word][data-i="3"]', Array(23).fill('abandon').join(' ') + ' art');
    ok('restore: pasting 24 words switches to 24 fields', (await words()).length === 24 && (await words())[23] === 'art' && await p.getAttribute('[data-tw=len-24]', 'aria-checked') === 'true');
    await p.click('[data-tw=len-12]'); await paste('[data-tw=word][data-i="5"]', PHRASE.toUpperCase());
    ok('restore: pasting the whole phrase into any field fills all 12 in order', (await words()).join(' ') === PHRASE, await words());
    await p.fill('[data-tw=new-pw]', 'short'); await p.fill('[data-tw=new-pw2]', 'short'); await p.click('[data-tw=restore-go]');
    ok('restore: same password rule as at creation (8+)', /8 or more/.test(await p.textContent('.tw-hint.is-bad')));
    await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW + 'x'); await p.click('[data-tw=restore-go]');
    ok('restore: passwords must match', /do not match/.test(await p.textContent('.tw-hint.is-bad')));
    await p.fill('[data-tw=new-pw2]', NEWPW);
    await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; }); await shot('03-restore-phrase');
    await p.click('[data-tw=words-show]');
    ok('restore: Show words reveals them, aria-pressed', await p.getAttribute('[data-tw=words-show]', 'aria-pressed') === 'true' && await p.evaluate(() => getComputedStyle(document.querySelector('[data-tw=word]')).webkitTextSecurity) === 'none');
    await p.click('[data-tw=words-show]');
    await p.click('[data-tw=restore-go]'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    const kept = { w: (await pcall('listWallets')).length, a: (await pcall('listAgents')).length, c: (await pcall('listContacts')).length, s: (await pcall('listSites')).map(x => x.origin), al: (await pcall('status')).autolockMin, chat: ((await pcall('chat.history')).messages || []).length, chatEnc: !Array.isArray((await local())['tm.chat']) && !JSON.stringify((await local())['tm.chat']).includes('hello'), regs: (await regs()).length };
    ok('same phrase: wallet opens, accounts / agent / contact / site / settings / chat kept (pre-v6 plain chat re-encrypted), bridge still on', kept.w === 2 && kept.a === 1 && kept.c === 1 && kept.s.join() === A && kept.al === 30 && kept.chat === 2 && kept.chatEnc && kept.regs === 2, kept);
    const disk = JSON.stringify(await local()) + JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null)));
    ok('no password in storage; phrase only inside the session secret, never in storage.local', !disk.includes(NEWPW) && !disk.includes(PW) && !JSON.stringify(await local()).includes('test test test'));
    await lock();
    await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]');
    ok('old password no longer opens the wallet', /Wrong password/.test(await p.textContent('.tw-hint.is-bad')));
    await p.fill('input[type=password]', NEWPW); await p.click('[data-tw=unlock]'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    ok('new password opens it', true);

    // ---------- pause after 5 wrong ----------
    await lock();
    for (let i = 0; i < 5; i++) { await p.fill('input[type=password]', 'wrong guess ' + i); await p.click('[data-tw=unlock]'); await p.waitForFunction(() => !document.querySelector('[data-tw=unlock]').classList.contains('is-busy')); }
    await p.waitForFunction(() => /Too many wrong passwords\. Try again in \d+ s/.test(document.querySelector('.tw-hint.is-bad').textContent));
    await p.fill('input[type=password]', NEWPW); await p.press('input[type=password]', 'Enter'); await p.waitForTimeout(400);
    ok('unlock: after 5 wrong passwords even the right one waits (countdown, button aria-disabled)', !!(await p.$('text=Welcome back')) && await p.getAttribute('[data-tw=unlock]', 'aria-disabled') === 'true' && /Try again in/.test(await p.textContent('.tw-hint.is-bad')));
    await p.reload(); await p.waitForSelector('text=Welcome back'); await p.fill('input[type=password]', NEWPW); await p.click('[data-tw=unlock]');
    await p.waitForSelector('.tw-hint.is-bad'); ok('unlock: reopening the panel does not lift the pause', /Too many wrong passwords/.test(await p.textContent('.tw-hint.is-bad')));

    // ---------- path 2: another phrase ----------
    await openForgot(); await p.click('[data-tw=forgot-restore]'); await p.waitForSelector('[data-tw=word]');
    await paste('[data-tw=word][data-i="0"]', OTHER); await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW);
    await p.click('[data-tw=restore-go]'); await p.waitForSelector('[data-tw=other-warn]', { timeout: 30000 });
    const warn = await p.textContent('[data-tw=other-warn]');
    ok('other phrase: honest warning, both addresses', /This phrase belongs to a different wallet\. The current wallet and its settings on this device will be replaced\./.test(warn) && /0xf39F…2266/.test(warn), warn);
    ok('other phrase: nothing changed yet', (await local())['tm.sites'].length === 1 && (await regs()).length === 2);
    await shot('04-other-phrase-warning');
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=word]');
    ok('other phrase: Esc goes back to the words (kept), not further', (await words()).join(' ') === OTHER);
    await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW); await p.click('[data-tw=restore-go]'); await p.waitForSelector('[data-tw=other-warn]', { timeout: 30000 });
    await p.click('[data-tw=other-replace]'); ok('other phrase: needs the tick', /Tick the box/.test(await p.textContent('.tw-hint.is-bad')));
    await p.check('[data-tw=other-ack]'); await p.click('[data-tw=other-replace]'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    await p.waitForTimeout(500);
    const rep = { w: await pcall('listWallets'), a: (await pcall('listAgents')).length, c: (await pcall('listContacts')).length, s: (await pcall('listSites')).length, chat: (await local())['tm.chat'], regs: await regs(), al: (await pcall('status')).autolockMin, keys: Object.keys(await local()).sort() };
    ok('other phrase: replaced, new address, everything else gone, bridge unregistered, chat erased', rep.w.length === 1 && rep.w[0].address === '0x9858EfFD232B4033E47d90003D41EC34EcaEda94' && rep.a === 0 && rep.c === 0 && rep.s === 0 && !rep.chat && rep.regs.length === 0 && rep.al === 15, rep);

    // ---------- path 3: Erase ----------
    await connectSite(); ok('erase setup: site connected again', (await regs()).length === 2);
    const ag2 = await ctx.newPage(); await ag2.goto(A); await ag2.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    await ag2.evaluate(() => window.tide.request({ method: 'tide_connect', params: { name: 'Shop bot' } }));
    await p.bringToFront(); await p.waitForSelector('.tm-conn', { timeout: 10000 });
    ok('erase setup: badge shows the waiting request', await sw.evaluate(() => chrome.action.getBadgeText({})) === '1');
    await lock();
    await openForgot(); await p.click('[data-tw=forgot-erase]'); await p.waitForSelector('[data-tw=erase-word]');
    const er = await p.evaluate(() => ({ warn: document.querySelector('[data-tw=erase-warn]').textContent, color: getComputedStyle(document.querySelector('[data-tw=erase-warn] b')).color, dis: document.querySelector('[data-tw=erase-go]').disabled, focus: document.activeElement.getAttribute('data-tw') }));
    ok('erase: red warning about lost funds, button off, field focused', /funds on this wallet are lost forever/.test(er.warn) && er.color === 'rgb(255, 138, 128)' && er.dis && er.focus === 'erase-word', er);
    await p.fill('[data-tw=erase-word]', 'erase'); ok('erase: lowercase does not unlock the button', await p.isDisabled('[data-tw=erase-go]'));
    await p.keyboard.press('Escape'); await p.waitForSelector('text=Welcome back'); ok('erase: Esc goes back to unlock', true);
    await openForgot(); await p.click('[data-tw=forgot-erase]'); await p.waitForSelector('[data-tw=erase-word]');
    await p.fill('[data-tw=erase-word]', 'ERASE'); ok('erase: ERASE turns the button on', !(await p.isDisabled('[data-tw=erase-go]')));
    await shot('05-erase-confirm');
    await p.click('[data-tw=erase-go]'); await p.waitForSelector('text=Create a new wallet', { timeout: 20000 }); await p.waitForTimeout(600);
    const st = { local: await local(), session: await sw.evaluate(() => chrome.storage.session.get(null)), regs: await regs(), badge: await sw.evaluate(() => chrome.action.getBadgeText({})), notes: await sw.evaluate(() => chrome.notifications.getAll()) };
    ok('erase: storage.local and session empty, content scripts removed, badge off, no notifications', Object.keys(st.local).length === 0 && Object.keys(st.session).length === 0 && st.regs.length === 0 && st.badge === '' && Object.keys(st.notes).length === 0, st);
    const t1 = await ag2.evaluate(() => window.tide.request({ method: 'tide_info' }).then(r => r, e => ({ code: 'THROWN' })));
    ok('erase: the old agent page gets no wallet any more', !t1 || t1.allowed === false || t1.code === 'SITE_NOT_ALLOWED' || t1.connected === false, t1);
    await shot('06-onboarding-after-erase');
    await p.click('text=Create a new wallet'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW); await p.click('button:text-is("Continue")');
    await p.waitForSelector('.tm-words', { timeout: 60000 });
    const nw = await p.$$eval('.tm-words b', b => b.map(x => x.textContent));
    ok('onboarding: a NEW wallet with a new 12-word phrase and the usual backup step', nw.length === 12 && nw.join(' ') !== PHRASE && nw.join(' ') !== OTHER);
    ok('logs: no phrase or password in the console', !logs.some(l => l.includes('test test') || l.includes('abandon') || l.includes(NEWPW) || l.includes(PW)));
  } catch (e) { ok('no crash', false, e.message); }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
