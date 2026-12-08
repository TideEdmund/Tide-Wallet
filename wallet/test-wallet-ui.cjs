/* Tide Wallet UI test (Playwright, headless Chromium). DEMO.
   node test-wallet-ui.cjs                 -> runs all checks on wallet/index.html
   SHOTS=1 node test-wallet-ui.cjs         -> also writes screenshots to wallet/shots/
   WALLET_JS=/path/to/copy.js node ...     -> serves that file instead of wallet.js (to prove the test can fail)
   Google Fonts are aborted (no network); the UI falls back to system fonts. */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const DIR = __dirname;
const URL = 'file://' + path.join(DIR, 'index.html');
const SHOTS = !!process.env.SHOTS;
const ALT = process.env.WALLET_JS || null;
const XSS = '<img src=x onerror=window.__x=1>'; // the mock keeps 24 chars: '<img src=x onerror=windo'
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, info) { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; fails.push(name); console.log('  FAIL ' + name + (info !== undefined ? '  -> ' + JSON.stringify(info) : '')); } }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  if (ALT) await p.route(/wallet\.js$/, r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(ALT, 'utf8') }));
  if (SHOTS) fs.mkdirSync(path.join(DIR, 'shots'), { recursive: true });
  const shot = async (name, el) => { if (!SHOTS) return; const f = path.join(DIR, 'shots', name + '.png'); if (el) await p.locator(el).screenshot({ path: f }); else await p.screenshot({ path: f }); };
  const W = '.tw-win';
  const sheetConfirm = async () => { await p.check('.tw-sheet [data-tw=confirm-box]'); await p.click('.tw-sheet [data-tw=hold]'); };
  // ui5: Tokens / Agents / Activity are the bottom navigation now (Home = tokens); the mock has no chat, so no AI tab
  const tab = async t => { await p.click('[data-tw=nav-' + ({ Tokens: 'home' }[t] || t.toLowerCase()) + ']'); };
  const internals = () => p.evaluate(() => window.__api._internals.get());

  await p.goto(URL);
  // ---------- 1. lock + unlock on the default mock ----------
  await p.waitForSelector('[data-tw=pin]');
  ok('lock screen shows DEMO', /DEMO/.test(await p.innerText(W)));
  await shot('lock');
  await p.fill('[data-tw=pin]', '12'); await p.keyboard.press('Enter');
  ok('short PIN shows a plain error', /Too short/.test(await p.innerText('.tw-lock')));
  await p.fill('[data-tw=pin]', '1234'); await p.keyboard.press('Enter');
  await p.waitForSelector('[data-tw=token]', { timeout: 6000 });
  ok('unlock shows balance', /\$\d/.test(await p.innerText('[data-tw=total]')));

  // remount on a fast isolated instance (short time-lock and bridge) for the rest
  // ui5: DAI on Ethereum gets no price (as a test coin without a price source would) -> the UI must show «—», never $0.00
  await p.evaluate(() => {
    window.__api = TidemarkWalletAPI.create({ latency: 40, timelockSec: 3, bridgeSpeed: 0.004 });
    const lt = window.__api.listTokens;
    window.__api.listTokens = (c, q) => lt(c, q).then(l => l.map(t => (c === 'ethereum' && t.symbol === 'DAI' ? Object.assign({}, t, { priceUsd: 0, change24h: null }) : t)));
    window.__tw = TidemarkWallet.mount(document.getElementById('wallet'), { api: window.__api });
  });
  await p.fill('[data-tw=pin]', '0000'); await p.click('.tw-lock .tw-btn.is-main');
  await p.waitForSelector('[data-tw=token]');
  ok('every screen has a DEMO label (home)', (await p.locator(W + ' .tw-demo').count()) > 0 && /DEMO/.test(await p.innerText('.tw-foot')));

  // ---------- ui6: account pill with network icons, its menu (EVM row + Tron/Solana/Bitcoin soon, no addresses), View all -> accounts ----------
  const pil = await p.evaluate(() => { const c = document.querySelector('[data-tw=acc-pill]'); return { evm: c.querySelectorAll('[data-tw=evm-stack] .tw-mini').length, non: [...c.querySelectorAll('[data-tw=nonevm-stack] [data-eco]')].map(x => x.dataset.eco).join(), sep: !!c.querySelector('.tw-cap-sep') }; });
  ok('ui6 pill: EVM icon stack + separator + Bitcoin/Solana/Tron/Stellar group (soon in the mock)', pil.evm >= 1 && pil.evm <= 3 && pil.sep && pil.non === 'bitcoin,solana,tron,stellar', pil);
  await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-menu]');
  const am = await p.evaluate(() => { const d = document.querySelector('[data-tw=acc-drop]'); return { evm: /Ethereum \(EVM\)/.test(d.querySelector('[data-tw=eco-evm]').textContent), addr: /^0x[0-9a-fA-F]{5}…[0-9a-fA-F]{5}$/.test(d.querySelector('[data-tw=eco-addr]').textContent), copy: !!d.querySelector('[data-tw=eco-copy]'),
    off: ['tron', 'solana', 'bitcoin'].every(id => { const r = d.querySelector('[data-tw=eco-' + id + ']'); return r && r.getAttribute('aria-disabled') === 'true' && !r.querySelector('button,a,input') && !/0x|bc1/.test(r.textContent) && /soon/i.test(r.textContent); }) }; });
  ok('ui6 menu: EVM row with address and copy; Tron/Solana/Bitcoin inactive, soon, no address', am.evm && am.addr && am.copy && am.off, am);
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  ok('ui6 menu: Esc closes it', await p.locator('[data-tw=acc-menu]').count() === 0);
  await p.click('[data-tw=acc-pill]'); await p.click('[data-tw=acc-view-all]'); await p.waitForSelector('[data-tw=acc-list] [data-tw=account]');
  ok('ui6 menu: View all accounts opens the account list', await p.locator('[data-tw=acc-list] [data-tw=account]').count() >= 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  await p.click('[data-tw=open-menu]'); await p.click('[data-tw=menu-settings]'); await p.waitForSelector('[data-tw=mode-calm]');
  ok('ui6 settings: no Default network block', !/default network/i.test(await p.innerText(W)) && await p.locator('[aria-label="Default network"]').count() === 0);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await tab('Tokens'); await p.waitForSelector('[data-tw=token]');

  // ---------- 2. swap ----------
  const usdcBase = async () => (await p.innerText('[data-tw=token][data-chain=base][data-sym=USDC] [data-tw=tok-bal]')).trim();
  const before = await usdcBase();
  await p.click('[data-tw=act-swap]');
  await p.fill('[data-tw=swap-amt]', '0.1');
  await p.waitForSelector('[data-tw=swap-review]:not([disabled]):has-text("Review swap")', { timeout: 4000 });
  ok('swap quote fills receive', parseFloat((await p.inputValue('[data-tw=swap-out]')).replace(/,/g, '')) > 300);
  await p.click('[data-tw=quote-toggle]');
  const det = await p.innerText('[data-tw=quote-details]');
  ok('quote details: rate, at least, impact, fees, route', ['Rate', 'At least', 'Price impact', 'Fees', 'Route'].every(k => det.includes(k)), det);
  ok('v0.2.2: the swap screen carries no «Not financial advice» line', !/financial advice/i.test(await p.innerText('.tw-body')));
  await shot('swap-quote', W);
  // ---------- v0.2.2: "ETH ⇄ $" dollar input on Swap ----------
  const unitOf = () => p.evaluate(() => ({ unit: document.querySelector('[data-tw=swap-amt]').dataset.unit, val: document.querySelector('[data-tw=swap-amt]').value, btn: (document.querySelector('[data-tw=swap-amt-unit]') || {}).textContent, pressed: (document.querySelector('[data-tw=swap-amt-unit]') || { getAttribute: () => null }).getAttribute('aria-pressed'), alt: (document.querySelector('[data-tw=swap-amt-alt]') || {}).textContent, pre: !!document.querySelector('.tw-amt-pre:not([hidden])') }));
  let su0 = await unitOf();
  ok('$ toggle: a priced coin shows «ETH ⇄ $», coin mode first, the other unit under the field (≈ $320.00 for 0.1 ETH)', su0.unit === 'coin' && su0.btn === 'ETH ⇄ $' && su0.pressed === 'false' && su0.alt === '≈ $320.00', su0);
  await p.click('[data-tw=swap-amt-unit]');
  let su1 = await unitOf();
  ok('$ toggle: switching keeps the amount: the field shows $320.00, «≈ 0.1 ETH» under it, $ prefix, aria-pressed', su1.unit === 'usd' && su1.val === '320.00' && su1.alt === '≈ 0.1 ETH' && su1.pre && su1.pressed === 'true' && su1.btn === '$ ⇄ ETH', su1);
  ok('$ toggle: the choice is remembered per screen (localStorage)', await p.evaluate(() => localStorage.getItem('tw.amtUnit.swap')) === 'usd');
  await p.fill('[data-tw=swap-amt]', '64');
  await p.waitForFunction(() => { const v = parseFloat(document.querySelector('[data-tw=swap-out]').value.replace(/,/g, '')); return v > 0 && v < 100; }, null, { timeout: 4000 }).catch(() => {});   // typing keeps the old quote until the new one arrives
  await p.waitForSelector('[data-tw=swap-review]:not([disabled]):has-text("Review swap")', { timeout: 4000 });
  su1 = await unitOf();
  ok('$ toggle: typing $64 at $3,200 converts to 0.02 ETH (shown under the field); the quote is for 0.02 ETH', su1.alt === '≈ 0.02 ETH' && parseFloat((await p.inputValue('[data-tw=swap-out]')).replace(/,/g, '')) > 60 && parseFloat((await p.inputValue('[data-tw=swap-out]')).replace(/,/g, '')) < 66, [su1, await p.inputValue('[data-tw=swap-out]')]);
  await p.click('[data-tw=swap-review]'); await p.waitForSelector('.tw-sheet [data-tw=swap-confirm]');
  const cfs = await p.evaluate(() => { const s = document.querySelector('.tw-sheet'); return { pay: s.querySelector('[data-tw=cf-pay]').textContent, recv: !!s.querySelector('[data-tw=cf-recv]'), min: s.querySelector('[data-tw=swap-min]').textContent, rate: s.querySelector('[data-tw=cf-rate]').textContent, imp: s.querySelector('[data-tw=impact]').dataset.level, nfa: /financial advice/i.test(s.innerText), hold: s.querySelector('[data-tw=hold]').textContent, sw: s.querySelector('[data-tw=confirm-box]').getAttribute('role') }; });
  ok('v0.2.2 swap confirm: «You pay» card with 0.02 ETH, «You receive» card, the «at least … or nothing is swapped» box, rate row, impact colour, no «Not financial advice»', /0\.02/.test(cfs.pay) && /ETH/.test(cfs.pay) && cfs.recv && /^You get at least [\d.,]+ USDC or nothing is swapped$/.test(cfs.min) && /^1 ETH = [\d,.]+ USDC$/.test(cfs.rate) && ['ok', 'mid', 'bad'].includes(cfs.imp) && !cfs.nfa, cfs);
  ok('v0.2.2 swap confirm: one large «Swap now» button (hold 1 s) and the tap-once switch', /Swap now/.test(cfs.hold) && /Hold 1 s/i.test(cfs.hold) && cfs.sw === 'switch', cfs);
  await p.keyboard.press('Escape'); await p.waitForSelector('.tw-sheet', { state: 'detached' });
  await p.click('[data-tw=swap-amt-unit]');
  su0 = await unitOf();
  ok('$ toggle: back to ETH: 0.02 in the field, «≈ $64.00» under it', su0.unit === 'coin' && su0.val === '0.02' && su0.alt === '≈ $64.00', su0);
  await p.fill('[data-tw=swap-amt]', '0.1');
  await p.waitForSelector('[data-tw=swap-review]:not([disabled]):has-text("Review swap")', { timeout: 4000 });
  // picker: arrows + Esc
  await p.click('[data-tw=swap-out-pick]');
  await p.waitForSelector('.tw-sheet [role=option]');
  const ad1 = await p.getAttribute('.tw-sheet [role=combobox]', 'aria-activedescendant');
  await p.keyboard.press('ArrowDown');
  const ad2 = await p.getAttribute('.tw-sheet [role=combobox]', 'aria-activedescendant');
  ok('token picker: arrow keys move the active option', ad1 && ad2 && ad1 !== ad2);
  ok('token picker: no external logos (no img)', (await p.locator('.tw-sheet img').count()) === 0);
  await p.keyboard.press('Escape');
  ok('Esc closes the sheet', (await p.locator('.tw-sheet').count()) === 0);
  await p.click('[data-tw=swap-review]');
  await sheetConfirm();
  await p.waitForSelector('.tw-sheet [data-tw=result]');
  await p.click('.tw-sheet [data-tw=result] .tw-btn');
  await p.waitForSelector('[data-tw=token][data-chain=base][data-sym=USDC]');
  await p.waitForFunction(b => { const e = document.querySelector('[data-tw=token][data-chain=base][data-sym=USDC] [data-tw=tok-bal]'); return e && e.textContent.trim() !== b; }, before, { timeout: 4000 }).catch(() => {});
  const after = await usdcBase();
  ok('swap executed: USDC on Base changed on screen', after !== before, { before, after });

  // ---------- ui5: prices, «—» without price, 24h change, bottom navigation ----------
  await p.waitForSelector('[data-tw=token][data-chain=ethereum][data-sym=DAI]');
  const daiUsd = (await p.innerText('[data-tw=token][data-chain=ethereum][data-sym=DAI] [data-tw=tok-usd]')).trim();
  ok('ui5 price: a coin without price shows «—», not $0.00', daiUsd === '—', daiUsd);
  ok('ui5 price: the balance line names the coin without price', /1 coin without price/i.test(await p.innerText('.tw-bal')));
  const ethRow = '[data-tw=token][data-chain=ethereum][data-sym=ETH]';
  ok('ui5 price: token row shows the price of 1 coin', /^\$3,200\.00/.test((await p.innerText(ethRow + ' [data-tw=tok-price]')).trim()), await p.innerText(ethRow + ' [data-tw=tok-price]'));
  // the coin list redraws when prices arrive: read the colour from the connected node (retry if the node was replaced during the read)
  const chgOf = async sel => { let r; for (let i = 0; i < 5; i++) { r = await p.$eval(sel, e => ({ t: e.textContent, dir: e.dataset.dir, c: e.isConnected ? getComputedStyle(e).color : '' })); if (r.c) break; await p.waitForTimeout(200); } return r; };
  const chgUp = await chgOf(ethRow + ' [data-tw=chg]');
  ok('ui5 24h: rising coin +1.72% in green', chgUp.t === '+1.72%' && chgUp.dir === 'up' && chgUp.c === 'rgb(111, 220, 140)', chgUp);
  const chgDn = await chgOf('[data-tw=token][data-chain=arbitrum][data-sym=ARB] [data-tw=chg]');
  ok('ui5 24h: falling coin −3.40% in red', chgDn.t === '−3.40%' && chgDn.dir === 'down' && chgDn.c === 'rgb(255, 138, 128)', chgDn);
  const pf = await chgOf('[data-tw=pf-change]');
  ok('ui5 24h: portfolio change under the total, «+$x (+y%)», colour by sign', /^[+−]\$[\d,]+\.\d\d \([+−]\d+\.\d\d%\)$/.test(pf.t) && (pf.t[0] === '+' ? pf.dir === 'up' && pf.c === 'rgb(111, 220, 140)' : pf.dir === 'down' && pf.c === 'rgb(255, 138, 128)'), pf);
  // ---------- token page (landing mock: sample chart from api.getPriceChart) ----------
  await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 120; });
  const homeScroll = await p.evaluate(() => document.querySelector('.tw-body').scrollTop);
  await p.$eval(ethRow, e => e.click()); await p.waitForSelector('[data-tw=token-page][data-chain=ethereum][data-sym=ETH]');   // a DOM click: Playwright's own click would scroll the row into view first
  ok('token page: a coin row opens the token page (not swap)', !(await p.$('[data-tw=swap-amt]')) && (await p.innerText('[data-tw=tk-sym]')).trim() === 'ETH' && /\$3,200\.00/.test(await p.innerText('[data-tw=tk-price]')));
  await p.waitForSelector('[data-tw=tk-chart]');
  const tk = await p.evaluate(() => ({ aria: document.querySelector('[data-tw=tk-chart]').getAttribute('aria-label'), pts: +document.querySelector('[data-tw=tk-chart]').dataset.points, hi: document.querySelector('[data-tw=tk-hi]').textContent, lo: document.querySelector('[data-tw=tk-lo]').textContent,
    tabs: [...document.querySelectorAll('[data-tw=tk-range]')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')), acts: [...document.querySelectorAll('[data-tw=tk-acts] button')].map(b => b.textContent), mkt: document.querySelector('[data-tw=tk-market]').textContent }));
  ok('token page: chart with min/max labels and an aria summary «ETH, 1D: from $… to $…, low $…, high $…»', /^ETH, 1D: from \$[\d,.]+ to \$[\d,.]+, low \$[\d,.]+, high \$[\d,.]+$/.test(tk.aria) && tk.pts > 20 && /^\$/.test(tk.hi) && /^\$/.test(tk.lo), tk);
  ok('token page: range tabs 1D·1W·1M·3M·1Y·All are buttons with aria-pressed; Receive / Swap / Send', tk.tabs.join() === '1D:true,1W:false,1M:false,3M:false,1Y:false,All:false' && tk.acts.join() === 'Receive,Swap,Send', tk);
  ok('token page: market details from the history only (high, low, change), no market cap or volume', /High \(1D\)/.test(tk.mkt) && /Low \(1D\)/.test(tk.mkt) && /Change \(1D\)/.test(tk.mkt) && !/cap|volume/i.test(tk.mkt), tk.mkt);
  await p.click('[data-tw=tk-range][data-range="1Y"]'); await p.waitForFunction(() => /1Y:/.test((document.querySelector('[data-tw=tk-chart]') || {}).getAttribute ? document.querySelector('[data-tw=tk-chart]').getAttribute('aria-label') : ''), null, { timeout: 4000 }).catch(() => {});
  ok('token page: 1Y tab pressed, chart redrawn for 1Y', (await p.getAttribute('[data-tw=tk-range][data-range="1Y"]', 'aria-pressed')) === 'true' && /^ETH, 1Y:/.test(await p.getAttribute('[data-tw=tk-chart]', 'aria-label')));
  await p.click('[data-tw=tk-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
  ok('token page: Swap opens the swap screen with ETH on Ethereum as «from»', await p.evaluate(() => /ETH/.test(document.querySelector('.tw-view[aria-label=Swap]').textContent)) && /Ethereum/.test(await p.innerText('.tw-view[aria-label=Swap]')));
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-tw=token-page][data-sym=ETH]');
  ok('token page: back from Swap returns to the token page', true);
  await p.click('[data-tw=token-page] .tw-head .tw-ibtn[aria-label=Back]'); await p.waitForSelector(ethRow);
  ok('token page: Back returns to Home with the list scroll kept', Math.abs((await p.evaluate(() => document.querySelector('.tw-body').scrollTop)) - homeScroll) <= 2, { homeScroll });
  await p.evaluate(() => { window.__tkChart = window.__api.getPriceChart; delete window.__api.getPriceChart; window.__tw.go('token', { chain: 'base', sym: 'USDC' }); });
  await p.waitForSelector('[data-tw=token-page][data-sym=USDC]');
  ok('token page: a backend without getPriceChart hides the chart and the tabs cleanly', !(await p.$('[data-tw=tk-chart-box]')) && !(await p.$('[data-tw=tk-ranges]')) && /Your balance/i.test(await p.innerText('[data-tw=token-page]')));
  await p.evaluate(() => { window.__api.getPriceChart = window.__tkChart; window.__tw.go('home'); });
  const nav = await p.$$eval('[data-tw=nav] button', bs => bs.map(b => ({ v: b.dataset.v, t: b.textContent.trim(), cur: b.getAttribute('aria-current') })));
  ok('ui5 nav: Home, Agents, Activity (no chat in the landing mock), Home is current', nav.map(x => x.t).join() === 'Home,Agents,Activity' && nav[0].cur === 'page' && nav.filter(x => x.cur).length === 1, nav);
  await p.click('[data-tw=nav-agents]'); await p.waitForSelector('[data-tw=agents-view]');
  ok('ui5 nav: Agents opens the agents screen and becomes current', (await p.getAttribute('[data-tw=nav-agents]', 'aria-current')) === 'page' && (await p.getAttribute('[data-tw=nav-home]', 'aria-current')) === null);
  await p.click('[data-tw=nav-activity]'); await p.waitForSelector('[data-tw=activity-view]');
  ok('ui5 nav: Activity opens history and becomes current', (await p.getAttribute('[data-tw=nav-activity]', 'aria-current')) === 'page');
  await p.click('.tw-top .tw-ibtn.is-line'); await p.waitForSelector('section[aria-label="Approvals inbox"], [data-tw=inbox]').catch(() => {});
  ok('ui5 nav: reached by another path (inbox in the top bar) -> Agents is current', (await p.getAttribute('[data-tw=nav-agents]', 'aria-current')) === 'page');
  await p.focus('[data-tw=nav-agents]'); await p.keyboard.press('ArrowRight');
  ok('ui5 nav: arrow keys move focus along the bar', await p.evaluate(() => document.activeElement && document.activeElement.dataset.tw === 'nav-activity'));
  await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token]');
  await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
  const navGap = await p.evaluate(() => { const n = document.querySelector('[data-tw=nav]').getBoundingClientRect(), b = document.querySelector('.tw-body').getBoundingClientRect(); return n.top - b.bottom; });
  ok('ui5 nav: the bar sits under the scroll area, not over it', navGap >= 0, navGap);

  // ---------- ui5: token sheet — network chips + search, cross-network lock for «to» ----------
  await p.click('[data-tw=swap-amt-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
  const chips = await p.$$eval('.tw-sheet [data-tw=tok-net]', bs => bs.map(b => ({ c: b.dataset.chain, on: b.getAttribute('aria-checked'), off: b.disabled })));
  ok('ui5 sheet: chips All + every live network, current one checked', chips[0].c === 'all' && chips.length === 6 && chips.filter(x => x.on === 'true').map(x => x.c).join() === 'base' && !chips.some(x => x.off), chips);
  await p.click('.tw-sheet [data-tw=tok-net][data-chain=arbitrum]');
  await p.waitForFunction(() => { const o = [...document.querySelectorAll('.tw-sheet [data-tw=tok-opt]')]; return o.length && o.every(x => x.dataset.chain === 'arbitrum'); });
  ok('ui5 sheet: network chip filters the list', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.map(x => x.dataset.sym))).join() === 'ETH,WETH,USDC,USDT,ARB');
  await p.fill('.tw-sheet input[type=search]', 'US'); await p.waitForTimeout(400);
  ok('ui5 sheet: filter works together with search', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.map(x => x.dataset.chain + ':' + x.dataset.sym))).join() === 'arbitrum:USDC,arbitrum:USDT');
  await p.click('.tw-sheet [data-tw=tok-net][data-chain=all]'); await p.waitForTimeout(300);
  const allUs = await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => [...new Set(o.map(x => x.dataset.chain))].length);
  ok('ui5 sheet: All shows the search across networks', allUs >= 4, allUs);
  ok('ui5 sheet: rows carry price of 1 coin', /\$1\.00/.test(await p.innerText('.tw-sheet [data-tw=tok-opt][data-chain=arbitrum][data-sym=USDC] [data-tw=tok-price]')));
  await shot('ui5-sheet', W);
  // pick ETH on Ethereum: the whole swap moves to Ethereum
  await p.fill('.tw-sheet input[type=search]', ''); await p.click('.tw-sheet [data-tw=tok-net][data-chain=ethereum]'); await p.waitForTimeout(300);
  await p.click('.tw-sheet [data-tw=tok-opt][data-chain=ethereum][data-sym=ETH]');
  ok('ui5 sheet: a coin of another network switches the swap network', /Ethereum/.test(await p.innerText('[data-tw=net-network]')));
  await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
  const lock = await p.$$eval('.tw-sheet [data-tw=tok-net]', bs => bs.map(b => b.dataset.chain + (b.disabled ? '-off' : '-on')));
  ok('ui5 sheet «to»: only the swap network is active, the others are disabled', lock.join() === 'ethereum-on,base-off,arbitrum-off,optimism-off,polygon-off', lock);
  ok('ui5 sheet «to»: lock is explained (short line, details in the tooltip)', /Swaps stay on/.test(await p.innerText('[data-tw=tok-net-lock]')) && /Cross-network swaps are not available/.test(await p.getAttribute('[data-tw=tok-net-lock]', 'title')));
  await p.click('.tw-sheet [data-tw=tok-net][data-chain=base]', { force: true }).catch(() => {});
  ok('ui5 sheet «to»: every row is on the swap network', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.every(x => x.dataset.chain === 'ethereum'))));
  // ETH -> USDT on Ethereum has no pool in the mock: red «Quote unavailable», button off, the row then says «no route»
  await p.click('.tw-sheet [data-tw=tok-opt][data-sym=USDT]');
  await p.fill('[data-tw=swap-amt]', '0.1');
  await p.waitForSelector('[data-tw=quote-na]');
  const na = await p.$eval('[data-tw=quote-na]', e => ({ r: e.dataset.reason, t: e.innerText, c: getComputedStyle(e.querySelector('b')).color }));
  ok('ui5 swap: no pool -> red «Quote unavailable» with the reason', na.r === 'no_pool' && /Quote unavailable/.test(na.t) && /No pool for ETH → USDT/.test(na.t) && na.c === 'rgb(255, 138, 128)', na);
  ok('ui5 swap: swap button is off while the quote is unavailable', (await p.isDisabled('[data-tw=swap-review]')) && /Quote unavailable/.test(await p.innerText('[data-tw=swap-review]')));
  await shot('ui5-quote-na', W);
  await p.click('[data-tw=swap-out-pick]'); await p.waitForSelector('.tw-sheet [data-tw=tok-opt]');
  ok('ui5 sheet «to»: the failed pair is marked «no route», others are not', (await p.$$eval('.tw-sheet [data-tw=tok-opt]', o => o.filter(x => x.querySelector('[data-tw=no-route]')).map(x => x.dataset.sym))).join() === 'USDT');
  await p.click('.tw-sheet [data-tw=tok-opt][data-sym=USDC]');
  await p.waitForSelector('[data-tw=swap-review]:not([disabled]):has-text("Review swap")');
  // network failure is not «no route»
  await p.evaluate(() => { window.__sq = window.__api.swapQuote; window.__api.swapQuote = () => Promise.resolve({ ok: false, code: 'RPC', message: 'The network did not answer.' }); });
  await p.fill('[data-tw=swap-amt]', '0.2'); await p.waitForSelector('[data-tw=quote-na][data-reason=rpc]');
  const rpc = await p.innerText('[data-tw=quote-na]');
  ok('ui5 swap: RPC failure -> «Quote unavailable», says the network did not answer (not a missing route), retry offered', /network did not answer/.test(rpc) && !/No pool/.test(rpc) && (await p.locator('[data-tw=quote-na] .tw-btn:has-text("Try again")').count()) === 1 && await p.isDisabled('[data-tw=swap-review]'));
  await p.evaluate(() => { window.__api.swapQuote = window.__sq; });
  // rate line: «1 ETH = X USDC», tap flips, $ price, freshness ring, refresh by timer
  await p.click('[data-tw=quote-na] .tw-btn'); await p.waitForSelector('[data-tw=rate]:not([hidden])');
  const r1 = await p.innerText('[data-tw=rate-text]'), u1 = await p.innerText('[data-tw=rate-usd]');
  ok('ui5 rate: «1 ETH = X USDC» with the $ price', /^1 ETH = [\d,]+(\.\d+)? USDC$/.test(r1) && /^≈ \$3,200\.00$/.test(u1), [r1, u1]);
  await p.click('[data-tw=rate-flip]');
  const r2 = await p.innerText('[data-tw=rate-text]');
  ok('ui5 rate: tap flips the direction', /^1 USDC = 0\.000\d+ ETH$/.test(r2) && (await p.getAttribute('[data-tw=rate]', 'data-dir')) === 'inv', r2);
  ok('ui5 rate: freshness indicator with age', (await p.getAttribute('[data-tw=quote-fresh]', 'aria-label')).startsWith('Quote updated'));
  await p.evaluate(() => { window.__qn = 0; const f = window.__api.swapQuote; window.__api.swapQuote = a => { window.__qn++; return f(a); }; });
  await p.waitForFunction(() => window.__qn >= 1, null, { timeout: 18000 }).catch(() => {});
  ok('ui5 rate: quote refreshes by itself (every 15 s)', await p.evaluate(() => window.__qn >= 1) && (await p.locator('[data-tw=rate]:not([hidden])').count()) === 1);
  await p.evaluate(() => { window.__api.swapQuote = window.__sq; });
  await shot('ui5-rate', W);
  await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token]');


  // ---------- 3. double click does not debit twice ----------
  const ethBefore = (await internals()).bal.w1.base.ETH;
  await p.click('[data-tw=act-swap]');
  await p.fill('[data-tw=swap-amt]', '0.05');
  await p.waitForSelector('[data-tw=swap-review]:not([disabled]):has-text("Review swap")');
  await p.click('[data-tw=swap-review]');
  await p.check('.tw-sheet [data-tw=confirm-box]');
  await p.click('.tw-sheet [data-tw=hold]');
  const disabledNow = await p.evaluate(() => { const b = document.querySelector('.tw-sheet [data-tw=hold]'); return !b || b.disabled; });
  await p.click('.tw-sheet [data-tw=hold]', { force: true, timeout: 500 }).catch(() => {});
  await p.waitForSelector('.tw-sheet [data-tw=result]');
  await p.waitForTimeout(300);
  ok('confirm button is disabled while the request runs', disabledNow);
  const ethAfter = (await internals()).bal.w1.base.ETH;
  const gas = 0.02 / 3200;
  ok('double click: ETH debited once', Math.abs((ethBefore - ethAfter) - (0.05 + gas)) < 1e-6, { ethBefore, ethAfter });
  ok('double click: no BUSY error shown', (await p.locator('.tw-sheet [data-tw=exec-error]').count()) === 0);
  await p.click('.tw-sheet [data-tw=result] .tw-btn');

  // ---------- 4. bridge ----------
  await p.click('[data-tw=act-bridge]');
  await p.fill('[data-tw=bridge-amt]', '100');
  await p.waitForSelector('[data-tw=route]');
  await p.waitForSelector('[data-tw=bridge-review]:not([disabled])');
  ok('bridge compare: 3 routes', (await p.locator('[data-tw=route]').count()) === 3);
  ok('bridge compare: one Best and one Fastest', (await p.locator('[data-tw=best]').count()) === 1 && (await p.locator('[data-tw=fastest]').count()) === 1);
  ok('bridge: Best is selected by default', (await p.getAttribute('[data-tw=route]:has([data-tw=best])', 'aria-checked')) === 'true');
  await p.focus('[data-tw=route][aria-checked=true]'); await p.keyboard.press('ArrowDown');
  ok('bridge: arrow keys change the route', (await p.getAttribute('[data-tw=route]:has([data-tw=best])', 'aria-checked')) === 'false');
  await shot('bridge-compare', W);
  await p.click('[data-tw=route]:has([data-tw=fastest])');
  await p.click('[data-tw=bridge-review]');
  await sheetConfirm();
  await p.waitForSelector('[data-tw=bridge-steps][data-status=pending]');
  ok('bridge status: pending first', true);
  await p.waitForSelector('[data-tw=bridge-steps][data-status=done]', { timeout: 8000 });
  ok('bridge status: done with received amount', /Received/.test(await p.innerText('[data-tw=bridge-arrived]')));
  await p.click('.tw-body .tw-btn.is-main:has-text("Done")');

  // ---------- 5. send ----------
  await p.click('[data-tw=act-send]');
  await p.fill('[data-tw=send-to]', 'abc');
  const hintCls = await p.getAttribute('[data-tw=send-hint]', 'class');
  ok('send: invalid address shows an error', /is-bad/.test(hintCls) && /not a valid address/.test(await p.innerText('[data-tw=send-hint]')));
  ok('send: review disabled on invalid address', await p.isDisabled('[data-tw=send-review]'));
  await p.fill('[data-tw=send-to]', '0x12345');
  ok('send: half-typed address is not an error yet', !/is-bad/.test(await p.getAttribute('[data-tw=send-hint]', 'class')));
  await p.click('[data-tw=send-own]');
  await p.fill('[data-tw=send-amt]', '0.01');
  await p.waitForSelector('[data-tw=send-review]:not([disabled]):has-text("Review send")');
  ok('send: valid address passes', /is-ok/.test(await p.getAttribute('[data-tw=send-hint]', 'class')));
  // v0.2.2: "$" toggle on Send (its own remembered choice), then the redesigned confirmation
  ok('send $ toggle: own choice per screen: Send starts in coin units although Swap used $ before', await p.getAttribute('[data-tw=send-amt]', 'data-unit') === 'coin' && (await p.textContent('[data-tw=send-amt-unit]')) === 'ETH ⇄ $');
  await p.click('[data-tw=send-amt-unit]');
  const su = await p.evaluate(() => ({ v: document.querySelector('[data-tw=send-amt]').value, alt: document.querySelector('[data-tw=send-amt-alt]').textContent, unit: document.querySelector('[data-tw=send-amt]').dataset.unit }));
  ok('send $ toggle: 0.01 ETH shows as $32.00, «≈ 0.01 ETH» under it', su.unit === 'usd' && su.v === '32.00' && su.alt === '≈ 0.01 ETH', su);
  await p.waitForSelector('[data-tw=send-review]:not([disabled]):has-text("Review send")');
  await p.click('[data-tw=send-review]'); await p.waitForSelector('.tw-sheet [data-tw=send-confirm]');
  const scf = await p.evaluate(() => { const s = document.querySelector('.tw-sheet'); return { pay: s.querySelector('[data-tw=cf-pay]').textContent, to: s.querySelector('[data-tw=cf-to]').textContent, copy: !!s.querySelector('[data-tw=cf-to] [aria-label="Copy address"]'), total: (s.querySelector('[data-tw=confirm-total]') || {}).textContent, fee: s.querySelector('[data-tw=confirm-fee]').textContent, nfa: /financial advice/i.test(s.innerText), hold: s.querySelector('[data-tw=hold]').textContent }; });
  ok('v0.2.2 send confirm: «You send» 0.01 ETH card, recipient card with name + copy + full address, fee, total, «Send now»; no «Not financial advice»', /0\.01/.test(scf.pay) && /0x[0-9a-fA-F]{40}/.test(scf.to) && scf.copy && /\$/.test(scf.total) && !!scf.fee && /Send now/.test(scf.hold) && !scf.nfa, scf);
  await sheetConfirm();
  await p.waitForSelector('.tw-sheet [data-tw=result]');
  ok('send: result with hash', /hash/.test(await p.innerText('.tw-sheet [data-tw=result]')));
  await p.click('.tw-sheet [data-tw=result] .tw-btn');
  await p.evaluate(() => { localStorage.removeItem('tw.amtUnit.send'); localStorage.removeItem('tw.amtUnit.swap'); });
  // v0.2.2: «Not financial advice» lives only in Menu → About (with «Start with small amounts.»)
  await p.evaluate(() => window.__tw.go('about')); await p.waitForSelector('[data-tw=about-disclaimer]');
  ok('v0.2.2 About: one disclaimer line «Not financial advice. Start with small amounts.»', (await p.textContent('[data-tw=about-disclaimer]')) === 'Not financial advice. Start with small amounts.' && (await p.innerText('.tw-body')).match(/financial advice/gi).length === 1);
  await p.evaluate(() => window.__tw.go('home'));

  // ---------- 6. activity ----------
  await tab('Activity');
  await p.waitForSelector('[data-tw=act-row]');
  ok('activity grouped by day', /Today/i.test(await p.innerText('.tw-body')));
  await shot('activity', W);
  const actId = await p.getAttribute('[data-tw=act-row] >> nth=0', 'data-id');
  await p.click('[data-tw=act-row] >> nth=0');
  await p.waitForSelector('[data-tw=tx-detail]');
  ok('activity row opens the transaction detail (status, date, network rows; back returns to Activity)', await p.locator('[data-tw=tx-detail] [data-tw=txd-status]').count() === 1 && await p.locator('[data-tw=tx-detail] [data-tw=txd-date]').count() === 1 && await p.locator('[data-tw=tx-detail] [data-tw=txd-network]').count() === 1);
  await shot('activity-detail', W);
  await p.click('[data-tw=tx-detail] .tw-head .tw-ibtn'); await p.waitForSelector('[data-tw=act-row]');
  ok('detail: back returns to Activity', (await p.getAttribute('[data-tw=nav-activity]', 'aria-current')) === 'page');

  // ---------- 7. wizard: new agent with a hostile name ----------
  await tab('Agents');
  await p.click('[data-tw=new-agent]');
  await p.click('[data-tw=wiz-next]');
  ok('wizard: empty name is refused', /name/.test(await p.innerText('[data-tw=wiz-hint]')));
  await p.fill('[data-tw=wiz-name]', XSS); await p.click('[data-tw=wiz-next]');
  await p.fill('[data-tw=wiz-line]', '100'); await p.click('[data-tw=wiz-next]');
  const allowAddr = '0x' + 'ab12'.repeat(10);
  await p.fill('[data-tw=wiz-alabel]', 'feed'); await p.fill('[data-tw=wiz-addr]', allowAddr); await p.click('.tw-body .tw-btn:has-text("Add address")');
  await p.click('[data-tw=wiz-next]');
  await p.fill('[data-tw=wiz-ap]', '25'); await p.click('[data-tw=wiz-next]');
  await p.click('[data-tw=wiz-next]');
  await p.waitForSelector('[data-tw=wiz-open]');
  await p.click('[data-tw=wiz-open]');
  await p.waitForSelector('[data-tw=agent-title]');
  await p.waitForFunction(() => document.querySelector('[data-tw=agent-title]').textContent.length > 5);
  ok('wizard created the agent (title is the name as text)', (await p.textContent('[data-tw=agent-title]')) === XSS.slice(0, 24), await p.textContent('[data-tw=agent-title]'));
  ok('XSS: window.__x not set', await p.evaluate(() => window.__x === undefined));
  ok('XSS: no img[src=x] in the page', (await p.locator('img[src=x]').count()) === 0);
  const agentId = (await internals()).agents.slice(-1)[0].id;
  // the mock keeps 24 chars, which defuses the long payload; a short one that would run if rendered as HTML:
  const XSS2 = '<svg onload=__x=2>';
  await p.evaluate(n => window.__api.createAgent({ name: n, dailyLine: 10 }), XSS2);
  await p.keyboard.press('Escape'); await tab('Agents');
  await p.waitForSelector('[data-tw=agent-name]:text-is("' + XSS2 + '")', { timeout: 4000 }).catch(() => {});
  await tab('Activity'); await p.waitForTimeout(300); await tab('Agents'); await p.waitForTimeout(300);
  ok('XSS short payload: name shown as plain text in the list', (await p.locator('[data-tw=agent-name]').allTextContents()).includes(XSS2));
  ok('XSS short payload: no svg[onload], window.__x not set', (await p.locator('svg[onload]').count()) === 0 && await p.evaluate(() => window.__x === undefined));
  await p.click(`[data-tw=agent][data-id="${agentId}"] [data-tw=agent-open]`); await p.waitForSelector('[data-tw=try-go]');

  // ---------- 8. rails ----------
  const propose = async (amount, to, srcOn) => {
    await p.evaluate(() => { const v = document.querySelector('[data-tw=verdict]'); if (v) v.remove(); });
    await p.fill('[data-tw=try-amt]', String(amount));
    await p.selectOption('[data-tw=try-to]', to);
    await p.selectOption('[data-tw=try-net]', 'base');
    const cur = (await p.getAttribute('[data-tw=try-src]', 'aria-checked')) === 'true';
    if (cur !== srcOn) await p.click('[data-tw=try-src]');
    await p.click('[data-tw=try-go]');
    await p.waitForSelector('[data-tw=verdict]');
    return { code: await p.getAttribute('[data-tw=verdict]', 'data-code'), text: await p.innerText('[data-tw=verdict]') };
  };
  let r = await propose(12, '0', true);
  ok('rails: allowed payment within the line', r.code === 'ALLOWED', r);
  r = await propose(10, '0', false);
  ok('rails: NO_SOURCE shown with <sounding>', r.code === 'NO_SOURCE' && /sounding/.test(r.text) && /Nothing was paid/.test(r.text), r);
  r = await propose(10, 'stranger', true);
  ok('rails: UNKNOWN_ADDRESS shown with <chart>', r.code === 'UNKNOWN_ADDRESS' && /chart/.test(r.text) && /Nothing was paid/.test(r.text), r);
  r = await propose(95, '0', true);
  ok('rails: LINE_REACHED shown with <buoy> and "Nothing was paid"', r.code === 'LINE_REACHED' && /buoy/.test(r.text) && /Nothing was paid/.test(r.text), r);
  await shot('agent-card', W);

  // ---------- 9. approvals: approve / cancel / expire ----------
  const ask = async () => { const v = await propose(30, '0', true); ok('rails: above threshold waits (<lighthouse>)', v.code === 'NEEDS_APPROVAL', v); };
  await ask();
  await p.click('.tw-top .tw-ibtn.is-line');
  await p.waitForSelector('[data-tw=req][data-status=pending]');
  ok('inbox badge counts the request', (await p.innerText('.tw-badge')).trim() === '1');
  ok('inbox shows a countdown in seconds', /\d s/.test(await p.innerText('[data-tw=req][data-status=pending] .tw-count')));
  await shot('inbox', W);
  await p.click('[data-tw=req][data-status=pending] [data-tw=approve]');
  await p.waitForSelector('[data-tw=req][data-status=approved]');
  ok('approve: request approved and paid', /Approved/i.test(await p.innerText('[data-tw=req][data-status=approved]')));
  const goAgent = async () => { await p.keyboard.press('Escape'); await p.click(`[data-tw=agent][data-id="${agentId}"] [data-tw=agent-open]`); await p.waitForSelector('[data-tw=try-go]'); };
  await goAgent(); await ask();
  await p.click('.tw-top .tw-ibtn.is-line');
  await p.click('[data-tw=req][data-status=pending] [data-tw=cancel]');
  await p.waitForSelector('[data-tw=req][data-status=cancelled]');
  ok('cancel: request cancelled, not sent', /not sent/i.test(await p.innerText('[data-tw=req][data-status=cancelled]')));
  await goAgent(); await ask();
  await p.click('.tw-top .tw-ibtn.is-line');
  await p.waitForSelector('[data-tw=req][data-status=expired]', { timeout: 7000 });
  ok('expire: "Not sent (safe default)"', /Not sent \(safe default\)/i.test(await p.innerText('[data-tw=req][data-status=expired]')));
  const spent = (await internals()).agents.filter(a => a.id === agentId)[0].spentToday;
  ok('only the approved request was paid (12 + 30)', spent === 42, spent);

  // ---------- 10. kill ----------
  await p.keyboard.press('Escape');
  const ferry = '[data-tw=agent]:has([data-tw=agent-name]:text-is("ferry-07"))';
  await p.click(ferry + ' .tw-btn:has-text("Kill")');
  await sheetConfirm();
  await p.waitForSelector(ferry + ' .tw-st.is-killed');
  ok('kill: agent shows killed and has no buttons', (await p.locator(ferry + ' .tw-btn').count()) === 0);
  await shot('agents', W);

  // ---------- 11. demo traffic ----------
  const n0 = (await internals()).activity.length;
  await p.click('[data-tw=traffic]');
  ok('traffic switch on (role=switch, aria-checked)', (await p.getAttribute('[data-tw=traffic]', 'aria-checked')) === 'true' && (await p.evaluate(() => window.__api.getState().agentsRunning)));
  await p.waitForTimeout(3400);
  ok('traffic: agents proposed payments', (await internals()).activity.length > n0);
  await p.click('[data-tw=traffic]');
  ok('traffic switch off', !(await p.evaluate(() => window.__api.getState().agentsRunning)));

  // ---------- 12. layout: no horizontal scroll, targets >= 44 ----------
  const screens = [['home', null], ['swap', null], ['agent', { id: agentId }], ['inbox', null], ['settings', null], ['newagent', null], ['receive', null], ['bridge', null], ['send', null], ['agents', null], ['activity', null], ['tx', { id: actId }], ['token', { chain: 'ethereum', sym: 'ETH' }], ['token', { chain: 'arbitrum', sym: 'ARB' }]];
  const overflow = () => p.evaluate(() => { const d = document.scrollingElement; const b = document.querySelector('.tw-body'); return { page: d.scrollWidth - window.innerWidth, body: b.scrollWidth - b.clientWidth }; });
  const targets = () => p.evaluate(() => {
    const bad = []; const win = document.querySelector('.tw-win'); const wr = win.getBoundingClientRect();
    win.querySelectorAll('button, select, input:not([type=checkbox]):not([data-tw=pin]), label.tw-cbx, [role=switch], [role=tab]').forEach(el => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; if (r.bottom < wr.top || r.top > wr.bottom) return;
      if (el.closest('.tw-pin') && el.tagName === 'INPUT') return;
      if (el.tagName === 'INPUT' && el.closest('.tw-search, .tw-box')) return; // the whole field row is >= 44 and focuses the input
      const extra = el.matches('.tw-chip, .tw-max') ? 12 : 0; // ::before extends the hit area by 6px top and bottom
      if (r.height + extra < 44 - 0.5 || r.width < 44 - 0.5) bad.push((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    });
    return bad;
  });
  const allBad = new Set();
  for (const w of [360, 390, 1280]) {
    await p.setViewportSize({ width: w, height: w === 1280 ? 800 : 780 });
    let worst = { page: 0, body: 0 };
    for (const [v, prm] of screens) {
      await p.evaluate(([v, prm]) => window.__tw.go(v, prm), [v, prm]); await p.waitForTimeout(150);
      const o = await overflow(); if (o.page > worst.page || o.body > worst.body) worst = { page: o.page, body: o.body, v };
      (await targets()).forEach(b => allBad.add(v + ': ' + b));
    }
    ok('no horizontal scroll at ' + w + 'px (' + screens.length + ' screens, with the transaction detail)', worst.page <= 0 && worst.body <= 0, worst);
  }
  await p.evaluate(() => window.__tw.go('home')); await tab('Activity'); await tab('Tokens');
  (await targets()).forEach(b => allBad.add('home: ' + b));
  ok('touch targets >= 44 px on every checked screen', allBad.size === 0, [...allBad].slice(0, 12));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => window.__tw.go('home'));
  await tab('Agents'); await p.waitForTimeout(400);
  await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; });
  await shot('home-390');
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.evaluate(() => window.__tw.go('home')); await tab('Tokens'); await p.waitForTimeout(500);
  await p.evaluate(() => { document.querySelector('.tw-body').scrollTop = 0; });
  await shot('home', W);

  // ---------- 13. reduced motion ----------
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.evaluate(() => window.__tw.go('swap')); await p.waitForTimeout(100);
  ok('reduced motion: no running animations', await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length === 0));
  await p.emulateMedia({ reducedMotion: 'no-preference' });

  // ---------- 14. lock now + unmount ----------
  await p.evaluate(() => window.__tw.go('settings'));
  await p.click('[data-tw=lock]');
  await p.waitForSelector('[data-tw=pin]');
  ok('Lock now returns to the PIN screen', true);
  ok('ui5 nav: hidden on the lock screen', await p.evaluate(() => { const n = document.querySelector('[data-tw=nav]'); return !!n && n.hidden && n.getBoundingClientRect().height === 0; }));
  await p.evaluate(() => TidemarkWallet.unmount());
  ok('unmount removes the wallet', (await p.locator('.tw-root').count()) === 0);
  ok('console is clean', errors.length === 0, errors);

  console.log(`\n${pass} passed, ${fail} failed` + (fail ? '\nFAILED: ' + fails.join(' | ') : ''));
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e.message.split('\n')[0]); console.log(`\n${pass} passed, ${fail + 1} failed (crash)`); process.exit(2); });
