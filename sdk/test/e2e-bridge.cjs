// E2E: tide-bridge + MCP + Python client against the REAL dev build of the extension (extension/dist) in Chromium.
// Money: none. The test phrase's Base Sepolia address is empty, so a payment that passes every rail ends in FUNDS (nothing sent).
// Run: cd extension && node build.mjs && cd .. && NODE_PATH=<folder with playwright>/node_modules node sdk/test/e2e-bridge.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../../extension/dist');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const PEER = '0x' + 'ab'.repeat(20), PEER2 = '0x' + 'cd'.repeat(20);
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };

function api(b, method, p, body, extra) {
  return fetch('http://127.0.0.1:' + b.port + p, { method, headers: { authorization: 'Bearer ' + b.token, 'x-agent-name': 'e2e-node', ...(body ? { 'content-type': 'application/json' } : {}), ...(extra || {}) }, body: body ? JSON.stringify(body) : undefined })
    .then(async r => ({ status: r.status, json: await r.json().catch(() => null) }));
}
function mcp(b) {
  const p = spawn(process.execPath, [path.resolve(__dirname, '../mcp/server.mjs')], { env: { ...process.env, TIDE_BRIDGE_URL: 'http://127.0.0.1:' + b.port, TIDE_BRIDGE_TOKEN: b.token, TIDE_AGENT_NAME: 'e2e-mcp' }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', n = 0; const w = new Map();
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); const f = w.get(m.id); if (f) { w.delete(m.id); f(m); } } });
  return { send: (method, params) => { const id = ++n; p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); return new Promise(r => w.set(id, r)); }, close: () => p.kill() };
}

