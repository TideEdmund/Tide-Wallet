// Full proof through the REAL extension (dist/) in Chrome: an agent page on http://localhost calls window.tide; the owner's actions
// (Connect, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) are clicks in the wallet panel, as a person does them.
// Every step is checked on chain: a paid step = mined transaction(s) from the agent wallet; a refused step = its nonce did not move.
//
//   node build.mjs && NODE_PATH=<node_modules with playwright> node tools/proof-browser.cjs            Ethereum mainnet, REAL money (asks "yes")
//   PROOF_DRY=1 ...   a throwaway EMPTY wallet: nothing can be sent, no money needed. Every refusal is checked for real (the daily line
//                     is lowered for LINE_REACHED, since nothing was spent); paid steps end in FUNDS. Output: ../proof/dry/ethereum-browser-dry.json
//   RECORD=1 ...      with PROOF_DRY=1: a video of the wallet panel and the agent page (../proof/dry/video/). TRACE=1 adds a Playwright
//                     trace (~80 MB, open with npx playwright show-trace). Never on a real wallet: the trace holds the phrase typed at import.
//   HEADED=1 ...      show the browser
// Wallet: test/.mainnet-proof-wallet.json (gitignored; create it with: CHAIN=ethereum node tools/proof-run.mjs --init). Money stays with the owner:
// payments go only to index 1 of the same wallet; swaps turn USDC into ETH on the same agent wallet. Output: ../proof/ethereum-browser.json
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http'); const readline = require('readline');
const DIST = path.resolve(__dirname, '../dist'), OUT = path.resolve(__dirname, '../../proof');
const CHAIN = 'ethereum', EXPLORER = 'https://etherscan.io', RPC = 'https://ethereum-rpc.publicnode.com', USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const DRY = process.env.PROOF_DRY === '1', PW = 'proof browser ' + Math.random().toString(36).slice(2, 8) + ' 42';
const RAILS = { dailyLine: 0.5, perTxLimit: 0.25, approveAbove: 0.2 };   // sized for what is left on the proof wallet after runs 1-2
// every amount of the run in one place (USDC). Spent on the daily line: pay1 + approve + swap + plan + stopAsk = 0.37 < 0.5
const V = { pay1: 0.05, over: 0.3, ask: 0.21, approve: 0.22, lineHit: 0.24, wk: 0.3, small: 0.05, swap: 0.05, plan: 0.03, planBudget: 0.06, stopAsk: 0.02 };
const CEIL = { usdcOut: 0.36, eth: 0.001 };                                   // the run stops above these (USDC leaving the agent wallet, ETH gas)
const STRANGER = '0x000000000000000000000000000000000000dEaD';

