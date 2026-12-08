// chathelp: screenshots of the help guide and "Watch a test agent" in the demo panel (400x800, dpr 2, ?sea=gl) + 360 px, + a short webm.
// Run: node demo/build-demo.mjs && NODE_PATH=<node_modules with playwright> node demo/shots-chathelp.cjs [outDir]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = path.resolve(__dirname, 'tidemark-panel-demo.html');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'shots-chathelp'));
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///' + FILE.replace(/\\/g, '/') + '?sea=gl';
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium', args: GL });
  async function open(W, video) {
    const ctx = await br.newContext({ viewport: { width: W, height: 800 }, deviceScaleFactor: 2, ...(video ? { recordVideo: { dir: OUT, size: { width: W, height: 800 } } } : {}) });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(URL0); await p.waitForSelector('.tm-onb');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('[data-tw=nav-chat]'); await p.waitForTimeout(900);
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(700);
    return { ctx, p, errs };
  }
  const hs = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const lastBot = p => p.locator('.tw-msg.is-bot').last();
  const botN = p => p.locator('[data-tw=msg-bot]').count();
  const waitBot = async (p, n) => p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n, { timeout: 15000 });
  const shot = async (p, name, el) => {
    await p.waitForTimeout(500);
    if (el) { await el.scrollIntoViewIfNeeded(); await p.evaluate(e => { const b = e.closest('.tw-body') || document.scrollingElement; const r = e.getBoundingClientRect(); b.scrollTop += r.top - 70; }, await el.elementHandle()); await p.waitForTimeout(250); }
    await p.screenshot({ path: path.join(OUT, name + '.png') }); console.log(name, 'hscroll', await hs(p));
  };
  // ---------- 400 px ----------
  const { ctx, p, errs } = await open(400);
  await shot(p, '00-chat-intro-new-wallet');
  let n = await botN(p); await p.click('[data-tw=chat-try-help]'); await waitBot(p, n);
  let m = lastBot(p); await shot(p, '01-help-guide-start', m.locator('[data-view=show_guide]'));
  await m.locator('[data-tw=v-guide-tab][data-topic=agents]').click(); await p.waitForTimeout(1600);
  await shot(p, '02-help-agents-diagram', m.locator('[data-view=show_guide]'));
  await m.locator('[data-tw=v-guide-tab][data-topic=rails]').click(); await p.waitForTimeout(2200);
  await shot(p, '03-help-rails', m.locator('[data-view=show_guide]'));
  // the test agent: pause, then step to the frames we want
  n = await botN(p); await p.click('[data-tw=quick-demo]'); await waitBot(p, n);
  m = lastBot(p); const card = m.locator('[data-view=show_agent_demo]');
  await card.locator('[data-tw=v-sim-steps]').waitFor();
  await card.locator('[data-tw=v-sim-play]').click();                        // pause
  const to = async (step, frame) => { for (let i = 0; i < 40; i++) { const s = await card.getAttribute('data-step'), f = await card.getAttribute('data-frame'); if (s === String(step) && f === frame) return; await card.locator('[data-tw=v-sim-step]').click(); await p.waitForTimeout(120); } throw new Error('frame not reached ' + step + ' ' + frame); };
  const pay = card.locator('[data-tw=v-sim-agent]');
  await to(1, 'verdict'); await shot(p, '04-sim-step1-paid', pay);
  await to(2, 'ask'); await shot(p, '05-sim-step2-waits-for-you', pay);
  await card.locator('[data-tw=v-sim-approve]').click(); await to(2, 'verdict'); await shot(p, '06-sim-step2-approved', pay);
  await to(3, 'verdict'); await shot(p, '07-sim-step3-refused-allowed-list', pay);
  await to(5, 'verdict'); await shot(p, '08-sim-step5-refused-daily-line', pay);
  await card.locator('[data-tw=v-sim-own]').click(); await card.locator('[data-tw=v-sim-in][data-k=dailyLine]').fill('50');
  await shot(p, '09-sim-own-numbers-form', card.locator('[data-tw=v-sim-form]'));
  n = await botN(p); await p.click('[data-tw=chat-input]'); await p.keyboard.type('what fees do I pay?'); await p.keyboard.press('Enter'); await waitBot(p, n);
  await shot(p, '10-local-answer-with-buttons', lastBot(p));
  n = await botN(p); await p.click('[data-tw=chat-input]'); await p.keyboard.type('как правильно запустить агента?'); await p.keyboard.press('Enter'); await waitBot(p, n);
  await shot(p, '11-local-answer-ru-agents', lastBot(p));
  const small = await p.evaluate(() => [...document.querySelectorAll('.tw-vw button, .tw-vw a.tw-btn, [data-tw=v-actions] button, .tw-chat-quick button, [data-tw=chat-intro] button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.trim().slice(0, 30) + ':' + Math.round(b.getBoundingClientRect().height)));
  console.log('400 small targets', JSON.stringify(small)); console.log('400 errors', JSON.stringify(errs));
  await ctx.close();
  // ---------- 360 px ----------
  const s = await open(360);
  n = await botN(s.p); await s.p.click('[data-tw=chat-try-help]'); await waitBot(s.p, n);
  await shot(s.p, '12-help-guide-360', lastBot(s.p).locator('[data-view=show_guide]'));
  n = await botN(s.p); await s.p.click('[data-tw=quick-demo]'); await waitBot(s.p, n); await s.p.waitForTimeout(2600);
  await shot(s.p, '13-sim-360', lastBot(s.p).locator('[data-view=show_agent_demo]'));
  console.log('360 errors', JSON.stringify(s.errs));
  await s.ctx.close();
  // ---------- webm: the simulation playing ----------
  if (!process.env.NO_VIDEO) {
    const v = await open(400, true);
    n = await botN(v.p); await v.p.click('[data-tw=quick-demo]'); await waitBot(v.p, n);
    await v.p.evaluate(() => { const c = document.querySelector('[data-view=show_agent_demo]'); c.scrollIntoView({ block: 'start' }); });
    await v.p.waitForTimeout(26000);
    const vid = v.p.video(); await v.ctx.close(); const f = await vid.path(); fs.renameSync(f, path.join(OUT, '14-sim-playing.webm')); console.log('video', path.join(OUT, '14-sim-playing.webm'));
  }
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
