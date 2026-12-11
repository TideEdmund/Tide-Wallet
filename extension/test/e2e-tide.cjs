// E2E: the TIDE card in Tide Hub once the server says TIDE is live (0.2.9). A local stand-in for the chat server (dev CHAT_PROXY
// http://localhost:8787) answers /token; every other route is 404, so the Hub falls back to the bundled feed.
// Checks: official address, "Open on Pons" goes to the Pons page of that address, the "send it here" block with the current account,
// the creator tax from the server, the opening-seconds warning; A1: the address is signed with a THROWAWAY key made for this run
// (the build gets its public key through the dev-only TIDE_TEST_PUBKEY hook; the owner's real key is never touched by tests),
// "Is this TIDE?", and a second profile where the server sends the address WITHOUT a valid signature: "not verified", no links, not listed.
// The test builds dist itself with the test key and restores the normal dev build at the end.
// Run: NODE_PATH=<…> node test/e2e-tide.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const http = require('http');
const DIST = path.resolve(__dirname, '../dist');
const TOKEN = '0x000000000000000000000000000000000000dEaD';
const { execFileSync } = require('child_process');
const crypto = require('crypto'), ROOT = path.resolve(__dirname, '..');
const KP = crypto.generateKeyPairSync('ed25519'), TEST_PUB = Buffer.from(KP.publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
const SIG = crypto.sign(null, Buffer.from('tide-wallet/official-token/v1\nsymbol: TIDE\nchainId: 4663\naddress: ' + TOKEN.toLowerCase()), KP.privateKey).toString('hex');   // same message as pass.js tideSigMessage
execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, TIDE_TEST_PUBKEY: TEST_PUB }, stdio: 'pipe' });
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 300))); };
const live = { ok: true, status: 'live', chain: 'robinhood', chainId: 4663, token: TOKEN, name: 'Tide', symbol: 'TIDE', decimals: 18, supply: 1e9, launchpad: 'Pons', stack: 'v2',
  stage: 'curve', quote: 'ETH', creatorTaxBps: 150, curve: { progress: 0.42, raised: 2.1, threshold: 5 }, price: 1e-8, marketCap: 10, at: Date.now() };
(async () => {
  let sigNow = SIG;
  const srv = http.createServer((q, r) => {
    r.setHeader('access-control-allow-origin', '*');
    if (q.url.split('?')[0] === '/token') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ ...live, sig: sigNow })); return; }
    r.statusCode = 404; r.end('{}');
  });
  await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8787, '127.0.0.1', res); });
  const errs = [], ctxs = [];
  async function openHub() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
    const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] }); ctxs.push(ctx);
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host;
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('pageerror ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|Failed to load resource|404/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 760 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('[data-tw=onb-skip]'); await p.click('button:text-is("Open the wallet")');
    await p.waitForSelector('.tw-win:not(.is-locked)', { timeout: 20000 });
    await p.waitForSelector('[data-tw=hub-ad]', { timeout: 15000 });
    await p.click('[data-tw=hub-ad] [data-tw=hub-slide][aria-hidden=false], [data-tw=hub-ad]');
    return { p, sw };
  }
  try {
   if (SIG) {
    const { p, sw } = await openHub();
    await p.waitForSelector('[data-tw=tide-card]', { timeout: 15000 });
    ok('card: marked Official (signature checked)', (await p.textContent('[data-tw=tide-official]')) === 'Official');
    ok('card: live, on the curve', (await p.getAttribute('[data-tw=tide-card]', 'data-stage')) === 'curve');
    ok('card: the official address in full', (await p.textContent('[data-tw=tide-addr]')) === TOKEN);
    const href = await p.getAttribute('[data-tw=tide-pons]', 'href');
    ok('Open on Pons: the Pons page of this address', href === 'https://ponsfamily.com/launchpad/' + TOKEN.toLowerCase(), href);
    ok('Open on Pons: new tab, no opener', (await p.getAttribute('[data-tw=tide-pons]', 'target')) === '_blank' && /noopener/.test(await p.getAttribute('[data-tw=tide-pons]', 'rel')));
    const recv = await p.getAttribute('[data-tw=tide-recv-addr]', 'title');
    ok('send-here block: the current account address', /^0x[0-9a-fA-F]{40}$/.test(recv || '') && recv.toLowerCase() !== TOKEN.toLowerCase(), recv);
    ok('send-here block: says Tide Wallet does not connect to Pons', /does not connect to Pons/.test(await p.textContent('[data-tw=tide-recv]')));
    const note = await p.textContent('[data-tw=tide-note]');
    ok('note: creator tax from the server (1.5%)', /1\.5% creator tax/.test(note), note);
    ok('note: opening-seconds warning', /up to 99%/.test(note), note);
    ok('note: no promise words', !/profit|guarantee|airdrop|yield|moon/i.test(note + await p.textContent('[data-tw=tide-card]')));
    // Is this TIDE?
    await p.fill('[data-tw=tide-check-in]', TOKEN.toLowerCase()); await p.click('[data-tw=tide-check-go]');
    await p.waitForSelector('[data-tw=tide-check-out][data-kind=ok]', { timeout: 10000 });
    ok('check: the official address -> official', /official TIDE/.test(await p.textContent('[data-tw=tide-check-out]')));
    await p.fill('[data-tw=tide-check-in]', 'hello'); await p.click('[data-tw=tide-check-go]');
    ok('check: not an address -> says so', /Paste a 0x address/.test(await p.textContent('[data-tw=tide-check-out]')));
    // the official entry in the Robinhood Chain token list
    const st = await sw.evaluate(async () => chrome.storage.local.get(['tm.passToken', 'tm.passTokenSig']));
    ok('stored: the signed address and its signature', st['tm.passToken'] === TOKEN && st['tm.passTokenSig'] === SIG, st);
    await p.screenshot({ path: path.join(os.tmpdir(), 'tide-card-signed.png'), fullPage: false });
   }
    // second profile: the server sends the address without a valid signature
    sigNow = 'ab'.repeat(64);
    { const { p, sw } = await openHub();
      await p.waitForSelector('[data-tw=tide-unverified]', { timeout: 15000 });
      const st = await sw.evaluate(async () => chrome.storage.local.get(['tm.passToken']));
      ok('bad signature: nothing stored', !st['tm.passToken'], st);
      ok('bad signature: card says "Address not verified"', /Address not verified/.test(await p.textContent('[data-tw=tide-unverified]')));
      ok('bad signature: no Open on Pons, no Official', (await p.locator('[data-tw=tide-pons]').count()) === 0 && (await p.locator('[data-tw=tide-official]').count()) === 0);
      await p.fill('[data-tw=tide-check-in]', TOKEN); await p.click('[data-tw=tide-check-go]');
      await p.waitForFunction(() => { const o = document.querySelector('[data-tw=tide-check-out]'); return o && o.dataset.kind && o.dataset.kind !== 'wait'; }, null, { timeout: 20000 });
      ok('bad signature: the check does not call it official', !/This is the official TIDE/.test(await p.textContent('[data-tw=tide-check-out]')));
      await p.screenshot({ path: path.join(os.tmpdir(), 'tide-card-unverified.png') }); }
    ok('no console errors', errs.length === 0, errs);
  } catch (e) { fail++; console.log('FAIL exception', e.message); }
  finally { for (const c of ctxs) await c.close(); srv.close(); try { execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, stdio: 'pipe' }); } catch (e) { console.log('WARN dev build not restored: run node build.mjs'); } console.log('\n' + pass + '/' + (pass + fail) + ' · dev build restored'); process.exit(fail ? 1 : 0); }
})();
