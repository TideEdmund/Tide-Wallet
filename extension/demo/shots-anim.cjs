// anim: 400 px frames of every stage of the agent's life (Play agent story) and the approve -> confirmed sequence.
// Run: NODE_PATH=<node_modules with playwright> node demo/shots-anim.cjs [outDir]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = path.resolve(__dirname, 'tidemark-panel-demo.html'), OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'shots-anim'));
fs.mkdirSync(OUT, { recursive: true });
const URL0 = 'file:///' + FILE.replace(/\\/g, '/');
(async () => {
  const br = await chromium.launch({ headless: true, channel: 'chromium' });
  const ctx = await br.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL0); await p.waitForSelector('.tm-onb');
  await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")'); await p.waitForSelector('.tw-acts'); await p.waitForTimeout(800);
  await p.click('[data-tw=open-menu]'); await p.click('[data-tw=demo-seed]');
  await p.waitForFunction(() => /Sample agents loaded/.test((document.querySelector('.tw-toast') || {}).textContent || ''), null, { timeout: 30000 });
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.click('[data-tw=open-menu]'); await p.click('[data-tw=demo-story]');
  let n = 0, last = '', t0 = Date.now(), done = false;
  p.evaluate(async () => { await globalThis.tmDemoStoryDone; globalThis.__sd = 1; });
  while (!done && Date.now() - t0 < 90000 && n < 70) {
    const sig = await p.evaluate(() => {
      const L = (globalThis.tmDemoStoryLog || []).length, tx = document.querySelector('.tw-tx'), k = tx ? [...tx.querySelectorAll('.tw-tx-s.is-done')].length + (tx.classList.contains('is-final') ? 'F' : '') : '-';
      const tt = document.querySelector('.tw-toast.is-on'), ok = document.querySelector('[data-tw=conn-ok]') ? 'ok' : document.querySelector('.tm-conn') ? 'conn' : '-';
      const away = document.querySelector('.tw-agent.fx-wave') ? 'w' : '-', row = document.querySelector('.tw-act-row.is-new') ? 'r' : '-';
      return [L, k, tt ? tt.textContent : '', ok, away, row, globalThis.__sd ? 'D' : ''].join('|');
    });
    if (sig !== last) { last = sig; const nm = String(n).padStart(2, '0') + '-' + sig.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40); await p.screenshot({ path: path.join(OUT, nm + '.png') }); n++; }
    if (/D$/.test(sig)) done = true; else await p.waitForTimeout(120);
  }
  console.log('frames', n, 'errors', JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