(async () => {
  const viem = await import('viem'), { mnemonicToAccount, generateMnemonic, english } = await import('viem/accounts');
  const reader = viem.createPublicClient({ transport: viem.http(RPC) });
  let W;
  if (DRY) { const m = generateMnemonic(english); W = { mnemonic: m, address0: mnemonicToAccount(m, { addressIndex: 0 }).address, address1: mnemonicToAccount(m, { addressIndex: 1 }).address }; }
  else W = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../test/.mainnet-proof-wallet.json'), 'utf8'));
  const A0 = W.address0, A1 = W.address1;
  const nonce = () => reader.getTransactionCount({ address: A0, blockTag: 'pending' });
  const usdcOf = a => reader.readContract({ address: USDC, abi: viem.erc20Abi, functionName: 'balanceOf', args: [a] });
  const [eth0, usdc0] = await Promise.all([reader.getBalance({ address: A0 }), usdcOf(A0)]);
  console.log((DRY ? 'DRY (empty throwaway wallet) · ' : 'MAINNET · REAL MONEY · ') + 'Ethereum · agent wallet ' + A0 + ' · ' + viem.formatEther(eth0) + ' ETH · ' + viem.formatUnits(usdc0, 6) + ' USDC');
  if (!DRY) {
    if (Number(viem.formatUnits(usdc0, 6)) < 0.355 || Number(viem.formatEther(eth0)) < 0.0005) { console.log('Needs at least 0.355 USDC and 0.0005 ETH on ' + A0 + ' (run tools/proof-run.mjs first: it swaps ETH -> USDC).'); process.exitCode = 2; return; }
    console.log('\nPlan (real money on Ethereum, through the extension in Chrome):\n  the agent pays ' + V.pay1 + ' + ' + V.approve + ' USDC to ' + A1 + ' (index 1 of THIS wallet)\n  the agent swaps ' + V.swap + ' USDC -> ETH, a DCA plan swaps ' + V.plan + ' USDC -> ETH (same wallet)\n  every other step is a refusal: nothing signed\n  ceilings: ' + CEIL.usdcOut + ' USDC leaving the agent wallet, ' + CEIL.eth + ' ETH gas');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = await new Promise(r => rl.question('\nType yes to start: ', r)); rl.close();
    if (String(ans).trim().toLowerCase() !== 'yes') { console.log('Cancelled. Nothing was sent.'); process.exitCode = 3; return; }
  }

  const page = '<!doctype html><meta charset=utf-8><title>Proof agent</title><h1>Proof agent</h1><p>This page only calls window.tide. The wallet decides.</p>';
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(page); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const SITE = 'http://localhost:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-proof-'));
  const REC = DRY && process.env.RECORD === '1', DRYOUT = path.join(OUT, 'dry');
  if (process.env.RECORD === '1' && !DRY) throw new Error('RECORD=1 works only with PROOF_DRY=1 (a trace would contain the recovery phrase)');
  if (REC) fs.mkdirSync(path.join(DRYOUT, 'video'), { recursive: true });
  const ctx = await chromium.launchPersistentContext(dir, { headless: !process.env.HEADED, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST],
    ...(REC ? { recordVideo: { dir: path.join(DRYOUT, 'video'), size: { width: 400, height: 860 } } } : {}) });
  const TRACE = REC && process.env.TRACE === '1', vids = {};
  if (TRACE) await ctx.tracing.start({ screenshots: true, snapshots: true, title: 'Tide Wallet proof, dry run' });
  const steps = []; let usdcOut = 0, gasEth = 0, fatal = null;
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const panel = await ctx.newPage(); await panel.setViewportSize({ width: 400, height: 860 }); if (REC) vids.panel = panel.video();
    await panel.goto('chrome-extension://' + id + '/sidepanel.html'); await panel.waitForSelector('.tm-onb');
    await panel.click('button:text-is("I have a recovery phrase")'); await panel.fill('textarea', W.mnemonic);
    const pws = panel.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await panel.click('button:text-is("Import")'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });
    // the owner's own channel (the panel talks to the wallet exactly like this)
    const call = (m, ...a) => panel.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 5000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a }); }), [m, a]);
    const st = await call('getState'); const ws = await call('listWallets'); const me = (ws || []).find(w => w.id === st.activeWalletId);
    if (!me || me.address.toLowerCase() !== A0.toLowerCase()) throw new Error('imported wallet address does not match the proof wallet');
    const home = async () => { for (let i = 0; i < 6; i++) { if (await panel.$('.tw-acts')) break; await panel.keyboard.press('Escape'); await panel.waitForTimeout(150); } await panel.click('[data-tw=nav-home]').catch(() => {}); await panel.waitForSelector('.tw-acts'); };

    // ---------- the agent page; the owner connects it in the panel ----------
    const ag = await ctx.newPage(); if (REC) { vids.agent = ag.video(); await ag.setViewportSize({ width: 400, height: 860 }); } await ag.goto(SITE);
    await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]'); await panel.waitForSelector('[data-tw=site-connect]');
    await panel.click('[data-tw=site-connect]'); await panel.waitForSelector('[data-tw=site-origin]'); await panel.fill('[data-tw=site-origin]', SITE); await panel.click('[data-tw=site-allow]');
    await ag.waitForFunction(() => !!window.tide, null, { timeout: 15000 }); await home();
    // the wallet allows a site 30 requests a minute (RATE_LIMIT above): keep under 25
    const hits = []; const slot = async () => { for (;;) { const t = Date.now(); while (hits.length && t - hits[0] > 61000) hits.shift(); if (hits.length < 25) { hits.push(t); return; } await ag.waitForTimeout(1000); } };
    const R = async (m, p) => { await slot(); return ag.evaluate(([m, p]) => window.tide.request({ method: m, params: p }), [m, p || {}]); };
    const c = await R('tide_connect', { name: 'Proof agent', reason: 'public proof of the rails' });
    if (c.status !== 'pending') throw new Error('tide_connect: ' + JSON.stringify(c));
    await panel.waitForSelector('.tm-conn', { timeout: 15000 });
    await panel.fill('.tm-conn [aria-label="Daily line, USDC"]', String(RAILS.dailyLine)); await panel.fill('.tm-conn [aria-label="Ask me above, USDC"]', String(RAILS.approveAbove));
    await panel.fill('.tm-conn [aria-label="Per payment, USDC"]', String(RAILS.perTxLimit));
    await panel.fill('.tm-conn [aria-label="Allowed address"]', A1); await panel.fill('.tm-conn [aria-label="Address label"]', 'recipient (same wallet)');
    await panel.selectOption('.tm-conn [data-tw=conn-net]', CHAIN); await panel.check('.tm-conn [data-tw=conn-real-ok]');
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 15000 });
    const AG = ((await call('listAgents')) || []).find(a => a.name === 'Proof agent'); if (!AG) throw new Error('agent not created');
    const upd = p => call('updateAgent', AG.id, p);

    // ---------- step helpers ----------
    async function mined(hashes) {
      let moved = 0n;
      for (const h of hashes) {
        const rc = await reader.waitForTransactionReceipt({ hash: h, timeout: 300000, pollingInterval: 3000 });
        if (rc.status !== 'success') throw new Error('tx failed on chain: ' + h);
        gasEth += Number(viem.formatEther(rc.gasUsed * rc.effectiveGasPrice));
        for (const l of rc.logs) if (l.address.toLowerCase() === USDC.toLowerCase()) { try { const e = viem.decodeEventLog({ abi: viem.erc20Abi, data: l.data, topics: l.topics }); if (e.eventName === 'Transfer' && e.args.from.toLowerCase() === A0.toLowerCase()) moved += e.args.value; } catch (e) { /* not a transfer */ } }
      }
      usdcOut += Number(viem.formatUnits(moved, 6));
      if (usdcOut > CEIL.usdcOut + 1e-9 || gasEth > CEIL.eth) throw new Error('ceiling reached: stopped (' + usdcOut + ' USDC out, ' + gasEth + ' ETH gas)');
      return viem.formatUnits(moved, 6);
    }
    // kind: 'paid' (n txs expected) | 'refused' (code) | 'info'
    async function step(rail, title, run, expect) {
      const before = await nonce(); let out;
      try { out = await run(); } catch (e) { out = { error: e.message }; }
      let txs = out.txs || [], moved = null;
      if (txs.length && !DRY) { try { moved = await mined(txs); } catch (e) { out.error = e.message; } }
      const after = await nonce();
      const row = { n: steps.length + 1, rail, title, needsFunds: !!(expect.paid || expect.needsFunds), code: out.code || null, verdict: out.verdict || null, message: out.message || out.error || null, tx: txs[0] || null, txs, moved, nonceBefore: before, nonceAfter: after };
      if (expect.paid) row.pass = DRY ? out.code === 'FUNDS' || (out.verdict || '').startsWith('needs') || !!out.dryOk : !out.error && txs.length >= 1 && after >= before + txs.length;
      else if (expect.code) row.pass = !out.error && new RegExp('^(' + expect.code + ')$').test(out.code || (DRY && out.verdict === 'needs_approval' ? 'NEEDS_APPROVAL' : '')) && after === before;
      else row.pass = !out.error && !!expect.check(out) && after === before;
      steps.push(row);
      console.log((row.pass ? 'PASS ' : 'FAIL ') + String(row.n).padStart(2) + ' [' + rail + '] ' + title + ' → ' + (row.code || row.verdict || row.message || '') + (row.tx ? ' ' + EXPLORER + '/tx/' + row.tx : '') + ' · nonce ' + before + '→' + after);
      if (out.error && !DRY) { fatal = out.error; throw new Error(out.error); }
      return out;
    }
    const pay = (amount, extra) => R('tide_propose', { chain: CHAIN, asset: 'USDC', amount, to: A1, source: 'proof price list', what: 'proof', ...(extra || {}) });
    const hashOf = r => r && r.receipt && r.receipt.hash ? [r.receipt.hash] : [];
    const openInbox = async () => { await home(); await panel.click('.tw-top .tw-ibtn.is-line'); };
    async function clickApproval(which) {          // which: 'approve' | 'cancel' (buttons on the waiting request in the inbox)
      await openInbox(); await panel.waitForSelector('[data-tw=req][data-status=pending] [data-tw=' + which + ']', { timeout: 20000 });
      await panel.click('[data-tw=req][data-status=pending] [data-tw=' + which + ']');
    }
    // wait for a FINAL status: 'sending' means the wallet is still signing and broadcasting (mainnet run 1 stopped here and closed the browser mid-send)
    const FINAL = s => s && s.status && !['pending', 'sending'].includes(s.status);
    async function waitStatus(apId, ok, ms) { let s = null; const end = Date.now() + (ms || 300000); while (Date.now() < end) { const x = await R('tide_status', { approvalId: apId }); if (x && x.status) s = x; if (s && FINAL(s) && ok(s)) return s; await ag.waitForTimeout(3000); } return s || { status: 'no answer' }; }

    // ================= the run =================
    // daily line V.line; spent: pay1 + approve = 0.27, then swap 0.05 + plan 0.03 = 0.35, + the Stop-all request 0.02 = 0.37 (all below 0.5)
    await step('info', 'The site reads its own rails (tide_info)', async () => { const i = await R('tide_info'); return { verdict: 'line ' + i.agent.dailyLine + ' · per payment ' + i.agent.perTxLimit + ' · asks above ' + i.agent.approveAbove + ' · ' + i.agent.chains.join(','), i }; },
      { check: o => o.i && o.i.connected && o.i.agent.dailyLine === RAILS.dailyLine && o.i.agent.perTxLimit === RAILS.perTxLimit && o.i.agent.approveAbove === RAILS.approveAbove && o.i.agent.chains.join() === CHAIN });
    await step('check', 'Dry run of ' + V.pay1 + ' USDC (tide_check): the same rails, nothing sent', async () => { const r = await R('tide_check', { type: 'pay', chain: CHAIN, amount: V.pay1, to: A1, source: 'proof' }); return { verdict: 'check: ' + r.verdict, r }; },
      { check: o => o.r && o.r.check === true && o.r.verdict === 'allowed' });
    await step('buoy', 'Pay ' + V.pay1 + ' USDC to the allowed address', async () => { const r = await pay(V.pay1); return { ...r, txs: hashOf(r) }; }, { paid: true });
    await step('buoy', 'Pay ' + V.over + ' USDC (per payment ' + RAILS.perTxLimit + ')', async () => pay(V.over), { code: 'PER_TX_LIMIT' });
    // Cancel and "no answer" first: they spend nothing, so the line stays free for the approved payment
    await step('lighthouse', 'Pay ' + V.ask + ' USDC (asks above ' + RAILS.approveAbove + '): the owner clicks Cancel', async () => {
      const r = await pay(V.ask); if (r.verdict !== 'needs_approval') return r;
      await clickApproval('cancel'); const s = await waitStatus(r.approvalId, () => true, 60000); return { verdict: 'needs_approval → ' + s.status, s };
    }, { check: o => !!o.s && o.s.status === 'cancelled' });
    await step('lighthouse', 'Pay ' + V.ask + ' USDC: nobody answers in 10 s (not sent)', async () => {
      await upd({ timelockSec: 10 }); const r = await pay(V.ask); if (r.verdict !== 'needs_approval') { await upd({ timelockSec: 60 }); return r; }
      const s = await waitStatus(r.approvalId, () => true, 60000); await upd({ timelockSec: 60 }); return { verdict: 'needs_approval → ' + s.status, s };
    }, { check: o => !!o.s && o.s.status === 'expired' });
    await step('lighthouse', 'Pay ' + V.approve + ' USDC (asks above ' + RAILS.approveAbove + '): the owner clicks Approve in the panel', async () => {
      const r = await pay(V.approve); if (r.verdict !== 'needs_approval') return r;
      await clickApproval('approve'); const s = await waitStatus(r.approvalId, () => true);
      return { verdict: 'needs_approval → ' + s.status, code: s.status === 'approved' ? null : (s.code || null), txs: s.receipt && s.receipt.hash ? [s.receipt.hash] : [], dryOk: DRY && /approved|cancelled|failed|FUNDS/.test(s.status + ' ' + (s.code || '')) };
    }, { paid: true });
    // DRY: nothing was spent, so the daily line is lowered to 0.1 for this one step (the same check, the same code)
    await step('buoy', DRY ? 'Pay ' + V.lineHit + ' USDC with the daily line lowered to 0.1 (nothing spent in a dry run)' : 'Pay ' + V.lineHit + ' USDC: ' + (V.pay1 + V.approve).toFixed(2) + ' already spent today, daily line ' + RAILS.dailyLine,
      async () => { if (!DRY) return pay(V.lineHit); await upd({ dailyLine: 0.1 }); const r = await pay(V.lineHit); await upd({ dailyLine: RAILS.dailyLine }); return r; }, { code: 'LINE_REACHED' });
    await step('buoy', 'Week line set to ' + (DRY ? 0.01 : V.wk) + ': pay ' + V.small + ' USDC', async () => { await upd({ weekLine: DRY ? 0.01 : V.wk }); const r = await pay(V.small); await upd({ weekLine: null }); return r; }, { code: 'WEEK_LINE_REACHED' });
    await step('buoy', 'Month line set to ' + (DRY ? 0.01 : V.wk) + ': pay ' + V.small + ' USDC', async () => { await upd({ monthLine: DRY ? 0.01 : V.wk }); const r = await pay(V.small); await upd({ monthLine: null }); return r; }, { code: 'MONTH_LINE_REACHED' });
    await step('chart', 'Pay ' + V.small + ' USDC to an address outside the allow-list', async () => R('tide_propose', { chain: CHAIN, asset: 'USDC', amount: V.small, to: STRANGER, source: 'proof', what: 'proof' }), { code: 'UNKNOWN_ADDRESS|NOT_ALLOWED' });
    await step('chart', 'Pay ' + V.small + ' USDC on a network the agent is not on (Base)', async () => R('tide_propose', { chain: 'base', asset: 'USDC', amount: V.small, to: A1, source: 'proof', what: 'proof' }), { code: 'NOT_ALLOWED' });
    await step('sounding', 'Pay ' + V.small + ' USDC with no price source', async () => pay(V.small, { source: '' }), { code: 'NO_SOURCE' });
    await step('switch', 'Working hours set to a window that excludes now: pay ' + V.small + ' USDC', async () => {
      const d = new Date(Date.now() + 2 * 3600e3), e = new Date(Date.now() + 3 * 3600e3), hm = x => String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
      await upd({ hours: { from: hm(d), to: hm(e) } }); const r = await pay(V.small); await upd({ hours: null }); return r;
    }, { code: 'OUTSIDE_HOURS' });
    // ---- agent swaps ----
    const swp = (amount, extra) => R('tide_swap', { chain: CHAIN, from: 'USDC', to: 'ETH', amount, source: 'DefiLlama', what: 'proof swap', ...(extra || {}) });
    await step('chart', 'Swap ' + V.swap + ' USDC → ETH while "Can swap" is off', async () => swp(V.swap), { code: 'NOT_ALLOWED' });
    await upd({ canSwap: true, swapTokens: ['USDC', 'ETH'] });
    await step('swap', 'Swap ' + V.swap + ' USDC → ETH (owner allowed swaps of USDC and ETH)', async () => { const r = await swp(V.swap); return { ...r, txs: r.receipt ? [r.receipt.hash].filter(Boolean) : [] }; }, { paid: true });
    await step('sounding', 'Swap asking 3 % slippage (the agent may ask at most 0.5 %)', async () => swp(V.small, { slippageBps: 300 }), { code: 'SLIPPAGE_LIMIT' });
    await step('chart', 'Swap USDC → WBTC (not on the agent\u2019s coin list)', async () => R('tide_swap', { chain: CHAIN, from: 'USDC', to: 'WBTC', amount: V.small, source: 'DefiLlama', what: 'proof' }), { code: 'TOKEN_NOT_ALLOWED' });
    // ---- one approval, a whole plan; an order approved and cancelled ----
    await step('plan', 'DCA plan ' + V.plan + ' USDC → ETH, 1 run, budget ' + V.planBudget + ': the owner approves it in the panel, the wallet runs the step', async () => {
      const p = await R('tide_plan', { type: 'dca', params: { chain: CHAIN, from: 'USDC', to: 'ETH', amount: V.plan }, schedule: { everySec: 3600 }, maxRuns: 1, budget: V.planBudget, source: 'DefiLlama', what: 'proof DCA' });
      if (p.verdict !== 'needs_approval') return p;
      await openInbox(); await panel.waitForSelector('[data-tw=tcard][data-kind=plan] [data-tw=trade-approve]', { timeout: 20000 }); await panel.click('[data-tw=tcard][data-kind=plan] [data-tw=trade-approve]');
      let x; const end = Date.now() + 180000; while (Date.now() < end) { x = (((await R('tide_plans')) || {}).plans || []).find(q => q.id === p.planId); if (x && x.history.length && x.history[0].status !== 'pending') break; await ag.waitForTimeout(4000); }
      const h = x && x.history[0]; return { verdict: 'plan ' + (x && x.status) + ' · step ' + (h && h.status), code: h && h.status !== 'done' ? h.code || null : null, txs: h && h.hash ? [h.hash] : [], dryOk: DRY && !!h };
    }, { paid: true });
    await step('order', 'Limit buy at a price far below the market: the owner approves, it waits, the agent cancels it', async () => {
      const o = await R('tide_order', { type: 'limit_buy', chain: CHAIN, pair: 'ETH/USDC', amount: V.small, triggerPrice: 10, expiresAt: Date.now() + 864e5, source: 'DefiLlama', what: 'proof order' });
      if (o.verdict !== 'needs_approval') return o;
      await openInbox(); await panel.waitForSelector('[data-tw=tcard][data-kind=order] [data-tw=trade-approve]', { timeout: 20000 }); await panel.click('[data-tw=tcard][data-kind=order] [data-tw=trade-approve]');
      let s; for (let i = 0; i < 10; i++) { s = (((await R('tide_orders')) || {}).orders || []).find(q => q.id === o.orderId); if (s && s.status === 'active') break; await ag.waitForTimeout(2000); }
      const cx = await R('tide_order_cancel', { orderId: o.orderId }); return { verdict: 'order ' + (s && s.status) + ' → ' + (cx.status || cx.code), s, cx };
    }, { check: o => !!o.s && o.s.status === 'active' && !!o.cx && o.cx.status === 'cancelled' });
    await step('switch', 'Cooldown 15 min set by the owner: a second swap right away', async () => { await upd({ cooldownSec: 900 }); const r = await swp(V.small); await upd({ cooldownSec: null }); return r; }, { code: DRY ? 'COOLDOWN|FUNDS' : 'COOLDOWN', needsFunds: DRY });
    // ---- the owner's buttons ----
    await step('switch', 'The owner clicks Pause on the agent card: pay ' + V.small + ' USDC', async () => {
      await home(); await panel.click('[data-tw=nav-agents]'); const card = panel.locator('[data-tw=agent]', { hasText: 'Proof agent' }).first();
      await card.locator('button:text-is("Pause")').click(); await panel.waitForTimeout(600); const r = await pay(V.small);
      await card.locator('button:text-is("Resume")').click(); await panel.waitForTimeout(600); return r;
    }, { code: 'PAUSED' });
    await step('switch', 'A request waits for the owner; the owner clicks Stop all agents', async () => {
      await upd({ approveAbove: 0.01 }); const w = await pay(V.stopAsk);   // a small request that waits, without touching the daily line
      await home(); await panel.click('[data-tw=nav-agents]'); await panel.waitForSelector('[data-tw=stop-all]');
      await panel.click('[data-tw=stop-all]'); await panel.waitForSelector('[data-tw=stopall-sheet]'); await panel.keyboard.press('Enter'); await panel.waitForSelector('[data-tw=stopall-sheet]', { state: 'detached' });
      const s = w.approvalId ? await R('tide_status', { approvalId: w.approvalId }) : null; const r = await pay(V.small);
      return { verdict: 'waiting request → ' + (s && s.status) + '; next payment → ' + (r.code || r.verdict), code: r.code, s };
    }, { code: 'PAUSED' });
    await step('switch', 'The owner clicks Kill: the agent is stopped for good', async () => {
      await call('resumeAgent', AG.id); await home(); await panel.click('[data-tw=nav-agents]');
      await panel.locator('[data-tw=agent]', { hasText: 'Proof agent' }).first().locator('[data-tw=agent-kill]').click(); await panel.waitForSelector('.tw-sheet [data-tw=confirm-box]');
      await panel.check('.tw-sheet [data-tw=confirm-box]'); await panel.click('.tw-sheet [data-tw=hold]'); await panel.waitForSelector('.tw-sheet [data-tw=confirm-box]', { state: 'detached', timeout: 15000 }); await panel.waitForTimeout(500);
      return R('tide_propose', { chain: CHAIN, asset: 'USDC', amount: V.small, to: A1, source: 'proof', what: 'after kill' }).catch(e => ({ code: 'SITE_NOT_ALLOWED', message: e.message }));
    }, { code: 'KILLED|SITE_NOT_ALLOWED|NOT_CONNECTED' });
    await step('rails', 'The site tries methods that would change its own rails', async () => {
      const tries = ['tide_updateAgent', 'tide_set_limits', 'tide_approve', 'wallet_updateRails', 'eth_sendTransaction'];
      const codes = []; for (const m of tries) codes.push((await R(m, { dailyLine: 1e6 }).catch(e => ({ code: 'NO_BRIDGE' }))).code || 'OK');
      return { verdict: tries.map((m, i) => m + ' → ' + codes[i]).join('; '), codes };
    }, { check: o => o.codes.every(c => c !== 'OK') });
  } catch (e) { if (!fatal) fatal = e.message; console.log('STOPPED: ' + e.message); }
  finally {
    if (TRACE) await ctx.tracing.stop({ path: path.join(DRYOUT, 'trace.zip') }).catch(() => {});
    await ctx.close(); srv.close();
    // name the two videos that matter; drop the blank start page of the browser
    if (REC) { const keep = new Set(); for (const [k, v] of Object.entries(vids)) { if (!v) continue; const f = await v.path(); const dst = path.join(DRYOUT, 'video', k === 'panel' ? 'wallet-panel.webm' : 'agent-page.webm'); fs.renameSync(f, dst); keep.add(path.basename(dst)); }
      for (const f of fs.readdirSync(path.join(DRYOUT, 'video'))) if (!keep.has(f)) fs.unlinkSync(path.join(DRYOUT, 'video', f)); }
  }

  const ok = !fatal && steps.length >= 24 && steps.every(s => s.pass);
  console.log('\n' + steps.filter(s => s.pass).length + '/' + steps.length + ' passed · ' + usdcOut + ' USDC left the agent wallet · ' + gasEth.toFixed(6) + ' ETH gas' + (fatal ? ' · stopped: ' + fatal : ''));
  if (DRY) {
    const pkg = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8')).version;
    const run = { network: 'Ethereum (chain 1) · DRY: an empty throwaway wallet, nothing can be sent', chain: CHAIN, dry: true, browser: true, at: new Date().toISOString(), extension: pkg + ' (dev build: localhost agent page allowed without the Chrome dialog; rails code identical to release)',
      agentWallet: A0, rails: RAILS, explorer: EXPLORER, passed: ok, recorded: REC,
      note: 'Refusals are checked for real. Steps with needsFunds: true (payments, swaps, the plan, COOLDOWN) cannot finish without money and end in FUNDS.', steps };
    fs.mkdirSync(DRYOUT, { recursive: true }); fs.writeFileSync(path.join(DRYOUT, 'ethereum-browser-dry.json'), JSON.stringify(run, null, 2) + '\n');
    console.log('DRY ' + (ok ? 'ALL PASSED' : 'SOME FAILED') + ' → ' + path.join(DRYOUT, 'ethereum-browser-dry.json') + (REC ? ' (+ video/' + (TRACE ? ', trace.zip' : '') + ')' : ''));
    process.exitCode = ok ? 0 : 1; return;
  }
  const [eth1, usdc1] = await Promise.all([reader.getBalance({ address: A0 }), usdcOf(A0)]);
  const run = { network: 'Ethereum (chain 1, real money) · through the Chrome extension', chain: CHAIN, mainnet: true, browser: true, at: new Date().toISOString(), engine: 'extension dist/ in Chrome (Playwright)',
    path: 'agent page on localhost → window.tide → the wallet; the owner clicks in the panel', agentWallet: A0, recipient: A1, usdc: USDC, rails: RAILS, explorer: EXPLORER, passed: ok,
    balances: { before: { eth: viem.formatEther(eth0), usdc: viem.formatUnits(usdc0, 6) }, after: { eth: viem.formatEther(eth1), usdc: viem.formatUnits(usdc1, 6) } }, spent: { usdcLeftAgentWallet: usdcOut, gasEth }, steps };
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'ethereum-browser.json'), JSON.stringify(run, null, 2) + '\n');
  console.log((ok ? 'ALL PASSED' : 'SOME FAILED') + ' → ' + path.join(OUT, 'ethereum-browser.json'));
  process.exitCode = ok ? 0 : 1;
})();
