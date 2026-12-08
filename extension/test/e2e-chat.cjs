// Chat E2E: the built extension (dist/, dev build: proxy http://localhost:8787) in Chromium.
// 1) proxy not running -> offline mode: @-mentions, swap card, "Open swap" fills the screen and sends nothing;
// 2) the real server/chat-proxy/server.mjs on :8787 with a STUBBED model client (spends no money): CORS by extension id,
//    what goes to the server (no wallet address), tool_use parsed into a card.
// Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-chat.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), PROXY = path.resolve(__dirname, '../../server/chat-proxy/server.mjs');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42', ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const SHOTS = path.resolve(__dirname, '../../shots-chat'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-chat-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  const errs = []; let srv = null;
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    await sw.evaluate(() => chrome.storage.local.set({ 'tm.devChatLocal': true }));   // this suite checks the on-device parser and its cards (dev build only; release is model-first: e2e-chatmodel.cjs)
    const man = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
    ok('dev build: CSP connect-src has exactly the chat proxy http://localhost:8787', (man.content_security_policy.extension_pages.match(/http:\/\/localhost:8787/g) || []).length === 1);
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/localhost:8787|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 800 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill(PW); await pws.nth(1).fill(PW);
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    await p.waitForSelector('[data-tw=token], .tw-empty', { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);

    // ---------- 1. no server: offline ----------
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]');
    await p.waitForSelector('[data-tw=chat-notice]', { timeout: 8000 });
    ok('first visit: notice says what goes to the server and what never does', /Tide server/.test(await p.textContent('[data-tw=chat-notice]')) && /Never sent: addresses, recovery phrase, password, keys/.test(await p.textContent('[data-tw=chat-notice]')));
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('hello there'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    { const dbg = await p.evaluate(() => ({ msgs: document.querySelectorAll('.tw-msg.is-user, [data-tw=msg-user]').length, all: Array.from(document.querySelectorAll('.tw-msg')).map(e => e.className + ':' + e.textContent.slice(0, 40)), inp: document.querySelector('[data-tw=chat-input]').textContent, act: document.activeElement && document.activeElement.getAttribute('data-tw') })); ok('before Continue nothing is sent; the text stays in the field', dbg.msgs === 0 && /hello there/.test(dbg.inp), dbg); }
    try { await p.screenshot({ path: require('path').join(__dirname, '..', '..', 'shots-session', 'chat-notice.png') }); } catch (e) { /* */ }
    await p.click('[data-tw=chat-notice-ok]'); await p.waitForTimeout(300);
    ok('Continue hides the notice for good', (await p.locator('[data-tw=chat-notice]').count()) === 0);
    await p.click('[data-tw=chat-input]'); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
    ok('chat opens; mode line says it proposes only', /proposes only/.test(await p.textContent('[data-tw=chat-mode]')));
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('swap 0.0001 @');
    await p.waitForSelector('[data-tw=mention-list]:not([hidden])', { timeout: 5000 });
    const opts = await p.$$eval('[data-tw=mention-opt]', l => l.map(o => o.getAttribute('data-sym')));
    const listTxt = await p.textContent('[data-tw=mention-list]');
    ok('@ shows coins held on this network (or says there are none): ' + (opts.join(',') || listTxt), opts.length ? opts.every(s => ['ETH', 'USDC'].includes(s)) : /No coins on Base Sepolia/.test(listTxt), listTxt);
    await p.keyboard.press('Escape');
    await p.keyboard.type('ETH to @USDC'); await p.keyboard.press('Escape'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-tw=swap-card]', { timeout: 40000 });
    ok('offline (proxy not running): card "Swap 0.0001 ETH → USDC", offline tag', /Swap 0\.0001 ETH → USDC/.test(await p.textContent('[data-tw=card-title]')) && await p.locator('[data-tw=offline-tag]').count() === 1);
    const hasEth = opts.includes('ETH');
    const cardErr = await p.locator('[data-tw=swap-card] [data-tw=card-error]').count();
    if (cardErr) { const et = await p.textContent('[data-tw=card-error]'); console.log('     card error (real balance): ' + et); ok('coin missing or short on the balance -> clear card error, Open swap disabled', /You have (no|about)/.test(et) && await p.locator('[data-tw=card-open][disabled]').count() === 1, et); }
    else {
      const before = (await sw.evaluate(() => chrome.storage.local.get('tm.activity')))['tm.activity'] || [];
      await p.click('[data-tw=card-open]'); await p.waitForSelector('[data-tw=from-chat]');
      ok('Open swap: swap screen filled with 0.0001 ETH -> USDC', (await p.inputValue('[data-tw=swap-amt]')) === '0.0001' && /USDC/.test(await p.textContent('[data-tw=swap-out-pick]')));
      await p.waitForTimeout(800);
      const after = (await sw.evaluate(() => chrome.storage.local.get('tm.activity')))['tm.activity'] || [];
      ok('Open swap sends nothing', after.length === before.length && !(await p.$('.tw-sheet')));
      await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=swap-card]');
    }
    const enc = (await sw.evaluate(() => chrome.storage.local.get('tm.chat')))['tm.chat'];
    const hist = (await p.evaluate(() => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); port.onMessage.addListener(x => { if (x.id === 6999) { res(x.r); port.disconnect(); } }); port.postMessage({ id: 6999, method: 'chat.history', args: [] }); }))).messages;
    ok('history in chrome.storage.local (tm.chat) is encrypted (v6); read back: user mention stored as {symbol, chain}', enc && enc.alg === 'aes-gcm' && !JSON.stringify(enc).includes('USDC') && Array.isArray(hist) && hist.length === 2 && hist[0].mentions.some(m => m.symbol === 'USDC'), { enc, hist });

    // ---------- 2. real proxy, stubbed model ----------
    const { createServer } = await import(pathToFileURL(PROXY).href);
    const seen = [];
    // v3: stream (stream:true): slow chunks for the phrase "slow stream", agent and send tool calls; everything else like create
    const chunk = (delta, fin = null) => ({ choices: [{ index: 0, delta, finish_reason: fin }] });
    let streams = 0;
    const createStream = async function* (params) {
      streams++;
      const last = params.messages[params.messages.length - 1].content;
      if (/slow stream/.test(last)) { seen.push(params); for (const w of 'The rails are five checks: switch, chart, sounding, buoy and lighthouse. Each one can stop a payment.'.split(' ')) { yield chunk({ content: w + ' ' }); await new Promise(r => setTimeout(r, 120)); } yield chunk({}, 'stop'); return; }
      if (/pause Helper/.test(last)) { seen.push(params); yield chunk({ content: 'Card ' }); yield chunk({ content: 'ready.' }); yield chunk({ tool_calls: [{ index: 0, id: 'a1', type: 'function', function: { name: 'propose_agent_action', arguments: '{"agent":"Helper",' } }] }); yield chunk({ tool_calls: [{ index: 0, function: { arguments: '"action":"pause"}' } }] }); yield chunk({}, 'tool_calls'); return; }
      if (/USDC @Bob/.test(last)) { seen.push(params); yield chunk({ content: 'Send card.', tool_calls: [{ index: 0, id: 's1', type: 'function', function: { name: 'propose_send', arguments: JSON.stringify({ chain: 'base-sepolia', asset: 'USDC', amount: '0.001', to_contact: 'Bob' }) } }] }, 'tool_calls'); return; }
      if (/show me everything/.test(last)) {                                   // v4: view tools; the model takes the approval id from the context
        seen.push(params); const id = (/waiting approvals: id ([\w-]+):/.exec(last) || [])[1] || 'none';
        const views = [['show_approvals', {}], ['advise_approval', { approvalId: id, recommendation: 'review', reasons: ['Recipient is on the allow-list', 'It is 10% of the daily line'] }], ['show_activity', { scope: 'agent', agent: 'Courier', period: 'week' }], ['show_agent_status', { agent: 'Courier' }]];
        yield chunk({ content: 'Here is what waits and what Courier did.' });
        yield chunk({ tool_calls: views.map(([name, a], k) => ({ index: k, id: 'v' + k, type: 'function', function: { name, arguments: JSON.stringify(a) } })) }); yield chunk({}, 'tool_calls'); return;
      }
      if (/and the rest/.test(last)) {
        seen.push(params);
        const views = [['show_agents_overview', {}], ['show_agent_report', { agent: 'Courier' }], ['show_balances', {}], ['show_help', { topic: 'approvals' }], ['show_wallet_keys', {}]];
        yield chunk({ content: 'More views.', tool_calls: views.map(([name, a], k) => ({ index: k, id: 'w' + k, type: 'function', function: { name, arguments: JSON.stringify(a) } })) }, 'tool_calls'); return;
      }
      const r = await mockCreate(params); const m = r.choices[0].message; yield chunk({ content: m.content, tool_calls: m.tool_calls && m.tool_calls.map((c, k) => ({ index: k, ...c })) }, r.choices[0].finish_reason);
    };
    const mockCreate = async params => {
      seen.push(params); const last = params.messages[params.messages.length - 1].content;
      if (/swap/i.test(last)) return { choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: 'Here is a card for you.', tool_calls: [{ id: 't1', type: 'function', function: { name: 'propose_swap', arguments: JSON.stringify({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: '0.5' }) } }] } }] };
      return { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Mock model: the rails are switch, chart, sounding, buoy and lighthouse.' } }] };
    };
    srv = createServer({ env: { ALLOWED_ORIGINS: 'chrome-extension://' + id }, log: () => {}, create: mockCreate, createStream });
    await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8787, '127.0.0.1', res); });
    const sendMsg = async t => { const n = await p.locator('[data-tw=msg-bot]').count(); await p.click('[data-tw=chat-input]'); await p.keyboard.type(t); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, n, { timeout: 40000 }); };
    await sendMsg('what are the rails? my address is ' + ADDR0);
    const lastBot = await p.locator('[data-tw=msg-bot]').last().textContent();
    ok('with the proxy: answer from the server (mock Claude), no offline tag', /Mock model/.test(lastBot) && !(await p.locator('.tw-msg.is-bot').last().locator('[data-tw=offline-tag]').count()), lastBot);
    const body = JSON.stringify(seen[0] || {});
    ok('server got text + context only; no wallet address', seen.length === 1 && !body.toLowerCase().includes(ADDR0.toLowerCase()) && /\[address\]/.test(body) && /network: base-sepolia/.test(body), body.slice(0, 300));
    ok('history sent as text, past card as [proposed swap: …]', seen[0].messages.every(m => typeof m.content === 'string') && /\[proposed swap: 0\.0001 ETH → USDC on base-sepolia\]/.test(body));
    await sendMsg('swap half a USDC to ETH');
    ok('tool_use propose_swap from the server -> card "Swap 0.5 USDC → ETH"', /Swap 0\.5 USDC → ETH/.test(await p.locator('[data-tw=card-title]').last().textContent()));
    await p.screenshot({ path: path.join(SHOTS, '07-chat-with-proxy-mock.png') });
    ok('v3: the wallet asks for a stream (stream:true): every proxy answer above came through the stream path', streams === seen.length && streams >= 2, { streams, seen: seen.length });

    // ---------- v3: streaming, agent and send cards through the server ----------
    const S2 = path.resolve(__dirname, '../../shots-chat2'); fs.mkdirSync(S2, { recursive: true });
    const call = (m, a) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const id = 7000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === id) { res(x.r); port.disconnect(); } }); port.postMessage({ id, method: m, args: a || [] }); }), [m, a]);
    const BOB = '0x8ba1f109551bD432803012645Ac136ddd64DBA72';
    ok('v3 setup: agent Helper and contact Bob', (await call('createAgent', [{ name: 'Helper', dailyLine: 20, approveAbove: 10, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: '0x' + '12'.repeat(20) }] }])).ok && (await call('saveContact', [{ name: 'Bob', address: BOB, chain: 'base-sepolia' }])).ok);
    await p.click('[data-tw=open-menu]'); await p.click('[data-tw=menu-contacts]'); await p.waitForSelector('[data-tw=contact]'); await p.click('.tw-mhead [aria-label=Back]'); await p.click('.tw-mhead [aria-label=Back]');
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(500);
    const k0 = await p.locator('[data-tw=msg-bot]').count();
    await p.click('[data-tw=chat-input]'); await p.keyboard.type('slow stream: tell me about the rails in my own words'); await p.keyboard.press('Enter');
    await p.waitForSelector('[data-tw=msg-stream]', { timeout: 15000 });
    await p.waitForFunction(() => (document.querySelector('[data-tw=msg-stream]') || {}).textContent.split(' ').length >= 5, null, { timeout: 15000 });
    const mid = await p.textContent('[data-tw=msg-stream]');
    ok('v3 stream: text shows while the model writes (partial bubble)', mid.length > 5 && !/Each one can stop a payment\.$/.test(mid.trim()), mid);
    await p.screenshot({ path: path.join(S2, '15-stream-in-progress.png') });
    await p.waitForFunction(k => document.querySelectorAll('[data-tw=msg-bot]').length > k, k0, { timeout: 30000 });
    ok('v3 stream: final answer replaces the partial bubble', /Each one can stop a payment\./.test(await p.locator('[data-tw=msg-bot]').last().textContent()) && await p.locator('[data-tw=msg-stream]').count() === 0);
    const lastSeen = JSON.stringify(seen[seen.length - 1]);
    ok('v3 context to the server: agents summary and contact names, no allowlist or contact addresses', /agents: Helper \(active; spent today 0 of 20 USDC/.test(lastSeen) && /contacts \(names only\): Bob \(base-sepolia\)/.test(lastSeen) && !lastSeen.toLowerCase().includes(BOB.toLowerCase()) && !lastSeen.includes('1212121212'), lastSeen.slice(-600));
    await sendMsg('pause Helper please');
    await p.waitForSelector('[data-tw=agent-card]');
    ok('v3 server tool propose_agent_action (arguments in pieces) -> card "Pause agent Helper"; nothing changed yet', (await p.textContent('[data-tw=agent-card] [data-tw=card-title]')) === 'Pause agent Helper' && !(await call('listAgents')).find(a => a.name === 'Helper').paused);
    await p.screenshot({ path: path.join(S2, '16-ext-card-pause-server.png') });
    await p.click('[data-tw=card-agent-act]'); await p.waitForSelector('[data-tw=card-done]');
    ok('v3 Pause on the card -> Helper paused (owner click only)', (await call('listAgents')).find(a => a.name === 'Helper').paused === true);
    await sendMsg('send 0.001 USDC @Bob');
    await p.waitForSelector('[data-tw=send-card]');
    const sendCardErr = await p.locator('[data-tw=send-card] [data-tw=card-error]').count();
    ok('v3 server tool propose_send -> card "Send 0.001 USDC to Bob"', (await p.textContent('[data-tw=send-card] [data-tw=card-title]')) === 'Send 0.001 USDC to Bob');
    await p.screenshot({ path: path.join(S2, '17-ext-card-send-server.png') });
    if (!sendCardErr) {
      const before = ((await sw.evaluate(() => chrome.storage.local.get('tm.activity')))['tm.activity'] || []).length;
      await p.click('[data-tw=card-open-send]'); await p.waitForSelector('[data-tw=send-from-chat]');
      ok('v3 Open send: address from the own contacts, amount 0.001, nothing sent', (await p.inputValue('[data-tw=send-to]')) === BOB && (await p.inputValue('[data-tw=send-amt]')) === '0.001' && ((await sw.evaluate(() => chrome.storage.local.get('tm.activity')))['tm.activity'] || []).length === before);
      await p.click('[data-tw=send-scan]'); await p.waitForSelector('[data-tw=scan-sheet]');
      ok('v3 Send QR in the extension: sheet opens, camera not started before a click', await p.isVisible('[data-tw=scan-sheet]') && !(await p.isVisible('[data-tw=scan-video]')));
      await p.keyboard.press('Escape');
      await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=send-card]');
    } else console.log('     send card error (real balance): ' + await p.textContent('[data-tw=send-card] [data-tw=card-error]'));
    // ---------- v4: views from the server are drawn from local data; Approve from chat = click + confirmation + the same engine path ----------
    {
      const SV = path.resolve(__dirname, '../../shots-chatviz'); fs.mkdirSync(SV, { recursive: true });
      const ALLOW = '0x' + '34'.repeat(20), STRANGER = '0x' + '56'.repeat(20);
      const cr = await call('createAgent', [{ name: 'Courier', dailyLine: 50, approveAbove: 2, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: ALLOW, label: 'Depot' }] }]);
      await call('updateAgent', [cr.id, { timelockSec: 300 }]);
      const ref = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 1, to: STRANGER, source: 'feed', what: 'test' }]);
      const pend = await call('agentPropose', [{ agentId: cr.id, type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 5, to: ALLOW, source: 'feed', what: 'test' }]);
      ok('v4 setup: Courier refused at <chart>, a 5 USDC request waits at <lighthouse>', ref.verdict === 'refused' && ref.rail === 'chart' && pend.verdict === 'needs_approval', [ref.code, pend.verdict]);
      await p.waitForSelector('[data-tw=chat-input]'); await p.waitForTimeout(1500);
      const n1 = seen.length;
      await sendMsg('show me everything about Courier');
      const body4 = JSON.stringify(seen[n1] || {});
      ok('v4 request to the server: waiting approvals and activity in short, recipient as a word; no allowlist, stranger, contact or wallet address', /waiting approvals: id ap-[\w-]+: Courier pay 5 USDC .*recipient: on allow-list; 10% of the daily line/.test(body4) && /recent activity \(newest first\): approval, Courier, 5 USDC, waits/.test(body4) && /refusal, Courier, 1 USDC, refused NOT_ALLOWED|refusal, Courier, 1 USDC, refused UNKNOWN_ADDRESS/.test(body4)
        && !body4.toLowerCase().includes(ALLOW.slice(2, 14)) && !body4.toLowerCase().includes(STRANGER.slice(2, 14)) && !body4.toLowerCase().includes(BOB.slice(2, 14).toLowerCase()) && !body4.toLowerCase().includes(ADDR0.slice(2, 14).toLowerCase()) && /accounts \(names only\): /.test(body4), body4.slice(-900));
      let m = p.locator('.tw-msg.is-bot').last();
      ok('v4 server views rendered from local data: approvals, advice, activity table, agent status (no offline tag)', await m.locator('[data-view=show_approvals] [data-tw=v-req][data-status=pending]').count() === 1 && await m.locator('[data-view=advise_approval]').count() === 1
        && await m.locator('[data-view=show_activity] [data-tw=v-act-row]').count() >= 2 && await m.locator('[data-view=show_agent_status] [data-tw=v-rails]').count() === 1 && await m.locator('[data-tw=offline-tag]').count() === 0);
      ok('v4 activity shows the refusal code and the address label from the wallet (Depot), not from the model', /NOT_ALLOWED|UNKNOWN_ADDRESS/.test(await m.locator('[data-view=show_activity]').textContent()) && /Depot/.test(await m.locator('[data-view=show_approvals]').textContent()));
      ok('v4 advice: review + reasons + "You decide — the wallet only acts on your click."', (await m.locator('[data-tw=v-rec]').getAttribute('data-rec')) === 'review' && /You decide — the wallet only acts on your click\./.test(await m.locator('[data-tw=v-decide]').textContent()));
      ok('v4 agent status: lighthouse is current for the waiting request', (await m.locator('[data-view=show_agent_status] [data-rail=lighthouse]').getAttribute('data-state')) === 'cur');
      await p.evaluate(() => { const b = document.querySelector('.tw-body'), x = [...document.querySelectorAll('.tw-msg.is-bot')].pop(); if (b && x) b.scrollTop = x.offsetTop - 70; }); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SV, '12-ext-server-views.png') });
      const card = m.locator('[data-view=advise_approval] [data-tw=v-req]');
      await card.locator('[data-tw=v-approve]').click(); await p.waitForSelector('[data-tw=v-confirm]');
      const st1 = (await call('listApprovals')).find(x => x.id === pend.approvalId).status;
      ok('v4 Approve click asks again in the card ("Approve 5 USDC to Depot?"), still pending', /Approve 5 USDC to Depot\?/.test(await p.textContent('[data-tw=v-confirm]')) && st1 === 'pending', st1);
      await p.click('[data-tw=v-approve-yes]');
      await p.waitForFunction(() => document.querySelector('[data-tw=v-ap-error]') || ![...document.querySelectorAll('[data-tw=v-req]')].some(e => e.getAttribute('data-status') === 'pending'), null, { timeout: 40000 });
      const st2 = (await call('listApprovals')).find(x => x.id === pend.approvalId).status, errT = await p.locator('[data-tw=v-ap-error]').first().textContent().catch(() => '');
      ok('v4 Yes, approve -> engine approve under guard (status ' + st2 + (errT ? '; ' + errT.slice(0, 60) : '') + ')', st2 !== 'pending');
      await sendMsg('and the rest please');
      m = p.locator('.tw-msg.is-bot').last();
      ok('v4 more server views: overview, report (7 bars), balances, help; unknown tool ignored', await m.locator('[data-view=show_agents_overview] [data-agent=Courier]').count() === 1 && await m.locator('[data-view=show_agent_report] [data-tw=bar]').count() === 7
        && await m.locator('[data-view=show_balances]').count() === 1 && await m.locator('[data-view=show_help] [data-tw=v-steps] li').count() >= 3 && await m.locator('[data-tw=view]').count() === 4);
      ok('v4 no horizontal scroll with views (400)', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); srv = null;   // the keep-alive (stream) is cut too: the proxy is really stopped
    await sendMsg('swap 0.0001 @ETH to @USDC');
    ok('proxy stopped again -> offline answer', await p.locator('.tw-msg.is-bot').last().locator('[data-tw=offline-tag]').count() === 1, await p.locator('.tw-msg.is-bot').last().textContent());
    ok('no horizontal scroll (chat, 400)', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.click('[data-tw=chat-settings]'); await p.click('[data-tw=chat-clear]'); await p.click('[data-tw=confirm-yes]'); await p.waitForTimeout(300);
    ok('Clear chat removes tm.chat', !(await sw.evaluate(() => chrome.storage.local.get('tm.chat')))['tm.chat']);
  } catch (e) {
    ok('no crash', false, e.message);
  }
  if (srv) srv.close();
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
