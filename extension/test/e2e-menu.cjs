// E2E: network picker above coins, network badges, menu (gear) in the built extension (dist/) in Chromium.
// Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-menu.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs');
const DIST = path.resolve(__dirname, '../dist');
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = [];
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    // wallet: import a known phrase (no network)
    await p.click('text=I have a recovery phrase');
    await p.fill('textarea', 'test test test test test test test test test test test junk');
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill('harbour light 42'); await pws.nth(1).fill('harbour light 42');
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    await p.waitForSelector('[data-tw=net-pick]');
    // ---------- network picker ----------
    ok('header: account, inbox, chat, menu; no network chip', await p.evaluate(() => !document.querySelector('.tw-top [aria-label^="Network"]') && !!document.querySelector('.tw-top [data-tw=open-menu]')));
    ok('network button above the coins: All networks by default', (await p.getAttribute('[data-tw=net-pick]', 'data-chain')) === 'all');
    await p.click('[role=switch]:has-text("Hide zero")'); await p.waitForSelector('[data-tw=token]', { timeout: 20000 });
    const all = await p.evaluate(() => { const r = [...document.querySelectorAll('[data-tw=token]')]; return { n: r.length, chains: [...new Set(r.map(x => x.dataset.chain))].sort(), badged: r.filter(x => x.querySelector('[data-tw=coin-net]')).length, imgs: r.filter(x => x.querySelector('[data-tw=coin-net] img')).length }; });
    ok('All networks (zero balances shown): live networks only (test, EVM mainnets, Bitcoin, Solana, Tron, Stellar; no «soon» Tempo), every coin badged', all.chains.includes('base-sepolia') && all.chains.includes('sepolia') && ['bitcoin', 'solana', 'tron', 'stellar'].every(c => all.chains.includes(c)) && !all.chains.includes('tempo') && all.badged === all.n && all.imgs === all.n && all.n >= 4, { n: all.n, chains: all.chains, badged: all.badged, imgs: all.imgs });
    await p.click('[data-tw=net-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
    ok('network sheet «Select network»: Bitcoin, Solana, Tron, Stellar selectable (live); EVM mainnets selectable; Additional with +; Test networks', (await p.locator('.tw-sheet [data-tw=opt-off]').count()) === 0 && (await p.locator('.tw-sheet [role=option][data-id=solana]:not(.is-off)').count()) === 1 && /Select network/.test(await p.textContent('.tw-sheet h3')) && (await p.locator('.tw-sheet [role=option][data-id=ethereum]:not(.is-off)').count()) === 1 && (await p.locator('[data-tw=net-add]').count()) === 5 && (await p.locator('[data-tw=net-showtest]').count()) === 1);
    await p.click('.tw-sheet [role=option][data-id=sepolia]'); await p.waitForTimeout(300);
    ok('pick Sepolia filters the coins', await p.evaluate(() => [...document.querySelectorAll('[data-tw=token]')].every(x => x.dataset.chain === 'sepolia')));
    await p.reload(); await p.waitForSelector('[data-tw=net-pick]', { timeout: 20000 });
    ok('choice survives a panel reload', (await p.getAttribute('[data-tw=net-pick]', 'data-chain')) === 'sepolia' && /Sepolia/.test(await p.textContent('[data-tw=net-pick]')));
    // ---------- menu ----------
    await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=menu]');
    const rows = await p.$$eval('.tw-mrow', r => r.map(x => x.dataset.tw));
    ok('menu (side panel): Open full screen and Switch to popup are offered', rows.join() === 'menu-notifications,menu-full,menu-popup,menu-contacts,menu-sites,menu-networks,menu-settings,menu-support,menu-about,menu-stop-all,lock', rows);
    ok('about row shows the manifest version', (await p.textContent('[data-tw=menu-about]')).includes('Version ' + require('../package.json').version));
    const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 10000 }), p.click('[data-tw=menu-full]')]);
    await tab.waitForLoadState(); ok('Open full screen: a tab with the wallet (mode=tab)', /sidepanel\.html\?mode=tab$/.test(tab.url()), tab.url());
    await tab.waitForSelector('.tw-acts', { timeout: 20000 }).catch(() => {});
    await tab.click('[aria-label=Settings]'); await tab.waitForSelector('[data-tw=menu]');
    ok('full-screen tab: no "Open full screen" row there', (await tab.locator('[data-tw=menu-full]').count()) === 0 && await tab.evaluate(() => document.documentElement.classList.contains('is-tab')));
    await tab.close();
    const ps = await ctx.newPage(); await ps.goto('chrome-extension://' + id + '/sidepanel.html'); await ps.waitForSelector('.tw-acts', { timeout: 20000 });
    await ps.click('[aria-label=Settings]'); await ps.click('[data-tw=menu-popup]');
    const closed = await ps.waitForEvent('close', { timeout: 3000 }).then(() => true, () => false);
    const said = closed ? '' : await ps.textContent('.tw-toast');
    ok('Switch to popup: panel opens the popup and closes, or tells where to click', closed || /Click the Tide Wallet icon/.test(said), { closed, said });
    if (!ps.isClosed()) await ps.close();
    const pop = await sw.evaluate(async () => ({ popup: await chrome.action.getPopup({}), beh: (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick, mode: (await chrome.storage.local.get('tm.uiMode'))['tm.uiMode'] }));
    ok('Switch to popup: toolbar icon now opens the popup', /sidepanel\.html\?mode=popup$/.test(pop.popup) && pop.beh === false && pop.mode === 'popup', pop);
    const pp = await ctx.newPage(); await pp.setViewportSize({ width: 380, height: 600 });
    await pp.goto('chrome-extension://' + id + '/sidepanel.html?mode=popup'); await pp.waitForSelector('.tw-acts', { timeout: 20000 });
    await pp.click('[aria-label=Settings]'); await pp.waitForSelector('[data-tw=menu]');
    ok('popup menu offers Switch to side panel', (await pp.locator('[data-tw=menu-panel]').count()) === 1 && (await pp.locator('[data-tw=menu-popup]').count()) === 0);
    ok('popup: no horizontal scroll at 380 px', await pp.evaluate(() => document.documentElement.scrollWidth <= 380));
    await pp.click('[data-tw=menu-panel]'); await pp.waitForEvent('close', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(300);
    const back = await sw.evaluate(async () => ({ popup: await chrome.action.getPopup({}), beh: (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick, mode: (await chrome.storage.local.get('tm.uiMode'))['tm.uiMode'] }));
    ok('Switch to side panel: icon opens the side panel again', !/mode=popup/.test(back.popup) && back.beh === true && back.mode === 'panel', back);
    if (!pp.isClosed()) await pp.close();
    // contacts: chrome.storage.local
    await p.click('[data-tw=menu-contacts]'); await p.waitForSelector('[data-tw=contacts]');
    await p.click('[data-tw=ct-add]'); await p.fill('[data-tw=ct-name]', 'Pier'); await p.fill('[data-tw=ct-addr]', '0x' + '12'.repeat(20)); await p.click('[data-tw=ct-save]');
    await p.waitForSelector('[data-tw=contact]', { timeout: 5000 }).catch(() => {});
    const st = await sw.evaluate(async () => (await chrome.storage.local.get('tm.contacts'))['tm.contacts'] || []);
    ok('Contacts: added and stored in chrome.storage.local (checksummed)', st.length === 1 && st[0].name === 'Pier' && st[0].chain === 'sepolia' && st[0].address === '0x1212121212121212121212121212121212121212', st);
    await p.click('[data-tw=ct-add]'); await p.fill('[data-tw=ct-name]', 'Twin'); await p.fill('[data-tw=ct-addr]', '0x' + '12'.repeat(20)); await p.click('[data-tw=ct-save]');
    await p.waitForSelector('[data-tw=ct-hint].is-bad', { timeout: 5000 }).catch(() => {});
    ok('Contacts: the same address on the same network is refused', /already saved as Pier/.test(await p.textContent('[data-tw=ct-hint]')));
    await p.keyboard.press('Escape');
    // deletion goes through a confirmation dialog: Esc cancels, Enter confirms
    await p.click('[data-tw=ct-del]'); await p.waitForSelector('[data-tw=ct-del-sheet]');
    ok('Contacts: delete asks first (dialog names the contact)', /Delete this contact\?/.test(await p.textContent('[data-tw=ct-del-sheet]')) && /Pier/.test(await p.textContent('[data-tw=ct-del-sheet]')));
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=ct-del-sheet]', { state: 'detached' });
    ok('Contacts: Esc cancels, nothing deleted', (await p.locator('[data-tw=contact]').count()) === 1);
    await p.click('[data-tw=ct-del]'); await p.waitForSelector('[data-tw=ct-del-sheet]'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    ok('Contacts: Enter confirms; delete clears storage', ((await sw.evaluate(async () => (await chrome.storage.local.get('tm.contacts'))['tm.contacts'])) || []).length === 0 && (await p.locator('[data-tw=contact]').count()) === 0);
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
    await p.click('[data-tw=menu-networks]'); await p.waitForSelector('[data-tw=net-rpcs]');
    const rpcs = await p.$$eval('[data-tw=net-rpcs]', b => b.map(x => ({ chain: x.dataset.chain, urls: [...x.querySelectorAll('[data-tw=net-rpc] code')].map(c => c.textContent), act: [...x.querySelectorAll('[data-tw=net-rpc]')].map(r => r.dataset.active) })));
    ok('Networks: each live network (21: 17 EVM + Bitcoin, Solana, Tron, Stellar) shows the main and the backup node, one marked active', rpcs.length === 21 && rpcs.some(r => r.urls.includes('https://blockstream.info/api')) && rpcs.every(r => r.urls.length === 2 && r.act.filter(a => a === 'true').length === 1) && rpcs.some(r => r.urls.includes('https://base-sepolia-rpc.publicnode.com')) && rpcs.some(r => r.urls.includes('https://sepolia.gateway.tenderly.co')), rpcs);
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
    await p.click('[data-tw=menu-support]');
    ok('Support: email, X and Telegram links', (await p.$$eval('a.tw-mrow', a => a.map(x => x.href + ' ' + x.target))).join() === 'mailto:support@tidewallet.cc _blank,https://x.com/tidewalletcc _blank,https://t.me/tidewalletcc _blank');
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
    await p.click('[data-tw=menu-settings]'); await p.waitForSelector('[data-tw=autolock-15]');
    ok('Settings kept: auto-lock, recovery phrase, remove wallet', (await p.locator('text=Show recovery phrase').count()) === 1 && (await p.locator('text=Remove wallet from this browser').count()) === 1);
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    ok('keyboard: Tab moves through menu rows', await p.evaluate(() => !!document.activeElement.closest('.tw-mrow, .tw-mhead')));
    await p.click('[data-tw=lock]'); await p.waitForSelector('text=Welcome back', { timeout: 10000 });
    ok('Lock row locks the wallet (session wiped)', await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).length === 0));
  } catch (e) { ok('no crash', false, e.message); }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
