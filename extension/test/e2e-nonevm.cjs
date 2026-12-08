// E2E: Bitcoin, Solana, Tron, Stellar in the built extension (dist/) in Chromium. Non-EVM nodes are STUBBED (page/context.route →
// test/fakes/fake-nonevm.js: the same response shape, the signature is verified, nothing goes to real networks). EVM RPC as in the other e2e tests.
// Import a known phrase → addresses in the account menu → balances on home → network sheet → Receive BTC (QR) → Send SOL up to confirmation
// and a stubbed send → Tron USDT: fee "up to X TRX" and an honest refusal on low TRX → Stellar memo → wrong network → swaps "soon" → history.
// Screenshots: ../../shots-nonevm/*.png.   Run: npm run build && NODE_PATH=<node_modules with playwright> node test/e2e-nonevm.cjs
const { chromium } = require('playwright'); const path = require('path'); const os = require('os'); const fs = require('fs'); const { pathToFileURL } = require('url');
const DIST = path.resolve(__dirname, '../dist'), SHOTS = path.resolve(__dirname, '../../shots-nonevm');
const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(d === undefined ? '' : d).slice(0, 400))); };
(async () => {
  const imp = p => import(pathToFileURL(path.resolve(__dirname, p)).href);
  const { createNonEvmFake, FAKE_HOSTS } = await imp('./fakes/fake-nonevm.js'), { addressFor } = await imp('../src/core/nonevm/adapters.js'), { mnemonicToSeedSync } = await imp('../node_modules/@scure/bip39/esm/index.js');
  const tronM = await imp('../src/core/nonevm/tron.js'); const seed = mnemonicToSeedSync(PHRASE), A = id => addressFor(id, seed, 0);
  const me = { bitcoin: A('bitcoin'), solana: A('solana'), tron: A('tron'), stellar: A('stellar') };
  const fake = createNonEvmFake();
  const PEER = { solana: addressFor('solana', seed, 7), tron: tronM.bytesToAddr(Uint8Array.from([0x41, ...new Array(20).fill(0x12)])), stellar: 'GDRXE2BQUC3AZNPVFSCEZ76NJ3WWL25FYFK6RGZGIEKWE4SOOHSUJUJ6' };
  fake.fundBtc(me.bitcoin, 0.0125); fake.sol(me.solana, 2.5, 25); fake.tron(me.tron, 3, 40); fake.xlm(me.stellar, 60, 12); fake.xlm(PEER.stellar, 5); fake.sol(PEER.solana, 0.1); fake.tron(PEER.tron, 1, 1);
  fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ext-'));
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + DIST, '--load-extension=' + DIST] });
  let routed = 0;
  for (const host of FAKE_HOSTS) await ctx.route('https://' + host + '/**', async route => {
    const r = route.request(); routed++;
    try { const x = await fake.fetch(r.url(), { method: r.method(), body: r.postData() || undefined }); await route.fulfill({ status: x.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: await x.text() }); }
    catch (e) { await route.abort(); }
  });
  const errs = [];
  const shot = async (p, n) => { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
    const id = new URL(sw.url()).host, p = await ctx.newPage();
    p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) errs.push(m.text()); });
    await p.setViewportSize({ width: 400, height: 800 });
    await p.goto('chrome-extension://' + id + '/sidepanel.html'); await p.waitForSelector('.tm-onb');
    await p.click('text=I have a recovery phrase'); await p.fill('textarea', PHRASE);
    const pws = p.locator('input[type=password]'); await pws.nth(0).fill('harbour light 42'); await pws.nth(1).fill('harbour light 42');
    await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 });
    // ---------- balances ----------
    await p.waitForSelector('[data-tw=token][data-chain=stellar][data-sym=USDC]', { timeout: 30000 });
    const rows = await p.$$eval('[data-tw=token]', r => r.filter(x => ['bitcoin', 'solana', 'tron', 'stellar'].includes(x.dataset.chain)).map(x => x.dataset.chain + ':' + x.dataset.sym + ':' + x.querySelector('[data-tw=tok-bal]').textContent));
    ok('home: Bitcoin, Solana, Tron, Stellar balances from the (mocked) public nodes', ['bitcoin:BTC:0.0125', 'solana:SOL:2.5', 'solana:USDC:25', 'tron:TRX:3', 'tron:USDT:40', 'stellar:XLM:60', 'stellar:USDC:12'].every(x => rows.includes(x)), rows);
    ok('the service worker really asked the routed hosts (no real non-EVM network)', routed > 0 && fake.state.calls.some(c => c.startsWith('mempool.space')) && fake.state.calls.some(c => c.startsWith('api.mainnet-beta.solana.com')) && fake.state.calls.some(c => c.startsWith('api.trongrid.io')) && fake.state.calls.some(c => c.startsWith('horizon.stellar.org')), fake.state.calls.slice(0, 8));
    const priced = await p.$$eval('[data-tw=token][data-chain=tron][data-sym=USDT] [data-tw=tok-usd]', e => e.map(x => x.textContent));
    ok('USDT on Tron counted at $1 (peg)', priced[0] === '$40.00', priced);
    // ---------- network sheet ----------
    await p.click('[data-tw=net-pick]'); await p.waitForSelector('.tw-sheet [role=option]');
    const live = await p.$$eval('.tw-sheet [role=option]:not(.is-off)', o => o.map(x => x.dataset.id));
    ok('network list: Bitcoin, Solana, Tron, Stellar are live (selectable, no «soon»); Tempo stays soon', ['bitcoin', 'solana', 'tron', 'stellar'].every(x => live.includes(x)) && (await p.locator('.tw-sheet [data-tw=opt-off]').count()) === 0 && !/Not supported yet/.test(await p.textContent('.tw-sheet')), live);
    await shot(p, '01-network-list');
    await p.click('.tw-sheet [role=option][data-id=bitcoin]'); await p.waitForTimeout(300);
    ok('filter Bitcoin: only BTC on Home', (await p.$$eval('[data-tw=token]', r => r.map(x => x.dataset.chain + ':' + x.dataset.sym))).join() === 'bitcoin:BTC');
    await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=all]'); await p.waitForTimeout(200);
    // ---------- account menu ----------
    await p.click('[data-tw=acc-pill]'); await p.waitForSelector('[data-tw=acc-menu]');
    const acc = await p.evaluate(() => ['bitcoin', 'solana', 'tron', 'stellar'].map(id => { const r = document.querySelector('[data-tw=eco-' + id + ']'); return [id, (r.querySelector('[data-tw=eco-addr]') || {}).title || '', !!r.querySelector('[data-tw=eco-copy]:not([disabled])'), /soon|Not supported/i.test(r.textContent)]; }));
    ok('account pill menu: each network shows this account address (from the phrase), with copy, no «soon»', acc.every(([k, a, c, soon]) => a === me[k] && c && !soon) && me.bitcoin === 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' && me.solana === 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk' && me.tron === 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', acc);
    await shot(p, '02-account-pill-addresses');
    const disk = await sw.evaluate(() => chrome.storage.local.get(null));
    ok('on disk: account addresses only (no non-EVM key, no seed)', disk['tm.accounts'][0].nx.bitcoin === me.bitcoin && !/[0-9a-f]{64}/.test(JSON.stringify(disk['tm.accounts'])) && !JSON.stringify(disk).includes('abandon abandon'));
    // ---------- Receive BTC ----------
    await p.click('[data-tw=eco-bitcoin] [data-tw=eco-open]'); await p.waitForSelector('[data-tw=recv-addr][data-net=bitcoin]');
    ok('Receive Bitcoin: bc1q address, a real QR, network chips, a note what to send', (await p.textContent('[data-tw=recv-addr]')) === me.bitcoin && /QR code of your address/.test(await p.getAttribute('.tw-qr svg', 'aria-label')) && (await p.locator('[data-tw=recv-net]').count()) === 5 && /Native SegWit/.test(await p.textContent('[data-tw=recv-note]')));
    await shot(p, '03-receive-btc');
    await p.click('[data-tw=recv-net][data-net=stellar]'); ok('Receive Stellar: G… address and the reserve/trustline note', (await p.textContent('[data-tw=recv-addr]')) === me.stellar && /1 XLM/.test(await p.textContent('[data-tw=recv-note]')));
    await p.click('[data-tw=recv-net][data-net=evm]'); ok('Receive EVM: the 0x address', /^0x[0-9a-fA-F]{40}$/.test(await p.textContent('[data-tw=recv-addr]')));
    // ---------- Send: wrong network ----------
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token][data-chain=bitcoin][data-sym=BTC]');
    await p.click('[data-tw=token][data-chain=bitcoin][data-sym=BTC]'); await p.waitForSelector('[data-tw=token-page][data-chain=bitcoin][data-sym=BTC]');
    ok('BTC row opens the token page: Receive, Swap off with «Swaps on Bitcoin — soon», Send', await p.isDisabled('[data-tw=tk-swap]') && /Swaps on Bitcoin — soon/.test(await p.textContent('[data-tw=tk-swap-note]')) && await p.isEnabled('[data-tw=tk-receive]') && await p.isEnabled('[data-tw=tk-send]'));
    await p.click('[data-tw=tk-send]'); await p.waitForSelector('[data-tw=send-to]');
    await p.fill('[data-tw=send-to]', '0x' + 'ab'.repeat(20)); await p.waitForFunction(() => /EVM/.test(document.querySelector('[data-tw=send-hint]').textContent), null, { timeout: 10000 });
    ok('Send BTC to a 0x address: refused with a clear message', /This is an EVM .* address, not Bitcoin/.test(await p.textContent('[data-tw=send-hint]')) && await p.isDisabled('[data-tw=send-review]'), await p.textContent('[data-tw=send-hint]'));
    await p.fill('[data-tw=send-to]', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv'); await p.waitForFunction(() => /checksum/.test(document.querySelector('[data-tw=send-hint]').textContent), null, { timeout: 10000 });
    ok('Send BTC: a one-character typo fails the bech32 checksum', true);
    await p.fill('[data-tw=send-to]', '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'); await p.fill('[data-tw=send-amt]', '0.004');
    await p.waitForFunction(() => /Review send|Cannot/.test(document.querySelector('[data-tw=send-review]').textContent), null, { timeout: 20000 });
    ok('Send BTC: fee speed chips Slow / Normal / Fast with sat/vB, fee in BTC and USD, change note', (await p.locator('[data-tw=fee-level]').count()) === 3 && /sat\/vB/.test(await p.textContent('[data-tw=fee-levels]')) && /Network fee ≈ [0-9.]+ BTC \(\$[0-9.,]+\)/.test(await p.textContent('[data-tw=send-fee]')) && /Change goes back to your own address/.test(await p.textContent('[data-tw=send-notes]')), await p.textContent('[data-tw=send-fee]'));
    // ---------- Send SOL up to confirmation and a stubbed send ----------
    await p.click('[data-tw=net-network]'); await p.click('.tw-sheet [role=option][data-id=solana]'); await p.waitForTimeout(200);
    await p.fill('[data-tw=send-to]', PEER.solana); await p.fill('[data-tw=send-amt]', '0.5');
    await p.waitForFunction(() => document.querySelector('[data-tw=send-review]').textContent === 'Review send', null, { timeout: 20000 });
    await p.click('[data-tw=send-review]'); await p.waitForSelector('[data-tw=send-confirm]');
    const cf = await p.evaluate(() => ({ note: (document.querySelector('[data-tw=mainnet-note]') || {}).textContent || '', fee: document.querySelector('[data-tw=confirm-fee]').textContent, net: document.querySelector('[data-tw=confirm-net]').textContent, to: document.querySelector('[data-tw=send-confirm]').textContent }));
    ok('Send SOL confirmation: «Mainnet · real funds · Solana», fee in SOL and USD, full recipient', /Mainnet · real funds · Solana/.test(cf.note) && /^≈ 0\.000005 SOL \(\$[0-9.]+\)$/.test(cf.fee) && cf.net === 'Solana' && cf.to.includes(PEER.solana), cf);
    await shot(p, '04-send-sol-confirm');
    await p.check('[data-tw=confirm-box]'); await p.click('[data-tw=hold]'); await p.waitForSelector('[data-tw=result]', { timeout: 20000 });
    const sent = fake.state.log.find(x => x.chain === 'solana');
    ok('Send SOL: signed locally, the (mocked) node verified the ed25519 signature and the transfer; hash shown', !!sent && (await p.textContent('[data-tw=result]')).includes(sent.hash.slice(0, 6)) && sent.msg.keys[0] === me.solana && sent.msg.keys[1] === PEER.solana, sent && sent.hash);
    ok('Send SOL: explorer link to solscan', /^https:\/\/solscan\.io\/tx\//.test(await p.getAttribute('[data-tw=tx-explorer]', 'href')));
    await p.click('[data-tw=result] button:text-is("Done")'); await p.waitForSelector('[data-tw=hist-list], [data-tw=hist-filters]');
    const act = await p.$$eval('[data-tw=act-row][data-chain=solana]', r => r.map(x => x.textContent));
    ok('Activity: the SOL send is listed', act.some(t => /Sent SOL/.test(t)), act);
    await p.click('[data-tw=hist-net-opt][data-v=solana]'); await p.waitForSelector('[data-tw=chain-history] [data-tw=chain-tx]', { timeout: 15000 });
    ok('Activity: on-chain history of the Solana address (read from the node)', (await p.locator('[data-tw=chain-history] [data-tw=chain-tx]').count()) >= 1);
    await p.click('[data-tw=hist-net-opt][data-v=all]');
    // ---------- Tron USDT: energy, "up to X TRX", refusal on low TRX ----------
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token][data-chain=tron][data-sym=USDT]');
    await p.click('[data-tw=token][data-chain=tron][data-sym=USDT]'); await p.waitForSelector('[data-tw=token-page]'); await p.click('[data-tw=tk-send]'); await p.waitForSelector('[data-tw=send-to]');
    await p.fill('[data-tw=send-to]', PEER.tron); await p.fill('[data-tw=send-amt]', '10');
    await p.waitForFunction(() => /Cannot send yet|Review send/.test(document.querySelector('[data-tw=send-review]').textContent), null, { timeout: 20000 });
    const tr = await p.evaluate(() => ({ notes: document.querySelector('[data-tw=send-notes]').textContent, fee: document.querySelector('[data-tw=send-fee]').textContent, err: [...document.querySelectorAll('[data-tw=q-error]')].map(e => e.textContent).join(' | '), btn: document.querySelector('[data-tw=send-review]').textContent }));
    ok('Tron USDT: energy note «about X TRX, up to Y TRX (fee limit)»; fee line «≈ X TRX, up to Y TRX»', /energy/.test(tr.notes) && /up to [0-9.]+ TRX \(fee limit\)/.test(tr.notes) && /Network fee ≈ [0-9.]+ TRX \(\$[0-9.]+\), up to [0-9.]+ TRX/.test(tr.fee), tr);
    ok('Tron USDT with 3 TRX: refused honestly (not enough TRX for energy), nothing to confirm', /Not enough TRX to pay for energy and bandwidth/.test(tr.err) && tr.btn === 'Cannot send yet', tr);
    await shot(p, '05-tron-usdt-fee-note');
    // ---------- Stellar memo ----------
    await p.click('[data-tw=nav-home]'); await p.waitForSelector('[data-tw=token][data-chain=stellar][data-sym=XLM]');
    await p.click('[data-tw=token][data-chain=stellar][data-sym=XLM]'); await p.waitForSelector('[data-tw=token-page]'); await p.click('[data-tw=tk-send]'); await p.waitForSelector('[data-tw=send-memo]');
    await p.fill('[data-tw=send-to]', PEER.stellar); await p.fill('[data-tw=send-amt]', '2'); await p.selectOption('[data-tw=send-memo-type]', 'id'); await p.fill('[data-tw=send-memo]', '104711');
    await p.waitForFunction(() => document.querySelector('[data-tw=send-review]').textContent === 'Review send', null, { timeout: 20000 });
    ok('Stellar: the reserve is shown before sending', /reserve of 1\.5 XLM/.test(await p.textContent('[data-tw=send-notes]')));
    await p.click('[data-tw=send-review]'); await p.waitForSelector('[data-tw=confirm-memo]');
    ok('Stellar confirmation: memo 104711 (ID), mainnet note, fee in XLM', (await p.textContent('[data-tw=confirm-memo]')) === '104711 (ID)' && /Mainnet · real funds · Stellar/.test(await p.textContent('[data-tw=mainnet-note]')) && /XLM/.test(await p.textContent('[data-tw=confirm-fee]')));
    await shot(p, '06-stellar-memo');
    await p.check('[data-tw=confirm-box]'); await p.click('[data-tw=hold]'); await p.waitForSelector('[data-tw=result]', { timeout: 20000 });
    const xs = fake.state.log.find(x => x.chain === 'stellar');
    ok('Stellar send: envelope signed, memo ID inside the signed transaction, payment 2 XLM', !!xs && xs.env.memo.type === 'id' && xs.env.memo.value === '104711' && xs.env.ops[0].amount === 20000000n, xs && xs.env.memo);
    await p.click('[data-tw=result] button:text-is("Done")'); await p.waitForTimeout(300);
    // ---------- swaps ----------
    await p.click('[data-tw=nav-home]'); await p.click('[data-tw=act-swap]'); await p.waitForSelector('[data-tw=swap-amt]');
    await p.click('[data-tw=net-network]'); await p.click('.tw-sheet [role=option][data-id=solana]'); await p.fill('[data-tw=swap-amt]', '0.1');
    await p.waitForSelector('[data-tw=quote-na]', { timeout: 15000 });
    ok('Swap on Solana: «Swaps on Solana — soon», nothing fails', (await p.getAttribute('[data-tw=quote-na]', 'data-reason')) === 'nonevm' && /Swaps on Solana — soon/.test(await p.textContent('[data-tw=quote-na]')) && await p.isDisabled('[data-tw=swap-review]'));
    await shot(p, '07-swap-soon');
    ok('nothing was broadcast to the real networks: every non-EVM call went to the mock', fake.state.log.length === 2 && fake.state.log.map(x => x.chain).join() === 'solana,stellar');
  } catch (e) { ok('no crash', false, e.message); }
  ok('console clean', errs.length === 0, errs.slice(0, 4));
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass}/${pass + fail}`); process.exit(fail ? 1 : 0);
})();
