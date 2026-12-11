// A2 (0.2.9): Tide Pass end to end on a REAL Pons token standing in for TIDE, before launch. Nothing is signed on chain, no money moves.
//   • a throwaway Ed25519 key signs the stand-in address (never the owner's key: that would make a stranger's token "official" forever);
//   • a dev build of the extension with that test key and Robinhood Chain reads going to a local relay (build.mjs TIDE_TEST_* hooks);
//   • the relay forwards every RPC call to the real Robinhood Chain and shadows ONE thing: the stand-in token's balanceOf for the test
//     wallet's own account (single calls and Multicall3 aggregate3), so tiers can be tried without buying anything;
//   • our real chat-proxy server (server.mjs) on :8788 with PASS_TOKEN = the stand-in, PASS_RPC = the relay; the relay serves :8787
//     (the dev CHAT_PROXY) and passes every non-RPC route to it, logging the pass/tier headers.
// Then Chromium walks the path: Hub TIDE card (Official, curve, Pons link) -> pass tiers as the balance changes -> perks -> theme ->
// link the pass (signed message, server reads the chain through the relay) -> chat tier header -> snapshot vote -> TIDE in the token list.
// Run: NODE_PATH=<folder with playwright>/node_modules node tools/pass-live.mjs [token] [--keep]   (default token: APHRODEL, Pons v2 on the curve)
// Afterwards the normal dev build is restored (node build.mjs). Screenshots and a JSON report go to tools/out/pass-live/.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { ed25519 } from '@noble/curves/ed25519';
import { decodeFunctionData, decodeFunctionResult, encodeFunctionResult, parseAbi } from 'viem';
import { tideSigMessage } from '../src/core/pass.js';
import { LIVE_CHAINS } from '../src/core/chains.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tools', 'out', 'pass-live'); fs.mkdirSync(OUT, { recursive: true });
const TOKEN = (process.argv.slice(2).find(a => /^0x[0-9a-fA-F]{40}$/.test(a)) || '0xb56e0a92ecddd942a62592dca7af4c546f602d54').toLowerCase();
const RH = LIVE_CHAINS.find(c => c.id === 'robinhood'), UPSTREAM = [RH.rpc, ...(RH.rpcFallback || [])], MC3 = (RH.multicall3 || '').toLowerCase();
const RELAY = 'http://localhost:8787', RPC_PATH = '/rh-rpc';
const req = createRequire(import.meta.url); const { chromium } = req('playwright');
const hex = b => Buffer.from(b).toString('hex');
const PRIV = ed25519.utils.randomPrivateKey(), PUB = hex(ed25519.getPublicKey(PRIV)), SIG = hex(ed25519.sign(new TextEncoder().encode(tideSigMessage(TOKEN)), PRIV));

let pass = 0, fail = 0; const report = [];
const ok = (n, c, d) => { if (c) pass++; else fail++; report.push({ step: n, ok: !!c, detail: d === undefined ? null : d }); console.log((c ? 'ok   ' : 'FAIL ') + n + (d === undefined ? '' : ' · ' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 220))); };
const note = (n, d) => { report.push({ step: n, note: d }); console.log('note ' + n + ' · ' + d); };