(async () => {
  const { startBridge } = await import(pathToFileURL(path.resolve(__dirname, '../bridge/bridge.mjs')).href);
  const tokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-e2e-'));
  const b = await startBridge({ port: 0, quiet: true, tokenDir, name: 'Bridge bot' });
  const ORIGIN = b.url;                                          // http://localhost:<port>
  const evil = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><title>evil</title>'); }); await new Promise(r => evil.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-br-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let m = null;
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const panel = await ctx.newPage(); panel.on('pageerror', e => errs.push('panel ' + e.message));
    await panel.setViewportSize({ width: 400, height: 800 });
    await panel.goto('chrome-extension://' + id + '/sidepanel.html'); await panel.waitForSelector('.tm-onb');
    await panel.click('button:text-is("I have a recovery phrase")'); await panel.fill('textarea', PHRASE);
    const pws = panel.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await panel.click('button:text-is("Import")'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });

    // ---------- 1. bridge without a tab ----------
    const off = await api(b, 'GET', '/v1/info');
    ok('bridge: no tab yet -> 503 BRIDGE_OFFLINE with a hint', off.status === 503 && off.json.error.code === 'BRIDGE_OFFLINE' && /Connect agent/.test(off.json.error.message), off);
    ok('bridge: no token -> 401', (await fetch('http://127.0.0.1:' + b.port + '/v1/info')).status === 401);

    // ---------- 2. open the bridge page (owner) ----------
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push('bridge ' + e.message)); const cons = []; pg.on('console', x => { if (x.type() === 'error') cons.push(x.text()); });
    await pg.goto(b.pageUrl);
    await pg.waitForFunction(() => /Online/.test(document.querySelector('[data-t=server]').textContent), null, { timeout: 10000 });
    ok('bridge page: key taken from the link and removed from the address bar', !pg.url().includes('#k='), pg.url());
    await pg.waitForFunction(() => /Connect this site/.test(document.querySelector('[data-t=tide]').textContent), null, { timeout: 8000 }).catch(() => {});
    ok('bridge page: server online; no window.tide yet -> "Connect this site" hint with the exact origin', /Connect this site/.test(await pg.textContent('[data-t=tide]')) && (await pg.textContent('[data-t=tide]')).includes(ORIGIN));
    ok('bridge page: Connect agent disabled until the wallet connects the site', await pg.isDisabled('#connect'));
    ok('bridge page: default agent name from tide-bridge --name', (await pg.inputValue('#name')) === 'Bridge bot');
    const h0 = await api(b, 'GET', '/v1/health');
    ok('/v1/health: page online, no provider yet', h0.json.page === true && h0.json.tide === false, h0.json);
    const np = await api(b, 'GET', '/v1/info');
    ok('/v1/info before Connect this site: NO_PROVIDER (clear hint), nothing else', np.status === 503 && np.json.error.code === 'NO_PROVIDER' && /Connect this site/.test(np.json.error.message), np.json);

    // ---------- 3. owner: Connect this site ----------
    await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]'); await panel.waitForSelector('[data-tw=site-connect]');
    await panel.click('[data-tw=site-connect]'); await panel.waitForSelector('[data-tw=site-origin]');
    await panel.fill('[data-tw=site-origin]', ORIGIN); await panel.click('[data-tw=site-allow]');
    await panel.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
    await pg.waitForFunction(() => !!window.tide, null, { timeout: 10000 });
    await pg.waitForFunction(() => /window\.tide is here/.test(document.querySelector('[data-t=tide]').textContent), null, { timeout: 8000 });
    ok('bridge page: window.tide appears after Connect this site (no reload)', true);
    await panel.keyboard.press('Escape'); await panel.waitForSelector('[data-tw=menu]'); await panel.keyboard.press('Escape'); await panel.waitForSelector('.tw-acts');
    const i0 = await api(b, 'GET', '/v1/info');
    ok('/v1/info: site allowed, agent not connected yet', i0.status === 200 && i0.json.connected === false && i0.json.allowed === true, i0.json);
    const nc = await api(b, 'POST', '/v1/pay', { chain: 'base-sepolia', amount: 1, to: PEER, source: 's', what: 'x' });
    ok('/v1/pay before connect -> 409 NOT_CONNECTED', nc.status === 409 && nc.json.error.code === 'NOT_CONNECTED', nc);

    // ---------- 4. owner presses Connect agent on the page; approves in the wallet ----------
    await pg.waitForFunction(() => !document.querySelector('#connect').disabled, null, { timeout: 8000 });
    await pg.click('#connect');
    await panel.waitForSelector('.tm-conn', { timeout: 10000 });
    ok('wallet: connect request shows the bridge origin and the agent name', (await panel.textContent('.tm-origin')) === ORIGIN && /Bridge bot/.test(await panel.textContent('.tm-conn')));
    const pend = await api(b, 'POST', '/v1/connect', { name: 'Bridge bot', wait: false });
    ok('/v1/connect (wait:false) while the owner decides -> pending', pend.status === 200 && pend.json.status === 'pending' && /^cn-/.test(pend.json.requestId), pend.json);
    await panel.fill('.tm-conn [aria-label="Daily line, USDC"]', '50'); await panel.fill('.tm-conn [aria-label="Ask me above, USDC"]', '20');
    await panel.fill('.tm-conn [aria-label="Per payment, USDC"]', '30');
    await panel.fill('.tm-conn [aria-label="Allowed address"]', PEER); await panel.fill('.tm-conn [aria-label="Address label"]', 'credits');
    const conn = api(b, 'POST', '/v1/connect', { name: 'Bridge bot' });          // waits for the owner
    await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });
    const c1 = await conn;
    ok('/v1/connect (waits) -> connected after the owner approves', c1.status === 200 && c1.json.status === 'connected' && c1.json.agent.name === 'Bridge bot', c1.json);
    await pg.waitForFunction(() => /Connected as/.test(document.querySelector('[data-t=agent]').textContent), null, { timeout: 8000 });
    ok('bridge page: shows "Connected as" and the limits card', !(await pg.isHidden('#limits')) && /30 USDC/.test(await pg.textContent('#limits')));

    // ---------- 5. server agent through the bridge: info, limits, check, pay ----------
    const info = await api(b, 'GET', '/v1/info');
    ok('/v1/info: connected agent view; no keys, no wallet address', info.json.connected && info.json.agent.dailyLine === 50 && !JSON.stringify(info.json).includes('0xf39F'), info.json);
    const lim = await api(b, 'GET', '/v1/limits');
    ok('/v1/limits: remaining 50, perTxLimit 30, approveAbove 20, test network only', lim.json.remaining.today === 50 && lim.json.perTxLimit === 30 && lim.json.approveAbove === 20 && JSON.stringify(lim.json.chains) === '["base-sepolia"]', lim.json);
    ok('/v1/limits: the trading rails of the bridge agent are visible (max slippage 50 bps by default)', lim.json.trading && lim.json.trading.maxSlippageBps > 0, lim.json.trading);
    const tp = await api(b, 'POST', '/v1/plan', { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1 }, schedule: '1d', budget: 5, source: 'DefiLlama' });
    ok('/v1/plan through the real wallet: swaps are off for this agent -> refused <chart> NOT_ALLOWED as a normal 200 answer', tp.status === 200 && tp.json.status === 'refused' && tp.json.code === 'NOT_ALLOWED', tp.json);
    const trep = await api(b, 'GET', '/v1/report?days=30');
    ok('/v1/report through the real wallet: FIFO, 30-day series, only this agent', trep.status === 200 && trep.json.method === 'FIFO' && trep.json.series.length === 30 && (await api(b, 'GET', '/v1/plans')).json.plans.length === 0, trep.json);
    const P = x => api(b, 'POST', '/v1/pay', { chain: 'base-sepolia', amount: 1, to: PEER, source: 'vendor price page', what: 'API credits', ...x });
    const ck = await api(b, 'POST', '/v1/check', { chain: 'base-sepolia', amount: 25, to: PEER, source: 's' });
    ok('/v1/check 25 -> wallet tide_check: needs_approval (estimate:false), nothing sent', ck.json.verdict === 'needs_approval' && ck.json.estimate === false && ck.json.source === 'wallet' && ck.json.code === 'NEEDS_APPROVAL', ck.json);
    const ck2 = await api(b, 'POST', '/v1/check', { chain: 'base-sepolia', amount: 1, to: PEER2, source: 's' });
    ok('/v1/check unknown address -> refused <chart> UNKNOWN_ADDRESS', ck2.json.verdict === 'refused' && ck2.json.rail === 'chart' && ck2.json.code === 'UNKNOWN_ADDRESS', ck2.json);
    const ck3 = await api(b, 'POST', '/v1/check', { chain: 'base-sepolia', amount: 1, to: PEER, source: 's' });
    ok('/v1/check allowed: only verdict + message (no quote or internal fields)', ck3.json.verdict === 'allowed' && ck3.json.usd === undefined && ck3.json.dryRun === undefined, ck3.json);
    const acts0 = await sw.evaluate(async () => { const r = await chrome.storage.local.get('tm.activity'); return (r['tm.activity'] || []).length; }).catch(() => -1);
    const big = await P({ amount: 31 });
    ok('/v1/pay 31 -> 200 refused <buoy> PER_TX_LIMIT (a normal answer)', big.status === 200 && big.json.status === 'refused' && big.json.rail === 'buoy' && big.json.code === 'PER_TX_LIMIT' && /per-payment/.test(big.json.explain), big.json);
    ok('/v1/pay unknown address -> refused <chart> UNKNOWN_ADDRESS', (await P({ to: PEER2 })).json.code === 'UNKNOWN_ADDRESS');
    ok('/v1/pay mainnet -> refused <chart> NOT_ALLOWED (nothing on mainnet)', (await P({ chain: 'base' })).json.code === 'NOT_ALLOWED');
    const funds = await P({ amount: 1, idempotencyKey: 'e2e-1' });
    ok('/v1/pay 1 (all rails pass) -> real funds check on Base Sepolia: refused FUNDS, nothing sent (or RPC if the testnet is down)', (funds.json.status === 'refused' && funds.json.code === 'FUNDS') || (funds.json.error && funds.json.error.code === 'RPC'), funds.json);
    const again = await P({ amount: 1, idempotencyKey: 'e2e-1' });
    ok('idempotency: the same key again -> the earlier answer (replayed), no new wallet request', funds.json.status !== 'refused' || (again.json.replayed === true && again.json.code === 'FUNDS'), again.json);
    if (acts0 >= 0) { const acts1 = await sw.evaluate(async () => (await chrome.storage.local.get('tm.activity'))['tm.activity'].length); ok('wallet history: the checks wrote nothing; the refused payments did', acts1 > acts0, [acts0, acts1]); }

    // ---------- 6. pending -> owner cancels in the panel ----------
    const w = await P({ amount: 25 });
    ok('/v1/pay 25 -> pending (above 20), approvalId + expiresAt', w.json.status === 'pending' && /^ap-/.test(w.json.approvalId) && w.json.expiresAt > Date.now(), w.json);
    ok('/v1/status -> pending', (await api(b, 'GET', '/v1/status/' + w.json.approvalId)).json.status === 'pending');
    const waitP = api(b, 'POST', '/v1/wait/' + w.json.approvalId + '?expiresAt=' + w.json.expiresAt, {});
    await panel.click('.tw-top .tw-ibtn.is-line'); await panel.waitForSelector('[data-tw=req][data-status=pending]');
    ok('wallet inbox: the request names the bridge site', (await panel.textContent('[data-tw=req][data-status=pending]')).includes(ORIGIN));
    await panel.click('[data-tw=req][data-status=pending] [data-tw=cancel]'); await panel.waitForSelector('[data-tw=req][data-status=cancelled]');
    const wr = await waitP;
    ok('/v1/wait -> cancelled after the owner cancels (nothing sent)', wr.json.status === 'cancelled', wr.json);
    await panel.keyboard.press('Escape');

    // ---------- 7. MCP through the bridge ----------
    m = mcp(b);
    const init = await m.send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
    ok('MCP: initialize', init.result && init.result.serverInfo.name === 'tide-wallet');
    const mi = (await m.send('tools/call', { name: 'tide_info', arguments: {} })).result;
    ok('MCP tools/call tide_info through the bridge -> connected as "Bridge bot"', !mi.isError && mi.structuredContent.connected === true && /Bridge bot/.test(mi.content[0].text), mi);
    const mp = (await m.send('tools/call', { name: 'tide_pay', arguments: { amount: 31, to: PEER, source: 'vendor', what: 'data' } })).result;
    ok('MCP tide_pay 31 -> REFUSED PER_TX_LIMIT, isError:false, "do not retry"', !mp.isError && mp.structuredContent.code === 'PER_TX_LIMIT' && /do not retry/.test(mp.content[0].text), mp);

    // ---------- 8. Python client through the bridge ----------
    let py = null;
    const pyRun = (args) => new Promise((res, rej) => execFile('python', args, { encoding: 'utf8', timeout: 60000 }, (e, out) => e ? rej(e) : res(out)));   // async: the bridge runs in this process
    try { py = JSON.parse(await pyRun(['-c', 'import json,sys; sys.path.insert(0, sys.argv[1]); from tide_client import TideClient; c=TideClient(url=sys.argv[2], token=sys.argv[3], name="e2e-py"); print(json.dumps({"l": c.limits(), "r": c.pay(amount=31, to=sys.argv[4], source="s", what="x")}))',
      path.resolve(__dirname, '../python'), 'http://127.0.0.1:' + b.port, b.token, PEER])); } catch (e) { py = { err: String(e.message).slice(0, 200) }; }
    ok('Python client through the bridge: limits + refused PER_TX_LIMIT', py && py.l && py.l.perTxLimit === 30 && py.r.code === 'PER_TX_LIMIT', py);

    // ---------- 8b. the examples: node-agent and python-agent (--once) through the bridge ----------
    const run = (cmd, args, env) => new Promise(res => execFile(cmd, args, { encoding: 'utf8', timeout: 90000, env: { ...process.env, TIDE_BRIDGE_URL: 'http://127.0.0.1:' + b.port, TIDE_BRIDGE_TOKEN: b.token, ...env } }, (e, out, er) => res(String(out || '') + String(er || ''))));
    const nodeOut = await run(process.execPath, [path.resolve(__dirname, '../examples/node-agent/agent.mjs'), '--once', '--amount', '31']);
    ok('example node-agent --amount 31: check says refused PER_TX_LIMIT, agent skips (no payment)', /check: refused PER_TX_LIMIT/.test(nodeOut) && /skip/.test(nodeOut), nodeOut);
    const nodeOut2 = await run(process.execPath, [path.resolve(__dirname, '../examples/node-agent/agent.mjs'), '--once', '--amount', '1']);
    ok('example node-agent --amount 1: passes check, pays, wallet refuses FUNDS (empty test address), logged', /check: allowed/.test(nodeOut2) && /REFUSED <funds> FUNDS|ERROR RPC/.test(nodeOut2), nodeOut2);
    const pyOut = await run('python', [path.resolve(__dirname, '../examples/python-agent/agent.py'), '--once', '--amount', '25']);
    ok('example python-agent --amount 25: pending -> waits for the owner -> EXPIRED (nobody answered, nothing sent)', /check: needs_approval/.test(pyOut) && /pending: waiting for the owner/.test(pyOut) && /EXPIRED/.test(pyOut), pyOut);

    // ---------- 8c. the browser example (Data feed buyer) on its own origin ----------
    const { serve } = await import(pathToFileURL(path.resolve(__dirname, '../examples/serve.mjs')).href);
    const exs = await serve(0); const EX = 'http://127.0.0.1:' + exs.address().port;
    try {
      const bx = await ctx.newPage(); bx.on('pageerror', e => errs.push('example ' + e.message));
      await bx.goto(EX + '/examples/browser-agent/?to=' + PEER);
      await bx.waitForFunction(() => !document.getElementById('howto').hidden, null, { timeout: 8000 });
      ok('browser example: before Connect this site it explains what to do', /Connect this site/.test(await bx.textContent('#howto')));
      await panel.click('[aria-label=Settings]'); await panel.click('[data-tw=menu-sites]'); await panel.waitForSelector('[data-tw=site-connect]');
      await panel.click('[data-tw=site-connect]'); await panel.waitForSelector('[data-tw=site-origin]');
      await panel.fill('[data-tw=site-origin]', EX); await panel.click('[data-tw=site-allow]');
      await panel.waitForSelector('[data-tw=site-origin]', { state: 'detached', timeout: 10000 });
      await panel.keyboard.press('Escape'); await panel.waitForSelector('[data-tw=menu]'); await panel.keyboard.press('Escape'); await panel.waitForSelector('.tw-acts');
      await bx.waitForFunction(() => !document.getElementById('connect').disabled, null, { timeout: 10000 });
      await bx.click('#connect'); await panel.waitForSelector('.tm-conn', { timeout: 10000 });
      await panel.fill('.tm-conn [aria-label="Daily line, USDC"]', '50'); await panel.fill('.tm-conn [aria-label="Ask me above, USDC"]', '20');
      await panel.fill('.tm-conn [aria-label="Allowed address"]', PEER); await panel.fill('.tm-conn [aria-label="Address label"]', 'feed');
      await panel.click('.tm-conn button:text-is("Connect")'); await panel.waitForSelector('.tm-conn', { state: 'detached', timeout: 10000 });
      await bx.waitForSelector('#buy:not([hidden])', { timeout: 10000 });
      ok('browser example: connected, shows limits (today 50 USDC, ask above 20)', /50 USDC/.test(await bx.textContent('#limgrid')) && /20 USDC/.test(await bx.textContent('#limgrid')));
      await bx.click('#checkbtn'); await bx.waitForSelector('#answer:not([hidden])');
      ok('browser example: Check first -> wallet check, "Would pass", nothing sent', /Would pass/.test(await bx.textContent('#abig')) && /by the wallet/.test(await bx.textContent('#atitle')));
      await bx.click('#buybtn'); await bx.waitForFunction(() => /Refused|Sent|Not sent/.test(document.getElementById('atitle').textContent), null, { timeout: 30000 });
      ok('browser example: Buy 2 USDC -> refused <funds> FUNDS shown in red with the explanation (empty test address)', (await bx.getAttribute('#answer', 'class')).includes('is-refused') && /FUNDS|RPC/.test(await bx.textContent('#abig')), await bx.textContent('#answer'));
      const w390 = await (async () => { await bx.setViewportSize({ width: 390, height: 844 }); return bx.evaluate(() => document.documentElement.scrollWidth <= innerWidth); })();
      ok('browser example: no horizontal scroll at 390 px', w390);
      await bx.close();
    } finally { exs.close(); }

    // ---------- 9. journal, browser attacks, disconnect ----------
    const jt = await pg.textContent('#journal');
    ok('bridge page journal: who, what and verdict (e2e-node, e2e-mcp, e2e-py; PER_TX_LIMIT, FUNDS, cancelled)', /e2e-node/.test(jt) && /e2e-mcp/.test(jt) && /e2e-py/.test(jt) && /PER_TX_LIMIT/.test(jt) && /cancelled/.test(jt), jt.slice(0, 300));
    const ev = await ctx.newPage(); await ev.goto('http://127.0.0.1:' + evil.address().port + '/');
    const atk = await ev.evaluate(async ([port, tok]) => {
      const out = {};
      try { const r = await fetch('http://127.0.0.1:' + port + '/v1/info', { headers: { authorization: 'Bearer ' + tok } }); out.withToken = r.status; } catch (e) { out.withToken = 'blocked'; }
      try { const r = await fetch('http://127.0.0.1:' + port + '/v1/pay', { method: 'POST', mode: 'no-cors', body: '{"amount":1}' }); out.simple = r.type; } catch (e) { out.simple = 'blocked'; }
      return out;
    }, [b.port, b.token]);
    ok('another site in the browser cannot call the bridge, even with the token (no CORS; Origin -> 403)', atk.withToken === 'blocked', atk);
    ok('bridge journal: the browser attack never reached the wallet', !b.journal.some(e => e.at > Date.now() - 3000 && e.op === 'pay' && e.who !== 'e2e-node' && e.who !== 'e2e-mcp' && e.who !== 'e2e-py'));
    await ev.close();
    ok('bridge page: no console errors, no page errors', !cons.length && !errs.length, cons.concat(errs));
    await pg.click('#disconnect');
    await pg.waitForFunction(() => /Disconnected/.test(document.querySelector('#disconnect').textContent), null, { timeout: 8000 });
    const gone = await api(b, 'GET', '/v1/info');
    ok('Disconnect on the page -> the agent gets 503 BRIDGE_OFFLINE right away', gone.status === 503 && gone.json.error.code === 'BRIDGE_OFFLINE', gone.json);
    const sites = await sw.evaluate(async () => { const r = await chrome.storage.local.get('tm.sites'); return r['tm.sites'] || null; }).catch(() => null);
    const regs = await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map(s => s.matches.join(',')));
    ok('Disconnect also disconnects the site in the wallet (bridge script unregistered)', !regs.some(x => x.includes(ORIGIN)), { regs, sites });
    const mo = (await m.send('tools/call', { name: 'tide_info', arguments: {} })).result;
    ok('MCP after Disconnect: isError BRIDGE_OFFLINE with a hint for the user', mo.isError && /BRIDGE_OFFLINE/.test(mo.content[0].text));
  } catch (e) { fail++; console.log('FAIL exception ' + (e && e.stack || e)); }
  finally { if (m) m.close(); await ctx.close(); await b.close(); evil.close(); }
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
