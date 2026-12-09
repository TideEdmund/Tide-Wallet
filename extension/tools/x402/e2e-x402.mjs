// x402 end to end through the REAL extension (dev build) on Base Sepolia with test USDC:
// a local paid API answers 402 (x402 v2), the agent page asks the wallet (window.tide tide_x402), the owner clicks
// "Always allow this API" in the panel, the API sends the payment to the public x402 test facilitator (verify + settle), the agent
// gets 200; a second call is paid without asking. Writes ../proof/x402-base-sepolia.json with the settled transactions.
//   node build.mjs && NODE_PATH=<node_modules with playwright> node tools/x402/e2e-x402.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs'; import http from 'node:http';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), DIST = path.resolve(HERE, '../../dist'), OUT = path.resolve(HERE, '../../../proof');
const FAC = 'https://x402.org/facilitator', USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
const { mnemonicToAccount } = await import('viem/accounts');
const w = JSON.parse(fs.readFileSync(path.resolve(HERE, '../../test/.testnet-wallet.json'), 'utf8')); const PHRASE = w.mnemonic || w.phrase;
const PAYEE = mnemonicToAccount(PHRASE, { addressIndex: 1 }).address;
const settled = [];
// ---- the paid API (x402 v2 seller) ----
const api = http.createServer(async (q, s) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'PAYMENT-SIGNATURE, content-type', 'access-control-expose-headers': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE' };
  if (q.method === 'OPTIONS') { s.writeHead(204, cors); return s.end(); }
  const url = 'http://localhost:' + api.address().port + q.url.split('?')[0];
  const req = { scheme: 'exact', network: 'eip155:84532', amount: '10000', asset: USDC, payTo: PAYEE, maxTimeoutSeconds: 120, extra: { name: 'USDC', version: '2' } };
  const sig = q.headers['payment-signature'];
  if (!sig) { s.writeHead(402, { ...cors, 'content-type': 'application/json', 'PAYMENT-REQUIRED': Buffer.from(JSON.stringify({ x402Version: 2, error: 'payment required', resource: { url, description: 'Weather today' }, accepts: [req] })).toString('base64') }); return s.end('{}'); }
  const payload = JSON.parse(Buffer.from(String(sig), 'base64').toString('utf8'));
  const call = async (m) => (await fetch(FAC + '/' + m, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ x402Version: 2, paymentPayload: payload, paymentRequirements: req }) })).json();
  const v = await call('verify'); if (!v.isValid) { s.writeHead(402, { ...cors, 'content-type': 'application/json' }); return s.end(JSON.stringify({ error: 'invalid', v })); }
  const st = await call('settle'); settled.push(st);
  s.writeHead(st.success ? 200 : 402, { ...cors, 'content-type': 'application/json', 'PAYMENT-RESPONSE': Buffer.from(JSON.stringify(st)).toString('base64') });
  s.end(JSON.stringify(st.success ? { city: 'Test', tempC: 21 } : { error: 'settle failed', st }));
});
await new Promise(r => api.listen(0, '127.0.0.1', r)); const API = 'http://localhost:' + api.address().port + '/weather';
// ---- the agent page ----
const page = '<!doctype html><title>Agent</title><h1>Weather agent</h1>'; const site = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(page); }); await new Promise(r => site.listen(0, '127.0.0.1', r));
const SITE = 'http://localhost:' + site.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'x402-ext-')), { headless: !process.env.HEADED, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
const errs = [], steps = [];
try {
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker'); const id = new URL(sw.url()).host;
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.setViewportSize({ width: 400, height: 860 });
  await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
  await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE);
  const pws = p.locator('input[type=password]'); await pws.nth(0).fill('harbour light 42'); await pws.nth(1).fill('harbour light 42');
  await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
  const ag = await ctx.newPage(); await ag.goto(SITE);
  await p.click('[aria-label=Settings]'); await p.click('[data-tw=menu-sites]'); await p.waitForSelector('[data-tw=site-connect]');
  await p.click('[data-tw=site-connect]'); await p.waitForSelector('[data-tw=site-origin]'); await p.fill('[data-tw=site-origin]', SITE); await p.click('[data-tw=site-allow]');
  await ag.waitForFunction(() => !!window.tide, null, { timeout: 15000 });
  const R = (m, a) => ag.evaluate(([m, a]) => window.tide.request({ method: m, params: a }), [m, a || {}]);
  await R('tide_connect', { name: 'Weather agent' }); await p.waitForSelector('.tm-conn', { timeout: 15000 });
  await p.click('.tm-conn button:text-is("Connect")'); await p.waitForSelector('.tm-conn', { state: 'detached', timeout: 15000 });
  const call = (m, ...a) => p.evaluate(([m, a]) => new Promise(res => { const port = chrome.runtime.connect({ name: 'tm-panel' }); const i = 7000 + Math.floor(Math.random() * 1e6); port.onMessage.addListener(x => { if (x.id === i) { res(x.r); port.disconnect(); } }); port.postMessage({ id: i, method: m, args: a }); }), [m, a]);
  const AG = ((await call('listAgents')) || []).find(a => a.name === 'Weather agent'); await call('updateAgent', AG.id, { canX402: true });
  // the agent: fetch -> 402 -> tide_x402 -> (wait) -> retry with PAYMENT-SIGNATURE
  const agentFetch = async () => ag.evaluate(async api => {
    const r1 = await fetch(api); if (r1.status !== 402) return { first: r1.status };
    let x = await window.tide.request({ method: 'tide_x402', params: { url: api, header: r1.headers.get('PAYMENT-REQUIRED'), what: 'weather' } });
    let pay = x.payment, waited = false;
    if (x.verdict === 'needs_approval') { waited = true; for (let i = 0; i < 60 && !pay; i++) { await new Promise(r => setTimeout(r, 1000)); const s = await window.tide.request({ method: 'tide_status', params: { approvalId: x.approvalId } }); if (s.status === 'approved') pay = s.receipt && s.receipt.payment; else if (s.status !== 'pending') return { verdict: s.status }; } }
    if (!pay) return { verdict: x.verdict, code: x.code, message: x.message };
    const r2 = await fetch(api, { headers: { [pay.header]: pay.value } });
    return { waited, status: r2.status, body: await r2.json(), settlement: r2.headers.get('PAYMENT-RESPONSE') };
  }, API);
  const first = agentFetch();
  await p.click('[data-tw=nav-agents]').catch(() => {}); await p.goto('chrome-extension://' + id + '/sidepanel.html');
  await p.waitForSelector('.tw-acts', { timeout: 20000 }).catch(() => {});
  await p.click('.tw-top .tw-ibtn.is-line'); await p.waitForSelector('[data-tw=req][data-status=pending] [data-tw=approve-api]', { timeout: 30000 });
  await p.locator('[data-tw=req][data-status=pending]').first().screenshot({ path: path.join(os.tmpdir(), 'x402-card.png') });
  await p.click('[data-tw=req][data-status=pending] [data-tw=approve-api]');
  const r1 = await first; steps.push({ step: 'new API, owner clicked "Always allow this API"', ...r1, settlement: undefined }); console.log('call 1:', JSON.stringify({ waited: r1.waited, status: r1.status, body: r1.body }));
  const r2 = await agentFetch(); steps.push({ step: 'allowed API, below the threshold: paid without asking', ...r2, settlement: undefined }); console.log('call 2:', JSON.stringify({ waited: r2.waited, status: r2.status, body: r2.body }));
  const info = await R('tide_info'); console.log('agent: x402Apis', JSON.stringify(info.agent.x402Apis), 'spent today', info.agent.spentToday);
} catch (e) { console.log('FAIL', e.message); }
finally { await ctx.close(); api.close(); site.close(); }
console.log('settled:', settled.map(s => s.success + ' ' + s.transaction).join(' | ')); console.log('errors:', JSON.stringify(errs));
if (settled.length && settled.every(s => s.success)) {
  fs.writeFileSync(path.join(OUT, 'x402-base-sepolia.json'), JSON.stringify({ network: 'Base Sepolia (eip155:84532), test USDC', at: new Date().toISOString(), facilitator: FAC, payer: mnemonicToAccount(PHRASE, { addressIndex: 0 }).address, payTo: PAYEE, amount: '0.01 USDC per call',
    steps: steps.map((s, i) => ({ ...s, transaction: settled[i] && settled[i].transaction, link: settled[i] && 'https://sepolia.basescan.org/tx/' + settled[i].transaction })) }, null, 2) + '\n');
  console.log('written proof/x402-base-sepolia.json');
}