// ---------- relay: RPC with one shadowed balance + pass-through to the server ----------
let FAULT = null;                                                          // A3: null | '503' | 'hang' -> every RPC call to Robinhood Chain fails
const SHADOW = new Map(); const hdrs = []; let rpcCalls = 0, rpcErrors = 0, histFallback = 0;
const ERC20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
const AGG3 = parseAbi(['function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)']);
const balOf = d => (typeof d === 'string' && d.toLowerCase().startsWith('0x70a08231') ? ('0x' + d.slice(34, 74)).toLowerCase() : null);
async function upstream(body) {
  let last;
  for (const u of UPSTREAM) {
    try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }); const j = await r.json(); if (j && j.error && /historical state/i.test(j.error.message || '')) { histFallback++; last = j; continue; } return j; }
    catch (e) { last = { jsonrpc: '2.0', id: body.id, error: { code: -32603, message: String(e.message) } }; }
  }
  rpcErrors++; return last;
}
async function one(m) {
  rpcCalls++;
  if (m.method === 'eth_call' && m.params && m.params[0]) {
    const to = String(m.params[0].to || '').toLowerCase(), data = m.params[0].data || m.params[0].input;
    const a = balOf(data);
    if (to === TOKEN && a && SHADOW.has(a)) return { jsonrpc: '2.0', id: m.id, result: '0x' + SHADOW.get(a).toString(16).padStart(64, '0') };
    if (to === MC3 && typeof data === 'string' && data.startsWith('0x82ad56cb')) {
      const j = await upstream(m); if (!j || !j.result) return j;
      const { args } = decodeFunctionData({ abi: AGG3, data }), res = decodeFunctionResult({ abi: AGG3, functionName: 'aggregate3', data: j.result });
      let hit = false; const out = res.map((r, i) => { const c = args[0][i], b = balOf(c.callData); if (c.target.toLowerCase() === TOKEN && b && SHADOW.has(b)) { hit = true; return { success: true, returnData: '0x' + SHADOW.get(b).toString(16).padStart(64, '0') }; } return r; });
      return hit ? { ...j, result: encodeFunctionResult({ abi: AGG3, functionName: 'aggregate3', result: out }) } : j;
    }
  }
  return upstream(m);
}
function startRelay() {
  return new Promise(res => {
    const s = http.createServer(async (q, r) => {
      const chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks);
      if (q.url === RPC_PATH && q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' }); r.end(); return; }
      if (q.url === RPC_PATH && FAULT === '503') { r.writeHead(503, { 'access-control-allow-origin': '*' }); r.end('overloaded'); return; }
      if (q.url === RPC_PATH && FAULT === 'hang') { await new Promise(x => setTimeout(x, 20000)); r.writeHead(503, { 'access-control-allow-origin': '*' }); r.end(); return; }
      if (q.url === RPC_PATH) {
        let m; try { m = JSON.parse(body.toString('utf8')); } catch (e) { r.writeHead(400); r.end(); return; }
        const out = Array.isArray(m) ? await Promise.all(m.map(one)) : await one(m);
        r.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(out)); return;
      }
      const h = {}; for (const k of ['x-tide-pass', 'x-tide-tier', 'x-tide-points', 'origin']) if (q.headers[k]) h[k] = k === 'origin' ? q.headers[k] : String(q.headers[k]).slice(0, 3) + '…';
      hdrs.push({ route: q.url.split('?')[0], method: q.method, h });
      const p = http.request({ host: '127.0.0.1', port: 8788, path: q.url, method: q.method, headers: { ...q.headers, host: '127.0.0.1:8788', 'x-real-ip': q.headers['x-test-client'] || (q.headers.origin ? '10.0.0.1' : '10.0.0.2') } }, pr => { r.writeHead(pr.statusCode, pr.headers); pr.pipe(r); });
      p.on('error', e => { r.writeHead(502); r.end(String(e.message)); }); p.end(body);
    });
    s.listen(8787, '127.0.0.1', () => res(s));
  });
}

