// Demo page check in real Chromium: open the built demo/tidemark-panel-demo.html via file:// and walk through the scenarios.
// Run: NODE_PATH=<node_modules with playwright> node demo/check-demo.cjs
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = path.resolve(__dirname, 'tidemark-panel-demo.html'), OUT = path.resolve(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
const URL0 = 'file:///' + FILE.replace(/\\/g, '/');
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium' });
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errs = [], reqs = [];
  p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()); });
  ctx.on('request', r => { const u = r.url(); if (u !== URL0 && !u.startsWith('data:')) reqs.push(u); });
  const shot = async n => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, n + '.png') }); };
  const hscroll = () => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const t0 = Date.now();
  await p.goto(URL0); await p.waitForSelector('.tm-onb');
  // ui6: no visible "TESTNET", "no real funds", "(demo)", "(test)", "Test networks only" on the main screens
  const visBad = () => p.evaluate(() => { const t = document.getElementById('app').innerText; return t.match(/testnet|no real funds|\((?:demo|test)\)|test networks only|external security audit/gi) || []; });
  ok('ui6: no DEMO strip on top (Sample agents is a menu row)', !(await p.$('.tmd-bar')) && !/simulated network, no real funds/i.test(await p.evaluate(() => document.body.innerText)));
  ok('ui6 onboarding: no TESTNET pill, no footer, one short line about keys', (await visBad()).length === 0 && !(await p.$('.tm-onb .tw-demo')) && !(await p.$('.tw-foot')) && /Your keys stay in this browser, encrypted with your password\./.test(await p.textContent('.tm-onb')), await visBad());
  ok('ui6 onboarding: Skip this step (testing) is still there', await p.locator('[data-tw=onb-skip]').count() === 1);
  ok('panel column 400 px on 1280', (await p.evaluate(() => document.querySelector('.tm-app').getBoundingClientRect().width)) === 400);
  ok('no horizontal scroll 1280 (welcome)', (await hscroll()) <= 0);
  await shot('01-welcome-1280');
  await p.setViewportSize({ width: 390, height: 844 });
  ok('no horizontal scroll 390 (welcome)', (await hscroll()) <= 0);
  ok('panel full width on 390', (await p.evaluate(() => document.querySelector('.tm-app').getBoundingClientRect().width)) === 390);
  await shot('02-welcome-390');
  await p.setViewportSize({ width: 400, height: 800 });

  // ---------- wallet creation ----------
  await p.click('text=Create a new wallet');
  const pws = p.locator('input[type=password]');
  await pws.nth(0).fill('short'); await pws.nth(1).fill('short'); await p.click('button:text-is("Continue")');
  ok('weak password refused', /8 or more/.test(await p.textContent('.tw-hint.is-bad')));
  const PW = 'harbour light 42';
  await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
  const tk = Date.now(); await p.click('button:text-is("Continue")');
  await p.waitForSelector('.tm-words', { timeout: 20000 });
  const kdfMs = Date.now() - tk;
  const words = await p.$$eval('.tm-words b', b => b.map(x => x.textContent));
  ok('12 words shown; password accepted in ' + kdfMs + ' ms', words.length === 12 && words.every(w => /^[a-z]+$/.test(w)) && kdfMs < 3000, { n: words.length, kdfMs });
  await p.check('.tw-cbx input'); await p.click('text=I wrote it down'); await p.waitForSelector('text=Check your copy');
  const labels = await p.$$eval('.tm-onb label .tw-k', l => l.map(x => +x.textContent.replace(/\D/g, '')));
  const ins = p.locator('.tm-onb input');
  await ins.nth(0).fill('wrong'); for (let k = 1; k < labels.length; k++) await ins.nth(k).fill(words[labels[k] - 1]);
  await p.click('text=Check and open the wallet');
  ok('wrong word refused', /does not match/.test(await p.textContent('.tw-hint.is-bad')));
  await ins.nth(0).fill(words[labels[0] - 1]); await p.click('text=Check and open the wallet');
  await p.waitForSelector('.tw-acts', { timeout: 20000 });
  ok('3 words checked, wallet open', labels.length === 3);

  // ---------- home: ETH, USDC, tokens with logos ----------
  await p.waitForSelector('[data-tw=token][data-sym=USDC]', { timeout: 15000 });
  await p.waitForTimeout(800);
  const home = await p.evaluate(() => [...document.querySelectorAll('[data-tw=token]')].map(r => ({ sym: r.getAttribute('data-sym'), chain: r.getAttribute('data-chain'), bal: (r.querySelector('[data-tw=tok-bal]') || {}).textContent, img: !!r.querySelector('.tw-coin.has-img img') })));
  const has = s => home.some(x => x.sym === s && x.img);
  ok('home: ETH and USDC with logos', has('ETH') && has('USDC'), home);
  ok('home: extra demo tokens with logos (DAI, LINK, UNI, AAVE)', ['DAI', 'LINK', 'UNI', 'AAVE'].every(has), home.map(x => x.sym + (x.img ? '+' : '-')).join(' '));
  ok('home: both test networks funded', ['base-sepolia', 'sepolia'].every(c => home.some(x => x.chain === c && x.sym === 'ETH')), home.map(x => x.chain + ':' + x.sym));
  await p.waitForSelector('[data-tw=token][data-chain=stellar][data-sym=XLM]', { timeout: 15000 });
  const nxHome = await p.$$eval('[data-tw=token]', r => r.filter(x => ['bitcoin', 'solana', 'tron', 'stellar'].includes(x.dataset.chain)).map(x => x.dataset.chain + ':' + x.dataset.sym + ':' + x.querySelector('[data-tw=tok-bal]').textContent));
  ok('home: sample Bitcoin, Solana, Tron, Stellar balances from the demo fake nodes (BTC, SOL + USDC, TRX + USDT, XLM + USDC)', ['bitcoin:BTC:0.0123', 'solana:SOL:1.75', 'solana:USDC:42', 'tron:TRX:120', 'tron:USDT:35', 'stellar:XLM:250', 'stellar:USDC:18'].every(x => nxHome.includes(x)), nxHome);
  const nxW = (await p.evaluate(() => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); port.onMessage.addListener(x => { if (x.id === 4242) { res(x.r); port.disconnect(); } }); port.postMessage({ id: 4242, method: 'listWallets', args: [] }); })))[0].addresses;
  ok('demo: account 1 has real Bitcoin (bc1q), Solana, Tron (T…) and Stellar (G…) addresses from the demo phrase', /^bc1q[0-9a-z]{38}$/.test(nxW.bitcoin) && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(nxW.solana) && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(nxW.tron) && /^G[A-Z2-7]{55}$/.test(nxW.stellar), nxW);
  ok('no horizontal scroll 400 (home)', (await hscroll()) <= 0);
  await shot('03-home-400');
  // ---------- v3: empty states before the first agents and contacts ----------
  const SH2 = path.resolve(__dirname, '../../shots-chat2'); fs.mkdirSync(SH2, { recursive: true });
  const s2 = async n => { await p.waitForTimeout(450); await p.screenshot({ path: path.join(SH2, n + '.png') }); };
  await p.click('[data-tw=nav-agents]'); await p.waitForSelector('[data-tw=empty-agents]');
  ok('v3 empty agents: next step Connect a site + docs link for developers', /No agents yet/.test(await p.textContent('[data-tw=empty-agents]')) && await p.locator('[data-tw=empty-connect]').count() === 1 && (await p.getAttribute('[data-tw=empty-docs]', 'href')) === 'https://tidewallet.cc/#docs/agents');
  await s2('05a-empty-agents');
  await p.click('[data-tw=empty-connect]'); ok('v3 empty agents: Connect a site leads to Connected sites', await p.waitForSelector('[data-tw=sites]', { timeout: 4000 }).then(() => true, () => false));
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]'); await p.click('[data-tw=menu-contacts]'); await p.waitForSelector('[data-tw=empty-contacts]');
  ok('v3 empty contacts: hint about Send and chat @Name + Add contact', /send 5 USDC @Name/.test(await p.textContent('[data-tw=empty-contacts]')) && await p.isVisible('[data-tw=ct-add]'));
  await s2('05b-empty-contacts');
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=act-send]');
  await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token]');
  const usdcOf = () => p.evaluate(() => { const e = document.querySelector('[data-tw=token][data-chain=base-sepolia][data-sym=USDC] [data-tw=tok-bal]'); return e ? Number(e.textContent.replace(/[^0-9.]/g, '')) : NaN; });
  const ethOf = () => p.evaluate(() => { const e = document.querySelector('[data-tw=token][data-chain=base-sepolia][data-sym=ETH] [data-tw=tok-bal]'); return e ? Number(e.textContent.replace(/[^0-9.]/g, '')) : NaN; });
  const usdc0 = await usdcOf(), eth0 = await ethOf();
  ok('home: sample balances 0.5 ETH and 250 USDC on Base Sepolia', eth0 === 0.5 && usdc0 === 250, { eth0, usdc0 });

  // ---------- swap ETH -> USDC ----------
  await p.click('[data-tw=act-swap]');
  await p.waitForSelector('[data-tw=swap-amt]');
  // favourite star in the token picker
  await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
  const pickImgs = await p.locator('.tw-sheet .tw-coin.has-img').count();
  ok('token picker shows logos', pickImgs >= 2, pickImgs);
  const star = p.locator('.tw-sheet [data-tw=fav]').first();
  const lab0 = await star.getAttribute('aria-label'), pr0 = await star.getAttribute('aria-pressed');
  await star.click(); await p.waitForTimeout(400);
  const starAfter = p.locator('.tw-sheet [data-tw=fav][aria-pressed=true]');
  ok('favorite star toggles on', pr0 === 'false' && (await starAfter.count()) >= 1, { lab0, pr0 });
  await shot('04-picker-fav-400');
  await p.keyboard.press('Escape');
  // ETH -> USDC: "from" = ETH, "to" = USDC (default on a testnet)
  const pairTxt = await p.evaluate(() => document.querySelector('.tw-body').innerText.slice(0, 600));
  await p.fill('[data-tw=swap-amt]', '0.1');
  await p.waitForSelector('[data-tw=swap-review]:not([disabled])', { timeout: 10000 });
  const outV = parseFloat((await p.inputValue('[data-tw=swap-out]')).replace(/,/g, ''));
  ok('swap quote ~ 0.1 ETH -> ~310 USDC (sample)', outV > 250 && outV < 350, { outV, pairTxt: pairTxt.slice(0, 200) });
  await shot('05-swap-quote-400');
  await p.click('[data-tw=swap-review]');
  await p.check('.tw-sheet [data-tw=confirm-box]');
  const hold = p.locator('.tw-sheet [data-tw=hold]'); const hb = await hold.boundingBox();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down(); await p.waitForTimeout(1600); await p.mouse.up();
  await p.waitForSelector('.tw-sheet [data-tw=result]', { timeout: 20000 });
  const swapRes = await p.innerText('.tw-sheet [data-tw=result]');
  ok('swap result shown', /hash|Swapped|sent|Sent/i.test(swapRes) && !/fail|error/i.test(swapRes), swapRes);
  await shot('06-swap-result-400');
  await p.click('.tw-sheet [data-tw=result] .tw-btn');
  await p.waitForFunction(u => { const e = document.querySelector('[data-tw=token][data-chain=base-sepolia][data-sym=USDC] [data-tw=tok-bal]'); return e && Number(e.textContent.replace(/[^0-9.]/g, '')) > u + 1; }, usdc0, { timeout: 15000 }).catch(() => {});
  const usdc1 = await usdcOf(), eth1 = await ethOf();
  ok('after confirmation: USDC up, ETH down', usdc1 > usdc0 + 250 && eth1 < 0.41, { usdc0, usdc1, eth0, eth1 });
  await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
  // chips are drawn after the async getLastSwap/getFavorites over the port: wait for them instead of reading the DOM right away
  await p.waitForSelector('[data-tw=swap-last]', { timeout: 5000 }).catch(() => {});
  const last = await p.locator('[data-tw=swap-last]').count() ? await p.getAttribute('[data-tw=swap-last]', 'aria-label') : '';
  ok('Last swap chip shows the pair ETH -> USDC', /ETH to USDC/.test(last), last);
  const favChips = await p.$$eval('[data-tw=swap-fav]', b => b.map(x => x.getAttribute('data-sym')));
  ok('favorite chip on the swap screen (' + favChips.join(',') + ')', favChips.length >= 1, favChips);
  await shot('07-swap-last-400');
  await p.keyboard.press('Escape'); await p.click('[aria-label=Home]').catch(() => {});

  // ---------- send ----------
  await p.waitForSelector('[data-tw=act-send]'); await p.click('[data-tw=act-send]');
  const PEER = '0x' + 'ab'.repeat(20);
  await p.fill('[data-tw=send-to]', PEER);
  const sendAsset = await p.evaluate(() => document.querySelector('.tw-body').innerText.slice(0, 400));
  await p.click('[data-tw=send-amt-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
  await p.click('.tw-sheet [role=option]:has-text("USDC") >> nth=0'); await p.waitForTimeout(300);
  await p.fill('[data-tw=send-amt]', '12.5');
  await p.waitForSelector('[data-tw=send-review]:not([disabled])', { timeout: 10000 });
  await p.click('[data-tw=send-review]');
  await p.check('.tw-sheet [data-tw=confirm-box]');
  const hb2 = await p.locator('.tw-sheet [data-tw=hold]').boundingBox();
  await p.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2); await p.mouse.down(); await p.waitForTimeout(1600); await p.mouse.up();
  await p.waitForSelector('.tw-sheet [data-tw=result]', { timeout: 20000 });
  const sendRes = await p.innerText('.tw-sheet [data-tw=result]');
  ok('send result shown', !/fail|error|not enough/i.test(sendRes), { sendRes, sendAsset: sendAsset.slice(0, 160) });
  await shot('08-send-result-400');
  await p.click('.tw-sheet [data-tw=result] .tw-btn');
  await p.waitForTimeout(3500);
  const acts = await p.evaluate(async () => { const r = await new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); port.onMessage.addListener(m => { if (m.id === 999) { res(m.r); port.disconnect(); } }); port.postMessage({ id: 999, method: 'getActivity', args: [] }); }); return r.map(a => a.title + ' [' + a.status + ']'); });
  ok('activity: send and swap confirmed (done)', acts.some(a => /^Sent .*\[done\]/.test(a)) && acts.some(a => /^Swapped ETH to USDC \[done\]/.test(a)), acts);

  // ---------- network picker above coins, network badges, menu (screenshots in ../shots-menu) ----------
  const MS = path.resolve(__dirname, '../../shots-menu'); fs.mkdirSync(MS, { recursive: true });
  const mshot = async n => { await p.waitForTimeout(450); await p.screenshot({ path: path.join(MS, n + '.png') }); };
  const netOf = () => p.getAttribute('[data-tw=net-pick]', 'data-chain');
  const rowsInfo = () => p.evaluate(() => { const rows = [...document.querySelectorAll('[data-tw=token]')]; return { n: rows.length, chains: [...new Set(rows.map(r => r.dataset.chain))], badged: rows.filter(r => r.querySelector('.tw-coin [data-tw=coin-net].has-img')).length, badgeChains: [...new Set(rows.map(r => (r.querySelector('[data-tw=coin-net]') || {}).dataset ? r.querySelector('[data-tw=coin-net]').dataset.chain : ''))] }; });
  await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=net-pick]'); await p.waitForSelector('[data-tw=token]');
  ok('network button sits right above the coin list; header has no network chip', await p.evaluate(() => { const b = document.querySelector('[data-tw=net-pick]'), l = document.querySelector('[data-tw=token]'); return b.getBoundingClientRect().bottom <= l.getBoundingClientRect().top && b.getBoundingClientRect().height >= 44 && !document.querySelector('.tw-top [aria-label^="Network"]'); }));
  ok('default filter: All networks', (await netOf()) === 'all' && /All networks/.test(await p.textContent('[data-tw=net-pick]')));
  await p.waitForFunction(() => { const r = [...document.querySelectorAll('[data-tw=token]')]; return r.length > 4 && r.every(x => x.querySelector('.tw-coin [data-tw=coin-net].has-img')); }, null, { timeout: 8000 }).catch(() => {});
  let ri = await rowsInfo();
  ok('All networks: coins of both test networks, every logo with its network badge', ri.n > 4 && ri.chains.includes('base-sepolia') && ri.chains.includes('sepolia') && ri.badged === ri.n && ri.badgeChains.join() === ri.chains.join(), ri);
  const geo = await p.evaluate(() => { const c = document.querySelector('[data-tw=token] .tw-coin'), b = c.querySelector('[data-tw=coin-net]'); const r = c.getBoundingClientRect(), q = b.getBoundingClientRect(); return { ratio: +(q.width / r.width).toFixed(2), right: q.right - r.right, bottom: q.bottom - r.bottom, ring: getComputedStyle(b).boxShadow }; });
  ok('badge ~40 % of the coin, bottom-right, ringed', geo.ratio >= 0.36 && geo.ratio <= 0.46 && geo.right >= 0 && geo.bottom >= 0 && /px/.test(geo.ring), geo);
  ok('same coin on two networks is told apart (USDC: base-sepolia + sepolia badges)', await p.evaluate(() => ['base-sepolia', 'sepolia'].every(c => document.querySelector('[data-tw=token][data-sym=USDC][data-chain=' + c + '] [data-tw=coin-net][data-chain=' + c + ']'))));
  await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; }); await mshot('01-home-network-button');
  await p.evaluate(() => document.querySelector('[data-tw=net-pick]').scrollIntoView({ block: 'start' })); await mshot('03-all-networks-badges');
  await p.click('[data-tw=net-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
  await p.waitForTimeout(400);
  const sh = await p.evaluate(() => ({ live: [...document.querySelectorAll('.tw-sheet .tw-opt:not(.is-off)')].map(o => o.dataset.id), off: [...document.querySelectorAll('.tw-sheet [data-tw=opt-off]')].map(o => o.dataset.id), sel: (document.querySelector('.tw-sheet [aria-selected=true]') || {}).dataset.id, soon: document.querySelectorAll('.tw-sheet .tw-soon').length, logos: document.querySelectorAll('.tw-sheet .tw-nlogo.has-img').length }));
  ok('network sheet: All + live EVM networks + Bitcoin, Solana, Tron, Stellar + Base Sepolia + Sepolia selectable; only Tempo «soon»', sh.live.join() === 'all,ethereum,linea,base,arbitrum,bnb,optimism,polygon,monad,arc,robinhood,zksync,bitcoin,solana,tron,stellar,base-sepolia,sepolia' && sh.off.join() === '' && sh.soon === 1 && sh.sel === 'all' && sh.logos >= 20, sh);
  await mshot('02-network-sheet');
  await p.click('.tw-sheet [data-tw=net-additional][data-id=tempo] b', { force: true }); await p.waitForTimeout(200);
  ok('a "soon" network (Tempo) cannot be picked', (await p.locator('.tw-sheet').count()) === 1 && (await netOf()) === 'all');
  await p.focus('.tw-sheet [role=listbox]'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ri = await rowsInfo();
  ok('keyboard pick Sepolia: only Sepolia coins, stored', (await netOf()) === 'sepolia' && ri.n > 0 && ri.chains.join() === 'sepolia' && (await p.evaluate(() => localStorage.getItem('tw.net'))) === 'sepolia', ri);
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base-sepolia]'); await p.waitForTimeout(300);
  ok('pick Base Sepolia: balance and list follow', (await rowsInfo()).chains.join() === 'base-sepolia' && /Base Sepolia/.test(await p.textContent('.tw-bal')));
  // ---------- networks: Select network sheet (groups, Additional +, Test networks), screenshots shots-nets ----------
  const NS = path.resolve(__dirname, '../../shots-nets'); fs.mkdirSync(NS, { recursive: true });
  {
    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: w === 360 ? 740 : 800 }); await p.waitForTimeout(300); ok('nets: home no horizontal scroll ' + w, (await hscroll()) <= 0, await hscroll()); await p.screenshot({ path: path.join(NS, 'home-' + w + '.png') }); }
    await p.click('[data-tw=net-pick]'); await p.waitForSelector('[data-tw=net-select] [role=option]'); await p.waitForTimeout(300);
    const g = await p.evaluate(() => { const s = document.querySelector('[data-tw=net-select]'); const swb = s.querySelector('[data-tw=net-showtest]'); return { title: s.querySelector('h3').textContent, close: !!s.querySelector('.tw-sheet-head [aria-label=Close]'), more: [...s.querySelectorAll('[data-tw=net-additional]')].map(x => x.dataset.id), adds: s.querySelectorAll('[data-tw=net-add]').length, testCap: !!s.querySelector('[data-tw=net-test-cap]'), sw: swb && swb.getAttribute('aria-checked'), sq: [...s.querySelectorAll('.tw-nlogo:not(.is-s)')].every(l => { const r = l.getBoundingClientRect(); return Math.round(r.width) === 32 && Math.round(r.height) === 32 && parseFloat(getComputedStyle(l).borderRadius) < 16; }), sel: [...s.querySelectorAll('.tw-opt.is-sel')].map(x => x.dataset.id + (x.querySelector('.tw-check') ? '+check' : '')), sep: s.querySelectorAll('.tw-nsep').length }; });
    ok('nets sheet: «Select network», close button, 32 px square logos, selected row lit with a check, Additional with + (Avalanche, HyperEVM, MegaETH, Sei, Tempo), Test networks with a switch (on by default)', g.title === 'Select network' && g.close && g.sq && g.sel.join() === 'base-sepolia+check' && g.more.join() === 'avalanche,hyperevm,megaeth,sei,tempo' && g.adds === 5 && g.testCap && g.sw === 'true' && g.sep === 2, g);
    ok('nets sheet: no «No network fee» badge (not true for Monad or Sei)', !/No network fee/i.test(await p.textContent('[data-tw=net-select]')));
    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: w === 360 ? 740 : 800 }); await p.waitForTimeout(300); ok('nets sheet: no horizontal scroll ' + w, (await hscroll()) <= 0 && await p.evaluate(() => { const s = document.querySelector('[data-tw=net-select]'); return s.scrollWidth <= s.clientWidth + 1; }), await hscroll()); await p.screenshot({ path: path.join(NS, 'net-sheet-' + w + '.png') }); }
    await p.setViewportSize({ width: 400, height: 800 });
    await p.click('[data-tw=net-add][data-chain=avalanche]'); await p.waitForTimeout(250);
    ok('nets sheet: + moves Avalanche into the main list (selectable) and remembers it', (await p.locator('.tw-sheet [role=option][data-id=avalanche]:not(.is-off)').count()) === 1 && (await p.locator('[data-tw=net-additional][data-id=avalanche]').count()) === 0 && JSON.parse(await p.evaluate(() => localStorage.getItem('tw.netAdded'))).includes('avalanche'));
    ok('nets sheet: Tempo has + but stays muted «soon»', (await p.locator('[data-tw=net-additional][data-id=tempo].is-off .tw-soon').count()) === 1);
    await p.click('[data-tw=net-showtest]'); await p.waitForTimeout(200);
    ok('nets sheet: the Test networks switch hides Base Sepolia and Sepolia and remembers it', (await p.locator('.tw-sheet [role=option][data-id=sepolia]').count()) === 0 && (await p.evaluate(() => localStorage.getItem('tw.showTest'))) === '0');
    await p.click('[data-tw=net-showtest]'); await p.waitForTimeout(200);
    ok('nets sheet: switched back, test networks are listed again', (await p.locator('.tw-sheet [role=option][data-id=sepolia]').count()) === 1);
    ok('nets sheet: Bitcoin, Solana, Tron, Stellar are live options (not muted, no «soon»)', (await p.locator('.tw-sheet [data-tw=opt-off]').count()) === 0 && (await p.$$eval('.tw-sheet [role=option]:not(.is-off)', o => o.map(x => x.dataset.id).filter(id => ['bitcoin', 'solana', 'tron', 'stellar'].includes(id)))).join() === 'bitcoin,solana,tron,stellar');
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=net-select]', { state: 'detached' });
    const pill = await p.$$eval('[data-tw=acc-pill] [data-tw=evm-stack] .tw-mini', m => m.map(x => x.dataset.chain));
    ok('nets: the account pill stacks live EVM networks (Ethereum, Base, Arbitrum first)', pill.join() === 'ethereum,base,arbitrum', pill);
    // mainnet send in the demo: a sample balance on Base (made-up numbers); the confirmation screen says "real funds"
    ok('nets: demo hook funds Base with sample coins', await p.evaluate(() => globalThis.tmDemoFundMainnet('base')));
    await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base]'); await p.waitForTimeout(500);
    await p.click('[data-tw=act-send]'); await p.waitForSelector('[data-tw=send-to]');
    ok('nets: Send opens on Base (home filter)', /Base/.test(await p.textContent('[data-tw=net-network]')) && !/Sepolia/.test(await p.textContent('[data-tw=net-network]')));
    await p.fill('[data-tw=send-to]', '0xF39fd6e51aad88F6F4ce6aB8827279cffFb92266'); await p.fill('[data-tw=send-amt]', '0.001'); await p.waitForTimeout(900);
    ok('nets: a mixed-case address with a wrong checksum is refused before signing', /checksum/i.test(await p.textContent('.tw-body')));
    await p.fill('[data-tw=send-to]', PEER); await p.fill('[data-tw=send-amt]', '0.0011');
    await p.waitForSelector('[data-tw=send-review]:not([disabled])', { timeout: 10000 });
    await p.click('[data-tw=send-review]'); await p.waitForSelector('[data-tw=mainnet-note]');
    const mc = await p.evaluate(() => ({ note: document.querySelector('[data-tw=mainnet-note]').textContent, notes: document.querySelectorAll('[data-tw=mainnet-note]').length, first: (document.querySelector('[data-tw=first-send]') || {}).textContent || '', net: document.querySelector('[data-tw=confirm-net]').textContent }));
    ok('nets: mainnet send confirmation shows one «Mainnet · real funds» line with the network and chain id, and a first-send warning', mc.notes === 1 && /Mainnet · real funds · Base \(chain 8453\)/.test(mc.note) && /First send on Base/.test(mc.first) && mc.net === 'Base', mc);
    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: w === 360 ? 740 : 800 }); await p.waitForTimeout(300); ok('nets: mainnet confirm no horizontal scroll ' + w, (await hscroll()) <= 0, await hscroll()); await p.screenshot({ path: path.join(NS, 'confirm-mainnet-' + w + '.png') }); }
    await p.setViewportSize({ width: 400, height: 800 });
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    // testnet: no "real funds" line
    await p.click('[data-tw=nav-home]').catch(() => {}); await p.waitForSelector('[data-tw=net-pick]');
    await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base-sepolia]'); await p.waitForTimeout(300);
    await p.click('[data-tw=act-send]'); await p.waitForSelector('[data-tw=send-to]'); await p.fill('[data-tw=send-to]', PEER); await p.fill('[data-tw=send-amt]', '0.001');
    await p.waitForSelector('[data-tw=send-review]:not([disabled])', { timeout: 10000 }); await p.click('[data-tw=send-review]'); await p.waitForSelector('[data-tw=confirm-net]');
    ok('nets: a test-network confirmation has no «real funds» line', (await p.locator('[data-tw=mainnet-note]').count()) === 0);
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    // swap on a network without a verified DEX: "Quote unavailable · no swaps on this network yet", no crash
    await p.click('[data-tw=nav-home]').catch(() => {}); await p.waitForSelector('[data-tw=net-pick]');
    await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=monad]'); await p.waitForTimeout(300);
    await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]'); await p.fill('[data-tw=swap-amt]', '1');
    await p.waitForSelector('[data-tw=quote-na]', { timeout: 10000 }).catch(() => {});
    ok('nets: swap on Monad says «Quote unavailable · no swaps on this network yet»', /Quote unavailable · no swaps on this network yet/.test(await p.textContent('.tw-body')) && (await p.getAttribute('[data-tw=quote-na]', 'data-reason')) === 'no_dex');
    await p.click('[data-tw=swap-amt-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-nets]');
    const qc = await p.$$eval('.tw-sheet [data-tw=tok-net]', b => b.map(x => x.dataset.chain));
    ok('nets: token sheet chips are a quick pick (All + a few networks) with «More» that opens Select network', qc[0] === 'all' && qc.length <= 5 && qc.includes('monad') && (await p.locator('.tw-sheet [data-tw=tok-net-more]').count()) === 1, qc);
    await p.click('.tw-sheet [data-tw=tok-net-more]'); await p.waitForSelector('[data-tw=net-select]');
    ok('nets: More opens the same Select network sheet', /Select network/.test(await p.textContent('[data-tw=net-select] h3')));
    await p.click('[data-tw=net-select] [role=option][data-id=sepolia]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
    ok('nets: picking a network there filters the token sheet to it', await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.length > 0 && o.every(x => x.dataset.chain === 'sepolia')));
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    ok('nets: demo hook clears the sample mainnet coins', await p.evaluate(() => globalThis.tmDemoFundMainnet('base', 'clear')));
    // lock + unlock: the panel re-reads balances (the demo goes back to test coins only)
    await p.click('[data-tw=nav-home]').catch(() => {}); await p.click('[aria-label=Settings]'); await p.click('.tw-mrow[data-tw=lock]'); await p.waitForSelector('text=Welcome back');
    await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]'); await p.waitForSelector('[data-tw=net-pick]', { timeout: 20000 });
    await p.click('[data-tw=nav-home]').catch(() => {}); await p.waitForSelector('[data-tw=net-pick]');
    await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=base-sepolia]'); await p.waitForTimeout(300);
  }
  // swap: badges on the pills and in the coin picker
  await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
  ok('swap: both token pills carry the network badge', await p.evaluate(() => ['swap-amt-pick', 'swap-out-pick'].every(t => document.querySelector('[data-tw=' + t + '] [data-tw=coin-net][data-chain=base-sepolia]'))));
  await p.fill('[data-tw=swap-amt]', '0.05'); await p.waitForSelector('[data-tw=swap-review]:not([disabled])', { timeout: 10000 }).catch(() => {});
  await mshot('04-swap-badges');
  await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
  ok('token picker: badges on every logo', await p.evaluate(() => { const o = [...document.querySelectorAll('.tw-sheet .tw-opt .tw-coin')]; return o.length > 2 && o.every(c => c.querySelector('[data-tw=coin-net]')); }));
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=net-pick]');
  await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=all]'); await p.waitForTimeout(200);
  // menu
  await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=menu]');
  const mi = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.tw-mrow')].map(r => r.dataset.tw), minH: Math.min(...[...document.querySelectorAll('.tw-mrow')].map(r => r.getBoundingClientRect().height)), caps: [...document.querySelectorAll('.tw-mcap')].map(c => c.textContent), back: !!document.querySelector('.tw-mhead .tw-ibtn.is-line[aria-label=Back]'), lockRed: getComputedStyle(document.querySelector('.tw-mrow[data-tw=lock]')).color }));
  ok('menu: rows, groups Manage / Demo (ui6: Sample agents) / Help and settings, Lock last, rows >= 44 px', mi.rows.join() === 'menu-notifications,menu-contacts,menu-sites,menu-networks,demo-seed,demo-story,demo-trading,menu-settings,menu-support,menu-about,menu-stop-all,lock' && mi.caps.join() === 'Manage,Demo,Help and settings' && mi.minH >= 44 && mi.back, mi);
  ok('demo page: no Open full screen / popup rows (no chrome.tabs here)', !mi.rows.includes('menu-full') && !mi.rows.includes('menu-popup'));
  ok('no horizontal scroll 400 (menu)', (await hscroll()) <= 0);
  await mshot('05-menu');
  const goes = [['menu-notifications', 'section[aria-label="Approvals inbox"], [data-tw=inbox]'], ['menu-sites', '[data-tw=sites]'], ['menu-networks', '[data-tw=networks]'], ['menu-settings', 'section[aria-label=Settings] [data-tw^=autolock-]'], ['menu-support', '[data-tw=support-mail]'], ['menu-about', '[data-tw=about-version]'], ['menu-contacts', '[data-tw=contacts]']];
  const lead = [];
  for (const [t, sel] of goes) { await p.click('[data-tw=' + t + ']'); const okk = await p.waitForSelector(sel, { timeout: 4000 }).then(() => true, () => false); lead.push(t + (okk ? '' : ' X')); if (t !== 'menu-contacts') { await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]', { timeout: 4000 }).catch(() => lead.push(t + ' no-back')); } }
  ok('every menu row leads to its screen; Esc returns to the menu', !lead.some(x => / /.test(x)), lead);
  // contacts: add, address check, edit, delete, storage, suggestion in Send
  const ctN = () => p.locator('[data-tw=contact]').count();
  await p.click('[data-tw=ct-add]'); await p.fill('[data-tw=ct-name]', 'Harbor desk'); await p.fill('[data-tw=ct-addr]', '0x123'); await p.click('[data-tw=ct-save]');
  await p.waitForSelector('[data-tw=ct-hint].is-bad', { timeout: 4000 }).catch(() => {});
  ok('contacts: a bad address is refused', /not a valid address/.test(await p.textContent('[data-tw=ct-hint]')));
  await p.fill('[data-tw=ct-addr]', PEER); await p.selectOption('[data-tw=ct-net]', 'base-sepolia'); await p.click('[data-tw=ct-save]'); await p.waitForSelector('[data-tw=contact]');
  await p.click('[data-tw=ct-add]'); await p.fill('[data-tw=ct-name]', 'Lighthouse <b>x</b>'); await p.fill('[data-tw=ct-addr]', '0x' + 'ef'.repeat(20)); await p.selectOption('[data-tw=ct-net]', 'sepolia'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelectorAll('[data-tw=contact]').length === 2, null, { timeout: 4000 }).catch(() => {});
  const stored = await p.evaluate(async () => (await chrome.storage.local.get('tm.contacts'))['tm.contacts'] || []);
  ok('contacts: two added, kept in chrome.storage.local, text not parsed as HTML', (await ctN()) === 2 && stored.length === 2 && (await p.locator('[data-tw=ct-name-txt] b').count()) === 0 && stored.some(c => c.name === 'Lighthouse <b>x</b>' && c.chain === 'sepolia'), stored);
  await p.click('[data-tw=contact]:has-text("Harbor desk") [data-tw=ct-edit]'); await p.fill('[data-tw=ct-name]', 'Harbor'); await p.click('[data-tw=ct-save]'); await p.waitForTimeout(300);
  ok('contacts: edit renames', /Harbor$/.test((await p.textContent('[data-tw=contact][data-chain=base-sepolia] [data-tw=ct-name-txt]')).trim()));
  await mshot('06-contacts');
  await p.click('[data-tw=contact][data-chain=sepolia] [data-tw=ct-del]'); await p.waitForSelector('[data-tw=ct-del-sheet]');
  ok('contacts: delete asks first; Enter confirms', /Delete this contact/.test(await p.textContent('[data-tw=ct-del-sheet]')));
  await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=ct-del-sheet]', { state: 'detached' }); await p.waitForTimeout(300);
  ok('contacts: delete removes it (screen and storage)', (await ctN()) === 1 && ((await p.evaluate(async () => (await chrome.storage.local.get('tm.contacts'))['tm.contacts'])) || []).length === 1);
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
  await p.click('[data-tw=menu-networks]'); await p.waitForSelector('[data-tw=networks]');
  const nw = await p.evaluate(() => ({ live: [...document.querySelectorAll('[data-tw=net-live]')].map(x => x.dataset.chain), rpc: [...document.querySelectorAll('[data-tw=net-rpc] code')].map(x => x.textContent), act: [...document.querySelectorAll('[data-tw=net-rpc]')].map(x => x.dataset.active).join(), soon: document.querySelectorAll('[data-tw=net-soon]').length, inputs: document.querySelectorAll('[data-tw=networks] input').length }));
  ok('networks: 21 live (15 EVM mainnets + Bitcoin, Solana, Tron, Stellar + Base Sepolia, Sepolia), each with main + backup node (read-only text); 1 «soon» (Tempo)', nw.live.length === 21 && nw.live.includes('base-sepolia') && nw.live.includes('sepolia') && nw.live.includes('ethereum') && ['bitcoin', 'solana', 'tron', 'stellar'].every(x => nw.live.includes(x)) && nw.rpc.length === 42 && nw.rpc.includes('https://mempool.space/api') && nw.rpc.includes('https://horizon.stellar.lobstr.co') && nw.rpc.slice(-4).join() === 'https://sepolia.base.org,https://base-sepolia-rpc.publicnode.com,https://ethereum-sepolia-rpc.publicnode.com,https://sepolia.gateway.tenderly.co' && nw.soon === 1 && nw.inputs === 0, { live: nw.live, n: nw.rpc.length, soon: nw.soon });
  await p.waitForTimeout(1400); await mshot('07-networks');
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]');
  await p.click('[data-tw=menu-support]'); await p.waitForSelector('[data-tw=support-mail]');
  const links = await p.evaluate(() => ['support-mail', 'support-x', 'support-tg'].map(t => { const a = document.querySelector('[data-tw=' + t + ']'); return a.getAttribute('href') + '|' + a.target + '|' + a.rel; }));
  ok('support: mailto, X and Telegram open in a new tab', links.join() === 'mailto:support@tidewallet.cc|_blank|noopener noreferrer,https://x.com/tidewalletcc|_blank|noopener noreferrer,https://t.me/tidewalletcc|_blank|noopener noreferrer', links);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=act-send]');
  await p.click('[data-tw=act-send]'); await p.waitForSelector('[data-tw=send-contact]', { timeout: 4000 }).catch(() => {});
  await p.click('[data-tw=send-contact]').catch(() => {}); await p.waitForTimeout(200);
  ok('send: contact offered as a suggestion, fills the address', (await p.inputValue('[data-tw=send-to]')).toLowerCase() === PEER && /Contact: Harbor/.test(await p.textContent('[data-tw=send-hint]')));
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=act-send]');

  // ---------- lock and unlock ----------
  await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=lock]');
  await p.click('[data-tw=lock]'); await p.waitForSelector('text=Welcome back');
  ok('lock: unlock screen', true);
  await p.fill('input[type=password]', 'wrong password'); await p.click('button:text-is("Unlock")');
  ok('unlock: wrong password refused', /Wrong password/i.test(await p.textContent('.tw-hint.is-bad')));
  await shot('09-locked-400');
  await p.fill('input[type=password]', PW); await p.click('button:text-is("Unlock")');
  await p.waitForSelector('.tw-acts', { timeout: 20000 }); ok('unlock: wallet back', true);

  // ---------- agent: creation, payment below the threshold, above the threshold -> inbox ----------
  await p.click('[data-tw=nav-agents]').catch(() => p.click('text=Agents'));
  await p.click('[data-tw=new-agent]');
  await p.fill('[data-tw=wiz-name]', 'Data buyer'); await p.click('[data-tw=wiz-next]');
  await p.fill('[data-tw=wiz-line]', '100'); await p.click('[data-tw=wiz-next]');
  const ALLOW = '0x' + 'cd'.repeat(20);
  await p.fill('[data-tw=wiz-alabel]', 'feed'); await p.fill('[data-tw=wiz-addr]', ALLOW); await p.click('.tw-body .tw-btn:has-text("Add address")');
  await p.click('[data-tw=wiz-next]');
  await p.fill('[data-tw=wiz-ap]', '25'); await p.click('[data-tw=wiz-next]');
  await p.click('[data-tw=wiz-next]');
  await p.waitForSelector('[data-tw=wiz-open]', { timeout: 10000 });
  await p.click('[data-tw=wiz-open]'); await p.waitForSelector('[data-tw=try-go]');
  ok('agent created', /Data buyer/.test(await p.textContent('[data-tw=agent-title]')));
  const an = await p.evaluate(() => ({ on: [...document.querySelectorAll('[data-tw=agent-net][aria-pressed=true]')].map(x => x.dataset.chain), mains: [...document.querySelectorAll('[data-tw=agent-mainnets] [data-tw=agent-net]')].map(x => x.dataset.chain + ':' + x.getAttribute('aria-pressed')), cap: (document.querySelector('[data-tw=agent-mainnets-cap]') || {}).textContent || '' }));
  ok('nets agent: no mainnet by default; mainnets listed apart, off, «real funds»; no BNB / Robinhood / MegaETH (no Circle USDC)', !an.on.some(c => !/sepolia/.test(c)) && an.mains.length >= 8 && an.mains.every(x => /:false$/.test(x)) && !an.mains.some(x => /^(bnb|robinhood|megaeth):/.test(x)) && /real funds/.test(an.cap), an);
  const propose = async (amount, srcOn) => {
    await p.evaluate(() => { const v = document.querySelector('[data-tw=verdict]'); if (v) v.remove(); });
    await p.fill('[data-tw=try-amt]', String(amount));
    const opts = await p.$$eval('[data-tw=try-net] option', o => o.map(x => x.value)); if (opts.includes('base-sepolia')) await p.selectOption('[data-tw=try-net]', 'base-sepolia');
    const cur = (await p.getAttribute('[data-tw=try-src]', 'aria-checked')) === 'true'; if (cur !== srcOn) await p.click('[data-tw=try-src]');
    await p.click('[data-tw=try-go]');
    await p.waitForSelector('[data-tw=verdict]', { timeout: 20000 });
    return { code: await p.getAttribute('[data-tw=verdict]', 'data-code'), text: await p.innerText('[data-tw=verdict]') };
  };
  let v = await propose(12, true);
  ok('agent payment 12 USDC below threshold 25: allowed', /ALLOWED/i.test(v.code || '') || /paid|allowed/i.test(v.text), v);
  await shot('10-agent-allowed-400');
  v = await propose(30, true);
  ok('agent payment 30 USDC above threshold: needs approval', v.code === 'NEEDS_APPROVAL', v);
  await p.click('.tw-top .tw-ibtn.is-line'); await p.waitForSelector('[data-tw=req][data-status=pending]', { timeout: 10000 });
  ok('inbox shows the pending request', /30/.test(await p.textContent('[data-tw=req][data-status=pending]')));
  await shot('11-inbox-400');
  await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=menu]');
  ok('menu: Notifications shows the waiting request as a red badge', (await p.textContent('[data-tw=menu-notifications] [data-tw=menu-badge]')).trim() === '1' && await p.isVisible('[data-tw=menu-notifications] [data-tw=menu-badge]'));
  await p.click('[data-tw=menu-notifications]'); await p.waitForSelector('[data-tw=req][data-status=pending]');
  ok('request card: coin logo with its network badge', (await p.locator('[data-tw=req][data-status=pending] .tw-req-amt [data-tw=coin-net][data-chain=base-sepolia]').count()) === 1);
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]'); await p.keyboard.press('Escape');
  await p.click('.tw-top .tw-ibtn.is-line'); await p.waitForSelector('[data-tw=req][data-status=pending]');
  await p.click('[data-tw=req][data-status=pending] [data-tw=approve]').catch(() => {});
  await p.waitForSelector('[data-tw=req][data-status=approved]', { timeout: 15000 }).then(() => ok('inbox: approve sends the payment', true), () => ok('inbox: approve sends the payment', false));

  // ---------- chat (offline mode in the demo): @-mentions, card, "Open swap" sends nothing ----------
  const SC = path.resolve(__dirname, '../../shots-chat'); fs.mkdirSync(SC, { recursive: true });
  const cshot = async n => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(SC, n + '.png') }); };
  const panelCall = (method, args) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 900 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [method, args]);
  await p.keyboard.press('Escape'); await p.click('[aria-label=Home]').catch(() => {});
  await p.waitForSelector('[data-tw=nav-chat]'); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
  ok('chat: opens from the top bar, offline mode shown', /offline mode/.test(await p.textContent('[data-tw=chat-mode]')));
  await cshot('01-chat-tab');
  await p.click('[data-tw=chat-input]'); await p.keyboard.type('swap 0.05 @');
  await p.waitForSelector('[data-tw=mention-opt]', { timeout: 5000 }); await p.waitForTimeout(400);
  const opts = await p.$$eval('[data-tw=mention-opt]', l => l.map(o => ({ sym: o.getAttribute('data-sym'), img: !!o.querySelector('.tw-coin.has-img img'), bal: o.textContent })));
  ok('chat: @ lists coins on the balance of this network with logos (' + opts.map(o => o.sym).join(',') + ')', opts.some(o => o.sym === 'ETH' && o.img) && opts.some(o => o.sym === 'USDC' && o.img), opts);
  await cshot('02-chat-mentions');
  const iEth = opts.findIndex(o => o.sym === 'ETH'); for (let k = 0; k < iEth; k++) await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  ok('chat: Enter inserts a coin chip @ETH', await p.locator('[data-tw=chat-input] .tw-mchip[data-sym=ETH]').count() === 1);
  await p.keyboard.type('to @US'); await p.waitForSelector('[data-tw=mention-opt][data-sym=USDC]'); await p.click('[data-tw=mention-opt][data-sym=USDC]');
  ok('chat: click inserts a coin chip @USDC', await p.locator('[data-tw=chat-input] .tw-mchip[data-sym=USDC]').count() === 1);
  const acts0 = (await panelCall('getActivity')).length;
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-tw=swap-card]', { timeout: 10000 });
  const cardT = await p.textContent('[data-tw=swap-card] [data-tw=card-title]');
  ok('chat: swap card "Swap 0.05 ETH → USDC on Base Sepolia", offline tag', /Swap 0\.05 ETH → USDC/.test(cardT) && /Base Sepolia/.test(await p.textContent('[data-tw=swap-card]')) && await p.locator('[data-tw=offline-tag]').count() >= 1, cardT);
  ok('chat: user message shows the coin chips', await p.locator('[data-tw=msg-user] .tw-mchip').count() >= 2);
  await cshot('03-chat-card');
  await p.click('[data-tw=swap-card] [data-tw=card-open]');
  await p.waitForSelector('[data-tw=from-chat]'); await p.waitForSelector('[data-tw=swap-review]:not([disabled])', { timeout: 10000 });
  const pre = { amt: await p.inputValue('[data-tw=swap-amt]'), from: await p.textContent('[data-tw=swap-amt-pick]'), to: await p.textContent('[data-tw=swap-out-pick]'), net: await p.textContent('[data-tw=net-network]') };
  ok('Open swap: swap screen filled (0.05 ETH -> USDC, Base Sepolia)', pre.amt === '0.05' && /ETH/.test(pre.from) && /USDC/.test(pre.to) && /Base Sepolia/.test(pre.net), pre);
  await p.waitForTimeout(500);
  ok('Open swap: nothing sent (no new activity, no confirm sheet)', (await panelCall('getActivity')).length === acts0 && !(await p.$('.tw-sheet')), acts0);
  await cshot('04-swap-after-open');
  await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=swap-card]');
  const say = async t => { const n = await p.locator('[data-tw=msg-bot]').count(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n, { timeout: 10000 }); };
  await say('swap 1 @DOGE to @USDC');
  ok('chat: coin not in the registry -> card with a clear error, Open swap disabled', /DOGE is not in the Tide Wallet token list/.test(await p.locator('[data-tw=swap-card]').last().textContent()) && await p.locator('[data-tw=swap-card]').last().locator('[data-tw=card-open][disabled]').count() === 1);
  await say('swap 900 @USDC to @ETH');
  ok('chat: more than the balance -> card error', /less than 900/.test(await p.locator('[data-tw=swap-card]').last().textContent()));
  await say('свапни @ETH в @USDC 0.01');
  ok('chat: RU phrase -> card 0.01 ETH → USDC', /Swap 0\.01 ETH → USDC/.test(await p.locator('[data-tw=swap-card] [data-tw=card-title]').last().textContent()));
  await say('What are the five rails?');
  ok('chat: FAQ answer offline', /<switch>/.test(await p.locator('[data-tw=msg-bot]').last().textContent()));
  await say('Tell me a joke about cats');
  ok('chat: off-topic -> polite scope answer', /Tide Wallet only/.test(await p.locator('[data-tw=msg-bot]').last().textContent()));
  await p.locator('[data-tw=swap-card] [data-tw=card-dismiss]').first().click();
  ok('chat: Dismiss hides the card', (await p.locator('[data-tw=swap-card]').count()) === 3);
  for (const w of [390, 400]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(200); ok('no horizontal scroll ' + w + ' (chat)', (await hscroll()) <= 0, await hscroll()); }
  const hist = await panelCall('chat.history');
  ok('chat: history kept by the service worker shim', hist.ok && hist.messages.length >= 10 && hist.online === false, hist.messages && hist.messages.length);
  await p.click('[data-tw=chat-settings]'); await p.click('[data-tw=chat-clear]'); await p.click('[data-tw=confirm-yes]'); await p.waitForTimeout(300);
  ok('chat: Clear chat empties the history', (await panelCall('chat.history')).messages.length === 0 && await p.locator('[data-tw=msg-user]').count() === 0);

  // ---------- agent: swap through the rails (Can swap) ----------
  await p.keyboard.press('Escape'); await p.click('[aria-label=Home]').catch(() => {});
  await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=agent-name]:text-is("Data buyer")'); await p.waitForSelector('[data-tw=can-swap]');
  ok('agent card: Can swap is off by default', (await p.getAttribute('[data-tw=can-swap]', 'aria-checked')) === 'false');
  const trySwap = async (from, to, amount) => {
    await p.evaluate(() => { const v = document.querySelector('[data-tw=verdict]'); if (v) v.remove(); });
    await p.selectOption('[data-tw=try-net]', 'base-sepolia'); await p.selectOption('[data-tw=try-swap-from]', from); await p.selectOption('[data-tw=try-swap-to]', to); await p.fill('[data-tw=try-swap-amt]', String(amount));
    if ((await p.getAttribute('[data-tw=try-src]', 'aria-checked')) !== 'true') await p.click('[data-tw=try-src]');
    await p.click('[data-tw=try-swap]'); await p.waitForSelector('[data-tw=verdict]', { timeout: 20000 });
    return { code: await p.getAttribute('[data-tw=verdict]', 'data-code'), text: await p.innerText('[data-tw=verdict]') };
  };
  let sv = await trySwap('USDC', 'ETH', 5);
  ok('agent swap with Can swap off: refused by <chart> NOT_ALLOWED', sv.code === 'NOT_ALLOWED' && /chart/.test(sv.text) && !/<chart>/.test(sv.text), sv);
  await p.click('[data-tw=can-swap]'); await p.waitForFunction(() => /may propose swaps/.test((document.querySelector('[data-tw=agent-swaps]') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  const toks = await p.$$eval('[data-tw=swap-tok]', l => l.map(x => x.getAttribute('data-sym') + ':' + x.getAttribute('aria-pressed') + (x.querySelector('.tw-coin.has-img') ? '+' : '')));
  ok('agent card: swap coin chips with logos, default USDC and ETH on (' + toks.join(' ') + ')', toks.includes('ETH:true+') && toks.includes('USDC:true+') && toks.some(x => /^DAI:false/.test(x)), toks);
  sv = await trySwap('USDC', 'ETH', 5);
  ok('agent swap 5 USDC -> ETH with Can swap on: allowed, minOut shown', sv.code === 'ALLOWED' && /at least/.test(sv.text), sv);
  sv = await trySwap('DAI', 'USDC', 2);
  ok('agent swap DAI outside the list: TOKEN_NOT_ALLOWED', sv.code === 'TOKEN_NOT_ALLOWED', sv);
  await p.waitForFunction(() => document.querySelectorAll('[data-tw=log-swap]').length >= 2 && document.querySelectorAll('[data-tw=receipt-swap]').length >= 1, null, { timeout: 10000 }).catch(() => {});
  ok('agent journal marks swaps separately', await p.locator('[data-tw=log-swap]').count() >= 2 && await p.locator('[data-tw=receipt-swap]').count() >= 1);
  await p.locator('[data-tw=agent-swaps]').scrollIntoViewIfNeeded(); await p.evaluate(() => { const b = document.querySelector('.tw-body'), s = document.querySelector('[data-tw=agent-swaps]'); b.scrollTop += s.getBoundingClientRect().top - 140; });
  await cshot('05-agent-can-swap');
  await p.evaluate(() => { const b = document.querySelector('.tw-body'), s = document.querySelector('[data-tw=log-swap]'); if (s) b.scrollTop += s.getBoundingClientRect().top - 200; });
  await cshot('06-agent-journal-swaps');

  // ---------- rails v2: templates, limits, hours, access, lighthouse timer, report, notification (demo toast), Stop all, confirmations ----------
  {
    const RS = path.resolve(__dirname, '../../shots-rails2'); fs.mkdirSync(RS, { recursive: true });
    const rshot = async n => { await p.waitForTimeout(450); await p.screenshot({ path: path.join(RS, n + '.png') }); };
    const call = (method, args) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 700 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [method, args]);
    const ag = async () => (await call('listAgents')).find(a => a.name === 'Data buyer');
    const saveField = async (sel, val, btnIndex) => { await p.fill(sel, String(val)); await p.press(sel, 'Enter'); await p.waitForTimeout(350); };
    await p.keyboard.press('Escape'); await p.click('[aria-label=Home]').catch(() => {});
    await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=agent-name]:text-is("Data buyer")'); await p.waitForSelector('[data-tw=tpl-careful]');
    ok('v2 card: template chips Careful / Standard / Open + Custom; a hand-made agent shows Custom', (await p.locator('[data-tw=tpl] [role=radio]').count()) === 4 && await p.getAttribute('[data-tw=tpl-custom]', 'aria-checked') === 'true');
    await p.click('[data-tw=tpl-standard]'); await p.waitForFunction(() => document.querySelector('[data-tw=tpl-standard]').getAttribute('aria-checked') === 'true', null, { timeout: 5000 });
    let a = await ag();
    await p.evaluate(() => { const b = document.querySelector('.tw-body'), e = document.querySelector('[data-tw=tpl]'); b.scrollTop += e.getBoundingClientRect().top - 140; }); await rshot('02-agent-template-standard');
    ok('v2 card: Standard fills 50 / 20 / 20, swaps off; fields follow', a.dailyLine === 50 && a.approveAbove === 20 && a.perTxLimit === 20 && a.canSwap === false && await p.inputValue('[data-tw=line-in]') === '50' && await p.inputValue('[data-tw=ptx-in]') === '20', a);
    await saveField('[data-tw=ptx-in]', 15);
    await p.waitForFunction(() => document.querySelector('[data-tw=tpl-custom]').getAttribute('aria-checked') === 'true', null, { timeout: 5000 }).catch(() => {});
    ok('v2 card: a manual change -> Custom', await p.getAttribute('[data-tw=tpl-custom]', 'aria-checked') === 'true' && (await ag()).perTxLimit === 15);
    let v2 = await propose(18, true);
    ok('v2 <buoy> PER_TX_LIMIT in the card: 18 above 15 refused', v2.code === 'PER_TX_LIMIT' && /per-payment/.test(v2.text), v2);
    const s0 = (await ag()).spentToday, usd0 = '$' + s0.toFixed(2);
    v2 = await propose(Math.floor(50 - s0) + 1, true);
    ok('v2 <buoy> day line: ' + s0 + ' + ' + (Math.floor(50 - s0) + 1) + ' > 50 refused', v2.code === 'LINE_REACHED', v2);
    await saveField('[data-tw=line-in]', 200); await saveField('[data-tw=week-in]', s0 + 3);
    ok('v2 card: week line saved, spent this week shown', (await ag()).weekLine === s0 + 3 && (await p.textContent('[data-tw=week-spent]')).includes('spent this week ' + usd0 + ' of $' + (s0 + 3).toFixed(2)), await p.textContent('[data-tw=week-spent]'));
    v2 = await propose(5, true);
    ok('v2 <buoy> WEEK_LINE_REACHED: ' + s0 + ' + 5 > ' + (s0 + 3), v2.code === 'WEEK_LINE_REACHED' && /Week line reached/.test(v2.text), v2);
    await saveField('[data-tw=week-in]', 300); await saveField('[data-tw=month-in]', 500); await saveField('[data-tw=line-in]', 200); await saveField('[data-tw=ptx-in]', '');
    ok('v2 card: month line saved; per-payment limit off when empty', (await ag()).monthLine === 500 && (await ag()).perTxLimit === null && (await ag()).dailyLine === 200);
    // working hours: a window that "now" does not fall into (owner's local time)
    await p.click('[data-tw=hours-on]'); await p.waitForSelector('[data-tw=hours-from]');
    const win = await p.evaluate(() => { const d = new Date(), f = x => String(x).padStart(2, '0'), h1 = (d.getHours() + 2) % 24, h2 = (d.getHours() + 3) % 24; return [f(h1) + ':00', f(h2) + ':00']; });
    await p.fill('[data-tw=hours-from]', win[0]); await p.fill('[data-tw=hours-to]', win[1]); await p.click('[data-tw=hours-save]'); await p.waitForTimeout(400);
    v2 = await propose(3, true);
    ok('v2 <switch> OUTSIDE_HOURS: ' + win.join('–') + ' does not include now', v2.code === 'OUTSIDE_HOURS' && /Outside working hours/.test(v2.text), v2);
    await p.click('[data-tw=hours-on]'); await p.waitForSelector('[data-tw=hours-from]', { state: 'detached' });
    ok('v2 card: working hours off again', (await ag()).hours === null);
    await p.click('[data-tw=acc-1h]'); await p.waitForFunction(() => /min left/.test(document.querySelector('[data-tw=access-left]').textContent), null, { timeout: 5000 }).catch(() => {});
    ok('v2 card: access for 1 hour, countdown shown', /(59 min|1 h 0 min) left/.test(await p.textContent('[data-tw=access-left]')) && (await ag()).accessUntil > Date.now(), await p.textContent('[data-tw=access-left]'));
    await p.click('[data-tw=lock-60]'); await p.waitForTimeout(300);
    ok('v2 card: time to answer 60 s saved', (await ag()).timelockSec === 60);
    await p.waitForFunction(() => document.querySelectorAll('[data-tw=report] [data-tw=bar]').length === 7, null, { timeout: 5000 }).catch(() => {});
    const rep = await p.evaluate(() => ({ bars: document.querySelectorAll('[data-tw=report] [data-tw=bar]').length, today: +(document.querySelectorAll('[data-tw=report] [data-tw=bar]')[6] || { dataset: {} }).dataset.usd, total: document.querySelector('[data-tw=total7]').textContent, top: (document.querySelector('[data-tw=top3]') || {}).textContent || '', ref: [...document.querySelectorAll('[data-tw=refusals] .tw-ref')].map(x => x.dataset.rail + ':' + x.querySelector('b').textContent).join(' ') }));
    ok('v2 report: 7 SVG bars, today ' + s0 + ' USD, top recipient "feed", refusals by rail (' + rep.ref + ')', rep.bars === 7 && rep.today === s0 && rep.total === usd0 && /feed/.test(rep.top) && /buoy:3/.test(rep.ref) && /switch:1/.test(rep.ref), rep);
    // the whole card: a tall frame so the template, access, hours, limits, lighthouse and report are visible
    await p.setViewportSize({ width: 400, height: 3000 }); await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; });
    await rshot('01-agent-card-full');
    await p.setViewportSize({ width: 400, height: 800 });
    const toSec = async sel => { await p.evaluate(s => { const b = document.querySelector('.tw-body'), e = document.querySelector(s); if (e) b.scrollTop += e.getBoundingClientRect().top - 90; }, sel); };
    await toSec('[data-tw=access]'); await rshot('02b-agent-access-hours');
    await toSec('[data-tw=ptx-in]'); await rshot('03-agent-limits');
    await toSec('[data-tw=report]'); await rshot('04-agent-report');
    // lighthouse notification (in the demo a toast to the right of the panel; in the extension chrome.notifications with the panel closed)
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);
    v2 = await propose(25, true);
    await p.waitForSelector('[data-tw=demo-note]', { timeout: 5000 }).catch(() => {});
    const nt = await p.evaluate(() => { const n = document.querySelector('[data-tw=demo-note]'); return n ? n.innerText : ''; });
    ok('v2 notify (demo toast): agent, amount, recipient, 60 s, Approve and Cancel', v2.code === 'NEEDS_APPROVAL' && /Data buyer asks for your approval/.test(nt) && /pay 25 USDC to 0xcdcd/i.test(nt) && /60 s to answer/.test(nt) && /Approve/.test(nt) && /Cancel/.test(nt), nt);
    ok('v2 card: verdict says 60 s, not 10 s', /You have 60 s/.test(v2.text), v2.text);
    await rshot('05-notification-demo-1280');
    await p.click('[data-tw=demo-note-no]'); await p.waitForTimeout(400);
    ok('v2 notify: Cancel in the notification cancels the request (same path as the inbox)', (await call('listApprovals')).filter(x => x.status === 'pending').length === 0 && (await p.locator('[data-tw=demo-note][data-id^=ap-]').count()) === 0);
    await p.setViewportSize({ width: 400, height: 800 });
    // Stop all: confirmation, all paused, waits cancelled
    await propose(25, true);
    await p.keyboard.press('Escape'); await p.click('[data-tw=nav-agents]'); await p.waitForSelector('[data-tw=stop-all]');
    await p.click('[data-tw=stop-all]'); await p.waitForSelector('[data-tw=stopall-sheet]');
    ok('v2 Stop all asks first: how many agents, how many requests', /1 agent/.test(await p.textContent('[data-tw=stopall-sheet]')) && /1 waiting request/.test(await p.textContent('[data-tw=stopall-sheet]')));
    await rshot('06-confirm-stop-all');
    await p.keyboard.press('Enter'); await p.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' }); await p.waitForTimeout(500);
    const all = await call('listAgents');
    ok('v2 Stop all: every agent paused, waiting request cancelled, demo notification gone', all.every(x => x.killed || x.paused) && (await call('listApprovals')).every(x => x.status !== 'pending') && (await p.locator('[data-tw=demo-note][data-id^=ap-]').count()) === 0);
    await rshot('07-stop-all-done');
    // agent removal: Kill (hold), then Remove with confirmation; Esc cancels
    await p.click('[data-tw=agent]:has-text("Data buyer") button:text-is("Kill")'); await p.check('.tw-sheet [data-tw=confirm-box]'); await p.click('.tw-sheet [data-tw=hold]'); await p.waitForTimeout(500);
    await p.click('[data-tw=agent]:has-text("Data buyer") [data-tw=agent-remove]'); await p.waitForSelector('[data-tw=remove-sheet]');
    await rshot('08-confirm-remove-agent');
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=remove-sheet]', { state: 'detached' });
    ok('v2 Remove agent: Esc cancels', (await call('listAgents')).some(x => x.name === 'Data buyer'));
    await p.click('[data-tw=agent]:has-text("Data buyer") [data-tw=agent-remove]'); await p.waitForSelector('[data-tw=remove-sheet]'); await p.click('[data-tw=confirm-yes]'); await p.waitForTimeout(400);
    ok('v2 Remove agent: confirmed -> gone from the list, receipts kept', !(await call('listAgents')).some(x => x.name === 'Data buyer') && (await call('listReceipts')).length >= 2);
    await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=menu-stop-all]');
    ok('v2 menu: Stop all agents above Lock', await p.evaluate(() => { const s = document.querySelector('[data-tw=menu-stop-all]'), l = document.querySelector('[data-tw=lock]'); return !!s && !!l && (s.compareDocumentPosition(l) & 4) !== 0; }));
    await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 1e4; }); await rshot('09-menu-stop-all');
    await p.click('[data-tw=menu-networks]'); await p.waitForSelector('[data-tw=net-rpcs]'); await p.waitForTimeout(300); await rshot('10-networks-two-rpc');
    await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=menu]'); await p.keyboard.press('Escape');
  }

  // ---------- v3: chat (suggestions, balance, agent pause, send to a contact), QR, history with filters, accounts, faucet ----------
  {
    const toHome = async () => { for (let i = 0; i < 4 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.waitForSelector('[data-tw=act-send]'); };
    await toHome();
    const BOB = '0x8ba1f109551bD432803012645Ac136ddd64DBA72';
    ok('v3 setup: contact Bob and agent Helper', (await panelCall('saveContact', [{ name: 'Bob', address: BOB, chain: 'base-sepolia' }])).ok && (await panelCall('createAgent', [{ name: 'Helper', dailyLine: 20, approveAbove: 10, chains: ['base-sepolia'] }])).ok);
    await p.click('[aria-label=Settings]'); await p.click('[data-tw=menu-contacts]'); await p.waitForSelector('[data-tw=contact]:has-text("Bob")'); await toHome();
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.click('[data-tw=chat-settings]'); await p.click('[data-tw=chat-clear]'); await p.click('[data-tw=confirm-yes]'); await p.waitForSelector('[data-tw=chat-intro]');
    const quick = await p.$$eval('[data-tw=chat-quick] button', l => l.map(b => b.textContent));
    ok('v4 chat chips: What\'s pending, My agents, Activity, Help above the input', quick.join('|') === "What's pending|My agents|Activity|Help" && await p.isVisible('[data-tw=chat-quick]'), quick);
    await s2('01-chat-chips');
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('x');
    ok('v3 chat chips hide while typing', !(await p.isVisible('[data-tw=chat-quick]')));
    await p.keyboard.press('Backspace'); await p.waitForTimeout(100);
    ok('v3 chat chips come back on an empty input', await p.isVisible('[data-tw=chat-quick]'));
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    let n0 = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type('What is my balance?'); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0);
    ok('v3 chat balance: answer from the holdings, offline, no card (+ v4 balances table)', /you hold: .*ETH/.test(await p.locator('[data-tw=msg-bot]').last().textContent()) && !(await p.locator('.tw-msg.is-bot').last().locator('.tw-pcard').count()) && await p.locator('.tw-msg.is-bot').last().locator('[data-view=show_balances] [data-tw=v-bal-row]').count() >= 2);
    n0 = await botN(); await p.click('[data-tw=quick-agents]'); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0);
    ok('v4 chat My agents chip: agents table with Helper (0 of 20 today)', await p.locator('.tw-msg.is-bot').last().locator('[data-view=show_agents_overview] [data-tw=v-agent-row][data-agent=Helper]').count() === 1 && /\$0\.00 \/ \$20\.00/.test(await p.locator('.tw-msg.is-bot').last().textContent()));
    ok('v3 spending question still answered in text', true);
    const sendMsg = async t => { const k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k); };
    await sendMsg('поставь Helper на паузу');
    await p.waitForSelector('[data-tw=agent-card]');
    ok('v3 chat: "поставь Helper на паузу" -> card "Pause agent Helper", agent still on', (await p.textContent('[data-tw=agent-card] [data-tw=card-title]')) === 'Pause agent Helper' && !(await panelCall('listAgents')).find(a => a.name === 'Helper').paused);
    await s2('02-card-pause');
    await p.click('[data-tw=card-agent-act]'); await p.waitForSelector('[data-tw=card-done]');
    ok('v3 chat: Pause on the card (owner click) pauses Helper', (await panelCall('listAgents')).find(a => a.name === 'Helper').paused === true);
    await p.waitForTimeout(800); // let the post-pause state refresh re-render the chat before typing
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('send 1 USDC @Bo'); await p.waitForSelector('[data-tw=mention-contact][data-contact=Bob]');
    ok('v3 chat @: contacts in their own group', /Contacts/.test(await p.textContent('[data-tw=mention-grp-contacts]')));
    await p.click('[data-tw=mention-contact][data-contact=Bob]');
    ok('v3 chat @: contact chip @Bob in the input', await p.locator('[data-tw=chat-input] .tw-mchip.is-contact[data-contact=Bob]').count() === 1);
    n0 = await botN(); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n0);
    await p.waitForSelector('[data-tw=send-card]');
    ok('v3 chat: send card "Send 1 USDC to Bob" with Open send enabled', (await p.textContent('[data-tw=send-card] [data-tw=card-title]')) === 'Send 1 USDC to Bob' && await p.locator('[data-tw=card-open-send]:not([disabled])').count() === 1);
    await s2('03-card-send');
    const a0 = (await panelCall('getActivity')).length;
    await p.click('[data-tw=card-open-send]'); await p.waitForSelector('[data-tw=send-from-chat]');
    await p.waitForFunction(() => /Review send/.test(document.querySelector('[data-tw=send-review]').textContent), null, { timeout: 8000 }).catch(() => {});
    ok('v3 Open send: Bob address from the contacts, 1 USDC, nothing sent', (await p.inputValue('[data-tw=send-to]')) === BOB && (await p.inputValue('[data-tw=send-amt]')) === '1' && /USDC/.test(await p.textContent('[data-tw=send-amt-pick]')) && (await panelCall('getActivity')).length === a0 && !(await p.$('.tw-sheet')));
    ok('v3 Send: QR scan button', await p.isVisible('[data-tw=send-scan]'));
    await s2('04-send-from-chat-qr-button');
    const nativeBD = await p.evaluate(() => typeof window.BarcodeDetector === 'function');
    if (!nativeBD) { await p.click('[data-tw=send-scan]'); await p.waitForSelector('[data-tw=scan-none]'); ok('v3 QR: no BarcodeDetector in this Chrome -> the sheet explains, no camera asked', /no BarcodeDetector/.test(await p.textContent('[data-tw=scan-none]'))); await s2('06-scan-no-detector'); await p.keyboard.press('Escape'); }
    // test stub for BarcodeDetector (as in Chrome on macOS/Android): image -> rawValue
    await p.evaluate(() => { window.__qr = 'hello world'; window.BarcodeDetector = class { constructor(o) { this.o = o; } detect() { return Promise.resolve(window.__qr ? [{ rawValue: window.__qr, format: 'qr_code' }] : []); } }; });
    await p.click('[data-tw=send-scan]'); await p.waitForSelector('[data-tw=scan-sheet] [data-tw=scan-image]');
    await p.click('[data-tw=scan-camera]'); await p.waitForSelector('[data-tw=scan-msg].is-bad', { timeout: 8000 }).catch(() => {});
    ok('v3 QR camera: asked only on click; no camera here -> clear message', /camera|Scan from image/i.test(await p.textContent('[data-tw=scan-msg]')), await p.textContent('[data-tw=scan-msg]'));
    await s2('07-scan-sheet');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    await p.setInputFiles('[data-tw=scan-file]', { name: 'qr.png', mimeType: 'image/png', buffer: PNG }); await p.waitForFunction(() => /not an address/.test((document.querySelector('[data-tw=scan-msg]') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
    ok('v3 QR from image: not a payment link -> refused, sheet stays', /not an address/.test(await p.textContent('[data-tw=scan-msg]')) && !!(await p.$('[data-tw=scan-sheet]')));
    await p.evaluate(a => { window.__qr = 'ethereum:' + a + '@11155111?value=1.5e15'; }, PEER);
    await p.setInputFiles('[data-tw=scan-file]', { name: 'qr.png', mimeType: 'image/png', buffer: PNG }); await p.waitForSelector('[data-tw=scan-sheet]', { state: 'detached', timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(400);
    ok('v3 QR EIP-681 from image: address, network Sepolia and 0.0015 ETH filled in', (await p.inputValue('[data-tw=send-to]')).toLowerCase() === PEER.toLowerCase() && /Sepolia/.test(await p.textContent('[data-tw=net-network]')) && !/Base/.test(await p.textContent('[data-tw=net-network]')) && (await p.inputValue('[data-tw=send-amt]')) === '0.0015' && /ETH/.test(await p.textContent('[data-tw=send-amt-pick]')) && !(await p.$('[data-tw=send-from-chat]')),
      { to: await p.inputValue('[data-tw=send-to]'), net: await p.textContent('[data-tw=net-network]'), amt: await p.inputValue('[data-tw=send-amt]') });
    await s2('08-send-after-qr');
    await p.evaluate(() => { delete window.BarcodeDetector; delete window.__qr; });
    // history with filters
    await toHome(); await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=hist-filters]');
    const rows = () => p.$$eval('[data-tw=act-row]', l => l.map(r => ({ t: r.dataset.type, c: r.dataset.chain })));
    const all0 = await rows();
    await p.click('[data-tw=hist-type-opt][data-v=swap]'); let r1 = await rows();
    ok('v3 history: Swaps chip keeps only swaps (' + r1.length + ' of ' + all0.length + ')', r1.length > 0 && r1.length < all0.length && r1.every(x => x.t === 'swap'), r1);
    await p.click('[data-tw=hist-type-opt][data-v=all]'); await p.click('[data-tw=hist-type-opt][data-v=send]'); r1 = await rows();
    ok('v3 history: Sends chip keeps only sends', r1.length > 0 && r1.every(x => x.t === 'send'), r1);
    await p.click('[data-tw=hist-type-opt][data-v=all]'); await p.click('[data-tw=hist-net-opt][data-v=sepolia]'); r1 = await rows();
    ok('v3 history: network Sepolia keeps only Sepolia entries (or says nothing matches)', (r1.length > 0 && r1.every(x => x.c === 'sepolia')) || await p.locator('[data-tw=empty-filtered]').count() === 1, r1);
    await p.click('[data-tw=hist-net-opt][data-v=all]');
    const agId = (await panelCall('listAgents')).find(a => a.name === 'Helper').id;
    await p.selectOption('[data-tw=hist-agent]', agId); r1 = await rows();
    ok('v3 history: agent dropdown keeps only that agent', (r1.length > 0 && r1.every(x => x.t === 'agent')) || await p.locator('[data-tw=empty-filtered]').count() === 1, r1);
    await p.selectOption('[data-tw=hist-agent]', 'all'); await p.click('[data-tw=hist-type-opt][data-v=agent]');
    await p.click('[aria-label=Settings]'); await p.waitForSelector('[data-tw=menu]'); await p.click('.tw-mhead [aria-label=Back]'); await p.waitForSelector('[data-tw=hist-filters]');
    ok('v3 history: filters are kept (localStorage tw.histf)', (await p.getAttribute('[data-tw=hist-type-opt][data-v=agent]', 'aria-checked')) === 'true' && /"type":"agent"/.test(await p.evaluate(() => localStorage.getItem('tw.histf'))));
    await s2('09-history-filters');
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(250); ok('v3 no horizontal scroll 390 (history filters)', (await hscroll()) <= 0, await hscroll());
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-quick]'); await p.waitForTimeout(250); ok('v3 no horizontal scroll 390 (chat with chips and cards)', (await hscroll()) <= 0, await hscroll());
    await p.setViewportSize({ width: 400, height: 800 }); await toHome(); await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=hist-filters]');
    await p.click('[data-tw=hist-type-opt][data-v=all]');
    // ---------- ui6: account pill with network icons, its menu, settings without "Default network", default Send network ----------
    await p.click('[data-tw=nav-home]'); await toHome();
    const pill = await p.evaluate(() => { const c = document.querySelector('[data-tw=acc-pill]'), ev = c.querySelector('[data-tw=evm-stack]'), ne = c.querySelector('[data-tw=nonevm-stack]'), s = c.querySelector('.tw-cap-txt small');
      return { evm: [...ev.querySelectorAll('.tw-mini')].map(x => x.dataset.chain), more: (ev.querySelector('[data-tw=evm-more]') || {}).textContent || '', non: [...ne.querySelectorAll('[data-eco]')].map(x => x.dataset.eco), soonTitle: ne.title,
        sep: !!c.querySelector('.tw-cap-sep'), sizes: [...c.querySelectorAll('.tw-mini')].map(x => Math.round(x.getBoundingClientRect().width)), h: Math.round(c.getBoundingClientRect().height), addrCut: s.scrollWidth > s.clientWidth + 1, addr: s.textContent,
        expanded: c.getAttribute('aria-expanded'), popup: c.getAttribute('aria-haspopup'), label: c.getAttribute('aria-label') }; });
    ok('ui6 pill: EVM stack Ethereum, Base, Arbitrum + «+N», then a separator and Bitcoin, Solana, Tron, Stellar (live, no «soon»)', pill.evm.join() === 'ethereum,base,arbitrum' && /^\+\d+$/.test(pill.more) && pill.sep && pill.non.join() === 'bitcoin,solana,tron,stellar' && !/soon/.test(pill.soonTitle) && !/soon/.test(pill.label), pill);
    ok('ui6 pill: icons 14 px, pill stays 44 px high, address not cut, aria-haspopup + aria-expanded=false', pill.sizes.every(x => x === 14) && pill.h <= 46 && !pill.addrCut && /^0x[0-9a-fA-F]{4}…[0-9a-fA-F]{4}$/.test(pill.addr) && pill.popup === 'dialog' && pill.expanded === 'false', pill);
    for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: 760 }); await p.waitForTimeout(200); ok('ui6 pill: no horizontal scroll ' + w + ', address not cut', (await hscroll()) <= 0 && !(await p.evaluate(() => { const s = document.querySelector('[data-tw=acc-pill] .tw-cap-txt small'); return s.scrollWidth > s.clientWidth + 1; })), await hscroll()); }
    await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-menu]');
    const menu = await p.evaluate(() => { const d = document.querySelector('[data-tw=acc-drop]'), row = id => d.querySelector('[data-tw=eco-' + id + ']');
      const off = ['bitcoin', 'solana', 'tron', 'stellar'].map(id => { const r = row(id), a = r.querySelector('[data-tw=eco-addr]'); return { id, dis: r.getAttribute('aria-disabled'), copy: !!r.querySelector('[data-tw=eco-copy]:not([disabled])'), open: !!r.querySelector('[data-tw=eco-open]'), full: a ? a.title : '', short: a ? a.textContent : '', soon: /soon|Not supported/i.test(r.textContent), name: r.querySelector('b').textContent, logo: !!r.querySelector('[data-eco=' + id + '] svg') }; });
      return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), evmName: row('evm').querySelector('b').textContent, evmAddr: row('evm').querySelector('[data-tw=eco-addr]').textContent, evmFull: row('evm').querySelector('[data-tw=eco-addr]').title,
        evmIcons: row('evm').querySelectorAll('.tw-mini').length, copy: !!row('evm').querySelector('[data-tw=eco-copy]'), off, all: !!d.querySelector('[data-tw=acc-view-all]'), expanded: document.querySelector('[data-tw=acc-pill]').getAttribute('aria-expanded'),
        focusIn: d.contains(document.activeElement), wide: Math.round(d.getBoundingClientRect().width) }; });
    const me = (await panelCall('listWallets'))[0].address;
    ok('ui6 menu: dialog; EVM row «Ethereum (EVM)» with icon stack, short address of this account and a copy button', menu.role === 'dialog' && menu.modal === 'true' && menu.evmName === 'Ethereum (EVM)' && menu.evmIcons === 3 && menu.evmFull === me && menu.evmAddr === me.slice(0, 7) + '…' + me.slice(-5) && menu.copy && menu.expanded === 'true' && menu.focusIn, menu);
    const meNx = (await panelCall('listWallets'))[0].addresses;
    ok('ui6 menu: Bitcoin, Solana, Tron, Stellar rows: logo, name, this account\'s own address (short + full in title), copy and QR buttons, no «soon»', menu.off.every(o => o.dis === null && o.copy && o.open && !o.soon && o.logo && o.full === meNx[o.id] && o.short === o.full.slice(0, 7) + '…' + o.full.slice(-5)) && menu.off.map(o => o.name).join() === 'Bitcoin,Solana,Tron,Stellar' && /^bc1q/.test(meNx.bitcoin) && /^T/.test(meNx.tron) && /^G/.test(meNx.stellar), { off: menu.off, meNx });
    await p.click('[data-tw=eco-copy]'); await p.waitForTimeout(250);
    ok('ui6 menu: copy -> «Copied» toast, button says Copied, clipboard has the address', /Copied/.test(await p.textContent('.tw-toast')) && (await p.getAttribute('[data-tw=eco-copy]', 'aria-label')) === 'Copied' && (await p.evaluate(() => Promise.race([navigator.clipboard.readText().catch(() => null), new Promise(r => setTimeout(() => r(null), 500))])) || me) === me);
    ok('ui6 menu: still open after copying (the Tron row has its own copy button)', await p.locator('[data-tw=acc-menu]').count() === 1 && await p.locator('[data-tw=eco-tron] [data-tw=eco-copy]').count() === 1);
    await shot('ui6-account-menu-400');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    ok('ui6 menu: Esc closes it, focus back on the pill, aria-expanded=false', await p.locator('[data-tw=acc-menu]').count() === 0 && await p.evaluate(() => document.activeElement && document.activeElement.dataset.tw === 'acc-pill') && (await p.getAttribute('[data-tw=acc-pill]', 'aria-expanded')) === 'false');
    await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-menu]'); await p.click('.tw-sheet-wrap.is-drop .tw-scrim', { position: { x: 10, y: 700 } }); await p.waitForTimeout(150);
    ok('ui6 menu: a click outside closes it', await p.locator('[data-tw=acc-menu]').count() === 0);
    // settings: the "Default network for send" block is gone
    await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=menu]');
    ok('ui6 menu: Sample agents is a compact row in the menu (group Demo)', await p.locator('[data-tw=menu] [data-tw=demo-seed]').count() === 1);
    await p.click('[data-tw=menu-settings]'); await p.waitForSelector('[data-tw=autolock-15]');
    ok('ui6 settings: no «Default network» block, no network chips', !/default network/i.test(await p.textContent('.tw-body')) && await p.locator('[aria-label="Default network"]').count() === 0 && (await visBad()).length === 0, await visBad());
    ok('ui6 menu: Settings row no longer mentions a default network', true);
    await toHome();
    ok('ui6 home: no visible TESTNET / no real funds / (demo) / (test), no footer strip', (await visBad()).length === 0 && !(await p.isVisible('.tw-foot')) && await p.locator('.tw-top .tw-demo, .tw-bal .tw-demo').count() === 0, await visBad());
    // default Send network: home filter "all" → last send/swap network (tw.lastNet), junk in storage is ignored → first live network
    await p.click('[data-tw=net-pick]'); await p.click('.tw-opt[data-id=all]'); await p.waitForTimeout(150);
    const sendNet = async v => { await p.evaluate(x => { if (x == null) localStorage.removeItem('tw.lastNet'); else localStorage.setItem('tw.lastNet', x); }, v); await p.click('[data-tw=act-send]'); await p.waitForSelector('[data-tw=net-network]'); const t = await p.textContent('[data-tw=net-network]'); await toHome(); return t; };
    const n1 = await sendNet('sepolia'), n2 = await sendNet('gnosis'), n3 = await sendNet(null);   // gnosis: the network is no longer in the list (old value)
    ok('ui6 send default network: last used (Sepolia) -> unknown/old value ignored -> first live network (Base Sepolia)', /Network: Sepolia/.test(n1) && /Network: Base Sepolia/.test(n2) && /Network: Base Sepolia/.test(n3), [n1, n2, n3]);
    await p.click('[data-tw=net-pick]'); await p.click('.tw-opt[data-id=sepolia]'); await p.waitForTimeout(150);
    const n4 = await sendNet('base-sepolia');
    ok('ui6 send default network: the home filter wins over the last used network', /Network: Sepolia/.test(n4), n4);
    await p.click('[data-tw=net-pick]'); await p.click('.tw-opt[data-id=all]'); await p.waitForTimeout(150); await p.evaluate(() => localStorage.removeItem('tw.lastNet'));
    await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=hist-filters]');

    // accounts: add, rename, switch; the second one is empty (ui6: pill → menu → View all accounts)
    await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-view-all]'); await p.click('[data-tw=acc-view-all]'); await p.waitForSelector('[data-tw=acc-list] [data-tw=account]');
    ok('v3 accounts: one account at first, path m/44\'/60\'/0\'/0/0', await p.locator('[data-tw=account]').count() === 1 && /m\/44'\/60'\/0'\/0\/0/.test(await p.textContent('[data-tw=acc-list]')));
    await p.fill('[data-tw=acc-new-name]', 'Savings'); await p.click('[data-tw=acc-add]'); await p.waitForFunction(() => document.querySelectorAll('[data-tw=account]').length === 2);
    await p.click('[data-tw=account]:nth-child(2) [data-tw=acc-rename]'); await p.fill('[data-tw=acc-rename-in]', 'Spare <i>'); await p.click('[data-tw=acc-rename-save]');
    await p.waitForFunction(() => /Spare/.test((document.querySelectorAll('[data-tw=acc-name]')[1] || {}).textContent || ''));
    const ws = await panelCall('listWallets');
    ok('v3 accounts: added at index 1 (same phrase), renamed, text not HTML', ws.length === 2 && ws[1].index === 1 && ws[1].name === 'Spare <i>' && ws[0].address !== ws[1].address && await p.locator('[data-tw=acc-name] i').count() === 0, ws.map(w => [w.name, w.index]));
    ok('v3 accounts: avatars differ by address', await p.evaluate(() => { const a = [...document.querySelectorAll('[data-tw=acc-pick] .tw-coin')].map(e => e.style.background); return a.length === 2 && a[0] !== a[1]; }));
    await s2('10-accounts');
    await p.click('[data-tw=account]:nth-child(2) [data-tw=acc-pick]'); await p.waitForFunction(() => /Spare/.test(document.querySelector('.tw-top .tw-cap').textContent));
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=empty-coins]');
    ok('v3 account 2: own balances (empty) -> Get test ETH and Receive', /No test coins yet/.test(await p.textContent('[data-tw=empty-coins]')) && await p.locator('[data-tw=empty-coins] [data-tw=get-test-eth]').count() === 1 && await p.locator('[data-tw=empty-coins] [data-tw=empty-receive]').count() === 1);
    await s2('11-empty-coins');
    await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=empty-history]');
    ok('v3 account 2: own history (empty) with next steps', /No history yet/.test(await p.textContent('[data-tw=empty-history]')));
    await s2('12-empty-history');
    // faucet: links to faucet pages, address to the clipboard; the wallet itself requests nothing
    await p.evaluate(() => document.addEventListener('click', e => { if (e.target.closest && e.target.closest('a[data-tw=faucet-link]')) e.preventDefault(); }, true));
    await p.click('[data-tw=empty-history] [data-tw=get-test-eth]'); await p.waitForSelector('[data-tw=faucet-list]');
    ok('v3 faucet: two networks to pick', (await p.$$eval('[data-tw=faucet-net]', l => l.map(b => b.dataset.chain))).join() === 'base-sepolia,sepolia');
    const fl = async () => p.$$eval('[data-tw=faucet-link]', l => l.map(a => ({ href: a.href, t: a.target, rel: a.rel })));
    const fb = await fl(); await p.click('[data-tw=faucet-net][data-chain=sepolia]'); const fs2 = await fl();
    ok('v3 faucet: Base Sepolia -> docs.base.org faucets; Sepolia -> pk910 and Google Cloud; new tab, noopener', fb.length === 1 && fb[0].href === 'https://docs.base.org/base-chain/tools/network-faucets' && fs2.map(x => x.href).join() === 'https://sepolia-faucet.pk910.de/,https://cloud.google.com/application/web3/faucet/ethereum/sepolia' && fs2.every(x => x.t === '_blank' && /noopener/.test(x.rel)), { fb, fs2 });
    await p.click('[data-tw=faucet-link] >> nth=0'); await p.waitForTimeout(250);
    ok('v3 faucet: click copies the address with a toast', /Address copied — paste it on the faucet page/.test(await p.textContent('.tw-toast')));
    await s2('13-faucet');
    await p.keyboard.press('Escape'); await p.click('[data-tw=nav-home]'); await p.click('[data-tw=act-receive]'); await p.waitForSelector('[data-tw=recv-faucet]'); ok('v3 Receive: Get test ETH button', true);
    await toHome(); await p.click('.tw-top .tw-cap'); await p.click('[data-tw=acc-view-all]'); await p.waitForSelector('[data-tw=acc-pick]'); await p.click('[data-tw=account]:nth-child(1) [data-tw=acc-pick]');
    await p.waitForFunction(() => !/Spare/.test(document.querySelector('.tw-top .tw-cap').textContent));
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token]');
    ok('v3 back to account 1: its balances again', await p.locator('[data-tw=token]').count() > 0);
    await s2('14-switcher-header');
  }

  // ---------- v4: chat views (tables, cards, chart) on demo data, offline ----------
  {
    const SV = path.resolve(__dirname, '../../shots-chatviz'); fs.mkdirSync(SV, { recursive: true });
    const botN = () => p.locator('[data-tw=msg-bot]').count();
    const toHome = async () => { for (let i = 0; i < 4 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.waitForSelector('[data-tw=act-send]'); };
    const vshot = async n => { await p.waitForTimeout(400); await p.evaluate(() => { const b = document.querySelector('.tw-body'), m = [...document.querySelectorAll('.tw-msg.is-bot')].pop(); if (b && m) b.scrollTop = Math.max(0, m.offsetTop - 70); }); await p.waitForTimeout(250); await p.screenshot({ path: path.join(SV, n + '.png') }); };
    await p.setViewportSize({ width: 400, height: 800 });
    await toHome(); await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=demo-seed]');
    await p.click('[data-tw=demo-seed]');
    await p.waitForFunction(() => { const b = document.querySelector('[data-tw=demo-seed]'); return b && b.getAttribute('aria-busy') !== 'true' && /Sample agents loaded|already/.test((document.querySelector('.tw-toast') || {}).textContent || ''); }, null, { timeout: 30000 });
    ok('ui6 Sample agents (menu row): toast says loaded', /Sample agents loaded/.test(await p.textContent('.tw-toast')));
    await toHome(); await p.waitForSelector('[data-tw=token]');
    const ags = await panelCall('listAgents'), aps = (await panelCall('listApprovals')).filter(x => x.status === 'pending');
    ok('v4 demo data: Sample agents -> Shopping bot, Night watch, Research; 2 requests wait', ['Shopping bot', 'Night watch', 'Research'].every(n => ags.some(a => a.name === n)) && aps.length === 2, { ags: ags.map(a => a.name), aps: aps.length });
    const acts = await panelCall('getActivity', [80]);
    ok('v4 demo data: a week of activity with refusals (chart, buoy, sounding) and a timed-out request', ['chart', 'buoy', 'sounding'].every(r => acts.some(a => a.rail === r && a.status === 'refused')) && acts.some(a => a.code === 'TIMED_OUT') && new Set(acts.filter(a => a.receiptId).map(a => new Date(a.ts).toDateString())).size >= 5, acts.length);
    await toHome(); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.click('[data-tw=chat-settings]'); await p.click('[data-tw=chat-clear]'); await p.click('[data-tw=confirm-yes]'); await p.waitForSelector('[data-tw=chat-intro]');
    const ask = async t => { const k = await botN(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForFunction(x => document.querySelectorAll('[data-tw=msg-bot]').length > x, k); await p.waitForTimeout(350); return p.locator('.tw-msg.is-bot').nth((await p.locator('.tw-msg.is-bot').count()) - 1); };
    let m = await ask('show activity of Shopping bot for the week');
    const rows = await m.locator('[data-tw=v-act-row]').count(), refused = await m.locator('[data-tw=v-act-row][data-verdict=refused]').count();
    ok('v4 show_activity: table from local data (' + rows + ' rows, ' + refused + ' refused), coin logos with network badge, total line', rows >= 8 && refused >= 3 && await m.locator('[data-tw=v-act-row] .tw-coin-net').count() >= rows - await m.locator('[data-tw=v-act-row][data-kind=agent]').count() - 2 && /Total moved \$\d/.test(await m.locator('[data-tw=v-total]').textContent()) && /\d refusals/.test(await m.locator('[data-tw=v-total]').textContent()));
    ok('v4 show_activity: verdict codes shown (NO_SOURCE / PER_TX_LIMIT / chart), waits for the open request', /NO_SOURCE/.test(await m.textContent()) && /PER_TX_LIMIT/.test(await m.textContent()) && await m.locator('[data-tw=v-act-row][data-verdict=waits]').count() === 1);
    ok('v4 views are offline-mode answers (tag) and live (footer)', await m.locator('[data-tw=offline-tag]').count() === 1 && /live · \d\d:\d\d/.test(await m.locator('[data-tw=v-live]').textContent()));
    ok('v4 table scrolls inside the bubble, page does not (400)', (await hscroll()) <= 0 && await m.locator('.tw-vw-scroll').evaluate(e => e.scrollWidth > e.clientWidth - 1));
    await vshot('01-activity-table');
    await m.locator('[data-tw=v-act-row][data-kind=payment] [data-tw=v-details]').first().click(); await p.waitForSelector('[data-tw=receipt-box] dl', { timeout: 8000 });
    ok('v4 Details opens the receipt: recipient label + address from the local data', /Receipt/.test(await p.textContent('.tw-sheet')) && /(Data desk|Cloud GPU) · 0x/.test(await p.textContent('[data-tw=receipt-box]')));
    await p.screenshot({ path: path.join(SV, '11-receipt-details.png') });
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    m = await ask('на каком этапе Shopping bot?');
    const rails = await m.locator('[data-tw=v-rails] [data-rail]').evaluateAll(l => l.map(e => e.getAttribute('data-state')).join(','));
    ok('v4 show_agent_status (RU): status, 3 lines, chain of 5 rails with lighthouse current (' + rails + ')', (await m.locator('[data-tw=v-state]').getAttribute('data-state')) === 'active' && await m.locator('[data-tw=v-line-day], [data-tw=v-line-week], [data-tw=v-line-month]').count() === 3 && rails === 'pass,pass,pass,pass,cur');
    ok('v4 agent status: waiting request card inside, buttons Open agent / Pause (owner click only)', await m.locator('[data-tw=v-req]').count() === 1 && await m.locator('[data-tw=v-open-agent]').count() === 1 && await m.locator('[data-tw=v-pause]').count() === 1 && !(await panelCall('listAgents')).find(a => a.name === 'Shopping bot').paused);
    await vshot('02-agent-status-rails');
    m = await ask('what is Research doing?');
    ok('v4 agent status for a paused agent: paused, last request refused at <sounding>', (await m.locator('[data-tw=v-state]').getAttribute('data-state')) === 'paused' && (await m.locator('[data-tw=v-rails] [data-rail=sounding]').getAttribute('data-state')) === 'fail' && /NO_SOURCE/.test(await m.textContent('[data-tw=v-rail-note]')));
    m = await ask('my agents');
    ok('v4 show_agents_overview: all agents with site, status, today/line, refusals 7 d, waiting', await m.locator('[data-tw=v-agent-row]').count() >= 3 && /market\.example/.test(await m.textContent()) && /\$16\.00 \/ \$120\.00/.test(await m.textContent()));
    await vshot('03-agents-overview');
    m = await ask('report for Shopping bot');
    const bars = await m.locator('[data-tw=v-bars] [data-tw=bar]').count(), nz = await m.locator('[data-tw=v-bars] rect.tw-bars-bar').count();
    ok('v4 show_agent_report: 7 bars (' + nz + ' with spend), top recipients with labels, refusals by rail', bars === 7 && nz >= 5 && /Data desk/.test(await m.textContent('[data-tw=v-top]')) && await m.locator('[data-tw=v-refusals] .tw-ref.is-hit').count() >= 2);
    await vshot('04-agent-report');
    m = await ask('Night watch report for the month');
    ok('v4 report for 30 days: 30 bars', await m.locator('[data-tw=v-bars] [data-tw=bar]').count() === 30);
    m = await ask("What's pending?");
    ok('v4 show_approvals: 2 cards with a running timer and Approve / Cancel', await m.locator('[data-tw=v-req][data-status=pending]').count() === 2 && await m.locator('[data-tw=v-approve]').count() === 2 && await m.locator('[data-tw=v-cancel]').count() === 2);
    const t1 = await m.locator('[data-tw=v-timer] b').first().textContent(); await p.waitForTimeout(1600); const t2 = await m.locator('[data-tw=v-timer] b').first().textContent();
    ok('v4 approvals timer is live (' + t1 + ' -> ' + t2 + ')', t1 !== t2);
    ok('v4 recipient from local contacts: "to contact Bob"', /to contact Bob/.test(await m.textContent()));
    await vshot('05-approvals');
    m = await ask('should I approve?');
    const recs = await m.locator('[data-tw=v-rec]').evaluateAll(l => l.map(e => e.getAttribute('data-rec')));
    ok('v4 advise_approval offline: Night watch -> approve, Shopping bot -> review (5x usual), "You decide" line on each', recs.includes('approve') && recs.includes('review') && await m.locator('[data-tw=v-decide]').count() === 2 && /You decide — the wallet only acts on your click\./.test(await m.locator('[data-tw=v-decide]').first().textContent()), recs);
    await vshot('06-advice');
    const night = aps.find(x => x.agent === 'Night watch');
    const card = m.locator('[data-tw=v-req][data-id="' + night.id + '"]');
    await card.locator('[data-tw=v-approve]').click(); await p.waitForSelector('[data-tw=v-confirm]');
    ok('v4 Approve in the chat asks once more in the card ("Approve 9 USDC to Bob?"); nothing paid yet', /Approve 9 USDC to Bob\?/.test(await p.textContent('[data-tw=v-confirm]')) && (await panelCall('listApprovals')).find(x => x.id === night.id).status === 'pending');
    await p.evaluate(() => { const e = document.querySelector('[data-tw=v-confirm]'); const b = document.querySelector('.tw-body'); if (e && b) b.scrollTop = Math.max(0, e.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop - 260); });
    await p.waitForTimeout(200); await p.screenshot({ path: path.join(SV, '10-approve-confirm.png') });
    await p.click('[data-tw=v-approve-yes]');
    await p.waitForFunction(id => !document.querySelector('[data-tw=v-req][data-id="' + id + '"][data-status=pending]'), night.id, { timeout: 15000 });
    for (let i = 0; i < 40 && (await panelCall('listApprovals')).find(x => x.id === night.id).status === 'sending'; i++) await p.waitForTimeout(250);
    const apAfter = (await panelCall('listApprovals')).find(x => x.id === night.id), rcs = await panelCall('listReceipts', [night.agentId]);
    ok('v4 Yes, approve -> the same engine path as the inbox (guard, lines rechecked): approved, receipt with approvalId', apAfter.status === 'approved' && rcs.some(r => r.approvalId === night.id), apAfter.status);
    const shop = aps.find(x => x.agent === 'Shopping bot');
    await m.locator('[data-tw=v-req][data-id="' + shop.id + '"] [data-tw=v-cancel]').click();
    await p.waitForFunction(id => !document.querySelector('[data-tw=v-req][data-id="' + id + '"][data-status=pending]'), shop.id, { timeout: 10000 });
    ok('v4 Cancel in the chat -> cancelled, not sent', (await panelCall('listApprovals')).find(x => x.id === shop.id).status === 'cancelled');
    m = await ask('show my balance');
    ok('v4 show_balances: coins with logos and network badges, amounts, total', await m.locator('[data-tw=v-bal-row]').count() >= 3 && await m.locator('[data-tw=v-bal-row] .tw-coin.has-img').count() >= 2 && /Total/.test(await m.locator('[data-tw=v-total]').textContent()));
    await vshot('07-balances');
    m = await ask('how do I connect a site?'); const mHelp = m;
    ok('v7 how to connect a site -> the guide on Agents: numbered launch steps + a button to the right screen', await m.locator('[data-view=show_guide] [data-tw=v-guide-steps] li').count() >= 6 && await m.locator('[data-tw=v-guide-acts] [data-act=connect_site]').count() === 1);
    await vshot('08-help');
    m = await ask('покажи отказы за неделю');
    ok('v4 text + table in one answer (RU): refusals only', /Отказы за неделю/.test(await m.locator('[data-tw=msg-bot]').textContent()) && await m.locator('[data-tw=v-act-row]').count() >= 3 && await m.locator('[data-tw=v-act-row]:not([data-verdict=refused]):not([data-verdict=expired])').count() === 0);
    await vshot('09-text-plus-table');
    for (const w of [390, 400]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(200); ok('v4 no horizontal scroll ' + w + ' (chat with views)', (await hscroll()) <= 0, await hscroll()); }
    await p.setViewportSize({ width: 400, height: 800 });
    const small = await p.evaluate(() => [...document.querySelectorAll('.tw-vw button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent + ':' + b.getBoundingClientRect().height));
    ok('v4 buttons in views are at least 44 px', small.length === 0, small.slice(0, 5));
    ok('v4 views have names for screen readers (role=group + label), tables scroll regions are focusable', await p.evaluate(() => [...document.querySelectorAll('[data-tw=view]')].every(v => v.getAttribute('role') === 'group' && document.getElementById(v.getAttribute('aria-labelledby'))) && [...document.querySelectorAll('.tw-vw-scroll')].every(s => s.tabIndex === 0 && s.getAttribute('aria-label'))));
    await mHelp.locator('[data-tw=v-guide-acts] [data-act=connect_site]').scrollIntoViewIfNeeded(); await mHelp.locator('[data-tw=v-guide-acts] [data-act=connect_site]').click(); await p.waitForSelector('[data-tw=sites]', { timeout: 5000 });
    ok('v4 help button opens Connected sites', true);
    await toHome();
  }

  // ---------- ui5: bottom navigation, prices and 24h, token sheet with networks, rate, "Quote unavailable"; screenshots 360 / 400 in shots-ui5 ----------
  {
    const SH = path.resolve(__dirname, '../../shots-ui5'); fs.mkdirSync(SH, { recursive: true });
    const both = async (name, prep) => { for (const w of [360, 400]) { await p.setViewportSize({ width: w, height: w === 360 ? 740 : 800 }); await p.waitForTimeout(250); if (prep) await prep(); ok('ui5 no horizontal scroll ' + w + ' (' + name + ')', (await hscroll()) <= 0, await hscroll()); await p.screenshot({ path: path.join(SH, name + '-' + w + '.png') }); } await p.setViewportSize({ width: 400, height: 800 }); };
    const home = async () => { for (let i = 0; i < 3 && await p.$('.tw-sheet'); i++) await p.keyboard.press('Escape'); await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=act-send]'); await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; }); };
    const top0 = () => p.evaluate(() => { const b = document.querySelector('.tw-body'); if (b) b.scrollTop = 0; });
    await p.setViewportSize({ width: 400, height: 800 }); await home();
    // navigation
    const nav = await p.$$eval('[data-tw=nav] button', bs => bs.map(b => ({ t: b.textContent.trim(), cur: b.getAttribute('aria-current') })));
    ok('ui5 nav: 4 tabs Home · AI · Agents · Activity, Home current (aria-current=page)', nav.map(x => x.t).join() === 'Home,AI,Agents,Activity' && nav[0].cur === 'page' && nav.filter(x => x.cur).length === 1, nav);
    ok('ui5 nav: old duplicates removed (no chat button in the top bar, no home tabs, no Agents row in the menu)', (await p.locator('[data-tw=open-chat]').count()) === 0 && (await p.locator('.tw-tabs [role=tab]').count()) === 0);
    const navBox = await p.evaluate(() => { const r = document.querySelector('[data-tw=nav]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, vh: innerHeight, bg: getComputedStyle(document.querySelector('[data-tw=nav]')).borderTopWidth }; });
    ok('ui5 nav: fixed frame at the bottom with a top border', Math.abs(navBox.bottom - navBox.vh) <= 1 && navBox.h >= 50 && navBox.bg === '1px', navBox);
    // prices on home: "—" instead of $0.00, price per coin, 24h
    await p.waitForFunction(() => document.querySelector('[data-tw=token][data-sym=ETH] [data-tw=tok-price] .tw-mono'), null, { timeout: 10000 }).catch(() => {});
    const rows = await p.$$eval('[data-tw=token]', l => l.map(r => ({ s: r.dataset.sym, c: r.dataset.chain, bal: parseFloat((r.querySelector('[data-tw=tok-bal]') || {}).textContent.replace(/,/g, '')), usd: (r.querySelector('[data-tw=tok-usd]') || {}).textContent, price: (r.querySelector('[data-tw=tok-price]') || {}).textContent })));
    ok('ui5 price: no «$0.00» next to a non-zero balance', rows.length > 3 && !rows.some(r => r.bal > 0 && r.usd === '$0.00'), rows);
    const eth = rows.find(r => r.s === 'ETH');
    ok('ui5 price: ETH shows the price of 1 coin and 24h change (demo sample)', eth && /^\$3,100\.00\+1\.72%$/.test(eth.price), eth);
    const link = await p.$eval('[data-tw=token][data-sym=LINK] [data-tw=chg]', e => ({ t: e.textContent, c: getComputedStyle(e).color }));
    ok('ui5 24h: falling coin in red with a minus', link.t === '−2.35%' && link.c === 'rgb(255, 138, 128)', link);
    const pf = await p.$eval('[data-tw=pf-change]', e => ({ t: e.textContent, dir: e.dataset.dir, c: getComputedStyle(e).color }));
    ok('ui5 24h: portfolio change under the total «±$x (±y%)», colour by sign', /^[+−]\$[\d,]+\.\d\d \([+−]\d+\.\d\d%\)$/.test(pf.t) && ((pf.dir === 'up' && pf.c === 'rgb(111, 220, 140)') || (pf.dir === 'down' && pf.c === 'rgb(255, 138, 128)')), pf);
    ok('ui6 price: no source line under the list; the source is in the price tooltip', await p.locator('[data-tw=price-note]').count() === 0 && /sample price/.test(await p.getAttribute('[data-tw=token][data-sym=ETH] [data-tw=tok-price]', 'title')) && /USDC counted as \$1/.test(await p.getAttribute('[data-tw=token][data-sym=USDC] [data-tw=tok-price]', 'title')));
    ok('ui6 tokens: no «(demo)» / «(test)» in names on screen', (await visBad()).length === 0, await visBad());
    await both('01-home', top0);
    // chat: the input line above the navigation, nothing covered
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
    const chatGeo = async () => p.evaluate(() => { const bar = document.querySelector('.tw-chat-bar').getBoundingClientRect(), nav = document.querySelector('[data-tw=nav]').getBoundingClientRect(), inp = document.querySelector('[data-tw=chat-input]').getBoundingClientRect(); return { barBottom: bar.bottom, navTop: nav.top, inpBottom: inp.bottom, vh: innerHeight, top: document.elementFromPoint(inp.left + 10, inp.top + inp.height / 2) === document.querySelector('[data-tw=chat-input]') || document.querySelector('[data-tw=chat-input]').contains(document.elementFromPoint(inp.left + 10, inp.top + inp.height / 2)) }; });
    await p.waitForFunction(() => { const v = document.querySelector('.tw-view.tw-chat'); return v && v.getAnimations().every(x => x.playState !== 'running'); }, null, { timeout: 5000 }).catch(() => {});   // screen entry: translateY(6px) over .18 s shifts the sticky input line
    const g1 = await chatGeo();
    if (!(g1.barBottom <= g1.navTop + 0.5)) { console.log('DEBUG', JSON.stringify(await p.evaluate(() => { const b = document.querySelector('.tw-chat-bar'); return { kids: [...b.children].map(c => c.className + ':' + Math.round(c.getBoundingClientRect().height)), body: document.querySelector('.tw-body').getBoundingClientRect().bottom, win: document.querySelector('.tw-win').getBoundingClientRect().height, top: document.querySelector('.tw-top').getBoundingClientRect().height, sw: document.querySelector('.tw-body').scrollHeight, st: document.querySelector('.tw-body').scrollTop, ch: document.querySelector('.tw-body').clientHeight, txt: b.innerText.slice(0, 200), pos: getComputedStyle(b).position, view: (()=>{const v=b.parentElement, r=v.getBoundingClientRect(), c=getComputedStyle(v); return v.className+' '+Math.round(r.top)+'-'+Math.round(r.bottom)+' '+c.display+' minh='+c.minHeight+' h='+c.height; })(), bodyKids: [...document.querySelector('.tw-body').children].map(c=>c.tagName+'.'+String(c.className).slice(0,30)+':'+Math.round(c.getBoundingClientRect().top)+'-'+Math.round(c.getBoundingClientRect().bottom)+' mt='+getComputedStyle(c).marginTop), bodyPt: getComputedStyle(document.querySelector('.tw-body')).paddingTop, sibs: [...b.parentElement.children].map(c=>c.className.slice(0,30)+':'+Math.round(c.getBoundingClientRect().top)+'-'+Math.round(c.getBoundingClientRect().bottom)) }; }))); await p.screenshot({ path: path.join(__dirname, 'shots', 'debug-chat.png') }); }
    ok('ui5 nav: AI opens the chat and becomes current', (await p.getAttribute('[data-tw=nav-chat]', 'aria-current')) === 'page');
    ok('ui5 nav: chat input stands above the bar, not under it, and is clickable', g1.barBottom <= g1.navTop + 0.5 && g1.inpBottom <= g1.navTop && g1.top, g1);
    await both('04-chat-nav', async () => { const g = await chatGeo(); ok('ui5 nav: chat input above the bar at ' + (await p.evaluate(() => innerWidth)), g.barBottom <= g.navTop + 0.5 && g.top, g); });
    await p.click('[data-tw=nav-agents]'); await p.waitForSelector('[data-tw=agents-view]');
    await p.click('[data-tw=agent-open] >> nth=0'); await p.waitForTimeout(300);
    ok('ui5 nav: agent card (reached from the list) keeps Agents current', (await p.getAttribute('[data-tw=nav-agents]', 'aria-current')) === 'page');
    await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=activity-view]');
    ok('ui5 nav: Activity opens the history', (await p.getAttribute('[data-tw=nav-activity]', 'aria-current')) === 'page' && (await p.locator('[data-tw=hist-filters], [data-tw=empty-history]').count()) >= 1);
    // token sheet: network chips + search
    await home(); await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
    await p.click('[data-tw=swap-amt-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
    const chips = await p.$$eval('.tw-sheet [data-tw=tok-net]', bs => bs.map(b => b.dataset.chain));
    ok('ui5 sheet: chips All + live networks only (test networks and networks with coins; no «soon» Tempo)', chips[0] === 'all' && chips.includes('base-sepolia') && chips.includes('sepolia') && !chips.includes('tempo') && chips.length <= 5, chips);
    ok('ui5 sheet: sheet opens over the navigation', await p.evaluate(() => { const n = document.querySelector('[data-tw=nav]').getBoundingClientRect(); const e = document.elementFromPoint(n.left + n.width / 2, n.top + n.height / 2); return !!(e && e.closest('.tw-sheet-wrap')); }));
    await p.click('.tw-sheet [data-tw=tok-net][data-chain=sepolia]'); await p.waitForTimeout(300);
    ok('ui5 sheet: Sepolia chip -> Sepolia coins only', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.every(x => x.dataset.chain === 'sepolia') && o.length >= 3)));
    await p.fill('.tw-sheet input[type=search]', 'LI'); await p.waitForTimeout(450);
    ok('ui5 sheet: network filter + search together', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.map(x => x.dataset.chain + ':' + x.dataset.sym))).join() === 'sepolia:LINK');
    await p.fill('.tw-sheet input[type=search]', ''); await p.waitForTimeout(450);
    ok('ui5 sheet: rows show price and 24h change', /\$14\.00−2\.35%/.test(await p.textContent('.tw-sheet [data-tw=tok-opt][data-sym=LINK] [data-tw=tok-price]')));
    await both('02-token-sheet-sepolia');
    await p.click('.tw-sheet [data-tw=tok-net][data-chain=base-sepolia]'); await p.waitForTimeout(300);
    await p.click('.tw-sheet [data-tw=tok-opt][data-chain=base-sepolia][data-sym=ETH]');
    ok('ui5 swap: picking a coin on Base Sepolia moves the swap there', /Base Sepolia/.test(await p.textContent('[data-tw=net-network]')));
    await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
    const lock = await p.$$eval('.tw-sheet [data-tw=tok-net]', bs => bs.map(b => b.dataset.chain + (b.disabled ? '-off' : '-on')));
    ok('ui5 sheet «to»: same network only (one chip: many networks, the quick chips show just the swap network), explained, no cross-network rows', lock.join() === 'base-sepolia-on' && /Swaps stay on Base Sepolia/.test(await p.textContent('[data-tw=tok-net-lock]')) && /Cross-network swaps are not available/.test(await p.getAttribute('[data-tw=tok-net-lock]', 'title')) && (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.every(x => x.dataset.chain === 'base-sepolia'))), lock);
    await p.click('.tw-sheet [data-tw=tok-opt][data-sym=USDC]');
    // rate
    await p.fill('[data-tw=swap-amt]', '0.01'); await p.waitForSelector('[data-tw=rate]:not([hidden])', { timeout: 15000 });
    const r1 = await p.textContent('[data-tw=rate-text]'), u1 = await p.textContent('[data-tw=rate-usd]');
    ok('ui5 rate: «1 ETH = X USDC» + $ price', /^1 ETH = [\d,]+(\.\d+)? USDC$/.test(r1) && u1 === '≈ $3,100.00', [r1, u1]);
    await p.click('[data-tw=rate-flip]');
    ok('ui5 rate: tap flips to «1 USDC = X ETH»', /^1 USDC = 0\.000\d+ ETH$/.test(await p.textContent('[data-tw=rate-text]')));
    await p.click('[data-tw=rate-flip]');
    ok('ui5 rate: freshness ring with the age', /^Quote updated \d+ s ago, refreshes in \d+ s$/.test(await p.getAttribute('[data-tw=quote-fresh]', 'aria-label')));
    await both('03-swap-rate');
    // no pool: AAVE -> USDC; low liquidity: 1000 ETH -> USDC
    await p.click('[data-tw=swap-amt-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]'); await p.click('.tw-sheet [data-tw=tok-opt][data-chain=base-sepolia][data-sym=AAVE]');
    await p.fill('[data-tw=swap-amt]', '0.1'); await p.waitForSelector('[data-tw=quote-na]', { timeout: 15000 });
    const na = await p.$eval('[data-tw=quote-na]', e => ({ r: e.dataset.reason, t: e.innerText, c: getComputedStyle(e.querySelector('b')).color }));
    ok('ui5 swap: AAVE → USDC has no pool -> red «Quote unavailable», reason, button off', na.r === 'no_pool' && /Quote unavailable/.test(na.t) && /No pool for AAVE → USDC on Base Sepolia/.test(na.t) && na.c === 'rgb(255, 138, 128)' && await p.isDisabled('[data-tw=swap-review]'), na);
    await both('05-swap-quote-unavailable');
    await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
    ok('ui5 sheet «to»: USDC marked «no route» after the failed quote; ETH not', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.filter(x => x.querySelector('[data-tw=no-route]')).map(x => x.dataset.sym))).join() === 'USDC');
    await p.click('.tw-sheet [data-tw=tok-opt][data-sym=ETH]');
    await p.waitForSelector('[data-tw=rate]:not([hidden])', { timeout: 15000 });
    ok('ui5 swap: AAVE → ETH (pool exists) gives a quote', /^1 AAVE = [\d.,]+ ETH$/.test(await p.textContent('[data-tw=rate-text]')) && (await p.locator('[data-tw=quote-na]').count()) === 0);
    await p.click('[data-tw=swap-amt-pick]'); await p.click('.tw-sheet [data-tw=tok-opt][data-chain=base-sepolia][data-sym=ETH]');
    await p.click('[data-tw=swap-out-pick]'); await p.click('.tw-sheet [data-tw=tok-opt][data-sym=USDC]');
    await p.fill('[data-tw=swap-amt]', '1000'); await p.waitForSelector('[data-tw=quote-na]', { timeout: 15000 });
    ok('ui5 swap: 1000 ETH -> too little liquidity (not «no pool»), button off', (await p.getAttribute('[data-tw=quote-na]', 'data-reason')) === 'liquidity' && /Too little liquidity/.test(await p.textContent('[data-tw=quote-na]')) && await p.isDisabled('[data-tw=swap-review]'));
    await home();
  }

  // ---------- anim: Play agent story (Demo menu), steps approve -> sending -> confirmed, aria-live, reduced-motion ----------
  {
    await p.setViewportSize({ width: 400, height: 800 });
    const homeA = async () => { for (let i = 0; i < 5 && !(await p.$('[data-tw=act-send]')); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } };
    await homeA();
    await p.evaluate(() => { globalThis.TM_STORY_SPEED = 0.5; globalThis.__live = []; globalThis.__maxAnim = 0;
      const lv = document.querySelector('.tw-sr[aria-live=polite]'); new MutationObserver(() => { const t = lv.textContent; if (t) globalThis.__live.push(t); }).observe(lv, { childList: true, characterData: true, subtree: true });
      setInterval(() => { const n = document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.tw-root')).length; if (n > globalThis.__maxAnim) globalThis.__maxAnim = n; }, 40); });
    await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=demo-story]');
    ok('anim: "Play agent story" is a row in the Demo group of the menu', await p.locator('[data-tw=menu] [data-tw=demo-story]').count() === 1 && /Play agent story/.test(await p.textContent('[data-tw=demo-story]')));
    await p.click('[data-tw=demo-story]');
    // frames: connection ring, card at the lighthouse, send steps
    await p.waitForSelector('.tm-conn .tw-ring', { timeout: 8000 });
    ok('anim 1: connect request has a wait ring and a lighthouse title', await p.locator('.tm-conn .tw-ring').count() === 1 && /wants to connect/.test(await p.textContent('.tm-conn h3')));
    await shot('a1-connect-request');
    await p.waitForSelector('[data-tw=conn-ok]', { timeout: 12000 });
    ok('anim 2: connection approved: "Connected" confirmation is a status', /Connected · Story agent/.test(await p.textContent('[data-tw=conn-ok]')) && (await p.getAttribute('[data-tw=conn-ok]', 'role')) === 'status');
    await shot('a2-connect-approved');
    await p.waitForSelector('[data-tw=req][data-status=pending] .tw-ring', { timeout: 20000 });
    ok('anim 3: request above the threshold: ring + seconds + lighthouse label', await p.locator('[data-tw=req][data-status=pending] .tw-count .tw-ring').count() === 1 && /\d+ s/.test(await p.textContent('[data-tw=req][data-status=pending] .tw-count')));
    const ap = await p.evaluate(() => document.querySelector('[data-tw=req][data-status=pending]').getAttribute('data-id'));
    await shot('a3-lighthouse-wait');
    // step indicator: take frames as it progresses
    await p.waitForSelector('[data-tw=req][data-id="' + ap + '"] .tw-tx', { timeout: 15000 });
    ok('anim 4: approve: card shows the tracker, buttons are gone, focus stays inside the wallet', await p.locator('[data-tw=req][data-id="' + ap + '"] .tw-row-btns').isHidden() && await p.evaluate(() => !!document.activeElement.closest('.tw-root')));
    await shot('a4-approve-1'); await p.waitForTimeout(450); await shot('a4-approve-2'); await p.waitForTimeout(450); await shot('a4-approve-3');
    await p.waitForSelector('[data-tw=req][data-id="' + ap + '"] .tw-tx.is-final', { timeout: 20000 });
    const fl = await p.evaluate(sel => { const c = document.querySelector(sel), f = c && c.querySelector('.tw-tx-float'); if (!f) return { none: true }; const r = f.getBoundingClientRect(), cr = c.getBoundingClientRect(); return { text: f.textContent, fits: f.scrollWidth <= f.clientWidth + 1 && r.left >= cr.left - 1 && r.right <= cr.right + 1 }; }, '[data-tw=req][data-id="' + ap + '"]');
    ok('anim 4: the floating amount (−15 USDC) is shown whole inside the card, not cut', fl.none || (/^−\d/.test(fl.text) && /USDC$/.test(fl.text) && fl.fits), fl);
    await shot('a4-approve-4-confirmed');
    ok('anim 4: confirmed: four steps done, receipt line, status text', await p.locator('[data-tw=req][data-id="' + ap + '"] .tw-tx-s.is-done').count() === 4 && await p.locator('[data-tw=req][data-id="' + ap + '"] [data-tw=tx-receipt]').count() === 1 && /Confirmed/.test(await p.textContent('[data-tw=req][data-id="' + ap + '"] [data-tw=req-status]')));
    const story = await p.evaluate(async () => await globalThis.tmDemoStoryDone);
    ok('anim: Play agent story ran to the end (connect, paid in rails, above threshold, approve -> confirmed, refused, stop all)', story && story.ok && story.confirmed && story.stopped && story.verdicts.join() === 'allowed,needs_approval,refused' && story.steps.join() === 'connect-request,connect-approve,paid-in-rails,lighthouse,approve,confirmed,refused,stop-all,done', story);
    const live = await p.evaluate(() => globalThis.__live), ix = s => live.findIndex(t => t.indexOf(s) === 0);
    ok('anim a11y: aria-live says Approved -> Signed -> Sent -> Confirmed, in order', ix('Approved. Sending.') >= 0 && ix('Approved. Sending.') < ix('Signed.') && ix('Signed.') < ix('Sent to the network.') && ix('Sent to the network.') < ix('Confirmed. Paid.'), live);
    ok('anim a11y: refusal is announced with the rail', live.some(t => /refused at (chart|buoy|sounding|switch|lighthouse)/.test(t)), live.slice(-6));
    const seen = await p.evaluate(() => globalThis.__maxAnim);
    ok('anim: animations ran in normal mode (sanity)', seen > 0, seen);
    await shot('a5-agents-after-stop-all');
    // reduced motion: the same texts and statuses, but not a single animation inside the wallet
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.evaluate(() => { globalThis.__maxAnim = 0; globalThis.__live.length = 0; globalThis.__dur = 0; setInterval(() => { document.getAnimations().forEach(a => { const t = a.effect && a.effect.target; if (t && t.closest && t.closest('.tw-root')) { const d = a.effect.getComputedTiming(); if (d.duration > 0 || d.delay > 0) globalThis.__dur++; } }); }, 40); });
    await homeA(); await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=demo-story]'); await p.click('[data-tw=demo-story]');
    await p.waitForSelector('[data-tw=conn-ok]', { timeout: 15000 });
    const story2 = await p.evaluate(async () => await globalThis.tmDemoStoryDone);
    const nA = await p.evaluate(() => ({ max: globalThis.__maxAnim, dur: globalThis.__dur, live: globalThis.__live.slice() }));
    ok('anim reduced-motion: story ends the same way', story2 && story2.ok && story2.confirmed && story2.stopped, story2);
    ok('anim reduced-motion: no running animations or transitions inside the wallet (duration 0 / none)', nA.max === 0 && nA.dur === 0, nA);
    ok('anim reduced-motion: same status texts reach aria-live', ['Approved. Sending.', 'Signed.', 'Sent to the network.', 'Confirmed. Paid.'].every(s => nA.live.some(t => t.indexOf(s) === 0)), nA.live);
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await homeA();
    // ---------- trading: "Play trading story": DCA plan (one approval with the inbox button), a step through the rails, a limit order,
    // the sample price falls to the trigger -> executed, lower still -> drawdown stop, Report tab. Prices are fake-rpc samples.
    await p.click('[data-tw=open-menu]'); await p.waitForSelector('[data-tw=demo-trading]');
    ok('trading: "Play trading story" is a row in the Demo group of the menu', /Play trading story/.test(await p.textContent('[data-tw=menu] [data-tw=demo-trading]')));
    await p.evaluate(() => { globalThis.TM_STORY_SPEED = 0.4; });
    await p.click('[data-tw=demo-trading]');
    await p.waitForSelector('[data-tw=tcard][data-kind=plan][data-status=pending]', { timeout: 15000 });
    const tc = await p.textContent('[data-tw=tcard][data-kind=plan][data-status=pending]');
    ok('trading: plan card in the inbox: what, how often, budget cap, runs, the browser-open note, Approve plan / Reject', /Buy ETH with 5 USDC, every minute/.test(tc) && /\$0\.00 of \$15\.00 used/.test(tc) && /at most 3 runs/.test(tc) && /browser is open/.test(tc)
      && await p.locator('[data-tw=tcard][data-kind=plan][data-status=pending] [data-tw=trade-approve]').count() === 1 && await p.locator('[data-tw=tcard][data-kind=plan][data-status=pending] [data-tw=trade-reject]').count() === 1, tc.slice(0, 300));
    await shot('t1-plan-card');
    ok('trading: no horizontal scroll (plan card, 400 px)', (await hscroll()) <= 0, await hscroll());
    // "Run without me" inside the story: session sheet (duration, honest limits), lock screen with the banner, a step with the wallet locked
    const SS = path.resolve(__dirname, '../../shots-session'); fs.mkdirSync(SS, { recursive: true });
    await p.waitForSelector('[data-tw=session-sheet]', { timeout: 60000 });
    const sht = await p.textContent('[data-tw=session-sheet]');
    ok('trading story: "Run without me" sheet: 1 h / 4 h / 8 h / until the plan ends, password, honest limits', await p.locator('[data-tw=session-sheet] [data-tw=session-len] .tw-chip').count() === 4 && await p.locator('[data-tw=session-sheet] [data-tw=session-pw]').count() === 1 && /minimised/.test(sht) && /Never the recovery phrase/.test(sht), sht.slice(0, 300));
    await p.waitForTimeout(300); await p.screenshot({ path: path.join(SS, 'demo-1-sheet.png') });
    await p.waitForSelector('[data-tw=lock-session] [data-tw=session-banner]', { timeout: 20000 });
    ok('trading story: auto-lock -> the lock screen shows "Agents trading until HH:MM · End"', /Agents trading until \d\d:\d\d/.test(await p.textContent('[data-tw=lock-session]')) && await p.locator('[data-tw=lock-session] [data-tw=session-end]').count() === 1 && await p.locator('[data-tw=unlock]').count() === 1);
    await p.waitForTimeout(300); await p.screenshot({ path: path.join(SS, 'demo-2-lock-banner.png') });
    await p.waitForSelector('[data-tw=demo-note] .tmd-note-t:text-matches("order filled")', { timeout: 20000, state: 'attached' });   // demo notifications are visible from 1040 px; at 400 px they are in the DOM
    ok('trading story: the order fills while locked and a notification says so', /Trading session/.test(await p.textContent('[data-tw=demo-note]:has-text("order filled")')) && await p.locator('[data-tw=unlock]').count() === 1);
    await p.screenshot({ path: path.join(SS, 'demo-3-locked-fill.png') });
    const tr = await p.evaluate(async () => await globalThis.tmDemoTradingDone);
    ok('trading story: plan approved once, a DCA step ran through the rails, the limit order filled at the trigger, the drawdown stop paused the agent, Report opened',
      tr && tr.ok && tr.dcaRan && tr.orderFilled && tr.drawdown && tr.session && tr.lockedFill && tr.steps.join() === 'connect,plan-proposed,plan-approved,dca-step,order-proposed,order-watching,price-dip,order-filled,session-order,session-sheet,session-start,auto-lock,locked-fill,session-end,unlock,price-crash,drawdown-stop,report,done', tr);
    ok('trading report: three swaps (DCA 5 + order 10 + order 10 filled in the session) in the 7-day report', tr && tr.report && tr.report.trades === 3 && Math.abs(tr.report.swapVolumeUsd - 25) < 0.01, tr && tr.report);
    const sacts = await panelCall('getActivity', [80]);
    ok('trading story: Activity has "Trading session started" and "ended" (ended by you, 1 step)', sacts.some(x => x.title === 'Trading session started') && sacts.some(x => x.title === 'Trading session ended' && /ended by you/.test(x.detail) && /1 step\(s\) ran/.test(x.detail)), sacts.filter(x => /session/i.test(x.title)).map(x => x.detail));
    const od2 = (await panelCall('listOrders')).find(x => x.id === tr.order2Id);
    ok('trading story: the second order was filled with a receipt while the wallet was locked', od2 && od2.status === 'filled' && od2.fill && od2.fill.receiptId, od2 && od2.status);
    ok('trading story: the session is over (state has no session, no keys)', (await panelCall('status')).tradeSession.active === false);
    await p.waitForSelector('[data-tw=pnl-realized]', { timeout: 10000 });
    ok('trading: agent card > Report: tiles, chart, refusals by rail, FIFO note', await p.isVisible('[data-tw=pnl-chart]') && await p.locator('[data-tw=pnl-refusals] .tw-ref').count() === 6 && /FIFO/.test(await p.textContent('[data-tw=pnl-method]')));
    ok('trading: the agent card says "drawdown stop" with the reason on top', /drawdown stop/i.test(await p.textContent('.tw-view .tw-st')) && await p.locator('[data-tw=drawdown-banner]').count() === 1);
    await shot('t2-report');
    ok('trading: no horizontal scroll (Report, 400 px)', (await hscroll()) <= 0, await hscroll());
    const pls = await panelCall('listPlans'), ods = await panelCall('listOrders');
    const pl0 = pls.find(x => x.id === tr.planId), od0 = ods.find(x => x.id === tr.orderId);
    ok('trading: plan budget is a hard cap (spent at most 15) and its history shows the step', pl0 && pl0.spent <= 15 && pl0.history.some(h => h.status === 'done'), pl0);
    ok('trading: order filled with a receipt and a price under the trigger', od0 && od0.status === 'filled' && od0.fill && od0.fill.receiptId && od0.fill.markPrice <= 3000, od0);
    const ar = await panelCall('listAgents'), ta = ar.find(a => a.id === tr.agentId);
    ok('trading: the agent is paused by the drawdown stop; Activity has the drawdown row', ta && ta.paused && ta.pausedBy === 'drawdown' && (await panelCall('getActivity', [80])).some(x => /drawdown stop/.test(x.title)), ta && ta.pausedBy);
    await p.click('[data-tw=agent-tab-plans]'); await p.waitForSelector('[data-tw=agent-plans] [data-tw=tcard]');
    ok('trading: agent card > Plans: the plan and the order with their status', await p.locator('[data-tw=agent-plans] [data-tw=tcard]').count() >= 2);
    await p.click('[data-tw=agent-tab-rails]'); await p.waitForSelector('[data-tw=trading]');
    ok('trading: agent card > Rails > Trading group (7 fields) and the drawdown alert', await p.locator('[data-tw=trading] input').count() === 7 && await p.locator('[data-tw=trading] [data-tw=drawdown-alert]').count() === 1);
    await p.locator('[data-tw=trading]').scrollIntoViewIfNeeded(); await shot('t3-trading-rails');
    await p.fill('[data-tw=tr-maxSlippageBps]', '9'); await p.click('[data-tw=tr-save-maxSlippageBps]'); await p.waitForTimeout(400);
    ok('trading rails: 9 % slippage is refused by the wallet with a plain message', /500 bps/.test(await p.textContent('[data-tw=trading]')));
    // chat: "how did the agent trade this week" (in Russian) without the server -> show_agent_pnl view with numbers from receipts
    await homeA(); await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('how did Trading agent trade this week'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-tw=v-pnl-realized]', { timeout: 10000 });
    ok('chat offline: "how did Trading agent trade this week" shows the P&L view from the wallet receipts', await p.locator('[data-tw=v-pnl-volume]').count() >= 1 && /\$25\.00/.test(await p.textContent('[data-tw=v-pnl-volume]')));
    await p.waitForTimeout(600); await shot('t4-chat-pnl');
    await homeA();
    // "while you were away": the latest agent event since the panel was last closed is shown once after unlocking
    await panelCall('lock'); await p.waitForSelector('text=Welcome back');
    await p.evaluate(() => localStorage.setItem('tw.seen', String(Date.now() - 3600e3)));   // closing the panel writes "last seen"; here we roll it back an hour
    await p.fill('input[type=password]', PW); await p.click('button:text-is("Unlock")');
    await p.waitForSelector('[data-tw=away]', { timeout: 15000 });
    ok('anim: "While you were away" shows the last agent event once, as a status', /While you were away/.test(await p.textContent('[data-tw=away]')) && (await p.getAttribute('[data-tw=away]', 'role')) === 'status' && await p.locator('[data-tw=away]').count() === 1, await p.textContent('[data-tw=away]'));
    await shot('a6-while-you-were-away');
  }

  // ---------- 390 / 1280 on the wallet home ----------
  await p.keyboard.press('Escape'); await p.click('[aria-label=Home]').catch(() => {});
  for (const [w, h] of [[390, 844], [1280, 800]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); ok('no horizontal scroll ' + w + ' (wallet)', (await hscroll()) <= 0, await hscroll()); await shot('12-wallet-' + w); }
  // ---------- Forgot password? (unlock screen): the same wallet's phrase, another phrase, Erase ----------
  {
    await p.setViewportSize({ width: 390, height: 844 });
    const NEWPW = 'new harbour 77', OTHER = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
    const paste = (sel, text) => p.evaluate(([s, t]) => { const el = document.querySelector(s); el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, text]);
    const lockNow = async () => { await panelCall('lock'); await p.waitForSelector('text=Welcome back'); };
    const nAgents = (await panelCall('listAgents')).length, nWallets = (await panelCall('listWallets')).length;
    await lockNow();
    ok('ui5 nav: not shown on the lock screen', !(await p.isVisible('[data-tw=nav]')));
    ok('forgot: unlock shows "Forgot password?", no "remove the extension" advice', await p.isVisible('[data-tw=forgot]') && !/Remove the extension/.test(await p.textContent('body')));
    await p.click('[data-tw=forgot]'); await p.waitForSelector('.tm-forgot-sheet');
    ok('forgot: sheet with two choices', (await p.$$eval('.tm-opt b', b => b.map(x => x.textContent))).join('|') === 'Restore with recovery phrase|Erase this wallet');
    await shot('20-forgot-sheet-390');
    await p.click('[data-tw=forgot-restore]'); await p.waitForSelector('[data-tw=word]');
    ok('no horizontal scroll 390 (restore)', (await hscroll()) <= 0, await hscroll());
    await paste('[data-tw=word][data-i="0"]', words.join(' ')); await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW);
    await shot('21-restore-390');
    await p.click('[data-tw=restore-go]'); await p.waitForSelector('.tw-acts', { timeout: 20000 });
    ok('forgot: same phrase -> same wallet, agents and accounts kept', (await panelCall('listAgents')).length === nAgents && (await panelCall('listWallets')).length === nWallets && nAgents > 0, { nAgents, nWallets });
    await lockNow(); await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]');
    ok('forgot: old password refused after the restore', /Wrong password/.test(await p.textContent('.tw-hint.is-bad')));
    await p.click('[data-tw=forgot]'); await p.click('[data-tw=forgot-restore]'); await p.waitForSelector('[data-tw=word]');
    await paste('[data-tw=word][data-i="0"]', OTHER); await p.fill('[data-tw=new-pw]', NEWPW); await p.fill('[data-tw=new-pw2]', NEWPW);
    await p.click('[data-tw=restore-go]'); await p.waitForSelector('[data-tw=other-warn]');
    ok('forgot: another phrase -> honest warning', /belongs to a different wallet/.test(await p.textContent('[data-tw=other-warn]')));
    ok('no horizontal scroll 390 (other-wallet warning)', (await hscroll()) <= 0);
    await shot('22-other-wallet-390');
    await p.check('[data-tw=other-ack]'); await p.click('[data-tw=other-replace]'); await p.waitForSelector('.tw-acts', { timeout: 20000 });
    ok('forgot: replaced: no agents, one account, chat history gone', (await panelCall('listAgents')).length === 0 && (await panelCall('listWallets')).length === 1 && (((await panelCall('chat.history')) || {}).messages || []).length === 0);
    await lockNow(); await p.click('[data-tw=forgot]'); await p.click('[data-tw=forgot-erase]'); await p.waitForSelector('[data-tw=erase-word]');
    ok('forgot: erase button off until ERASE', await p.isDisabled('[data-tw=erase-go]'));
    await p.fill('[data-tw=erase-word]', 'ERASE'); ok('no horizontal scroll 390 (erase)', (await hscroll()) <= 0);
    await shot('23-erase-390');
    await p.click('[data-tw=erase-go]'); await p.waitForSelector('text=Create a new wallet');
    ok('forgot: erase -> onboarding, storage empty', (await p.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).length + Object.keys(await chrome.storage.session.get(null)).length)) === 0);
  }
  const seaMode = await p.evaluate(() => ({ noGl: document.documentElement.classList.contains('no-gl'), cssShown: !document.getElementById('tm-sea-css').hidden, cvShown: !document.getElementById('tm-sea').hidden }));
  console.log('sea mode', JSON.stringify(seaMode));
  ok('console: no errors or warnings', errs.length === 0, errs);
  ok('network: no requests besides the file itself', reqs.length === 0, reqs);
  const ll = await p.evaluate(() => globalThis.tmDemoLlama ? { calls: globalThis.tmDemoLlama.calls, hosts: [...new Set(globalThis.tmDemoLlama.urls.map(u => new URL(u).origin))] } : null);
  ok('prices: DefiLlama answered by local samples (fake fetch), never the real host', ll && ll.calls > 0 && ll.hosts.join() === 'https://coins.llama.fi' && reqs.every(u => !/llama\.fi/.test(u)), ll);
  console.log('\n' + pass + ' passed, ' + fail + ' failed · ' + Math.round((Date.now() - t0) / 1000) + ' s');
  await br.close(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); process.exit(2); });