// ---------- run ----------
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-live-data-')), PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-live-prof-'));
let relay, srv, ctx; const errs = [], srvLog = [];
const shot = async (p, n) => { const f = path.join(OUT, n + '.png'); await p.screenshot({ path: f }); return f; };
try {
  console.log('stand-in TIDE: ' + TOKEN + ' · test key ' + PUB.slice(0, 8) + '… (throwaway)');
  execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, TIDE_TEST_PUBKEY: PUB, TIDE_TEST_RH_RPC: RELAY + RPC_PATH }, stdio: 'pipe' });
  relay = await startRelay();
  ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, channel: 'chromium', deviceScaleFactor: +process.env.SHOT_DPR || 1, args: ['--disable-extensions-except=' + path.join(ROOT, 'dist'), '--load-extension=' + path.join(ROOT, 'dist')] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
  const extId = new URL(sw.url()).host;
  srv = spawn(process.execPath, ['server.mjs'], { cwd: path.join(ROOT, '..', 'server', 'chat-proxy'), env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', PORT: '8788', HOST: '127.0.0.1',
    PASS_TOKEN: TOKEN, PASS_TOKEN_SIG: SIG, TIDE_TEST_PUBKEY: PUB, PASS_RPC: RELAY + RPC_PATH, PASS_SECRET: hex(ed25519.utils.randomPrivateKey()), DATA_DIR: DATA, TRUST_PROXY: '1', TRUST_PROXY_HEADER: 'x-real-ip', ALLOWED_ORIGINS: 'chrome-extension://' + extId } });
  srv.stdout.on('data', d => srvLog.push(String(d))); srv.stderr.on('data', d => srvLog.push(String(d)));
  for (let i = 0; i < 50 && !srvLog.join('').includes('tide chat proxy on'); i++) await new Promise(r => setTimeout(r, 200));
  ok('server up with the stand-in token and the test key', srvLog.join('').includes('tide chat proxy on') && !/wallets will NOT accept/.test(srvLog.join('')), srvLog.join('').split('\n').filter(Boolean).slice(-3).join(' | '));
  const tok = await (await fetch(RELAY + '/token')).json();
  ok('/token: live, signed, Pons ' + tok.stack + ' · ' + tok.stage, tok.status === 'live' && tok.sig === SIG && tok.launchpad === 'Pons', { symbol: tok.symbol, stage: tok.stage, progress: tok.curve && tok.curve.progress, mcapUsd: tok.marketCapUsd, tax: tok.creatorTaxBps });

  const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) errs.push(m.text()); });
  await p.setViewportSize({ width: 400, height: 760 });
  await p.goto('chrome-extension://' + extId + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
  await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
  await p.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
  const me = (await sw.evaluate(async () => { const o = await chrome.storage.local.get('tm.accounts'); return (o['tm.accounts'] || []).map(a => a.address); }))[0].toLowerCase();
  const supply = BigInt((await one({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: TOKEN, data: '0x18160ddd' }, 'latest'] })).result);
  const setPct = pct => SHADOW.set(me, supply * BigInt(Math.round(pct * 10000)) / 1000000n);
  note('test account', me + ' (fresh phrase; holds nothing on chain; the relay shadows its balance)');

  // 1. Hub before any balance: TIDE card official, pass "no tier"
  setPct(0);
  // B9: the first verified "live" (here: the background asks the server, as the minute alarm would) -> icon badge NEW, then one Hub banner
  const port = (pg, method, args = []) => pg.evaluate(([m, a]) => new Promise(res => { const pt = chrome.runtime.connect({ name: 'tm-panel' }); pt.onMessage.addListener(x => { if (x && x.id === 91) { res(x.r); pt.disconnect(); } }); pt.postMessage({ id: 91, method: m, args: a }); setTimeout(() => res(null), 20000); }), [method, args]);
  const badgeNow = () => sw.evaluate(async () => ({ text: await chrome.action.getBadgeText({}), title: await chrome.action.getTitle({}) }));
  ok('B9: no badge before the wallet has seen TIDE live', (await badgeNow()).text === '');
  await port(p, 'tide.token'); await p.waitForTimeout(500);
  const b1 = await badgeNow(); ok('B9: icon shows NEW with "TIDE is live" in the tooltip', b1.text === 'NEW' && /TIDE is live/.test(b1.title), b1);
  await p.waitForSelector('[data-tw=hub-ad]', { timeout: 15000 }); await p.click('[data-tw=hub-ad]');
  await p.waitForSelector('[data-tw=tide-card]', { timeout: 20000 });
  await p.waitForSelector('[data-tw=tide-live]', { timeout: 10000 }).catch(() => {});
  ok('B9: Hub shows "TIDE is live" once, no price, no "buy"', await p.locator('[data-tw=tide-live]').count() === 1 && !/buy|\$|price/i.test(await p.locator('[data-tw=tide-live]').textContent()));
  ok('B8: "launched minutes ago" warning on the card', await p.locator('[data-tw=tide-fresh]').count() === 1);
  await shot(p, '0b-tide-live');
  await p.waitForTimeout(500); ok('B9: opening the Hub clears the badge', (await badgeNow()).text === '');
  { // 0.3.0: once the wallet has verified TIDE live, Home's carousel includes the launch slide (shipped in the package)
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=hub-slide] img[src$="slide-4.webp"]', { state: 'attached', timeout: 20000 }).catch(() => {});
    ok('0.3.0: launch slide on Home after TIDE is verified live', await p.locator('[data-tw=hub-slide] img[src$="slide-4.webp"]').count() === 1);
  }
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(500); await p.click('[data-tw=hub-ad]'); await p.waitForSelector('[data-tw=tide-card]', { timeout: 20000 }); await p.waitForTimeout(1500);
  ok('B9: the banner does not come back', await p.locator('[data-tw=tide-live]').count() === 0);
  ok('Hub: TIDE card marked Official (test-key signature accepted)', await p.locator('[data-tw=tide-official]').count() === 1);
  ok('Hub: stage from the chain', (await p.getAttribute('[data-tw=tide-card]', 'data-stage')) === tok.stage, await p.getAttribute('[data-tw=tide-card]', 'data-stage'));
  ok('Hub: Open on Pons -> the launchpad page of this token', (await p.getAttribute('[data-tw=tide-pons]', 'href')) === 'https://ponsfamily.com/launchpad/' + TOKEN);
  // A4: ETH for fees on Robinhood Chain (the fresh account has none) and only the official bridge links
  await p.waitForFunction(() => { const g = document.querySelector('[data-tw=tide-gas]'); return g && !/checking/.test(g.textContent); }, null, { timeout: 90000 }).catch(() => {});
  const gas = p.locator('[data-tw=tide-gas]');
  ok('Gas hint: says the account has no ETH for fees yet', (await gas.getAttribute('data-low')) === 'true' && /not enough for fees yet/.test(await gas.textContent()), await gas.textContent());
  { const href = await p.getAttribute('[data-tw=tide-scan]', 'href'), lbl = await p.textContent('[data-tw=tide-scan]'); ok('0.3.0: explorer link of the signed address, plainly labelled', String(href).toLowerCase() === 'https://robinhoodchain.blockscout.com/token/' + TOKEN && lbl === 'Check on explorer', { href, lbl }); }
  ok('0.3.0: says the wallet lists only checked tokens', await p.locator('[data-tw=tide-only-checked]').count() === 1);
  ok('Gas hint: canonical bridge link from Robinhood docs', (await p.getAttribute('[data-tw=tide-bridge]', 'href')) === 'https://portal.arbitrum.io/bridge?destinationChain=robinhood-chain&sourceChain=ethereum');
  ok('Gas hint: Robinhood bridge list link', (await p.getAttribute('[data-tw=tide-bridge-docs]', 'href')) === 'https://docs.robinhood.com/chain/bridging');
  await p.locator('[data-tw=tide-recv]').screenshot({ path: path.join(OUT, '0-gas-hint.png') }).catch(e => ok('gas hint screenshot', false, e.message));
  await p.waitForSelector('[data-tw=pass-card]', { timeout: 20000 });
  ok('Pass: no tier with 0 balance', (await p.getAttribute('[data-tw=pass-card]', 'data-tier')) === 'none', await p.textContent('[data-tw=pass-tier]'));
  await shot(p, '1-hub-no-tier');

  // 2. tiers follow the balance (Refresh forces a chain read)
  const tierAt = async pct => { setPct(pct); await p.click('[aria-label=Refresh]'); await p.waitForTimeout(2500); return p.getAttribute('[data-tw=pass-card]', 'data-tier'); };
  ok('Pass: 0.005% -> no tier', (await tierAt(0.005)) === 'none');
  ok('Pass: 0.02% -> Ripple', (await tierAt(0.02)) === 'ripple');
  ok('Pass: 0.2% -> Current', (await tierAt(0.2)) === 'current');
  const t6 = await tierAt(0.6); ok('Pass: 0.6% -> Tide', t6 === 'tide', t6);
  ok('Pass: share shown', /0\.6/.test(await p.textContent('[data-tw=pass-share]')), await p.textContent('[data-tw=pass-share]'));
  await shot(p, '2-pass-tide');

  // 3. perks: themes unlocked by the tier
  const themes = await p.$$eval('[data-tw^=theme-]', l => l.map(b => [b.getAttribute('data-tw'), !b.disabled]));
  ok('Perks: every theme open at Tide', themes.length > 1 && themes.every(t => t[1]), themes);
  const th = themes.find(t => t[0] !== 'theme-tide');
  if (th) { await p.click('[data-tw=' + th[0] + ']'); await p.waitForTimeout(400); ok('Perks: theme switches (' + th[0] + ')', (await p.getAttribute('[data-tw=' + th[0] + ']', 'aria-checked')) === 'true'); }
  const perks = await sw.evaluate(async () => (await chrome.storage.local.get('tm.pass'))['tm.pass']);
  ok('Perks: pass cached with tier tide', perks && perks.tier === 'tide', perks && { tier: perks.tier, pct: perks.pct });

  // 4. link the pass: signed message -> server reads the chain (through the relay) -> pass + chat tokens
  const lb = p.locator('[data-tw=pass-link-row] button').first();
  if (await lb.count()) {
    await lb.click(); await p.waitForTimeout(4000);
    const hs = await sw.evaluate(async () => (await chrome.storage.local.get('tm.hub'))['tm.hub']);
    ok('Link: server confirmed the tier from the chain', hs && hs.link && hs.link.tier === 'tide', hs && hs.link ? { tier: hs.link.tier, chat: !!hs.link.chat } : srvLog.slice(-3).join(' '));
    ok('Link: Hub shows the linked pass', await p.locator('[data-tw=pass-linked]').count() > 0);
  } else ok('Link: link button present', false, 'no [data-tw=pass-link-row] button');
  await shot(p, '3-linked');

  // 5. vote with the snapshot (poll from server/chat-proxy/hub/news.json)
  await p.click('[aria-label=Refresh]'); await p.waitForTimeout(3000);
  const vb = p.locator('[data-tw^=poll-] [data-tw^=vote-]:not([disabled])').first();
  if (await vb.count()) {
    await vb.click(); await p.waitForTimeout(4000);
    const voteReq = hdrs.filter(x => x.route === '/hub/vote');
    ok('Vote: sent with the pass token', voteReq.length > 0 && !!voteReq[0].h['x-tide-pass'], voteReq);
    ok('Vote: counted (my option marked)', await p.locator('[data-tw^=vote-][aria-pressed=true]').count() === 1, srvLog.slice(-2).join(' '));
  } else ok('Vote: an open poll with enabled options', false, await p.locator('[data-tw=hub-polls]').innerText().catch(() => 'no polls box'));
  await shot(p, '4-vote');

  // 6. chat: the tier-only token travels with chat messages (no model key here: the server answers 503, which is fine)
  try {
    await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]', { timeout: 10000 }); await p.waitForTimeout(800);
    const send = async () => { await p.click('[data-tw=chat-input]'); await p.keyboard.type('Write a short poem about the tide and the moon'); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
      if (await p.isVisible('[data-tw=chat-notice-ok]').catch(() => false)) { await p.click('[data-tw=chat-notice-ok]'); await p.click('[data-tw=chat-input]'); await p.keyboard.press('Enter'); } await p.waitForTimeout(3500); };
    await send(); await shot(p, '5-chat');
    const chats = hdrs.filter(x => x.route === '/chat');
    if (chats.length) ok('Chat: tier token sent, no pass/address token', !!chats[0].h['x-tide-tier'] && !chats[0].h['x-tide-pass'], chats[0].h);
    else note('Chat', 'the chat answered on the device (no server call), so the header was not exercised here; covered by chatmodel.test.js');
  } catch (e) { note('Chat', 'not exercised: ' + e.message); }

  // 7. TIDE in the Robinhood Chain token list (engine side, through the panel port)
  const tl = await p.evaluate(() => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); port.onMessage.addListener(m => { if (m && m.id === 77) { res(m); port.disconnect(); } }); port.postMessage({ id: 77, method: 'listTokens', args: ['robinhood', 'TIDE'] }); setTimeout(() => res(null), 5000); }));
  const tlist = tl && tl.r;
  if (Array.isArray(tlist)) ok('Token list: TIDE on Robinhood Chain = stand-in, official', tlist.some(t => t.official && String(t.address).toLowerCase() === TOKEN), tlist.map(t => [t.symbol, t.address, t.official]));
  else note('Token list', 'port reply format not recognised: ' + JSON.stringify(tl).slice(0, 160));

  // 8. A3: Robinhood Chain overloaded on launch day. Home lists the stand-in TIDE (shadowed 0.6%), then every RPC answers 503.
  const idle = pg => pg.waitForFunction(() => { const b = document.querySelector('[aria-label="Refresh balances"]'); return b && !b.hasAttribute('aria-busy'); }, null, { timeout: 90000 });
  const refresh = async pg => { await idle(pg); await pg.click('[aria-label="Refresh balances"]'); await pg.waitForTimeout(300); await idle(pg); await pg.waitForTimeout(300); };
  await p.click('[data-tw=nav-home]'); await p.waitForTimeout(800); await refresh(p);
  await p.waitForSelector('[data-tw=token][data-chain=robinhood][data-sym=TIDE]', { timeout: 20000 }).catch(() => {});
  const tideRow = p.locator('[data-tw=token][data-chain=robinhood][data-sym=TIDE]');
  ok('Balances: TIDE row on Robinhood Chain with the official tag', await tideRow.count() === 1 && await tideRow.locator('[data-tw=tok-official]').count() === 1);
  const before = await tideRow.locator('[data-tw=tok-bal]').textContent().catch(() => null);
  { // 0.3.0: the official TIDE has a dollar price from Pons (via our server), counted in the row
    await p.waitForFunction(() => { const r = document.querySelector('[data-tw=token][data-chain=robinhood][data-sym=TIDE] [data-tw=tok-usd]'); return r && /\$\s?[1-9\d]/.test(r.textContent); }, null, { timeout: 60000 }).catch(() => {});
    const pr = await tideRow.locator('[data-tw=tok-price]').textContent().catch(() => ''), us = await tideRow.locator('[data-tw=tok-usd]').textContent().catch(() => '');
    ok('0.3.0: TIDE row priced from Pons (not "no price")', !/no price/.test(pr) && /\$/.test(us), { pr, us });
  }
  FAULT = '503'; await refresh(p);
  await p.waitForSelector('[data-tw=bal-net-err]', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(500);   // every network answers or times out first
  ok('Network down: TIDE still listed with its last known balance', await tideRow.count() === 1 && (await tideRow.locator('[data-tw=tok-bal]').textContent()) === before, before);
  ok('Network down: row marked "last known"', await tideRow.locator('[data-tw=tok-stale]').count() === 1);
  ok('TIDE row shows the TIDE logo, not a letter', await tideRow.locator('.tw-coin.has-img img[src$="logos/tokens/tide.webp"]').count() === 1);
  const notice = await p.locator('[data-tw=bal-net-err]').textContent().catch(() => '');
  ok('Network down: notice above the list says which network and when', await p.locator('[data-tw=bal-net-err] small', { hasText: 'Robinhood Chain' }).evaluate(e => e.scrollWidth <= e.clientWidth + 1) && /Robinhood Chain did not answer: balances from \d\d:\d\d UTC shown/.test(notice), notice);
  await shot(p, '6-rh-down-stale');
  { // 0.3.0: in the Hub, the ETH-for-fees line keeps its last known value (with the time) and offers Retry
    await p.click('[data-tw=hub-ad]').catch(() => {}); await p.waitForSelector('[data-tw=tide-gas]', { timeout: 20000 }).catch(() => {});
    const g = await p.locator('[data-tw=tide-gas-bal]').textContent().catch(() => '');
    ok('0.3.0 gas hint, network down: last known ETH with its time, and Retry', /last known, \d\d:\d\d UTC/.test(g) && /not enough for fees yet/.test(g) && await p.locator('[data-tw=tide-gas-retry]').count() === 1, g);
    await p.click('[data-tw=nav-home]'); await p.waitForTimeout(800);
  }
  { await p.waitForTimeout(4500); const n = p.locator('[data-tw=bal-net-err]'); await n.scrollIntoViewIfNeeded().catch(() => {}); await p.evaluate(() => { const e = document.querySelector('[data-tw=bal-net-err]'); if (e) e.scrollIntoView({ block: 'start' }); }); await p.waitForTimeout(600); await shot(p, '6b-rh-down-list'); }
  const pd = await p.evaluate(() => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); port.onMessage.addListener(m => { if (m && m.id === 78) { res(m.r); port.disconnect(); } }); port.postMessage({ id: 78, method: 'getPass', args: [{ refresh: true }] }); setTimeout(() => res(null), 30000); }));
  ok('Network down: the pass keeps its last tier, marked stale', pd && pd.status === 'ok' && pd.tier === 'tide' && pd.stale === true, pd && { status: pd.status, tier: pd.tier, stale: pd.stale });
  const tk = await (await fetch(RELAY + '/token', { headers: { 'x-test-client': '10.0.0.9' } })).json();
  ok('Network down: /token on the server serves its last data, marked stale (or cache)', tk.status === 'live' && String(tk.token).toLowerCase() === TOKEN, { stale: tk.stale, status: tk.status });
  FAULT = null; await refresh(p);
  ok('Network back: the mark and the notice go away', await tideRow.locator('[data-tw=tok-stale]').count() === 0 && await p.locator('[data-tw=bal-net-err]').count() === 0);
  // a wallet that never read Robinhood Chain: no zero rows, an honest "unknown"
  {
    FAULT = '503';
    const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 400, height: 760 });
    await sw.evaluate(async () => {});                                    // same profile: memory cache lives in the service worker; restart it
    await ctx.close().catch(() => {}); ctx = null;
    const PROF2 = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-live-prof2-'));
    ctx = await chromium.launchPersistentContext(PROF2, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + path.join(ROOT, 'dist'), '--load-extension=' + path.join(ROOT, 'dist')] });
    let [sw2] = ctx.serviceWorkers(); if (!sw2) sw2 = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const q = await ctx.newPage(); await q.setViewportSize({ width: 400, height: 760 }); q.on('pageerror', e => errs.push('pageerror2 ' + e.message));
    await q.goto('chrome-extension://' + new URL(sw2.url()).host + '/sidepanel.html'); await q.waitForSelector('.tm-onb');
    await q.click('[data-tw=onb-skip]'); await q.click('button:text-is("Open the wallet")'); await q.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
    await q.waitForSelector('[aria-label="Refresh balances"]', { timeout: 20000 }); await idle(q); await q.waitForSelector('[data-tw=token], [data-tw=bal-net-err], .tw-err', { timeout: 60000 }).catch(() => {});
    const txt = await q.locator('[data-tw=bal-net-err]').textContent().catch(() => '');
    ok('Never read + down: "unknown, not zero" notice', /Robinhood Chain did not answer\. Balances on it are unknown, not zero/.test(txt), txt);
    ok('Never read + down: no fake 0 TIDE / 0 ETH rows for Robinhood Chain', await q.locator('[data-tw=token][data-chain=robinhood]').count() === 0);
    await q.screenshot({ path: path.join(OUT, '7-rh-down-fresh.png') });
    FAULT = null;
  }
  ok('no console errors in the panel', errs.length === 0, errs.slice(0, 3));
  note('relay', rpcCalls + ' RPC calls, ' + rpcErrors + ' failed, ' + histFallback + ' "historical state" answers moved to the fallback node');
} catch (e) { fail++; console.log('FAIL exception ' + e.stack); report.push({ step: 'exception', ok: false, detail: e.message }); }
finally {
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ token: TOKEN, at: new Date().toISOString(), pass, fail, report, routes: hdrs.map(x => x.method + ' ' + x.route), serverLog: srvLog.join('').split('\n').filter(Boolean).slice(-30) }, null, 2));
  try { if (ctx) await ctx.close(); } catch (e) { /* */ }
  if (srv) srv.kill(); if (relay) relay.close();
  execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, stdio: 'pipe' });              // back to the normal dev build
  console.log('\n' + pass + '/' + (pass + fail) + ' · report ' + path.join(OUT, 'report.json') + ' · dev build restored');
  process.exit(fail ? 1 : 0);
}
