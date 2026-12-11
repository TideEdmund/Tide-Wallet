// Engine tests without a network: a fake RPC keeps balances and accepts signed transactions;
// the test decodes each transaction and checks the signature, network, recipient and amount.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverTransactionAddress, decodeFunctionData, erc20Abi, parseUnits, parseEther } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { createEngine } from '../src/core/engine.js';
import { CHAINS, TOKENS, DEX } from '../src/core/chains.js';
import { ROUTER_ABI, makeTransport, priceSane, change24, ERC8021_SUFFIX } from '../src/core/engine.js';
import { ALL_CHAINS, SHOWCASE, SOON, TESTNETS, MAINNET_IDS, normalizeToken, LIVE_CHAINS, NONEVM } from '../src/core/chains.js';
import fs from 'node:fs';
const PRICE = { 500: 3000n, 3000: 3100n, 10000: 2900n };            // USDC per ETH by fee tier on the fake network
function quoteOut(c, tin, raw, fee) {                                   // the bigger the volume, the worse the price (1 % impact per 10 ETH)
  const weth = tin.toLowerCase() === DEX[c.id].weth.toLowerCase();
  if (weth) { const o = raw * PRICE[fee] / 10n ** 12n; return o - o * raw / (10n ** 21n); }
  const o = raw * 10n ** 12n / PRICE[fee]; return o - o * raw / (10n ** 10n);
}

const PHRASE = 'test test test test test test test test test test test junk';
const ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const PW = 'correct horse 1';
const PEER = '0x' + 'ab'.repeat(20), PEER2 = '0x' + 'cd'.repeat(20);

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
function chain() {                                       // a fake network for all testnets
  const net = { eth: {}, usdc: {}, allow: {}, sent: [], chainIds: {}, failSend: false, noPools: false, swapRevert: false };
  const rpc = c => ({
    getChainId: async () => net.chainIds[c.id] ?? c.chainId,
    getBalance: async ({ address }) => net.eth[c.id + address.toLowerCase()] ?? 0n,
    getCode: async ({ address }) => (net.code || {})[address.toLowerCase()] || '0x',
    readContract: async ({ address, functionName, args }) => functionName === 'symbol' ? (() => { const v = (net.sym || {})[address.toLowerCase()]; if (v == null) throw new Error('revert'); return v; })() : functionName === 'allowance' ? (net.allow[c.id + args[0].toLowerCase()] ?? 0n) : (net.usdc[c.id + args[0].toLowerCase()] ?? 0n),
    simulateContract: async ({ args }) => { const q = args[0]; if (net.down) throw new Error('fetch failed'); if (net.noPools) throw new Error('no pool'); if (net.maxIn != null && q.amountIn > net.maxIn) throw new Error('not enough liquidity'); if (net.priceX) return { result: [quoteOut(c, q.tokenIn, q.amountIn, q.fee) * BigInt(net.priceX), 0n, 0, 0n] }; return { result: [quoteOut(c, q.tokenIn, q.amountIn, q.fee), 0n, 0, 0n] }; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async ({ to, data }) => { if (net.swapRevert && to && to.toLowerCase() === DEX[c.id].router.toLowerCase()) throw new Error('Too little received'); return data ? 60000n : 21000n; },
    getTransactionCount: async () => net.sent.filter(s => s.chain === c.id).length,
    sendRawTransaction: async ({ serializedTransaction }) => { if (net.failSend) throw Object.assign(new Error('rpc down'), { code: -32000 }); const tx = parseTransaction(serializedTransaction); const from = await recoverTransactionAddress({ serializedTransaction }); net.sent.push({ chain: c.id, tx, from });
      try { const d = decodeFunctionData({ abi: erc20Abi, data: tx.data }); if (d.functionName === 'approve') net.allow[c.id + from.toLowerCase()] = d.args[1]; } catch (e) { /* not approve */ } return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }),
    getTransactionReceipt: async () => ({ status: 'success' })
  });
  return { net, rpc };
}
async function setup(o = {}) {
  const store = mem(), session = mem(), { net, rpc } = chain(); let t = 1_764_000_000_000;
  const E = createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000, ...o });
  return { E, store, session, net, rpc, clock: { get: () => t, add: ms => { t += ms; } }, mk: () => createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000 }) };
}
const fund = (net, chainId, addr, eth, usdc) => { net.eth[chainId + addr.toLowerCase()] = parseEther(String(eth)); net.usdc[chainId + addr.toLowerCase()] = parseUnits(String(usdc), 6); };

test('create: password rule, 12-word phrase, only ciphertext on disk', async () => {
  const { E, store } = await setup();
  assert.equal((await E.createVault('short')).code, 'BAD_ARG');
  const r = await E.createVault(PW);
  assert.ok(r.ok); assert.equal(r.mnemonic.split(' ').length, 12);
  assert.equal(r.address, mnemonicToAccount(r.mnemonic).address);
  const disk = JSON.stringify([...store.m.entries()]);
  assert.ok(!disk.includes(r.mnemonic.split(' ').slice(0, 3).join(' ')), 'phrase must not be on disk');
  assert.ok(store.m.get('tm.vault').ct && store.m.get('tm.vault').kdf === 'pbkdf2-sha256');
  assert.equal((await E.createVault(PW)).code, 'EXISTS');
});

test('vault: default 600k PBKDF2 round trip', async () => {
  const { seal, open } = await import('../src/core/vault.js');
  const b = await seal('secret words', PW); assert.equal(b.iter, 600000);
  assert.equal(await open(b, PW), 'secret words');
  await assert.rejects(open(b, 'wrong password'), e => e.code === 'BAD_PASSWORD');
});

test('import: bad phrase refused, known phrase gives known address', async () => {
  const { E } = await setup();
  assert.equal((await E.importVault('apple banana', PW)).code, 'BAD_ARG');
  assert.equal((await E.importVault('test test test test test test test test test test test test', PW)).code, 'BAD_ARG');   // checksum
  const r = await E.importVault('  TEST test test test test test test test test test test junk ', PW);
  assert.ok(r.ok); assert.equal(r.address, ADDR0);
});

test('lock / unlock / service worker restart / auto-lock', async () => {
  const { E, mk, session, clock } = await setup();
  await E.importVault(PHRASE, PW);
  assert.equal((await E.status()).locked, false);
  const E2 = mk(); assert.equal((await E2.status()).locked, false, 'restart keeps the session');
  await E.lock(); assert.equal((await E.getBalances()).code, 'LOCKED');
  assert.equal(session.m.size, 0, 'lock wipes session memory');
  assert.equal((await E.unlock('nope nope nope')).code, 'BAD_PASSWORD');
  assert.ok((await E.unlock(PW)).ok);
  clock.add(16 * 60000);
  assert.equal((await E.getBalances()).code, 'LOCKED', 'auto-lock after 15 min idle');
  assert.equal((await E.setAutolock(7)).code, 'BAD_ARG');
});

test('accounts: second account derived at index 1', async () => {
  const { E } = await setup(); await E.importVault(PHRASE, PW);
  const r = await E.createWallet('Spend'); assert.ok(r.ok);
  assert.equal(r.address, mnemonicToAccount(PHRASE, { addressIndex: 1 }).address);
  assert.equal((await E.listWallets()).length, 2);
});

test('balances: per chain and token, USDC counted in USD, RPC errors reported', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'base-sepolia', ADDR0, 1.5, 20);
  const b = await E.getBalances();
  assert.deepEqual(b.assets.map(a => [a.chain, a.symbol, a.balance]), [['base-sepolia', 'ETH', 1.5], ['base-sepolia', 'USDC', 20]]);
  assert.equal(b.totalUsd, 20); assert.equal(b.errors.length, 0);
});

test('0.3.0 send: a token contract is never a recipient; other contracts get a warning', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'base-sepolia', ADDR0, 0.01, 50);
  const usdc = TOKENS['base-sepolia'][1].address;
  const r = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: usdc, amount: 1 });
  assert.equal(r.code, 'BAD_ARG'); assert.match(r.message, /USDC token contract itself/);
  const lower = await E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: usdc.toLowerCase(), amount: 0.001 });
  assert.equal(lower.code, 'BAD_ARG', 'any spelling of the address');
  const fake = '0x' + '77'.repeat(20), box = '0x' + '88'.repeat(20);
  net.code = { [fake]: '0x6001', [box]: '0x6001' }; net.sym = { [fake]: 'T1DE' };
  const f = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: fake, amount: 1 });
  assert.equal(f.errors.length, 0); assert.match(f.warnings.join(' '), /token contract \(T1DE\).*not the official one/);
  const b = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: box, amount: 1 });
  assert.match(b.warnings.join(' '), /is a contract, not a regular account/);
  const p = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 1 });
  assert.equal(p.warnings.length, 0, 'a regular account gets no warning');
  // ETH to the network's own WETH contract wraps it: allowed, with a plain note; a token sent there is still refused
  const W = '0x' + '99'.repeat(20); TOKENS['base-sepolia'].push({ symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, address: W, rank: 9 });
  try {
    const w = await E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: W, amount: 0.001 });
    assert.equal(w.errors.length, 0); assert.match(w.warnings.join(' '), /turns it into WETH in this same account/);
    assert.equal((await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: W, amount: 1 })).code, 'BAD_ARG');
  } finally { TOKENS['base-sepolia'].pop(); }
});

test('send: quote checks, signs once with the right chain and data, no double spend', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'base-sepolia', ADDR0, 0.01, 50);
  assert.equal((await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: '0x123', amount: 1 })).code, 'BAD_ARG');
  assert.equal((await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: ADDR0, amount: 1 })).code, 'BAD_ARG');
  const big = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 51 });
  assert.match(big.errors[0], /Not enough USDC/);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 12.5 });
  assert.equal(q.errors.length, 0); assert.ok(q.fee.gasNative > 0);
  const [r1, r2] = await Promise.all([E.transferExecute(q.id), E.transferExecute(q.id)]);
  assert.ok(r1.ok); assert.equal(r2.code, 'BUSY');
  assert.equal((await E.transferExecute(q.id)).code, 'BAD_ARG', 'quote is used once');
  assert.equal(net.sent.length, 1);
  const s = net.sent[0], usdc = TOKENS['base-sepolia'][1].address;
  assert.equal(s.from, ADDR0); assert.equal(s.tx.chainId, 84532); assert.equal(s.tx.to.toLowerCase(), usdc.toLowerCase());
  const d = decodeFunctionData({ abi: erc20Abi, data: s.tx.data });
  assert.equal(d.functionName, 'transfer'); assert.equal(d.args[0].toLowerCase(), PEER); assert.equal(d.args[1], 12_500_000n);
  const act = await E.getActivity(); assert.equal(act[0].hash, r1.hash);
});

test('send: native ETH keeps room for the fee; expired quote refused', async () => {
  const { E, net, clock } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'sepolia', ADDR0, 0.001, 0);
  const all = await E.transferQuote({ chain: 'sepolia', asset: 'ETH', to: PEER, amount: 0.001 });
  assert.ok(all.errors.some(e => /network fee/.test(e)));
  const q = await E.transferQuote({ chain: 'sepolia', asset: 'ETH', to: PEER, amount: 0.0001 });
  assert.equal(q.errors.length, 0);
  clock.add(61000); assert.equal((await E.transferExecute(q.id)).code, 'QUOTE_EXPIRED');
  assert.equal(net.sent.length, 0);
});

test('send: RPC with the wrong chain id is refused before signing', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'base-sepolia', ADDR0, 0.01, 50);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 1 });
  net.chainIds['base-sepolia'] = 1;
  const r = await E.transferExecute(q.id);
  assert.equal(r.code, 'RPC_CHAIN'); assert.equal(net.sent.length, 0);
});

async function withAgent(o = {}) {
  const T = await setup(); await T.E.importVault(PHRASE, T.pw || PW);
  fund(T.net, 'base-sepolia', ADDR0, 0.01, 100);
  const r = await T.E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }], ...o });
  return { ...T, id: r.id };
}
const pay = (E, id, x = {}) => E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 5, to: PEER, source: 'price feed', what: 'data', ...x });

test('rails: order and codes, nothing sent on refusal', async () => {
  const { E, net, id } = await withAgent();
  assert.equal((await pay(E, id, { chain: 'sepolia' })).code, 'NOT_ALLOWED');
  assert.equal((await pay(E, id, { to: PEER2 })).code, 'UNKNOWN_ADDRESS');
  assert.equal((await pay(E, id, { source: null })).code, 'NO_SOURCE');
  assert.equal((await pay(E, id, { asset: 'ETH' })).code, 'BAD_ARG');
  await E.pauseAgent(id); assert.equal((await pay(E, id)).code, 'PAUSED'); await E.resumeAgent(id);
  assert.equal(net.sent.length, 0);
});

test('rails: allowed pays for real, line counts, receipt carries the tx hash', async () => {
  const { E, net, id } = await withAgent();
  const r = await pay(E, id, { amount: 15 });
  assert.equal(r.verdict, 'allowed'); assert.ok(/^0x/.test(r.receipt.hash));
  assert.equal(net.sent.length, 1);
  assert.equal((await E.listAgents())[0].spentToday, 15);
  const r2 = await pay(E, id, { amount: 19 }); assert.equal(r2.verdict, 'allowed');
  const r3 = await pay(E, id, { amount: 19 });                          // 34 + 19 > 50
  assert.equal(r3.code, 'LINE_REACHED'); assert.match(r3.message, /34 \+ 19 = 53 would cross the line at 50/);
  assert.equal(net.sent.length, 2);
  // ERC-8021: an agent payment carries the 'tide' attribution suffix after the transfer arguments; the transfer still decodes
  const tx0 = net.sent[0].tx; assert.ok(tx0.data.endsWith(ERC8021_SUFFIX), 'agent payment is tagged');
  assert.equal(ERC8021_SUFFIX, '7469646504' + '00' + '8021'.repeat(8));
  const dec = decodeFunctionData({ abi: erc20Abi, data: tx0.data }); assert.equal(dec.functionName, 'transfer'); assert.equal(dec.args[1], 15000000n);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 1 });
  assert.ok(q && q.id, JSON.stringify(q)); const ex = await E.transferExecute(q.id); assert.ok(ex.ok, JSON.stringify(ex)); const own = net.sent.at(-1).tx; assert.ok(!own.data.endsWith(ERC8021_SUFFIX), 'an owner send is not tagged');
});

test('rails: lighthouse waits, approve sends once, timeout sends nothing', async () => {
  const { E, net, id, clock } = await withAgent();
  const w = await pay(E, id, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  assert.equal(net.sent.length, 0);
  const [a1, a2] = await Promise.all([E.approve(w.approvalId), E.approve(w.approvalId)]);
  assert.ok(a1.ok); assert.ok(['BUSY', 'NOT_PENDING'].includes(a2.code));
  assert.equal(net.sent.length, 1);
  const w2 = await pay(E, id, { amount: 21 }); clock.add(10001);
  assert.equal((await E.approve(w2.approvalId)).code, 'NOT_PENDING');
  assert.equal((await E.listApprovals()).find(x => x.id === w2.approvalId).status, 'expired');
  assert.equal(net.sent.length, 1);
});

test('rails: failed send on approve does not leave the request stuck', async () => {
  const { E, net, id } = await withAgent();
  const w = await pay(E, id, { amount: 25 }); net.failSend = true;
  const r = await E.approve(w.approvalId); assert.equal(r.ok, false);
  assert.equal((await E.listApprovals()).find(x => x.id === w.approvalId).status, 'cancelled');
  assert.equal((await E.listAgents())[0].spentToday, 0, 'nothing counted against the line');
});

test('rails: kill cancels waiting requests; new UTC day resets the line', async () => {
  const { E, id, clock } = await withAgent();
  await pay(E, id, { amount: 10 });
  const w = await pay(E, id, { amount: 25 });
  await E.killAgent(id);
  assert.equal((await E.listApprovals()).find(x => x.id === w.approvalId).status, 'cancelled');
  assert.equal((await pay(E, id)).code, 'KILLED');
});

test('rails: new UTC day resets the line (after auto-lock, unlock again)', async () => {
  const T = await withAgent();
  await pay(T.E, T.id, { amount: 18 });
  assert.equal((await T.E.listAgents())[0].spentToday, 18);
  T.clock.add(24 * 3600 * 1000);
  assert.equal((await T.E.listAgents()).code, 'LOCKED', 'a day later the wallet has auto-locked');
  await T.E.unlock(PW);
  assert.equal((await T.E.listAgents())[0].spentToday, 0);
});

test('reset and reveal need the password', async () => {
  const { E, store } = await setup(); await E.importVault(PHRASE, PW);
  assert.equal((await E.revealPhrase('bad password')).code, 'BAD_PASSWORD');
  assert.equal((await E.revealPhrase(PW)).mnemonic, PHRASE);
  assert.equal((await E.resetWallet('bad password')).code, 'BAD_PASSWORD');
  assert.ok(store.m.has('tm.vault'));
  assert.ok((await E.resetWallet(PW)).ok);
  assert.ok(!store.m.has('tm.vault')); assert.equal((await E.status()).initialized, false);
});

test('bridge is not part of v1', async () => {
  const { E } = await setup();
  assert.equal((await E.bridgeCompare({})).code, 'NOT_AVAILABLE');
});

test('amounts: exact decimal, no float garbage, cut to token decimals', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'sepolia', ADDR0, 5, 100);
  const q1 = await E.transferExecute((await E.transferQuote({ chain: 'sepolia', asset: 'ETH', to: PEER, amount: 0.1 })).id);
  assert.ok(q1.ok); assert.equal(net.sent[0].tx.value, 100000000000000000n, '0.1 ETH is exactly 1e17 wei');
  const q2 = await E.transferQuote({ chain: 'sepolia', asset: 'USDC', to: PEER, amount: 1.23456789 });
  assert.equal(q2.amount, 1.234567, 'USDC has 6 decimals');
  assert.equal((await E.transferQuote({ chain: 'sepolia', asset: 'USDC', to: PEER, amount: 0.0000001 })).code, 'BAD_ARG', 'below one unit');
  const q3 = await E.transferQuote({ chain: 'sepolia', asset: 'ETH', to: PEER, amount: 1e-7 });
  assert.equal(q3.amount, 1e-7);
});

test('chains: test networks stay live and first (default for chat and agents)', () => { assert.deepEqual(CHAINS.slice(0, 2).map(c => c.id), ['base-sepolia', 'sepolia']); assert.deepEqual(CHAINS.filter(c => c.testnet).map(c => c.chainId).sort((a, b) => a - b), [84532, 11155111]); });

// ---------- agent sites ----------
const SITE = 'https://agent.example', OTHER = 'https://other.example';
async function connected(o = {}) {
  const T = await setup(); await T.E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 100);
  assert.ok((await T.E.allowSite(SITE)).ok);                              // v2: the owner first allows the site (Connect this site)
  const c = await T.E.siteConnect(SITE, { name: 'Shopping bot', reason: 'buys data' });
  const r = await T.E.approveConnect(c.requestId, { create: { dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }], ...o } });
  return { ...T, agentId: r.agentId, c };
}
const sp = (E, o, x = {}) => E.sitePropose(o, { chain: 'base-sepolia', amount: 5, to: PEER, source: 'price feed', what: 'data', ...x });

test('sites: only https and localhost origins', async () => {
  const { E } = await setup(); await E.importVault(PHRASE, PW);
  for (const o of ['http://evil.example', 'javascript:alert(1)', 'https://a.example/path', 'chrome-extension://abc', '', null]) { assert.equal((await E.siteConnect(o, {})).code, 'BAD_ORIGIN', String(o)); assert.equal((await E.allowSite(o)).code, 'BAD_ORIGIN', String(o)); }
  assert.equal((await E.siteConnect('http://localhost:5173', {})).code, 'SITE_NOT_ALLOWED', 'not allowed by the owner yet');
  await E.allowSite('http://localhost:5173'); await E.allowSite('http://127.0.0.1:8080');
  assert.equal((await E.siteConnect('http://localhost:5173', {})).status, 'pending');
  assert.equal((await E.siteConnect('http://127.0.0.1:8080', {})).status, 'pending');
});

test('sites: connect waits for the owner; one request per origin; name is plain text', async () => {
  const { E } = await setup(); await E.importVault(PHRASE, PW);
  await E.allowSite(SITE); const a = await E.siteConnect(SITE, { name: 'Bot\u202e\u0000<b>x', reason: 'r' }), b = await E.siteConnect(SITE, {});
  assert.equal(a.status, 'pending'); assert.equal(a.requestId, b.requestId);
  const L = await E.listConnects(); assert.equal(L.length, 1); assert.equal(L[0].name, 'Bot<b>x'); assert.equal(L[0].origin, SITE);
  assert.equal((await E.sitePropose(SITE, {})).code, 'NOT_CONNECTED');
  assert.equal((await E.siteInfo(SITE)).pending, true);
  assert.ok((await E.rejectConnect(a.requestId)).ok); assert.equal((await E.listConnects()).length, 0);
  assert.deepEqual(await E.listSites(), [], 'reject also takes the site off the allowed list');
  assert.equal((await E.siteConnect(SITE, {})).code, 'SITE_NOT_ALLOWED');
});

test('sites: approve creates the agent bound to the origin; info shows only its own agent', async () => {
  const { E, agentId } = await connected();
  const i = await E.siteInfo(SITE);
  assert.equal(i.connected, true); assert.equal(i.agent.name, 'Shopping bot'); assert.equal(i.agent.remaining, 50); assert.equal(i.agent.allowlist.length, 1);
  assert.equal((await E.siteInfo(OTHER)).connected, false);
  assert.deepEqual((await E.listAgents()).find(a => a.id === agentId).origins, [SITE]);
  assert.equal((await E.siteConnect(SITE, {})).status, 'connected');
});

test('sites: rails apply to site payments; refusal logged with the origin', async () => {
  const { E, net } = await connected();
  assert.equal((await sp(E, SITE, { to: PEER2 })).code, 'UNKNOWN_ADDRESS');
  assert.match((await E.getActivity())[0].detail, /from https:\/\/agent\.example/);
  assert.equal((await sp(E, SITE, { asset: 'ETH' })).code, 'BAD_ARG');
  const ok = await sp(E, SITE, { amount: 10 }); assert.equal(ok.verdict, 'allowed'); assert.equal(net.sent.length, 1);
  assert.equal((await E.siteInfo(SITE)).agent.remaining, 40);
  assert.equal((await sp(E, OTHER)).code, 'NOT_CONNECTED'); assert.equal(net.sent.length, 1);
});

test('sites: lighthouse request is visible only to its site; status follows the owner', async () => {
  const { E, net } = await connected();
  const w = await sp(E, SITE, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  assert.equal((await E.listApprovals())[0].origin, SITE);
  assert.equal((await E.siteStatus(SITE, { approvalId: w.approvalId })).status, 'pending');
  await E.siteConnect(OTHER, {}); assert.equal((await E.siteStatus(OTHER, { approvalId: w.approvalId })).code, 'NOT_CONNECTED');
  assert.ok((await E.approve(w.approvalId)).ok);
  const s = await E.siteStatus(SITE, { approvalId: w.approvalId });
  assert.equal(s.status, 'approved'); assert.ok(/^0x/.test(s.receipt.hash)); assert.equal(net.sent.length, 1);
});

test('sites: locked wallet answers LOCKED; agent requests do not extend auto-lock', async () => {
  const { E, clock, net } = await connected();
  clock.add(10 * 60000); await sp(E, SITE, { to: PEER2 });                // agent activity at minute 10
  clock.add(6 * 60000);                                                   // 16 min after the owner's action
  assert.equal((await sp(E, SITE)).code, 'LOCKED');
  assert.equal((await E.siteInfo(SITE)).locked, true); assert.equal(net.sent.length, 0);
});

test('sites: rate limit 30 requests a minute per origin', async () => {
  const { E, clock } = await connected();
  for (let i = 0; i < 30; i++) await sp(E, SITE, { to: PEER2 });
  assert.equal((await sp(E, SITE, { to: PEER2 })).code, 'RATE_LIMIT');
  clock.add(61000); assert.notEqual((await sp(E, SITE, { to: PEER2 })).code, 'RATE_LIMIT');
});

test('sites: kill and disconnect remove the binding; an origin moves to one agent only', async () => {
  const T = await connected();
  assert.ok((await T.E.siteDisconnect(SITE)).ok); assert.equal((await T.E.siteInfo(SITE)).connected, false);
  assert.equal((await T.E.siteConnect(SITE, {})).code, 'SITE_NOT_ALLOWED', 'disconnect drops the site: the owner must allow it again');
  await T.E.allowSite(SITE); await T.E.allowSite('https://second.example');
  const c = await T.E.siteConnect(SITE, {}); await T.E.approveConnect(c.requestId, { agentId: T.agentId });
  const c2 = await T.E.siteConnect('https://second.example', {}); const r2 = await T.E.approveConnect(c2.requestId, { create: { dailyLine: 5 } });
  const c3 = await T.E.siteConnect('https://second.example', {}); assert.equal(c3.status, 'connected');
  assert.ok((await T.E.killAgent(T.agentId)).ok); assert.equal((await T.E.siteInfo(SITE)).connected, false);
  assert.ok(r2.ok);
  assert.deepEqual((await T.E.listSites()).map(s => s.origin), ['https://second.example'], 'kill drops the sites of that agent only');
});

test('sites: connect request expires after 5 minutes', async () => {
  const { E, clock } = await setup(); await E.importVault(PHRASE, PW); await E.allowSite(SITE);
  const c = await E.siteConnect(SITE, {}); clock.add(5 * 60000 + 1);
  await E.unlock(PW);
  assert.equal((await E.approveConnect(c.requestId, {})).code, 'NOT_PENDING');
});

test('funds: short balance is FUNDS, not a network error (node rejects estimateGas)', async () => {
  const T = await withAgent(); T.net.usdc['base-sepolia' + ADDR0.toLowerCase()] = parseUnits('0.5', 6);
  const orig = T.rpc; let est = 0;
  const E = createEngine({ store: { get: async () => ({}), set: async () => {}, remove: async () => {} }, session: { get: async () => ({}), set: async () => {}, remove: async () => {} }, rpc: c => ({ ...orig(c), estimateGas: async () => { est++; throw new Error('execution reverted'); } }), now: () => T.clock.get(), kdfIterations: 1000 });
  await E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 0.5);
  const r = await E.createAgent({ name: 'x', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER }] });
  const v = await E.agentPropose({ agentId: r.id, chain: 'base-sepolia', amount: 5, to: PEER, source: 's' });
  assert.equal(v.code, 'FUNDS'); assert.equal(est, 0);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 5 });
  assert.match(q.errors[0], /Not enough USDC/);
});


// ---------- swap ----------
const ROUTER = DEX['base-sepolia'].router.toLowerCase(), WETH = DEX['base-sepolia'].weth.toLowerCase(), USDC_B = TOKENS['base-sepolia'][1].address.toLowerCase();
function decodeSwap(tx) {
  const m = decodeFunctionData({ abi: ROUTER_ABI, data: tx.data }); assert.equal(m.functionName, 'multicall');
  return m.args[1].map(x => decodeFunctionData({ abi: ROUTER_ABI, data: x }));
}

test('swap ETH->USDC: best pool, min out from slippage, one tx with value', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 1, 0);
  const q = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.1, slippageBps: 100 });
  assert.equal(q.errors.length, 0, q.errors); assert.equal(q.route[0].name, 'Uniswap v3 · 0.3% pool'); assert.equal(q.needsApproval, false);
  assert.ok(q.receive > 309 && q.receive < 310, q.receive); assert.ok(Math.abs(q.receiveMin - q.receive * 0.99) < 0.001);
  assert.ok(q.priceImpactPct > 0 && q.priceImpactPct < 0.02, q.priceImpactPct);
  const r = await E.swapExecute(q.id); assert.ok(r.ok, r);
  assert.equal(net.sent.length, 1); const t = net.sent[0].tx;
  assert.equal(t.to.toLowerCase(), ROUTER); assert.equal(t.value, parseEther('0.1'));
  const [x] = decodeSwap(t); assert.equal(x.functionName, 'exactInputSingle');
  assert.equal(x.args[0].tokenIn.toLowerCase(), WETH); assert.equal(x.args[0].tokenOut.toLowerCase(), USDC_B);
  assert.equal(x.args[0].recipient, ADDR0); assert.equal(x.args[0].fee, 3000);
  assert.equal(x.args[0].amountOutMinimum, parseUnits(String(q.receiveMin), 6));
  assert.equal((await E.swapExecute(q.id)).code, 'BAD_ARG', 'quote is used once');
});

test('swap USDC->ETH: exact-amount approval first, then swap to the router and unwrap to you', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 0.01, 500);
  const q = await E.swapQuote({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 100 });
  assert.equal(q.needsApproval, true); assert.equal(q.errors.length, 0, q.errors);
  const r = await E.swapExecute(q.id); assert.ok(r.ok, r);
  assert.equal(net.sent.length, 2);
  const ap = decodeFunctionData({ abi: erc20Abi, data: net.sent[0].tx.data });
  assert.equal(net.sent[0].tx.to.toLowerCase(), USDC_B); assert.equal(ap.functionName, 'approve');
  assert.equal(ap.args[0].toLowerCase(), ROUTER); assert.equal(ap.args[1], 100_000_000n, 'approval is for this amount only');
  const [x, u] = decodeSwap(net.sent[1].tx);
  assert.equal(x.args[0].recipient, '0x0000000000000000000000000000000000000002'); assert.equal(x.args[0].tokenOut.toLowerCase(), WETH);
  assert.equal(u.functionName, 'unwrapWETH9'); assert.equal(u.args[1], ADDR0); assert.equal(u.args[0], x.args[0].amountOutMinimum);
  assert.equal(net.sent[1].tx.value ?? 0n, 0n);
  const q2 = await E.swapQuote({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 100 });
  assert.equal(q2.needsApproval, false, 'no second approval for the same amount');
});

test('swap: price moved past the limit -> nothing signed', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 1, 0);
  const q = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.1 });
  net.swapRevert = true;
  assert.equal((await E.swapExecute(q.id)).code, 'SLIPPAGE'); assert.equal(net.sent.length, 0);
});

test('swap: checks before anything is signed', async () => {
  const { E, net, clock } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 0.05, 10);
  assert.equal((await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'ETH', amount: 1 })).code, 'BAD_ARG');
  assert.equal((await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 1, slippageBps: 5000 })).code, 'BAD_ARG');
  assert.match((await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 1 })).errors[0], /Not enough ETH/);
  assert.match((await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.05 })).errors[0], /network fee/);
  const q = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 });
  clock.add(31000); assert.equal((await E.swapExecute(q.id)).code, 'QUOTE_EXPIRED');
  net.noPools = true; assert.equal((await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 })).code, 'NO_ROUTE');
  net.noPools = false; const q2 = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 });
  net.chainIds['base-sepolia'] = 1; assert.equal((await E.swapExecute(q2.id)).code, 'RPC_CHAIN');
  assert.equal(net.sent.length, 0);
});

test('agent pay: a busy wallet or a network failure is not a "funds" refusal; site text is cleaned', async () => {
  const { E, net, id } = await withAgent();
  const [p1, p2] = await Promise.all([pay(E, id, { amount: 5 }), pay(E, id, { amount: 5 })]);
  const busy = [p1, p2].find(x => x.code === 'BUSY');
  assert.ok(busy, 'one of two parallel payments answers BUSY'); assert.equal(busy.verdict, undefined); assert.equal(busy.rail, undefined);
  net.failSend = true;
  const f = await pay(E, id, { amount: 5 }); assert.equal(f.ok, false); assert.equal(f.rail, undefined); assert.notEqual(f.code, 'FUNDS');
  net.failSend = false;
  const r = await pay(E, id, { amount: 1, what: 'a‮b\u0007c', source: '\u0000feed' });
  assert.equal(r.verdict, 'allowed');
  const act = (await E.getActivity()).find(x => /paid 1 USDC/.test(x.title));
  assert.equal(act.detail.startsWith('abc on'), true);
});

test('approve: the line is rechecked under the lock', async () => {
  const { E, net, id } = await withAgent({ dailyLine: 50, approveAbove: 20 });
  const w1 = await pay(E, id, { amount: 30 }), w2 = await pay(E, id, { amount: 30 });
  assert.equal(w1.verdict, 'needs_approval'); assert.equal(w2.verdict, 'needs_approval');
  assert.ok((await E.approve(w1.approvalId)).ok);
  const r2 = await E.approve(w2.approvalId); assert.equal(r2.code, 'LINE_REACHED');
  assert.equal(net.sent.length, 1);
});


// ---------- token registry, logos, favourites, last swap ----------
const STATIC = new URL('../static/', import.meta.url);
const SW = { chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 };
async function swapOnce(E, o = {}) { const q = await E.swapQuote({ ...SW, ...o }); assert.equal(q.errors && q.errors.length, 0, q.errors); return E.swapExecute(q.id); }
const BIDI = String.fromCharCode(0x202e), BEL = String.fromCharCode(7);

test('chains: listChains gives logo, group, testnet, enabled; live EVM + non-EVM mainnets, Tempo is show-only', async () => {
  const { E } = await setup(); const l = E.listChains();
  assert.equal(l.length, ALL_CHAINS.length);
  for (const c of l) { assert.equal(typeof c.testnet, 'boolean'); assert.equal(typeof c.enabled, 'boolean'); assert.ok(['main', 'additional', 'test'].includes(c.group), c.id); assert.ok(fs.existsSync(new URL(c.logo, STATIC)), 'logo file ' + c.logo); if (c.enabled) assert.ok(c.explorer.startsWith('https://')); }
  assert.deepEqual(l.filter(c => c.group === 'main').map(c => c.name), ['Ethereum', 'Linea', 'Base', 'Arbitrum', 'BNB Chain', 'OP', 'Polygon', 'Monad', 'Arc', 'Robinhood Chain', 'zkSync Era', 'Bitcoin', 'Solana', 'Tron', 'Stellar']);
  assert.deepEqual(l.filter(c => c.group === 'additional').map(c => c.name), ['Avalanche', 'HyperEVM', 'MegaETH', 'Sei', 'Tempo']);
  assert.deepEqual(l.filter(c => c.group === 'test').map(c => c.id), ['base-sepolia', 'sepolia']);
  assert.deepEqual(l.filter(c => !c.enabled).map(c => c.id).sort(), ['tempo']);
  assert.deepEqual(l.filter(c => c.nonEvm).map(c => [c.id, c.family, c.enabled, c.swap, c.agentOk]), [['bitcoin', 'bitcoin', true, false, false], ['solana', 'solana', true, false, false], ['tron', 'tron', true, false, false], ['stellar', 'stellar', true, false, false]]);
  for (const c of l.filter(x => x.mainnet)) assert.equal(c.testnet, false);
  assert.ok(SHOWCASE.every(c => c.rpc === null && !c.rpcFallback.length && !c.usdc && !c.explorer), 'no RPC, explorer or addresses for soon networks');
  assert.ok(l.filter(c => !c.enabled).every(c => c.soonReason), 'every soon network says why');
  assert.deepEqual(l.filter(c => c.swap).map(c => c.id).sort(), ['arbitrum', 'avalanche', 'base', 'base-sepolia', 'bnb', 'ethereum', 'optimism', 'polygon', 'sepolia']);
  assert.equal(l.find(c => c.id === 'bnb').gas, 'legacy'); assert.deepEqual(l.filter(c => c.l1Fee === 'op').map(c => c.id).sort(), ['base', 'megaeth', 'optimism']);
});

test('chains registry: unique chain ids, two RPCs per live network, official USDC with a source, nothing for soon networks', () => {
  const ids = CHAINS.map(c => c.chainId); assert.equal(new Set(ids).size, ids.length, 'unique chainId');
  assert.equal(new Set(ALL_CHAINS.map(c => c.id)).size, ALL_CHAINS.length, 'unique id');
  for (const c of CHAINS) {
    assert.ok(Number.isInteger(c.chainId) && c.chainId > 0, c.id);
    assert.ok(/^https:\/\//.test(c.rpc) && c.rpcFallback.length === 1 && /^https:\/\//.test(c.rpcFallback[0]), c.id + ' main + backup RPC');
    assert.notEqual(new URL(c.rpc).host, new URL(c.rpcFallback[0]).host, c.id);
    assert.ok(/^https:\/\//.test(c.explorer), c.id);
    if (c.usdc) { assert.match(c.usdc.address, /^0x[0-9a-fA-F]{40}$/); assert.match(c.usdc.source, /circle/i, c.id + ' USDC source'); }
    else assert.ok(c.usdcNote && !c.testnet, c.id + ' says why there is no USDC');
    assert.ok(['eip1559', 'legacy'].includes(c.gas), c.id);
  }
  for (const c of NONEVM) { assert.ok(c.rpc.startsWith('https://') && c.rpcFallback.length === 1 && c.rpcFallback[0].startsWith('https://'), c.id + ' main + backup node'); assert.notEqual(new URL(c.rpc).host, new URL(c.rpcFallback[0]).host, c.id); assert.ok(TOKENS[c.id][0].native && TOKENS[c.id][0].symbol === c.symbol, c.id); }
  for (const c of SOON) { assert.equal(c.enabled, false); assert.equal(c.rpc, null); assert.deepEqual(c.rpcFallback, []); assert.equal(c.usdc, null); assert.deepEqual(TOKENS[c.id], []); }
  // official USDC (Circle) is pinned second and priced 1 USD; on Arc, USDC is the native coin itself
  for (const id of MAINNET_IDS) { const c = CHAINS.find(x => x.id === id); if (!c.usdc) continue; const u = c.usdc.native ? TOKENS[id][0] : TOKENS[id].find(t => t.symbol === 'USDC'); assert.ok(u, id); assert.equal(u.usd, 1); if (!c.usdc.native) assert.equal(u.address, c.usdc.address); }
  assert.equal(CHAINS.find(c => c.id === 'bnb').usdc, null, 'BNB Chain: no Circle USDC');
  // CSP = host_permissions = RPC hosts + DefiLlama (mainnet prices; the source manifest, without build.mjs dev additions)
  const man = JSON.parse(fs.readFileSync(new URL('manifest.json', STATIC), 'utf8'));
  const rpcHosts = [...new Set(LIVE_CHAINS.flatMap(c => [c.rpc, ...c.rpcFallback]).map(u => new URL(u).origin))].sort();
  const csp = ((man.content_security_policy.extension_pages.match(/connect-src ([^;]*)/) || [])[1] || '').trim().split(/\s+/).sort();
  const allowed = [...rpcHosts, 'https://coins.llama.fi'].sort();
  assert.deepEqual(csp, allowed, 'CSP connect-src = RPC hosts + coins.llama.fi');
  assert.deepEqual(man.host_permissions, [], 'no host_permissions: the install dialog lists no sites; RPCs answer CORS (v0.2.7)');
});

test('mainnets: Tempo cannot sign; a 0x address is refused on Bitcoin; swaps on Solana say soon; checksum is enforced; agents get no mainnet by default and none without official USDC', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  assert.equal((await E.transferQuote({ chain: 'tempo', asset: 'ETH', to: PEER, amount: 1 })).code, 'DISABLED');
  const xb = await E.transferQuote({ chain: 'bitcoin', asset: 'BTC', to: PEER, amount: 1 }); assert.equal(xb.code, 'BAD_ADDRESS'); assert.match(xb.message, /This is an EVM .* address, not Bitcoin/);
  const xs = await E.swapQuote({ chain: 'solana', from: 'SOL', to: 'USDC', amount: 1 }); assert.equal(xs.code, 'NO_DEX'); assert.match(xs.message, /Swaps on Solana — soon/);
  const bad = '0xF39fd6e51aad88F6F4ce6aB8827279cffFb92266';                // one letter in a different case
  assert.match((await E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: bad, amount: 0.001 })).message, /checksum/i);
  const sw = await E.swapQuote({ chain: 'monad', from: 'MON', to: 'USDC', amount: 1 }); assert.equal(sw.code, 'NO_DEX'); assert.match(sw.message, /Quote unavailable · no swaps on this network yet/);
  for (const t of ['careful', 'standard', 'open']) { const r = await E.createAgent({ name: 'a-' + t, template: t }); assert.ok(r.ok); const a = (await E.listAgents()).find(x => x.id === r.id); assert.deepEqual(a.chains, ['base-sepolia'], t + ': no mainnet by default'); }
  assert.equal((await E.createAgent({ name: 'x', dailyLine: 10, chains: ['bnb'] })).code, 'BAD_ARG', 'no Circle USDC on BNB Chain');
  const r = await E.createAgent({ name: 'y', dailyLine: 10, chains: ['base-sepolia'] });
  assert.ok((await E.updateAgent(r.id, { chains: ['base-sepolia', 'base'] })).ok, 'owner turns a mainnet on explicitly');
  assert.deepEqual((await E.listAgents()).find(x => x.id === r.id).chains, ['base-sepolia', 'base']);
  assert.equal((await E.updateAgent(r.id, { chains: ['robinhood'] })).code, 'BAD_ARG');
  assert.equal(net.sent.length, 0);
  assert.ok((await E.listTokens('ethereum')).length > 5, 'tokens are listed');
});

test('mainnets: BNB Chain signs legacy with chain id (EIP-155); OP Stack adds the L1 fee; quote says mainnet', async () => {
  const { E, net, rpc } = await setup(); await E.importVault(PHRASE, PW);
  fund(net, 'bnb', ADDR0, 1, 0);
  const base = rpc; let l1Asked = 0;
  const E2 = createEngine({ store: mem(), session: mem(), kdfIterations: 1000, rpc: c => { const r = base(c); return { ...r, getGasPrice: async () => 1_000_000_000n, readContract: async x => { if (x.functionName === 'getL1FeeUpperBound') { l1Asked++; return 5_000_000_000_000n; } return r.readContract(x); } }; } });
  await E2.importVault(PHRASE, PW);
  const q = await E2.transferQuote({ chain: 'bnb', asset: 'BNB', to: PEER, amount: 0.01 });
  assert.ok(q.id, JSON.stringify(q)); assert.equal(q.fee.type, 'legacy'); assert.equal(q.mainnet, true);
  assert.ok((await E2.transferExecute(q.id)).ok);
  const tx = net.sent[net.sent.length - 1].tx;
  assert.equal(tx.type, 'legacy'); assert.equal(tx.chainId, 56); assert.equal(tx.gasPrice, 1_000_000_000n);
  fund(net, 'base', ADDR0, '0.0000001', 0);
  const qb = await E2.transferQuote({ chain: 'base', asset: 'ETH', to: PEER, amount: 0.00000001 });
  assert.ok(l1Asked > 0, 'L1 fee oracle asked'); assert.ok(qb.fee.l1Native > 0); assert.match(qb.errors.join(), /Not enough ETH on Base/, 'L1 fee counts in the funds check, no "test" on mainnet');
  const qs = await E2.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: PEER, amount: 0.001 }); assert.equal(qs.mainnet, false); assert.equal(qs.fee.l1Native, 0);
});

test('registry: tokens are clean, unique per chain, ranked, logos exist', () => {
  for (const c of CHAINS) {
    const list = TOKENS[c.id], syms = new Set(), adr = new Set();
    assert.ok(list[0].native, c.id + ': native first'); assert.equal(list[0].rank, 1);
    for (const t of list) {
      assert.ok(!syms.has(t.symbol), c.id + ' dup symbol ' + t.symbol); syms.add(t.symbol);
      if (t.address) { assert.match(t.address, /^0x[0-9a-fA-F]{40}$/); assert.ok(!adr.has(t.address.toLowerCase())); adr.add(t.address.toLowerCase()); assert.notEqual(t.address, '0x' + '0'.repeat(40)); }
      assert.match(t.symbol, /^[\w.$+-]{1,12}$/); assert.ok(Number.isInteger(t.decimals) && t.decimals >= 0 && t.decimals <= 36);
      assert.ok(t.name.length <= 40 && !/[\x00-\x1f]/.test(t.name));
      if (t.logo) assert.ok(fs.existsSync(new URL(t.logo, STATIC)), 'logo file ' + t.logo);
    }
  }
  assert.deepEqual(TOKENS.ethereum.slice(0, 6).map(t => t.symbol), ['ETH', 'USDC', 'USDT', 'DAI', 'WBTC', 'WETH'], 'majors dominate the top');
});

test('registry: untrusted list entries are cleaned or dropped', () => {
  const ok = { symbol: 'ABC', name: 'A' + BIDI + 'B\nC' + BEL + 'x'.repeat(100), decimals: 18, address: '0x' + 'ab'.repeat(20), logo: 'logos/tokens/abc.webp' };
  const t = normalizeToken(ok); assert.ok(t); assert.ok(t.name.length <= 40); assert.ok(!t.name.includes(BIDI) && !t.name.includes('\n') && !t.name.includes(BEL)); assert.equal(t.logo, 'logos/tokens/abc.webp');
  assert.equal(normalizeToken({ ...ok, logo: '../../evil.png' }).logo, null);
  assert.equal(normalizeToken({ ...ok, logo: 'https://evil.example/x.png' }).logo, null);
  assert.equal(normalizeToken({ ...ok, symbol: '<img src=x>' }), null);
  assert.equal(normalizeToken({ ...ok, symbol: 'A'.repeat(13) }), null);
  assert.equal(normalizeToken({ ...ok, decimals: 99 }), null); assert.equal(normalizeToken({ ...ok, decimals: '18' }), null);
  assert.equal(normalizeToken({ ...ok, address: '0x123' }), null);
  assert.equal(normalizeToken({ ...ok, address: '0x' + '0'.repeat(40) }), null);
  assert.equal(normalizeToken(null), null);
});

test('listTokens: fields, order (favorites, rank, rest), search by symbol, name and address', async () => {
  const { E } = await setup(); await E.ready;
  const l = await E.listTokens('ethereum');
  for (const t of l) { assert.ok('logo' in t && 'favorite' in t && typeof t.rank === 'number'); assert.ok(t.logo === null || /^logos\//.test(t.logo)); assert.equal(t.favorite, false); }
  assert.deepEqual(l.slice(0, 6).map(t => t.symbol), ['ETH', 'USDC', 'USDT', 'DAI', 'WBTC', 'WETH']);
  for (let i = 1; i < l.length; i++) assert.ok(l[i].rank >= l[i - 1].rank, 'ranked');
  const link = l.find(t => t.symbol === 'LINK'); assert.ok(link, 'LINK is listed');
  assert.ok((await E.toggleFavorite({ chain: 'ethereum', symbol: 'LINK' })).favorite);
  const l2 = await E.listTokens('ethereum');
  assert.equal(l2[0].symbol, 'LINK'); assert.equal(l2[0].favorite, true); assert.deepEqual(l2.slice(1, 3).map(t => t.symbol), ['ETH', 'USDC']);
  assert.deepEqual((await E.listTokens('ethereum', 'usd')).map(t => t.symbol).slice(0, 2), ['USDC', 'USDT']);
  assert.equal((await E.listTokens('ethereum', link.name.slice(0, 5).toUpperCase())).some(t => t.symbol === 'LINK'), true, 'by name, any case');
  const byAddr = await E.listTokens('ethereum', link.address.slice(2, 14).toLowerCase()); assert.equal(byAddr.length, 1); assert.equal(byAddr[0].symbol, 'LINK');
  assert.deepEqual(await E.listTokens('nowhere'), []);
  const tb = await E.listTokens('base-sepolia'); assert.deepEqual(tb.map(t => t.symbol), ['ETH', 'USDC']); assert.equal(tb[1].address, TOKENS['base-sepolia'][1].address);
  assert.ok(tb.every(t => /^logos\/tokens\//.test(t.logo)));
  assert.ok(l.some(t => t.logo === null) || l.every(t => t.logo), 'logo is a path or null');
});

test('favorites: toggle by symbol or address, survive restart, per chain, limit 20', async () => {
  const { E, mk } = await setup();
  assert.deepEqual(await E.getFavorites('sepolia'), []); assert.deepEqual(await E.getFavorites(), {});
  const r = await E.toggleFavorite({ chain: 'sepolia', symbol: 'USDC' }); assert.deepEqual([r.ok, r.favorite], [true, true]);
  assert.deepEqual((await E.getFavorites('sepolia')).map(t => t.symbol), ['USDC']);
  assert.deepEqual((await E.getFavorites('base-sepolia')), [], 'favorites are per network');
  const E2 = mk(); assert.equal((await E2.getFavorites('sepolia'))[0].favorite, true, 'stored in tm.favorites');
  const off = await E2.toggleFavorite({ chain: 'sepolia', address: TOKENS.sepolia[1].address.toLowerCase() }); assert.deepEqual([off.ok, off.favorite], [true, false]);
  assert.deepEqual(await E2.getFavorites(), {});
  assert.equal((await E.toggleFavorite({ chain: 'sepolia', symbol: 'NOPE' })).code, 'BAD_ARG');
  assert.equal((await E.toggleFavorite({ chain: 'nowhere', symbol: 'ETH' })).code, 'BAD_ARG');
  assert.equal((await E.toggleFavorite({ chain: 'sepolia' })).code, 'BAD_ARG');
  assert.equal((await E.toggleFavorite({ chain: 'sepolia', address: 'zzz' })).code, 'BAD_ARG');
  assert.equal((await E.toggleFavorite({ chain: 'sepolia', address: '0x' + '12'.repeat(20) })).code, 'BAD_ARG', 'unknown address');
  const eth = TOKENS.ethereum; assert.ok(eth.length > 21);
  for (let i = 0; i < 20; i++) assert.equal((await E.toggleFavorite({ chain: 'ethereum', symbol: eth[i].symbol })).favorite, true);
  const over = await E.toggleFavorite({ chain: 'ethereum', symbol: eth[20].symbol }); assert.equal(over.code, 'LIMIT');
  assert.equal((await E.getFavorites('ethereum')).length, 20);
  assert.equal((await E.toggleFavorite({ chain: 'ethereum', symbol: eth[0].symbol })).favorite, false, 'removing works at the limit');
  assert.equal((await E.toggleFavorite({ chain: 'ethereum', symbol: eth[20].symbol })).favorite, true);
  assert.ok('ethereum' in await E.getFavorites());
});

test('favorites: garbage in storage is ignored', async () => {
  const { store, mk } = await setup();
  store.m.set('tm.favorites', { sepolia: ['native', 'zzz', 5, 'native', '0x' + 'AB'.repeat(20)], nowhere: ['native'] });
  store.m.set('tm.lastSwap', { chain: 'sepolia', from: 'ETH' + BEL, to: 'ETH' }); store.m.set('tm.swapRecent', 'oops');
  const E = mk(); assert.deepEqual((await E.getFavorites('sepolia')).map(t => t.symbol), ['ETH']);
  assert.equal(await E.getLastSwap(), null); assert.deepEqual(await E.getRecentSwaps(), []);
});

test('last swap: only after a successful swap, not on errors or an expired quote', async () => {
  const { E, net, store, clock } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 1, 500);
  assert.equal(await E.getLastSwap(), null); assert.deepEqual(await E.getRecentSwaps(), []);
  const q = await E.swapQuote(SW); await E.swapQuote({ ...SW, amount: 5000 });        // quotes write nothing by themselves
  assert.equal(await E.getLastSwap(), null);
  clock.add(31000); assert.equal((await E.swapExecute(q.id)).code, 'QUOTE_EXPIRED'); assert.equal(await E.getLastSwap(), null);
  net.swapRevert = true; const q2 = await E.swapQuote(SW); assert.equal((await E.swapExecute(q2.id)).code, 'SLIPPAGE'); net.swapRevert = false;
  assert.equal(await E.getLastSwap(), null); assert.equal(store.m.has('tm.lastSwap'), false);
  net.failSend = true; const q3 = await E.swapQuote(SW); assert.equal((await E.swapExecute(q3.id)).ok, false); net.failSend = false;
  assert.equal(await E.getLastSwap(), null);
  const ok = await swapOnce(E); assert.ok(ok.ok);
  assert.deepEqual(await E.getLastSwap(), { chain: 'base-sepolia', from: 'ETH', to: 'USDC' });
  const rec = store.m.get('tm.lastSwap'); assert.deepEqual([rec.chain, rec.from, rec.to, rec.at], ['base-sepolia', 'ETH', 'USDC', clock.get()]);
  assert.deepEqual(await E.getLastSwap('sepolia'), null, 'other network has none');
});

test('recent swaps: deduplicated pairs, newest first, at most 5 per network', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 5, 5000);
  await swapOnce(E); await swapOnce(E, { from: 'USDC', to: 'ETH', amount: 10 }); await swapOnce(E);
  const r = await E.getRecentSwaps('base-sepolia');
  assert.deepEqual(r.map(x => x.from + '>' + x.to), ['ETH>USDC', 'USDC>ETH'], 'ETH>USDC moved up, not repeated');
  assert.deepEqual(await E.getLastSwap(), { chain: 'base-sepolia', from: 'ETH', to: 'USDC' });
  fund(net, 'sepolia', ADDR0, 1, 0); await swapOnce(E, { chain: 'sepolia' });
  assert.deepEqual((await E.getRecentSwaps()).map(x => x.chain), ['sepolia', 'base-sepolia', 'base-sepolia']);
  assert.equal((await E.getRecentSwaps('sepolia')).length, 1); assert.equal((await E.getLastSwap('base-sepolia')).from, 'ETH');
  assert.ok((await E.getRecentSwaps()).length <= 5);
});

test('swapQuote without from/to: falls back to the last pair or native -> next token, no crash', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 1, 500);
  const q = await E.swapQuote({ chain: 'base-sepolia', amount: 0.01 }); assert.equal(q.errors.length, 0, q.errors); assert.deepEqual([q.from, q.to], ['ETH', 'USDC']);
  await swapOnce(E, { from: 'USDC', to: 'ETH', amount: 10 });
  const q2 = await E.swapQuote({ chain: 'base-sepolia', amount: 10 }); assert.deepEqual([q2.from, q2.to], ['USDC', 'ETH'], 'last pair');
  const q3 = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', amount: 0.01 }); assert.deepEqual([q3.from, q3.to], ['ETH', 'USDC']);
  const q4 = await E.swapQuote({ chain: 'base-sepolia', to: 'USDC', amount: 0.01 }); assert.deepEqual([q4.from, q4.to], ['ETH', 'USDC']);
  assert.equal((await E.swapQuote({ chain: 'base-sepolia', from: 'ZZZ', amount: 1 })).code, 'BAD_ARG', 'a named token that does not exist is an error, not a silent swap');
  assert.equal((await E.swapQuote({ chain: 'base-sepolia' })).code, 'BAD_ARG', 'no amount');
});

test('sending: a request orphaned by a dead service worker becomes "unknown", never "not sent"', async () => {
  const { E, store, id, clock, mk, net } = await withAgent(), w = await pay(E, id, { amount: 25 });
  const ap = store.m.get('tm.approvals'); ap[0].status = 'sending'; ap[0].sendingAt = clock.get(); store.m.set('tm.approvals', ap);   // the worker died mid-send
  const E2 = mk(); await E2.ready;
  assert.equal((await E2.listApprovals())[0].status, 'sending', 'too early to judge');
  clock.add(89000); assert.equal((await E2.listApprovals())[0].status, 'sending');
  clock.add(2000); const l = await E2.listApprovals(); assert.equal(l[0].status, 'unknown');
  assert.match(l[0].note, /may or may not have gone out/); assert.ok(!/not sent/i.test(l[0].note));
  const act = (await E2.getActivity()).find(a => a.status === 'unknown'); assert.ok(act); assert.match(act.detail, /may or may not/);
  const r = await E2.approve(w.approvalId); assert.equal(r.code, 'NOT_PENDING'); assert.match(r.message, /may or may not/);
  assert.equal(net.sent.length, 0);
});

test('sending: a receipt on file means it was sent; a live send is not touched', async () => {
  const { E, store, id, clock, mk } = await withAgent(), w = await pay(E, id, { amount: 25 });
  const ap = store.m.get('tm.approvals'); ap[0].status = 'sending'; ap[0].sendingAt = clock.get() - 200000; store.m.set('tm.approvals', ap);
  store.m.set('tm.receipts', [{ id: 'rc-1', approvalId: w.approvalId, agentId: id, hash: '0x' + '11'.repeat(32) }]);
  const E2 = mk(); assert.equal((await E2.listApprovals())[0].status, 'approved');
  const T = await withAgent(), w2 = await pay(T.E, T.id, { amount: 25 });                           // send in progress: the network answers slower than the timeout
  let release; const slow = T.rpc;
  const E3 = createEngine({ store: T.store, session: T.session, kdfIterations: 1000, now: () => T.clock.get(), rpc: c => ({ ...slow(c), sendRawTransaction: () => new Promise(r => { release = () => r('0x' + 'aa'.repeat(32)); }) }) });
  await E3.ready; const p = E3.approve(w2.approvalId); await new Promise(r => setTimeout(r, 100));
  T.clock.add(500000); assert.equal((await E3.listApprovals())[0].status, 'sending', 'in flight in this very worker: not judged');
  release(); await p;
});

test('rpc: every live network has exactly one fallback host, different from the primary', () => {
  assert.equal(makeTransport(CHAINS[0])({ chain: undefined }).config.type, 'custom');
  for (const c of CHAINS) { assert.equal(c.rpcFallback.length, 1, c.id); assert.notEqual(new URL(c.rpc).host, new URL(c.rpcFallback[0]).host); assert.ok(/^https:\/\//.test(c.rpcFallback[0])); }
  assert.deepEqual(TESTNETS.map(c => c.rpcFallback[0]).sort(), ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.gateway.tenderly.co']);
});

// ---------- agent swap through the rails (tide_swap / agentSwap) ----------
const sw = (E, id, x = {}) => E.agentSwap({ agentId: id, chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'pool quote', what: 'rebalance', ...x });
const bestOut = (tin, raw) => [500, 3000, 10000].map(f => quoteOut(CHAINS[0], tin, raw, f)).reduce((a, b) => (b > a ? b : a));

test('agent swap: allowed within the rails, exact approval, minOut = quote - 0.5 %, counts on the line', async () => {
  const { E, net, id } = await withAgent({ canSwap: true });
  const r = await sw(E, id);
  assert.equal(r.verdict, 'allowed', JSON.stringify(r)); assert.equal(r.receipt.kind, 'swap');
  assert.equal(r.receipt.from, 'USDC'); assert.equal(r.receipt.to, 'ETH'); assert.equal(r.receipt.slippageBps, 50);
  assert.equal(net.sent.length, 2, 'approve, then swap');
  const ap = decodeFunctionData({ abi: erc20Abi, data: net.sent[0].tx.data }); assert.equal(ap.args[1], 5_000_000n, 'approval for this amount only');
  const [x, u] = decodeSwap(net.sent[1].tx);
  assert.equal(x.args[0].amountOutMinimum, bestOut(USDC_B, 5_000_000n) * 9950n / 10000n);
  assert.equal(u.functionName, 'unwrapWETH9'); assert.equal(u.args[1], ADDR0);
  assert.ok(Math.abs(r.receipt.minOut - r.receipt.receive * 0.995) < 1e-9);
  assert.equal((await E.listAgents())[0].spentToday, 5);
  const rc = (await E.listReceipts(id))[0]; assert.equal(rc.kind, 'swap'); assert.ok(/^0x/.test(rc.hash));
  assert.ok((await E.getActivity()).some(a => a.swap && /swapped 5 USDC → ETH/.test(a.title)));
  assert.equal(await E.getLastSwap('base-sepolia'), null, 'agent swaps are not the last swap of the owner');
});

test('agent swap: Can swap is off by default -> <chart> NOT_ALLOWED, nothing signed', async () => {
  const { E, net, id } = await withAgent();
  assert.equal((await E.listAgents())[0].canSwap, false);
  const r = await sw(E, id); assert.equal(r.verdict, 'refused'); assert.equal(r.rail, 'chart'); assert.equal(r.code, 'NOT_ALLOWED');
  assert.equal((await sw(E, id, { chain: 'sepolia' })).code, 'NOT_ALLOWED');
  await E.pauseAgent(id); assert.equal((await sw(E, id)).code, 'PAUSED');
  assert.equal(net.sent.length, 0);
  assert.ok((await E.getActivity()).some(a => a.swap && a.status === 'refused'));
});

// 0.2.9 (TIDE launch): an agent never buys, sells or pays TIDE unless the owner adds it on purpose. Robinhood Chain has no official USDC,
// so agents cannot work there at all; on other networks TIDE is not a network token, and the default swap list is USDC + the native coin.
test('TIDE and agents: no Robinhood Chain for agents, no TIDE payment, no TIDE swap by default; nothing signed', async () => {
  const { addRuntimeToken, TIDE: TD } = await import('../src/core/chains.js');
  const added = addRuntimeToken('robinhood', { ...TD, address: '0x' + '7e'.repeat(20) });
  try {
    const { E, net, id } = await withAgent({ canSwap: true });
    const rh = await E.createAgent({ name: 'rh', dailyLine: 50, approveAbove: 20, chains: ['robinhood'] });
    assert.ok(!rh.ok && !rh.id, 'an agent on Robinhood Chain is refused: ' + JSON.stringify(rh));
    assert.equal((await pay(E, id, { asset: 'TIDE' })).code, 'BAD_ARG', 'agents pay in USDC only');
    assert.equal((await pay(E, id, { chain: 'robinhood', asset: 'TIDE' })).verdict === 'allowed', false);
    const s1 = await sw(E, id, { to: 'TIDE' }); assert.notEqual(s1.verdict, 'allowed', JSON.stringify(s1));
    const s2 = await sw(E, id, { chain: 'robinhood', from: 'ETH', to: 'TIDE' }); assert.notEqual(s2.verdict, 'allowed', JSON.stringify(s2));
    assert.deepEqual((await E.listAgents())[0].swapTokens, [], 'default swap list: USDC + native only');
    assert.equal(net.sent.length, 0, 'nothing signed');
  } finally { if (added) TOKENS.robinhood.splice(TOKENS.robinhood.findIndex(t => t.symbol === 'TIDE'), 1); }
});

test('agent swap: token outside the swap list -> TOKEN_NOT_ALLOWED; list is checked on save', async () => {
  const { E, net, id } = await withAgent({ canSwap: true });
  assert.equal((await E.updateAgent(id, { swapTokens: ['DOGE'] })).code, 'BAD_ARG');
  assert.ok((await E.updateAgent(id, { swapTokens: ['USDC', 'USDC'] })).ok);
  assert.deepEqual((await E.listAgents())[0].swapTokens, ['USDC']);
  const r = await sw(E, id); assert.equal(r.code, 'TOKEN_NOT_ALLOWED'); assert.equal(r.rail, 'chart'); assert.match(r.message, /ETH is not on the swap list/);
  assert.ok((await E.updateAgent(id, { swapTokens: [] })).ok, 'empty = USDC and the native coin');
  assert.equal((await sw(E, id)).verdict, 'allowed');
  assert.equal((await sw(E, id, { from: 'DOGE' })).code, 'BAD_ARG');
  assert.equal((await sw(E, id, { to: 'USDC' })).code, 'BAD_ARG');
  assert.equal((await sw(E, id, { amount: 0 })).code, 'BAD_ARG');
  assert.equal(net.sent.length, 2);
});

test('agent swap: <sounding> needs a source and a quote', async () => {
  const { E, net, id } = await withAgent({ canSwap: true });
  const a = await sw(E, id, { source: null }); assert.equal(a.code, 'NO_SOURCE'); assert.equal(a.rail, 'sounding');
  net.noPools = true;
  const b = await sw(E, id); assert.equal(b.code, 'NO_QUOTE'); assert.equal(b.rail, 'sounding'); assert.equal(b.verdict, 'refused');
  assert.equal(net.sent.length, 0);
});

test('agent swap: <buoy> uses the USD value of the input (quoted in USDC) and refuses whole', async () => {
  const { E, net, id } = await withAgent({ canSwap: true }); fund(net, 'base-sepolia', ADDR0, 1, 100);
  const r = await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.02 });                   // ~62 USD > line 50
  assert.equal(r.code, 'LINE_REACHED'); assert.equal(r.rail, 'buoy'); assert.match(r.message, /0 \+ 6\d(\.\d+)? = 6\d(\.\d+)? would cross the line at 50/);
  assert.equal(net.sent.length, 0); assert.equal((await E.listAgents())[0].spentToday, 0);
});

test('agent swap: <lighthouse> above the threshold waits 10 s; approve swaps once; timeout swaps nothing', async () => {
  const { E, net, id, clock } = await withAgent({ canSwap: true }); fund(net, 'base-sepolia', ADDR0, 1, 100);
  const w = await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.01 });                   // ~31 USD > 20
  assert.equal(w.verdict, 'needs_approval'); assert.equal(net.sent.length, 0);
  const ap = (await E.listApprovals())[0]; assert.equal(ap.action.type, 'swap'); assert.equal(ap.action.from, 'ETH'); assert.ok(ap.action.usd > 30 && ap.action.usd < 32, ap.action.usd);
  const [a1, a2] = await Promise.all([E.approve(w.approvalId), E.approve(w.approvalId)]);
  assert.ok(a1.ok, JSON.stringify(a1)); assert.ok(['BUSY', 'NOT_PENDING'].includes(a2.code));
  assert.equal(net.sent.length, 1); assert.equal(net.sent[0].tx.value, parseEther('0.01'));
  assert.ok((await E.listAgents())[0].spentToday > 30);
  await E.updateAgent(id, { approveAbove: 1 });
  const w4 = await sw(E, id, { from: 'USDC', to: 'ETH', amount: 2 }); assert.equal(w4.verdict, 'needs_approval');
  const n = net.sent.length; clock.add(10001);
  assert.equal((await E.approve(w4.approvalId)).code, 'NOT_PENDING'); assert.equal(net.sent.length, n);
  assert.equal((await E.listApprovals()).find(x => x.id === w4.approvalId).status, 'expired');
});

test('agent swap: BUSY while another money action runs (no verdict); RPC failure is not a refusal', async () => {
  const { E, net, id } = await withAgent({ canSwap: true });
  const [p1, p2] = await Promise.all([sw(E, id, { amount: 1 }), sw(E, id, { amount: 1 })]);
  const busy = [p1, p2].find(x => x.code === 'BUSY'); assert.ok(busy, 'one answers BUSY'); assert.equal(busy.verdict, undefined); assert.equal(busy.rail, undefined);
  const [p3, p4] = await Promise.all([pay(E, id, { amount: 1 }), sw(E, id, { amount: 1 })]);
  assert.ok([p3, p4].some(x => x.code === 'BUSY'), 'a payment and a swap do not run at the same time');
  net.failSend = true; const f = await sw(E, id, { amount: 1 }); assert.equal(f.ok, false); assert.equal(f.verdict, undefined); assert.notEqual(f.code, 'FUNDS');
});

test('agent swap: short balance is a funds refusal, nothing signed', async () => {
  const { E, net, id } = await withAgent({ canSwap: true, dailyLine: 500, approveAbove: 500 });
  const r = await sw(E, id, { amount: 101 }); assert.equal(r.verdict, 'refused'); assert.equal(r.rail, 'funds'); assert.equal(r.code, 'FUNDS'); assert.equal(net.sent.length, 0);
});

test('sites: tide_swap goes through the rails; tide_status follows the owner for swaps; info shows the swap list', async () => {
  const { E, net } = await connected({ canSwap: true }); fund(net, 'base-sepolia', ADDR0, 1, 100);
  const i = await E.siteInfo(SITE);
  assert.equal(i.agent.canSwap, true); assert.deepEqual(i.agent.swapTokens['base-sepolia'].sort(), ['ETH', 'USDC']); assert.equal(i.agent.swapSlippageBps, 50);
  const ok = await E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 3, source: 'pool', what: 'gas' });
  assert.equal(ok.verdict, 'allowed'); assert.equal(ok.receipt.kind, 'swap');
  { const rt = net.sent.filter(x => x.tx.to && x.tx.to.toLowerCase() === DEX['base-sepolia'].router.toLowerCase()).at(-1); assert.ok(rt && rt.tx.data.endsWith(ERC8021_SUFFIX), 'agent swap is tagged (ERC-8021)'); }
  assert.equal((await E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 3 })).code, 'NO_SOURCE');
  // proof run 2026-12-09: slippageBps from window.tide reaches the rails (it was dropped before, so SLIPPAGE_LIMIT never fired for a site)
  { const sl = await E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 3, source: 'pool', what: 'gas', slippageBps: 300 }); assert.equal(sl.code, 'SLIPPAGE_LIMIT', JSON.stringify(sl)); }
  const w = await E.siteSwap(SITE, { chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01, source: 'pool' });
  assert.equal(w.verdict, 'needs_approval');
  assert.equal((await E.siteStatus(SITE, { approvalId: w.approvalId })).status, 'pending');
  assert.ok((await E.approve(w.approvalId)).ok);
  const s = await E.siteStatus(SITE, { approvalId: w.approvalId });
  assert.equal(s.status, 'approved'); assert.equal(s.receipt.kind, 'swap'); assert.ok(s.receipt.minOut > 0);
  assert.equal((await E.siteSwap(OTHER, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 's' })).code, 'NOT_CONNECTED');
  await E.lock(); assert.equal((await E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 's' })).code, 'LOCKED');
});

test('contacts: add, validate, edit, dedupe, delete; stored in tm.contacts; survive restart; dirty storage cleaned', async () => {
  const { E, store, mk } = await setup();
  assert.equal((await E.listContacts()).ok, false, 'no wallet: no contacts');
  await E.importVault(PHRASE, PW);
  assert.equal((await E.saveContact({ name: ' ', address: PEER, chain: 'sepolia' })).code, 'BAD_ARG');
  assert.equal((await E.saveContact({ name: 'Pier', address: '0x12', chain: 'sepolia' })).code, 'BAD_ARG');
  assert.equal((await E.saveContact({ name: 'Pier', address: PEER, chain: 'nowhere' })).code, 'BAD_ARG');
  assert.ok((await E.saveContact({ name: 'Pier‮<b>', address: PEER, chain: 'sepolia' })).ok);
  assert.equal((await E.saveContact({ name: 'Twin', address: PEER.toUpperCase().replace('0X', '0x'), chain: 'sepolia' })).code, 'DUPLICATE');
  assert.ok((await E.saveContact({ name: 'Twin', address: PEER, chain: 'base-sepolia' })).ok, 'same address on another network is fine');
  let l = await E.listContacts();
  assert.equal(l.length, 2); assert.equal(l[0].name, 'Pier<b>'); assert.equal(l[0].address, '0xABaBaBaBABabABabAbAbABAbABabababaBaBABaB');
  assert.ok((await E.saveContact({ id: l[0].id, name: 'Pier 2', address: PEER2, chain: 'sepolia' })).ok);
  assert.equal((await E.saveContact({ id: 'ct-nope', name: 'x', address: '0x' + '34'.repeat(20), chain: 'sepolia' })).code, 'BAD_ARG');
  assert.equal(store.m.get('tm.contacts').length, 2);
  const E2 = mk(); await E2.unlock(PW);
  l = await E2.listContacts(); assert.deepEqual(l.map(c => c.name).sort(), ['Pier 2', 'Twin']);
  assert.ok((await E2.removeContact(l[0].id)).ok); assert.equal((await E2.removeContact(l[0].id)).code, 'BAD_ARG');
  assert.equal(store.m.get('tm.contacts').length, 1);
  store.m.set('tm.contacts', [{ id: 'ct-a', name: 'ok', address: PEER, chain: 'sepolia' }, { id: 'x', name: 'bad id', address: PEER, chain: 'sepolia' }, { id: 'ct-b', name: 'bad addr', address: '0x1', chain: 'sepolia' }, 'junk']);
  const E3 = mk(); await E3.unlock(PW); assert.deepEqual((await E3.listContacts()).map(c => c.id), ['ct-a']);
});

test('listChains: live networks carry their RPC, showcase mainnets none', () => {
  return setup().then(({ E }) => { const l = E.listChains(); assert.ok(l.filter(c => c.enabled).every(c => /^https:\/\//.test(c.rpc))); assert.ok(l.filter(c => !c.enabled).every(c => c.rpc === null)); });
});

// ================= rails v2: transaction limit, hours, week/month, access, timer, templates, panic, report, RPC, sites, backup =================
import { makeFailover, TEMPLATES } from '../src/core/engine.js';
const relock = async T => { await T.E.unlock(PW); };                       // after a long clock shift the wallet locks itself (15 min)

test('v2 <buoy> PER_TX_LIMIT: one payment above the limit is refused whole, before the day line; swaps too', async () => {
  const { E, net, id } = await withAgent({ perTxLimit: 8, canSwap: true }); fund(net, 'base-sepolia', ADDR0, 1, 100);
  const r = await pay(E, id, { amount: 9 });
  assert.equal(r.verdict, 'refused'); assert.equal(r.rail, 'buoy'); assert.equal(r.code, 'PER_TX_LIMIT'); assert.match(r.message, /per-payment limit of 8/);
  assert.equal((await pay(E, id, { amount: 60 })).code, 'PER_TX_LIMIT', 'per-tx is checked before the day line');
  assert.equal((await pay(E, id, { amount: 8 })).verdict, 'allowed'); assert.equal(net.sent.length, 1);
  assert.equal((await sw(E, id, { amount: 9 })).code, 'PER_TX_LIMIT');
  assert.ok((await E.updateAgent(id, { perTxLimit: null })).ok); assert.equal((await pay(E, id, { amount: 9 })).verdict, 'allowed');
  assert.equal((await E.updateAgent(id, { perTxLimit: -1 })).code, 'BAD_ARG');
});

test('v2 <switch> OUTSIDE_HOURS: owner local time, window edges, overnight window, validation', async () => {
  let mins = 8 * 60 + 59;
  const T = await setup({ localMinutes: () => mins }); await T.E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 100);
  const { id } = await T.E.createAgent({ name: 'day', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER }], hours: { from: '09:00', to: '21:00' } });
  const r = await pay(T.E, id); assert.equal(r.rail, 'switch'); assert.equal(r.code, 'OUTSIDE_HOURS'); assert.match(r.message, /09:00–21:00/);
  mins = 9 * 60; assert.equal((await pay(T.E, id)).verdict, 'allowed');
  mins = 21 * 60; assert.equal((await pay(T.E, id)).code, 'OUTSIDE_HOURS', 'the end is exclusive');
  await T.E.pauseAgent(id); assert.equal((await pay(T.E, id)).code, 'PAUSED', 'pause answers first'); await T.E.resumeAgent(id);
  assert.ok((await T.E.updateAgent(id, { hours: { from: '21:00', to: '09:00' } })).ok);
  mins = 23 * 60; assert.equal((await pay(T.E, id)).verdict, 'allowed'); mins = 12 * 60; assert.equal((await pay(T.E, id)).code, 'OUTSIDE_HOURS');
  for (const bad of [{ from: '9:00', to: '21:00' }, { from: '10:00', to: '10:00' }, { from: '25:00', to: '01:00' }, 'always']) assert.equal((await T.E.updateAgent(id, { hours: bad })).code, 'BAD_ARG', JSON.stringify(bad));
  assert.ok((await T.E.updateAgent(id, { hours: null })).ok); assert.equal((await pay(T.E, id)).verdict, 'allowed');
  assert.equal(T.net.sent.length, 3);
});

test('v2 <buoy> WEEK_LINE_REACHED and MONTH_LINE_REACHED: reset on Monday 00:00 UTC and on the 1st 00:00 UTC', async () => {
  const T = await withAgent({ weekLine: 30, monthLine: 70 });          // test clock: Mon 24.11.2025 16:00 UTC
  assert.equal(new Date(T.clock.get()).getUTCDay(), 1);
  assert.equal((await pay(T.E, T.id, { amount: 20 })).verdict, 'allowed');
  T.clock.add(86400000); await relock(T);                                // Tue
  const w = await pay(T.E, T.id, { amount: 15 });
  assert.equal(w.code, 'WEEK_LINE_REACHED'); assert.equal(w.rail, 'buoy'); assert.match(w.message, /20 \+ 15 = 35 would cross the week line at 30/);
  const a = (await T.E.listAgents())[0]; assert.equal(a.spentToday, 0); assert.equal(a.spentWeek, 20); assert.equal(a.spentMonth, 20);
  T.clock.add(6 * 86400000 - 16 * 3600000 - 1); await relock(T);           // Sun 30.11 23:59:59.999: still the same week and the same month
  assert.equal((await pay(T.E, T.id, { amount: 15 })).code, 'WEEK_LINE_REACHED');
  T.clock.add(1); await relock(T);                                       // Mon 01.12 00:00 UTC: a new week and a new month
  assert.equal((await pay(T.E, T.id, { amount: 15 })).verdict, 'allowed');
  const b = (await T.E.listAgents())[0]; assert.equal(b.spentWeek, 15); assert.equal(b.spentMonth, 15); assert.equal(b.week, '2025-12-01'); assert.equal(b.month, '2025-12');
  assert.ok((await T.E.updateAgent(T.id, { monthLine: 20, weekLine: null })).ok);
  const m = await pay(T.E, T.id, { amount: 6 }); assert.equal(m.code, 'MONTH_LINE_REACHED'); assert.match(m.message, /month line at 20/);
  assert.equal((await T.E.listAgents())[0].weekLine, null);
  assert.equal(T.net.sent.length, 2);
});

test('v2 approve rechecks the week line under the lock (other payments went through while the owner decided)', async () => {
  const T = await withAgent({ weekLine: 40 });
  const w = await pay(T.E, T.id, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  assert.equal((await pay(T.E, T.id, { amount: 18 })).verdict, 'allowed');
  const r = await T.E.approve(w.approvalId);
  assert.equal(r.code, 'WEEK_LINE_REACHED'); assert.match(r.message, /week line was reached while you waited/);
  assert.equal((await T.E.listApprovals()).find(x => x.id === w.approvalId).status, 'cancelled'); assert.equal(T.net.sent.length, 1);
});

test('v2 <switch> EXPIRED: temporary access pauses the agent by itself; Resume or a new time turns it back on', async () => {
  const T = await withAgent({ accessFor: '1h' });
  const a0 = (await T.E.listAgents())[0]; assert.equal(a0.accessUntil, T.clock.get() + 3600000); assert.equal(a0.accessFor, '1h');
  assert.equal((await pay(T.E, T.id)).verdict, 'allowed');
  assert.ok((await T.E.updateAgent(T.id, { timelockSec: 300 })).ok);
  const w = await pay(T.E, T.id, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  T.clock.add(3600000); await T.E._tick();                               // without agent requests: tick pauses and cancels the wait
  await relock(T);
  const a1 = (await T.E.listAgents())[0]; assert.equal(a1.paused, true); assert.equal(a1.pausedBy, 'expired');
  assert.equal((await T.E.listApprovals()).find(x => x.id === w.approvalId).status, 'cancelled');
  const r = await pay(T.E, T.id); assert.equal(r.rail, 'switch'); assert.equal(r.code, 'EXPIRED');
  assert.ok((await T.E.getActivity()).some(x => /access ended/.test(x.title)));
  const rs = await T.E.resumeAgent(T.id); assert.ok(rs.ok); assert.equal(rs.accessUntil, null, 'resume after the end = until I stop');
  assert.equal((await pay(T.E, T.id)).verdict, 'allowed');
  assert.ok((await T.E.updateAgent(T.id, { accessFor: '7d' })).ok); assert.equal((await T.E.listAgents())[0].accessUntil, T.clock.get() + 7 * 86400000);
  assert.ok((await T.E.updateAgent(T.id, { accessFor: 'forever' })).ok); assert.equal((await T.E.listAgents())[0].accessUntil, null);
  assert.equal((await T.E.updateAgent(T.id, { accessFor: '2h' })).code, 'BAD_ARG');
  await T.E.updateAgent(T.id, { accessFor: '1h' }); T.clock.add(3600001); await relock(T);
  assert.equal((await pay(T.E, T.id)).code, 'EXPIRED');
  assert.ok((await T.E.updateAgent(T.id, { accessFor: '1d' })).ok); assert.equal((await T.E.listAgents())[0].paused, false, 'a new time turns it back on');
  assert.equal((await pay(T.E, T.id)).verdict, 'allowed');
});

test('v2 <lighthouse> time-lock is the owner setting: 10 s default, 30 s / 60 s / 5 min, expiresAt follows it', async () => {
  const T = await withAgent();
  const w0 = await pay(T.E, T.id, { amount: 25 }); assert.equal(w0.expiresAt - T.clock.get(), 10000);
  assert.equal((await T.E.listAgents())[0].timelockSec, 10);
  for (const s of [30, 60, 300]) assert.ok((await T.E.updateAgent(T.id, { timelockSec: s })).ok, String(s));
  assert.equal((await T.E.updateAgent(T.id, { timelockSec: 15 })).code, 'BAD_ARG');
  await T.E.updateAgent(T.id, { timelockSec: 60 });
  const w = await pay(T.E, T.id, { amount: 25 }); assert.equal(w.expiresAt - T.clock.get(), 60000);
  T.clock.add(30000);
  assert.ok((await T.E.approve(w.approvalId)).ok, 'still inside the 60 s lock after 30 s');
  const w2 = await pay(T.E, T.id, { amount: 21 }); assert.equal((await T.E.peekRequest('approval', w2.approvalId)).timelockSec, 60);
  T.clock.add(60001);
  assert.equal((await T.E.approve(w2.approvalId)).code, 'NOT_PENDING');
});

test('v2 templates: Careful / Standard / Open fill the rails; a manual change shows Custom; explicit fields win at creation', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW);
  assert.deepEqual(T.E.listTemplates().map(t => t.id), ['careful', 'standard', 'open']);
  assert.deepEqual(TEMPLATES.careful, { label: 'Careful', dailyLine: 10, approveAbove: 5, perTxLimit: 5, canSwap: false });
  const { id } = await T.E.createAgent({ name: 'c', template: 'careful' });
  let a = (await T.E.listAgents()).find(x => x.id === id);
  assert.deepEqual([a.dailyLine, a.approveAbove, a.perTxLimit, a.canSwap, a.template], [10, 5, 5, false, 'careful']);
  assert.equal((await T.E.updateAgent(id, { dailyLine: 11 })).template, 'custom');
  const o = await T.E.updateAgent(id, { template: 'open' }); assert.equal(o.template, 'open');
  a = (await T.E.listAgents()).find(x => x.id === id); assert.deepEqual([a.dailyLine, a.approveAbove, a.perTxLimit, a.canSwap, a.swapTokens], [200, 100, 100, true, []]);
  assert.equal((await T.E.updateAgent(id, { template: 'standard' })).template, 'standard');
  a = (await T.E.listAgents()).find(x => x.id === id); assert.deepEqual([a.dailyLine, a.approveAbove, a.perTxLimit, a.canSwap], [50, 20, 20, false]);
  assert.equal((await T.E.updateAgent(id, { template: 'yolo' })).code, 'BAD_ARG');
  const x = await T.E.createAgent({ name: 'x', template: 'standard', dailyLine: 70 }); a = (await T.E.listAgents()).find(y => y.id === x.id);
  assert.equal(a.dailyLine, 70); assert.equal(a.perTxLimit, 20); assert.equal(a.template, 'custom');
  assert.equal((await T.E.createAgent({ name: 'y', template: 'nope' })).code, 'BAD_ARG');
});

test('v2 panic: Stop all pauses every agent, cancels waiting requests and connect requests; undo one by one', async () => {
  const T = await withAgent(); await T.E.allowSite(SITE);
  const b = await T.E.createAgent({ name: 'second', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER }] });
  const w = await pay(T.E, T.id, { amount: 25 }); await T.E.siteConnect(SITE, { name: 'site' });
  assert.equal(await T.E.pendingCount(), 2);
  const ev = []; T.E.on('approval', d => ev.push(d.status));
  const r = await T.E.stopAllAgents();
  assert.deepEqual([r.ok, r.paused, r.cancelled, r.rejected], [true, 2, 1, 1]);
  assert.equal(await T.E.pendingCount(), 0); assert.ok(ev.includes('cancelled'));
  assert.equal((await T.E.listApprovals()).find(x => x.id === w.approvalId).status, 'cancelled');
  assert.ok((await T.E.listAgents()).every(a => a.paused && a.pausedBy === 'panic'));
  assert.equal((await pay(T.E, T.id)).code, 'PAUSED'); assert.equal((await pay(T.E, b.id)).code, 'PAUSED');
  await T.E.resumeAgent(T.id); assert.equal((await pay(T.E, T.id)).verdict, 'allowed'); assert.equal((await pay(T.E, b.id)).code, 'PAUSED');
  assert.equal((await T.E.approve(w.approvalId)).code, 'NOT_PENDING');
  assert.equal((await T.E.stopAllAgents()).paused, 1);
});

test('v2 report: spend per UTC day for 7 days, top-3 recipients, refusals counted per rail', async () => {
  const T = await withAgent({ dailyLine: 1000, approveAbove: 1000 });
  const P3 = '0x' + 'ef'.repeat(20), P4 = '0x' + '12'.repeat(20);
  for (const [a, l] of [[PEER2, 'b'], [P3, 'c'], [P4, 'd']]) await T.E.addAllowed(T.id, { chain: 'base-sepolia', address: a, label: l });
  await pay(T.E, T.id, { amount: 3 }); await pay(T.E, T.id, { amount: 4, to: PEER2 });
  T.clock.add(2 * 86400000); await relock(T);
  await pay(T.E, T.id, { amount: 10, to: P3 }); await pay(T.E, T.id, { amount: 1, to: P4 }); await pay(T.E, T.id, { amount: 2 });
  await pay(T.E, T.id, { to: '0x' + '99'.repeat(20) }); await pay(T.E, T.id, { chain: 'sepolia' }); await pay(T.E, T.id, { source: null });
  await T.E.updateAgent(T.id, { perTxLimit: 1 }); await pay(T.E, T.id, { amount: 2 });
  const r = await T.E.agentReport(T.id);
  assert.equal(r.days.length, 7); assert.equal(r.days[6].day, new Date(T.clock.get()).toISOString().slice(0, 10));
  assert.equal(r.days[6].usd, 13); assert.equal(r.days[4].usd, 7); assert.equal(r.total7, 20);
  assert.deepEqual(r.top.map(x => [x.label, x.usd, x.n]), [['c', 10, 1], ['feed', 5, 2], ['b', 4, 1]]);
  assert.deepEqual(r.refusals, { chart: 2, sounding: 1, buoy: 1 }); assert.equal(r.refusedTotal, 4);
  T.clock.add(7 * 86400000); await relock(T);
  assert.equal((await T.E.agentReport(T.id)).total7, 0, 'older than 7 days is out of the chart');
  assert.equal((await T.E.agentReport('nope')).code, 'BAD_ARG');
});

test('v2 remove agent: only a killed agent leaves the list; receipts stay', async () => {
  const T = await withAgent(); await pay(T.E, T.id);
  assert.equal((await T.E.removeAgent(T.id)).code, 'BAD_ARG');
  await T.E.killAgent(T.id); assert.ok((await T.E.removeAgent(T.id)).ok);
  assert.equal((await T.E.listAgents()).length, 0); assert.equal((await T.E.listReceipts()).length, 1);
});

// ---------- fallback RPC: fetch mock ----------
function mockFetch(handlers) {                                            // handlers[host](body) -> {status, json} | 'hang' | throw
  const calls = [];
  const f = async (url, init) => {
    const host = new URL(url).host, body = JSON.parse(init.body); calls.push({ host, method: body.method });
    const r = await handlers[host](body, init);
    if (r === 'hang') return new Promise((res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    return { ok: (r.status || 200) < 400, status: r.status || 200, json: async () => r.json };
  };
  return { f, calls };
}
const okRpc = v => body => ({ json: { jsonrpc: '2.0', id: body.id, result: v } });
const C2 = { id: 'base-sepolia', name: 'Base Sepolia', chainId: 84532, rpc: 'https://main.example', rpcFallback: ['https://backup.example'] };

test('v2 rpc failover: network error / HTTP 5xx / timeout / rate limit move to the backup; node errors do not', async () => {
  let t = 0, down = 'throw';
  const m = mockFetch({ 'main.example': body => { if (down === 'throw') throw new TypeError('fetch failed'); if (down === 'http') return { status: 503, json: {} }; if (down === 'hang') return 'hang'; if (down === 'limit') return { json: { jsonrpc: '2.0', id: body.id, error: { code: -32005, message: 'limit exceeded' } } }; return okRpc('0x14a34')(body); },
    'backup.example': body => body.method === 'eth_call' ? { json: { jsonrpc: '2.0', id: body.id, error: { code: 3, message: 'execution reverted' } } } : okRpc('0x14a34')(body) });
  const sw2 = []; const fo = makeFailover(C2, { fetch: m.f, now: () => t, timeoutMs: 50, onSwitch: (id, i) => sw2.push([id, i]) });
  assert.equal(await fo.request({ method: 'eth_chainId' }), '0x14a34'); assert.equal(fo.state.active, 1); assert.deepEqual(sw2, [['base-sepolia', 1]]);
  m.calls.length = 0; await fo.request({ method: 'eth_chainId' }); assert.deepEqual(m.calls.map(c => c.host), ['backup.example'], 'stays on the backup');
  await assert.rejects(fo.request({ method: 'eth_call', params: [{}] }), e => e.code === 3, 'a revert from the node is not retried elsewhere');
  for (const mode of ['http', 'hang', 'limit']) {
    t += 60000; down = mode; m.calls.length = 0;                          // a minute later the primary is tried again
    assert.equal(await fo.request({ method: 'eth_chainId' }), '0x14a34', mode); assert.deepEqual(m.calls.map(c => c.host), ['main.example', 'backup.example'], mode); assert.equal(fo.state.active, 1);
  }
  t += 60000; down = 'ok'; m.calls.length = 0; await fo.request({ method: 'eth_chainId' });
  assert.equal(fo.state.active, 0, 'primary is back'); assert.deepEqual(m.calls.map(c => c.host), ['main.example']);
  down = 'throw'; const both = makeFailover({ ...C2, rpcFallback: ['https://main.example'] }, { fetch: m.f, now: () => t, timeoutMs: 50 });
  await assert.rejects(both.request({ method: 'eth_chainId' }), /no RPC answered/);
});

test('v2 rpc failover: a raw tx resent on the backup that is "already known" returns its hash (it went out via the primary)', async () => {
  const raw = '0x02f86c8214a3800184773594008252089400000000000000000000000000000000000000018080c001a0' + '11'.repeat(32) + 'a0' + '22'.repeat(32);
  const m = mockFetch({ 'main.example': () => 'hang', 'backup.example': body => ({ json: { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'already known' } } }) });
  const fo = makeFailover(C2, { fetch: m.f, timeoutMs: 30 });
  const { keccak256 } = await import('viem');
  assert.equal(await fo.request({ method: 'eth_sendRawTransaction', params: [raw] }), keccak256(raw));
  await assert.rejects(fo.request({ method: 'eth_sendRawTransaction', params: [raw] }), /already known/, 'on the backup itself it is a plain error');
});

test('v2 rpc failover in the engine: balances load through the backup, rpcStatus marks it active', async () => {
  const hosts = {};
  for (const c of TESTNETS) {
    hosts[new URL(c.rpc).host] = () => { throw new TypeError('fetch failed'); };
    hosts[new URL(c.rpcFallback[0]).host] = body => ({ json: { jsonrpc: '2.0', id: body.id, result: body.method === 'eth_chainId' ? '0x' + c.chainId.toString(16) : body.method === 'eth_getBalance' ? '0xde0b6b3a7640000' : '0x' + '0'.repeat(64) } });
  }
  const m = mockFetch(hosts);
  const T = await setup({ rpc: undefined, fetch: m.f }); await T.E.importVault(PHRASE, PW);
  assert.deepEqual(T.E.rpcStatus().slice(0, 2).map(s => s.active), [0, 0]);
  const b = await T.E.getBalances(); assert.deepEqual(b.errors.filter(e => e.chain === 'base-sepolia' || e.chain === 'sepolia'), []); assert.equal(b.assets.filter(a => a.symbol === 'ETH' && (a.chain === 'base-sepolia' || a.chain === 'sepolia')).length, 2);
  const st = T.E.rpcStatus(); assert.deepEqual(st.slice(0, 2).map(s => s.active), [1, 1]); assert.deepEqual(st[0].urls, [CHAINS[0].rpc, CHAINS[0].rpcFallback[0]]);
  assert.equal(T.E.listChains().find(c => c.id === CHAINS[0].id).rpcFallback[0], CHAINS[0].rpcFallback[0]);
});

// A3 (0.2.9, TIDE launch day): a network whose RPCs are both down must not make its coins look like 0
test('A3 balances: network down after a read -> last known balances marked stale + an error; never read -> "unknown, not zero"', async () => {
  let down = false; const T0 = await setup();
  const rpc = c => (down && c.id === 'base-sepolia' ? new Proxy({}, { get: () => async () => { throw new Error('Base Sepolia: no RPC answered (fetch failed)'); } }) : T0.rpc(c));
  const E = createEngine({ store: mem(), session: mem(), rpc, now: () => T0.clock.get(), kdfIterations: 1000 });
  await E.importVault(PHRASE, PW); fund(T0.net, 'base-sepolia', ADDR0, 0.5, 42);
  let b = await E.getBalances(); assert.equal(b.errors.length, 0); assert.ok(b.assets.some(a => a.chain === 'base-sepolia' && a.symbol === 'USDC' && a.balance === 42 && !a.stale));
  down = true; T0.clock.add(60000);
  b = await E.getBalances();
  const u = b.assets.find(a => a.chain === 'base-sepolia' && a.symbol === 'USDC'); assert.ok(u, 'the coin is still listed'); assert.equal(u.balance, 42); assert.equal(u.stale, true);
  const e = b.errors.find(x => x.chain === 'base-sepolia'); assert.ok(e && e.stale, JSON.stringify(b.errors)); assert.match(e.message, /did not answer: balances from \d\d:\d\d UTC shown/);
  assert.ok(b.totalUsd >= 42, 'the total keeps the last known stablecoins');
  const E2 = createEngine({ store: mem(), session: mem(), rpc, now: () => T0.clock.get(), kdfIterations: 1000 }); await E2.importVault(PHRASE, PW);
  const b2 = await E2.getBalances(); const e2 = b2.errors.find(x => x.chain === 'base-sepolia');
  assert.ok(e2 && e2.down, 'no earlier read: an error'); assert.match(e2.message, /unknown, not zero/); assert.equal(b2.assets.some(a => a.chain === 'base-sepolia'), false);
});

// ---------- sites: the owner's allowed list (for bridge registration in bg.js) ----------
test('v2 sites: allow / list / remove emit "sites"; disconnect and reject drop the site; wipe clears the list', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW); const ev = []; T.E.on('sites', d => ev.push(d.origins.slice()));
  await T.E.lock(); assert.equal((await T.E.allowSite(SITE)).code, 'LOCKED'); await T.E.unlock(PW);
  assert.equal((await T.E.allowSite(SITE)).origin, SITE); await T.E.allowSite(SITE); await T.E.allowSite('http://localhost:3000');
  assert.deepEqual((await T.E.listSites()).map(s => s.origin), [SITE, 'http://localhost:3000']); assert.equal(ev.length, 2, 'the same site twice is one event');
  assert.equal((await T.E.siteInfo(SITE)).allowed, true);
  assert.ok((await T.E.removeSite('http://localhost:3000')).ok); assert.deepEqual(ev[ev.length - 1], [SITE]);
  const c = await T.E.siteConnect(SITE, {}); assert.equal((await T.E.listSites())[0].pending, true);
  const ok = await T.E.approveConnect(c.requestId, { create: { template: 'careful', accessFor: '1d' } }); assert.ok(ok.ok);
  const a = (await T.E.listAgents())[0]; assert.equal(a.template, 'careful'); assert.equal(a.accessUntil, T.clock.get() + 86400000);
  assert.equal((await T.E.listSites())[0].agentId, ok.agentId);
  assert.ok((await T.E.disconnectSite(ok.agentId, SITE)).ok); assert.deepEqual(await T.E.listSites(), []);
  await T.E.allowSite(OTHER); assert.ok((await T.E.resetWallet(PW)).ok); assert.deepEqual(ev[ev.length - 1], []);
});

test('v2 sites: old wallets keep their connected sites (migration from v1 storage)', async () => {
  const T = await connected(); T.store.m.delete('tm.sites');
  const E2 = T.mk(); assert.deepEqual((await E2.listSites()).map(s => s.origin), [SITE]);
});

// ---------- phrase backup ----------
test('v2 backup flag: a new wallet asks for a backup until confirmBackup; import and old wallets do not', async () => {
  const T = await setup(); await T.E.createVault(PW);
  assert.equal((await T.E.status()).backedUp, false); assert.equal(T.store.m.get('tm.backup'), false);
  assert.equal((await T.mk().status()).backedUp, false, 'survives a restart');
  assert.ok((await T.E.confirmBackup()).ok); assert.equal((await T.E.status()).backedUp, true); assert.equal((await T.mk().status()).backedUp, true);
  const I = await setup(); await I.E.importVault(PHRASE, PW); assert.equal((await I.E.status()).backedUp, true);
  I.store.m.delete('tm.backup'); assert.equal((await I.mk().status()).backedUp, true, 'no flag (v1 wallet) = no banner');
  assert.equal((await (await setup()).E.confirmBackup()).code, 'NO_WALLET');
});

test('v2 peekRequest (for notifications) does not extend auto-lock', async () => {
  const T = await withAgent(); const w = await pay(T.E, T.id, { amount: 25 });
  T.clock.add(14 * 60000); assert.equal((await T.E.peekRequest('approval', w.approvalId)).status, 'pending');
  T.clock.add(2 * 60000); assert.equal((await T.E.status()).locked, true);
});

// ---------- v3: several accounts from one phrase ----------
test('accounts v3: add (next index, default name, path), rename, limit 20; keys only in session', async () => {
  const { E, store, session } = await setup(); await E.importVault(PHRASE, PW);
  const r = await E.createWallet(''); assert.ok(r.ok); assert.equal(r.index, 1); assert.equal(r.name, 'Account 2');
  assert.equal(r.address, mnemonicToAccount(PHRASE, { addressIndex: 1 }).address);
  const l = await E.listWallets(); assert.deepEqual(l.map(w => [w.index, w.path]), [[0, "m/44'/60'/0'/0/0"], [1, "m/44'/60'/0'/0/1"]]);
  assert.ok((await E.renameWallet(r.id, '  Savings ‮ ')).ok); assert.equal((await E.listWallets())[1].name, 'Savings');
  assert.equal((await E.renameWallet(r.id, '   ')).code, 'BAD_ARG'); assert.equal((await E.renameWallet('nope', 'x')).code, 'BAD_ARG');
  for (let i = 0; i < 18; i++) assert.ok((await E.createWallet('A' + i)).ok);
  assert.equal((await E.createWallet('one too many')).code, 'LIMIT');
  const disk = JSON.stringify([...store.m.entries()]); assert.ok(!disk.includes('junk'), 'no phrase on disk'); assert.ok(!JSON.stringify([...session.m.entries()]).includes('privateKey'));
  await E.lock(); assert.equal((await E.renameWallet(r.id, 'x')).code, 'LOCKED'); assert.equal((await E.createWallet('x')).code, 'LOCKED');
});
test('accounts v3: balances and history are per account; agents pay from their own account; Stop all pauses agents of every account', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW);
  const w2 = await E.createWallet('Spend'), A1 = w2.address;
  fund(net, 'base-sepolia', ADDR0, 0.01, 50); fund(net, 'base-sepolia', A1, 0.01, 7);
  assert.equal((await E.getBalances()).totalUsd, 50); assert.equal((await E.getBalances(w2.id)).totalUsd, 7);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', to: PEER, amount: 1 }); assert.ok((await E.transferExecute(q.id)).ok);
  assert.ok((await E.setActiveWallet(w2.id)).ok);
  assert.equal((await E.getBalances()).totalUsd, 7);
  assert.ok(!(await E.getActivity()).some(a => a.kind === 'send'), 'account 2 does not see the send of account 1');
  const ag = await E.createAgent({ name: 'Bot2', dailyLine: 10, approveAbove: 9, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER }] });
  assert.equal((await E.listAgents()).find(a => a.id === ag.id).walletId, w2.id, 'new agent -> current account');
  const pr = await E.agentPropose({ agentId: ag.id, chain: 'base-sepolia', amount: 2, to: PEER, source: 'feed' }); assert.equal(pr.verdict, 'allowed');
  assert.equal(net.sent[net.sent.length - 1].from, A1, 'agent pays from its own account');
  assert.ok((await E.getActivity()).some(a => /Bot2 paid 2 USDC/.test(a.title)));
  await E.setActiveWallet('w1');
  assert.ok((await E.getActivity()).some(a => a.kind === 'send') && !(await E.getActivity()).some(a => /Bot2/.test(a.title)));
  assert.ok((await E.getActivity(50, w2.id)).some(a => /Bot2 paid/.test(a.title)), 'explicit walletId');
  await E.stopAllAgents();
  assert.equal((await E.getActivity())[0].title, 'All agents stopped', 'Stop all is written to the account where it was pressed');
  assert.equal((await E.listAgents()).find(a => a.id === ag.id).paused, true, 'and it pauses agents of every account');
});
test('accounts v3: migration — old history without walletId stays on account 0 (agent entries on the agent account), nothing lost', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW);
  const old = [{ id: 'act-1', ts: 1, kind: 'send', title: 'Sent ETH', status: 'done' }, { id: 'act-2', ts: 2, kind: 'agent', title: 'Old bot paid', status: 'done', agentId: 'ag-old' }];
  await T.store.set({ 'tm.activity': old, 'tm.agents': [{ id: 'ag-old', name: 'Old', walletId: 'w1', dailyLine: 5, spentToday: 0, approveAbove: 5, chains: ['base-sepolia'], allowlist: [], paused: false, killed: false }] });
  const E2 = T.mk(); await E2.unlock(PW);
  const a = await E2.getActivity(); assert.deepEqual(a.map(x => x.id), ['act-1', 'act-2']); assert.ok(a.every(x => x.walletId === 'w1'));
  const w2 = await E2.createWallet('Two'); await E2.setActiveWallet(w2.id); assert.equal((await E2.getActivity()).length, 0);
  await E2.setActiveWallet('w1'); assert.equal((await E2.getActivity()).length, 2);
});
test('accounts v3: connecting a site picks the account for its agent (default: current)', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW); const w2 = await T.E.createWallet('Agents');
  await T.E.allowSite(SITE); const c = await T.E.siteConnect(SITE, { name: 'Bot' });
  assert.equal((await T.E.approveConnect(c.requestId, { walletId: 'nope', create: { dailyLine: 5 } })).code, 'BAD_ARG');
  const r = await T.E.approveConnect(c.requestId, { walletId: w2.id, create: { dailyLine: 5, chains: ['base-sepolia'] } }); assert.ok(r.ok);
  assert.equal((await T.E.listAgents()).find(a => a.id === r.agentId).walletId, w2.id);
  await T.E.allowSite('https://two.example'); const c2 = await T.E.siteConnect('https://two.example', {});
  const r2 = await T.E.approveConnect(c2.requestId, { create: { dailyLine: 5 } }); assert.equal((await T.E.listAgents()).find(a => a.id === r2.agentId).walletId, 'w1');
});

// ---------- Forgot password: phrase recovery, full wipe, pause after wrong passwords ----------
const OTHER_PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
async function richWallet() {                                             // wallet with data: account 2, agent, site, contact, history, settings
  const T = await setup(); await T.E.importVault(PHRASE, PW);
  await T.E.createWallet('Spare'); await T.E.setAutolock(30);
  const ag = await T.E.createAgent({ name: 'ferry', dailyLine: 20, approveAbove: 5, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'shop' }] });
  assert.ok(ag.ok, JSON.stringify(ag));
  assert.ok((await T.E.saveContact({ name: 'Ann', address: PEER2, chain: 'sepolia' })).ok);
  assert.ok((await T.E.allowSite('https://agent.example')).ok);
  await T.E.lock();
  return T;
}
const keysOf = store => [...store.m.keys()].sort();

test('forgot: the same phrase re-encrypts the vault, keeps everything; new password works, old does not', async () => {
  const T = await richWallet(); const before = Object.fromEntries([...T.store.m.entries()].filter(([k]) => k !== 'tm.vault'));
  const vaultBefore = T.store.m.get('tm.vault');
  const r = await T.E.recoverVault('  ' + PHRASE.toUpperCase().split(' ').join('   ') + ' ', 'brand new pass 9');
  assert.ok(r.ok && r.kept && !r.replaced, JSON.stringify(r)); assert.equal(r.address, ADDR0);
  assert.notDeepEqual(T.store.m.get('tm.vault'), vaultBefore, 'vault re-encrypted');
  for (const k of Object.keys(before)) if (k !== 'tm.backup') assert.deepEqual(T.store.m.get(k), before[k], k + ' kept');
  assert.equal((await T.E.status()).locked, false, 'restored = unlocked');
  assert.equal((await T.E.listWallets()).length, 2); assert.equal((await T.E.listAgents()).length, 1); assert.equal((await T.E.listContacts()).length, 1);
  assert.deepEqual((await T.E.listSites()).map(s => s.origin), ['https://agent.example']); assert.equal((await T.E.status()).autolockMin, 30);
  await T.E.lock();
  assert.equal((await T.E.unlock(PW)).code, 'BAD_PASSWORD', 'old password no longer opens it');
  assert.ok((await T.E.unlock('brand new pass 9')).ok, 'new password opens it');
  const disk = JSON.stringify([...T.store.m.entries()]);
  assert.ok(!disk.includes('brand new pass') && !disk.includes('test test test'), 'no phrase or password on disk');
  assert.ok(!JSON.stringify([...T.session.m.entries()]).includes('brand new pass'), 'no password in session');
});

test('forgot: another phrase -> OTHER_WALLET first, nothing touched; with replace -> wiped and imported', async () => {
  const T = await richWallet(); const ev = []; T.E.on('sites', d => ev.push(d.origins.slice())); let wiped = 0; T.E.on('wiped', () => wiped++);
  const snap = JSON.stringify([...T.store.m.entries()]);
  const r = await T.E.recoverVault(OTHER_PHRASE, 'brand new pass 9');
  assert.equal(r.code, 'OTHER_WALLET'); assert.match(r.message, /belongs to a different wallet/); assert.equal(r.current, ADDR0); assert.notEqual(r.address, ADDR0);
  assert.equal(JSON.stringify([...T.store.m.entries()]), snap, 'nothing changed before the confirmation');
  assert.equal((await T.E.status()).locked, true);
  const r2 = await T.E.recoverVault(OTHER_PHRASE, 'brand new pass 9', { replace: true });
  assert.ok(r2.ok && r2.replaced); assert.equal(r2.address, mnemonicToAccount(OTHER_PHRASE).address);
  assert.equal(wiped, 1); assert.deepEqual(ev[ev.length - 1], [], 'sites list emptied -> bg.js unregisters the bridge');
  assert.equal((await T.E.listWallets()).length, 1); assert.equal((await T.E.listAgents()).length, 0); assert.equal((await T.E.listContacts()).length, 0);
  assert.deepEqual(await T.E.listSites(), []); assert.equal((await T.E.status()).autolockMin, 15);
  await T.E.lock(); assert.ok((await T.E.unlock('brand new pass 9')).ok);
});

test('forgot: bad phrase, bad checksum, wrong length, weak password are refused, nothing changes', async () => {
  const T = await richWallet(); const snap = JSON.stringify([...T.store.m.entries()]);
  assert.equal((await T.E.recoverVault('test test test test test test test test test test test test', 'brand new pass 9')).code, 'BAD_CHECKSUM');
  const w = await T.E.recoverVault('test test test test test test test test test test tezt junk', 'brand new pass 9'); assert.equal(w.code, 'BAD_ARG'); assert.equal(w.word, 11);
  assert.match((await T.E.recoverVault('test test test', 'brand new pass 9')).message, /12 or 24 words/);
  assert.equal((await T.E.recoverVault(PHRASE, 'short')).code, 'BAD_ARG');
  assert.equal((await T.E.recoverVault('', 'brand new pass 9')).code, 'BAD_ARG');
  assert.equal(JSON.stringify([...T.store.m.entries()]), snap); assert.equal((await T.E.status()).locked, true);
  const E0 = (await setup()).E; assert.equal((await E0.recoverVault(PHRASE, PW)).code, 'NO_WALLET');
});

test('forgot: 24-word phrase restores the same wallet', async () => {
  const T = await setup(); const P24 = Array(23).fill('abandon').join(' ') + ' art';
  assert.ok((await T.E.importVault(P24, PW)).ok); await T.E.lock();
  const r = await T.E.recoverVault(P24, 'brand new pass 9'); assert.ok(r.ok && r.kept);
});

test('forgot: erase needs the word ERASE, then storage and session are empty and the bridge list is cleared', async () => {
  const T = await richWallet(); const ev = []; let hook = 0;
  const E2 = createEngine({ store: T.store, session: T.session, rpc: T.rpc, now: () => T.clock.get(), kdfIterations: 1000, onWipe: async () => { hook++; } });
  E2.on('sites', d => ev.push(d.origins.slice()));
  assert.equal((await E2.eraseWallet('erase')).code, 'BAD_ARG'); assert.equal((await E2.eraseWallet()).code, 'BAD_ARG');
  assert.ok(T.store.m.has('tm.vault'));
  assert.ok((await E2.eraseWallet('ERASE')).ok);
  assert.deepEqual(keysOf(T.store), [], 'storage.local empty'); assert.equal(T.session.m.size, 0, 'session empty');
  assert.equal(hook, 1, 'bg.js wipe hook ran (chat, notifications, everything else)'); assert.deepEqual(ev[ev.length - 1], []);
  const st = await E2.status(); assert.equal(st.initialized, false); assert.equal(st.locked, true);
  const c = await E2.createVault(PW); assert.ok(c.ok && c.mnemonic.split(' ').length === 12, 'a new wallet can be created');
  assert.equal((await E2.status()).backedUp, false, 'new wallet asks for the usual backup');
});

test('unlock: after 5 wrong passwords a pause (30 s, then longer), survives a restart', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW); await T.E.lock();
  for (let i = 1; i <= 4; i++) assert.equal((await T.E.unlock('wrong pass ' + i)).code, 'BAD_PASSWORD');
  const fifth = await T.E.unlock('wrong pass 5'); assert.equal(fifth.code, 'BAD_PASSWORD'); assert.match(fifth.message, /wait 30 s/); assert.equal(fifth.retryAt, T.clock.get() + 30000);
  const blocked = await T.E.unlock(PW); assert.equal(blocked.code, 'TOO_MANY', 'even the right password waits'); assert.match(blocked.message, /Try again in 30 s/);
  assert.equal((await T.mk().unlock(PW)).code, 'TOO_MANY', 'a service worker restart keeps the pause');
  assert.equal((await T.E.revealPhrase(PW)).code, 'TOO_MANY'); assert.equal((await T.E.resetWallet(PW)).code, 'TOO_MANY');
  T.clock.add(30001);
  const sixth = await T.E.unlock('wrong pass 6'); assert.match(sixth.message, /wait 1 min/, 'pause doubles');
  T.clock.add(60001);
  const par = await Promise.all([T.E.unlock('a wrong one 1'), T.E.unlock('a wrong one 2'), T.E.unlock('a wrong one 3')]);
  assert.deepEqual(par.map(r => r.code), ['BAD_PASSWORD', 'TOO_MANY', 'TOO_MANY'], 'parallel guesses are serialised and stopped');
  T.clock.add(15 * 60000 + 1);
  assert.ok((await T.E.unlock(PW)).ok); assert.deepEqual(T.store.m.get('tm.pwFails'), { n: 0, until: 0 }, 'success resets the counter');
  assert.ok(!JSON.stringify(T.store.m.get('tm.pwFails')).includes('wrong'), 'counter only, no passwords');
});

test('forgot: recovery with the phrase works during the password pause (phrase is the proof, password is never checked)', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW); await T.E.lock();
  for (let i = 0; i < 5; i++) await T.E.unlock('wrong pass ' + i);
  assert.equal((await T.E.unlock(PW)).code, 'TOO_MANY');
  const r = await T.E.recoverVault(PHRASE, 'brand new pass 9'); assert.ok(r.ok && r.kept);
  await T.E.lock(); assert.ok((await T.E.unlock('brand new pass 9')).ok, 'counter reset by the recovery');
});

// ---------- live network: parsing errors of different nodes (-32003 etc.), FUNDS before sending, nonce ----------
import { classifyRpcError } from '../src/core/engine.js';
const viemLike = (name, code, shortMessage, details, cause) => Object.assign(new Error(shortMessage + (details ? '\n\nDetails: ' + details : '')), { name, code, shortMessage, details, cause });

test('rpc errors: insufficient funds from different nodes -> FUNDS (Base/publicnode -32003, geth -32000, estimateGas forms)', () => {
  const shapes = [
    viemLike('TransactionRejectedRpcError', -32003, 'Transaction creation failed.', 'insufficient funds for gas * price + value: have 14453400882 want 393680000000'),   // this is how sepolia.base.org and publicnode answer
    { code: -32000, message: 'insufficient funds for gas * price + value: balance 0, tx cost 21000000000000, overshot 21000000000000' },   // geth
    viemLike('EstimateGasExecutionError', undefined, 'The total cost (gas * gas fee + value) of executing this transaction exceeds the balance of the account.', 'EVM error: OutOfFunds'),
    { code: -32000, message: 'gas required exceeds allowance (0)' },
    viemLike('InsufficientFundsError', undefined, 'The total cost exceeds the balance of the account.'),
    viemLike('TransactionExecutionError', undefined, 'Transaction failed.', undefined, viemLike('RpcRequestError', -32003, 'RPC Request failed.', 'insufficient funds for transfer')),   // hidden in cause
    { code: -32010, message: "Sender doesn't have enough funds to send tx. The upfront cost is: 0x1 and the sender's balance is: 0x0" }      // Nethermind
  ];
  for (const e of shapes) assert.equal(classifyRpcError(e).code, 'FUNDS', JSON.stringify(e.message || e));
  assert.match(classifyRpcError(shapes[0], 'paid').message, /Nothing was paid/);
});

test('rpc errors: nonce, revert, limits, network, unknown -32003 and engine codes', () => {
  const k = e => classifyRpcError(e);
  assert.equal(k({ code: -32000, message: 'nonce too low: next nonce 5, tx nonce 4' }).code, 'NONCE');
  assert.equal(k({ code: -32000, message: 'replacement transaction underpriced' }).code, 'NONCE');
  assert.equal(k(viemLike('NonceTooLowError', undefined, 'Nonce provided for the transaction is lower than the next one.')).code, 'NONCE');
  assert.equal(k({ code: 3, message: 'execution reverted: STF' }).code, 'REVERTED');
  assert.equal(k({ code: -32000, message: 'execution reverted' }).code, 'REVERTED');
  for (const e of [{ code: -32005, message: 'limit exceeded' }, { code: 429, message: 'Too Many Requests' }, { code: -32029, message: 'rate limited' }]) { const r = k(e); assert.equal(r.code, 'RPC'); assert.equal(r.network, true); }
  const net = k(Object.assign(new Error('Base Sepolia: no RPC answered (HTTP 503)'), { code: -32603 })); assert.equal(net.code, 'RPC'); assert.equal(net.network, true);
  const rej = k(viemLike('TransactionRejectedRpcError', -32003, 'Transaction creation failed.', 'tx fee (1.20 ether) exceeds the configured cap (1.00 ether)'));
  assert.equal(rej.code, 'REJECTED'); assert.match(rej.message, /exceeds the configured cap/); assert.equal(rej.network, false);
  assert.equal(k(Object.assign(new Error('x'), { code: 'RPC_CHAIN' })).code, 'RPC_CHAIN');
  assert.equal(k(new Error('something odd')).network, false, 'unknown is not called a lost connection');
  // live case: both RPCs are down, viem calls it ContractFunctionRevertedError (-32603); that is the network, not a revert
  const down = viemLike('ContractFunctionExecutionError', undefined, 'The contract function "quoteExactInputSingle" reverted with the following reason: Base Sepolia: no RPC answered (fetch failed)', undefined,
    viemLike('ContractFunctionRevertedError', undefined, 'reverted', undefined, viemLike('InternalRpcError', -32603, 'Base Sepolia: no RPC answered (fetch failed)')));
  assert.equal(k(down).code, 'RPC'); assert.equal(k(down).network, true);
});

test('rpc failover: a node refusal (-32003 funds, HTTP 400 with JSON-RPC body) is an answer, not "no RPC answered"; transient node errors move on', async () => {
  const funds = { code: -32003, message: 'insufficient funds for gas * price + value: have 1 want 2' };
  let mode = 'funds';
  const m = mockFetch({
    'main.example': body => mode === 'funds' ? { json: { jsonrpc: '2.0', id: body.id, error: funds } }
      : mode === '400' ? { status: 400, json: { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'nonce too low' } } }
      : { json: { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'header not found' } } },
    'backup.example': okRpc('0x' + 'ab'.repeat(32)) });
  const fo = makeFailover(C2, { fetch: m.f, timeoutMs: 50 });
  await assert.rejects(fo.request({ method: 'eth_sendRawTransaction', params: ['0x02'] }), e => e.code === -32003 && /insufficient funds/.test(e.message) && classifyRpcError(e).code === 'FUNDS');
  assert.deepEqual(m.calls.map(c => c.host), ['main.example'], 'a funds refusal is not resent to the backup'); assert.equal(fo.state.active, 0);
  mode = '400'; m.calls.length = 0;
  await assert.rejects(fo.request({ method: 'eth_sendRawTransaction', params: ['0x02'] }), e => classifyRpcError(e).code === 'NONCE');
  assert.deepEqual(m.calls.map(c => c.host), ['main.example']);
  mode = 'transient'; m.calls.length = 0;
  assert.equal(await fo.request({ method: 'eth_getBalance', params: [] }), '0x' + 'ab'.repeat(32)); assert.deepEqual(m.calls.map(c => c.host), ['main.example', 'backup.example']);
});

test('agent swap: dust ETH (live -32003 case) -> FUNDS before anything is signed, approval gas counted', async () => {
  const { E, net, id } = await withAgent({ canSwap: true });
  net.eth['base-sepolia' + ADDR0.toLowerCase()] = 14453400882n;                 // like the test address on Base Sepolia: 8 USDC and ETH dust
  const r = await sw(E, id, { amount: 1 }); assert.equal(r.verdict, 'refused'); assert.equal(r.code, 'FUNDS'); assert.match(r.message, /network fee/); assert.equal(net.sent.length, 0);
  // gas covers the swap, but not router approval + swap
  net.eth['base-sepolia' + ADDR0.toLowerCase()] = 220000n * 2_000_000_000n * 12n / 10n + 1n;
  assert.equal((await sw(E, id, { amount: 1 })).code, 'FUNDS'); assert.equal(net.sent.length, 0);
  net.eth['base-sepolia' + ADDR0.toLowerCase()] = parseEther('0.01');
  assert.equal((await sw(E, id, { amount: 1 })).verdict, 'allowed'); assert.equal(net.sent.length, 2, 'approve + swap');
});

test('agent pay: node rejects the raw tx with -32003 insufficient funds -> refused FUNDS (not a raw RPC code); approve path too', async () => {
  const T = await setup(); const orig = T.rpc; let reject = true;
  const rpc = c => ({ ...orig(c), sendRawTransaction: async a => { if (reject) throw viemLike('TransactionRejectedRpcError', -32003, 'Transaction creation failed.', 'insufficient funds for gas * price + value: have 1 want 2'); return orig(c).sendRawTransaction(a); } });
  const E = createEngine({ store: T.store, session: T.session, rpc, now: () => T.clock.get(), kdfIterations: 1000 });
  await E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 100);
  const id = (await E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }] })).id;
  const r = await pay(E, id, { amount: 1 }); assert.equal(r.verdict, 'refused'); assert.equal(r.rail, 'funds'); assert.equal(r.code, 'FUNDS'); assert.equal(T.net.sent.length, 0);
  assert.equal((await E.listAgents())[0].spentToday, 0, 'nothing counted against the line');
  const w = await pay(E, id, { amount: 25 }); const a = await E.approve(w.approvalId); assert.equal(a.code, 'FUNDS'); assert.equal((await E.listApprovals())[0].status, 'cancelled');
  reject = false; assert.equal((await pay(E, id, { amount: 1 })).verdict, 'allowed');
});

test('send: "nonce too low" -> lookup + latest nonce decide; consumed by another tx -> one retry with a fresh nonce; "already known" -> the same hash; a second nonce error is NONCE', async () => {
  const T = await setup(); const orig = T.rpc; let fails = 0, mode = 'low', bump = 0;
  const rpc = c => ({ ...orig(c),
    getTransactionCount: async ({ blockTag }) => T.net.sent.filter(s => s.chain === c.id).length + (blockTag === 'latest' ? bump : 0),
    getTransaction: async ({ hash }) => { throw Object.assign(new Error('Transaction with hash "' + hash + '" could not be found.'), { name: 'TransactionNotFoundError' }); },
    sendRawTransaction: async a => {
      if (mode === 'known') throw viemLike('RpcRequestError', -32000, 'RPC Request failed.', 'already known');
      if (fails-- > 0) { bump = 1; throw viemLike('NonceTooLowError', undefined, 'Nonce provided for the transaction is lower than the next one.', 'nonce too low'); }
      bump = 0; return orig(c).sendRawTransaction(a); } });
  const E = createEngine({ store: T.store, session: T.session, rpc, now: () => T.clock.get(), kdfIterations: 1000, sendRetryMs: 0, rebroadcastMs: 0 });
  await E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 1, 100);
  const q = x => E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: PEER, amount: x });
  fails = 1; const r1 = await E.transferExecute((await q(0.01)).id); assert.equal(r1.ok, true); assert.equal(T.net.sent.length, 1);
  fails = 2; const r2 = await E.transferExecute((await q(0.01)).id); assert.equal(r2.code, 'NONCE'); assert.match(r2.message, /pending/); assert.equal(T.net.sent.length, 1);
  mode = 'known'; const r3 = await E.transferExecute((await q(0.01)).id); assert.equal(r3.ok, true); assert.match(r3.hash, /^0x[0-9a-f]{64}$/);
  assert.deepEqual(T.store.m.get('tm.inflight'), [], 'every outcome here is known: nothing left in flight');
});

test('owner send: everything as ETH (no room for gas) -> quote says "network fee", not a network error', async () => {
  const T = await setup(); const orig = T.rpc;
  const rpc = c => ({ ...orig(c), estimateGas: async () => { throw viemLike('EstimateGasExecutionError', undefined, 'The total cost (gas * gas fee + value) of executing this transaction exceeds the balance of the account.', 'EVM error: OutOfFunds'); } });
  const E = createEngine({ store: T.store, session: T.session, rpc, now: () => T.clock.get(), kdfIterations: 1000 });
  await E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 0);
  const q = await E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: PEER, amount: 0.01 });
  assert.ok(q.id, q.message); assert.match(q.errors[0], /network fee/);
});

test('agent swap: quoter unreachable (network) -> RPC without a verdict, not NO_QUOTE; no pool -> NO_QUOTE refusal', async () => {
  const T = await setup(); const orig = T.rpc; let mode = 'down';
  const rpc = c => ({ ...orig(c), simulateContract: async a => { if (mode === 'down') throw Object.assign(new Error('Base Sepolia: no RPC answered (fetch failed)'), { code: -32603 }); if (mode === 'nopool') throw new Error('execution reverted'); return orig(c).simulateContract(a); } });
  const E = createEngine({ store: T.store, session: T.session, rpc, now: () => T.clock.get(), kdfIterations: 1000 });
  await E.importVault(PHRASE, PW); fund(T.net, 'base-sepolia', ADDR0, 0.01, 100);
  const id = (await E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], canSwap: true })).id;
  const r = await sw(E, id, { amount: 1 }); assert.equal(r.code, 'RPC'); assert.equal(r.verdict, undefined);
  assert.deepEqual((await E.listAgents())[0].refused, {}, 'a network failure is not counted as a refusal');
  mode = 'nopool'; const n = await sw(E, id, { amount: 1 }); assert.equal(n.code, 'NO_QUOTE'); assert.equal(n.verdict, 'refused');
  assert.equal(T.net.sent.length, 0);
});

// ---------- v5: dry run (dryRun) and rail changes recorded in history ----------
const dump = async T => JSON.stringify([...T.store.m.entries()].sort()) + '|' + T.net.sent.length;
test('v5 dryRun: the same rails as a real request, but nothing is written, signed or counted (storage, history, approvals, nonce)', async () => {
  const T = await withAgent({ perTxLimit: 30, canSwap: true }); const { E, id } = T;
  await pay(E, id, { amount: 2 });                                         // one real payment: counters are non-zero
  const before = await dump(T), spent0 = (await E.listAgents())[0].spentToday, acts0 = (await E.getActivity()).length;
  const dr = x => E.dryRun(id, { type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 5, to: PEER, source: true, ...x });
  let r = await dr({}); assert.equal(r.ok, true); assert.equal(r.dryRun, true); assert.equal(r.verdict, 'allowed');
  r = await dr({ to: PEER2 }); assert.equal(r.verdict, 'refused'); assert.equal(r.rail, 'chart'); assert.equal(r.code, 'UNKNOWN_ADDRESS');
  r = await dr({ source: false }); assert.equal(r.code, 'NO_SOURCE');
  r = await dr({ amount: 25 }); assert.equal(r.verdict, 'needs_approval'); assert.equal(r.rail, 'lighthouse');
  r = await dr({ amount: 31 }); assert.equal(r.code, 'PER_TX_LIMIT');
  r = await dr({ chain: 'sepolia' }); assert.equal(r.code, 'NOT_ALLOWED');
  r = await E.dryRun(id, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: true }); assert.equal(r.verdict, 'allowed'); assert.equal(r.usd, 5);
  r = await E.dryRun(id, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 25, source: true }); assert.equal(r.verdict, 'needs_approval');
  r = await E.dryRun(id, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'WETH', amount: 5, source: true }); assert.ok(r.code === 'TOKEN_NOT_ALLOWED' || r.code === 'BAD_ARG', JSON.stringify(r));
  await E.pauseAgent(id); const mid = await dump(T);
  r = await dr({}); assert.equal(r.code, 'PAUSED');
  assert.equal(await dump(T), mid, 'paused dry run writes nothing either');
  await E.resumeAgent(id);
  const a = (await E.listAgents())[0];
  assert.equal(a.spentToday, spent0, 'counters unchanged'); assert.deepEqual(a.refused || {}, {}, 'refusal counters unchanged');
  assert.equal((await E.getActivity()).length, acts0, 'no history rows'); assert.equal((await E.listApprovals()).length, 0, 'no approvals'); assert.equal(T.net.sent.length, 1, 'nothing signed or sent (nonce unchanged)');
  assert.equal((await E.dryRun('nope', {})).code, 'BAD_ARG');
  await E.lock(); assert.equal((await E.dryRun(id, { type: 'pay', chain: 'base-sepolia', amount: 1, to: PEER })).code, 'LOCKED');
  void before;
});
test('v5 dryRun: storage is byte-for-byte the same after a batch of dry runs', async () => {
  const T = await withAgent({ perTxLimit: 30 }); const { E, id } = T;
  const before = await dump(T);
  for (const x of [{ amount: 5 }, { amount: 99 }, { to: PEER2 }, { amount: 25 }, { source: false }]) await E.dryRun(id, { type: 'pay', chain: 'base-sepolia', asset: 'USDC', amount: 5, to: PEER, source: true, ...x });
  assert.equal(await dump(T), before);
});
test('v5 rails changed -> one history row "was -> now" (the same updateAgent path for settings and the chat card); no row for no change or a bad value', async () => {
  const { E, id } = await withAgent();
  const n0 = (await E.getActivity()).length;
  assert.ok((await E.updateAgent(id, { perTxLimit: 30 })).ok);
  let act = await E.getActivity(); assert.equal(act.length, n0 + 1); assert.equal(act[0].title, 'ferry: rails changed'); assert.match(act[0].detail, /per-payment limit off → 30 USDC/); assert.equal(act[0].agentId, id);
  assert.ok((await E.updateAgent(id, { perTxLimit: 30 })).ok); assert.equal((await E.getActivity()).length, n0 + 1, 'same value: no row');
  assert.equal((await E.updateAgent(id, { weekLine: -5 })).code, 'BAD_ARG'); assert.equal((await E.getActivity()).length, n0 + 1, 'refused change: no row');
  assert.ok((await E.updateAgent(id, { hours: { from: '09:00', to: '18:00' } })).ok); assert.match((await E.getActivity())[0].detail, /working hours any time → 09:00–18:00/);
  assert.ok((await E.updateAgent(id, { template: 'open' })).ok); assert.match((await E.getActivity())[0].detail, /daily line 50 USDC → 200 USDC.*swaps off → on/);
});

// ---------- ui5: "no quote" reasons, prices without external APIs, the rule for cutting absurd rates ----------
test('swap: no route says why — no pool vs too little liquidity vs network failure (RPC)', async () => {
  const { E, net } = await setup(); await E.importVault(PHRASE, PW); fund(net, 'base-sepolia', ADDR0, 1, 10);
  net.noPools = true; let r = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 });
  assert.equal(r.code, 'NO_ROUTE'); assert.equal(r.reason, 'no_pool'); assert.match(r.message, /No Uniswap v3 pool for ETH → USDC on Base Sepolia/);
  net.noPools = false; net.maxIn = parseEther('0.001'); r = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.5 });
  assert.equal(r.code, 'NO_ROUTE'); assert.equal(r.reason, 'liquidity'); assert.match(r.message, /too little liquidity/);
  net.maxIn = null; net.down = true; r = await E.swapQuote({ chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 });
  assert.equal(r.code, 'RPC'); assert.equal(r.reason, undefined);
  assert.equal(net.sent.length, 0);
});

test('prices: sanity rule — two sizes within 5 %, plausibility band; otherwise no price', () => {
  assert.deepEqual(priceSane('ETH', 3100, 3105), { usd: 3100, why: null });
  assert.equal(priceSane('ETH', 56800, 56800).why, 'absurd');                // 0.0001 ETH -> 5.68 USDC: $56,800 per ETH, nonsense from the test pool
  assert.equal(priceSane('ETH', 120, 120).why, 'absurd');
  assert.equal(priceSane('ETH', 3000, 3400).why, 'thin');                    // shallow pool: the price depends on the amount
  assert.equal(priceSane('LINK', 14, 14).usd, 14);                           // no band: only the depth check and [1e-6, 1e6]
  assert.equal(priceSane('ETH', NaN, 1).why, 'no_pool');
});

test('prices: 24h change only from a snapshot 22–26 h old, else null', () => {
  const H = 3600000, t = 100 * H;
  assert.equal(change24([[t - 24 * H, 2000]], 2100, t), 5);
  assert.equal(change24([[t - 24 * H, 2000]], 1900, t), -5);
  assert.equal(change24([[t - 3 * H, 2000]], 2100, t), null);
  assert.equal(change24([[t - 30 * H, 2000]], 2100, t), null);
  assert.equal(change24([[t - 23 * H, 2000], [t - 25.5 * H, 1000]], 2200, t), 10);
});

test('prices: getPrices — USDC pegged, ETH from the pool when sane, absurd pool -> no price, history gives 24h change', async () => {
  const { E, net, clock, store } = await setup(); await E.importVault(PHRASE, PW);
  let r = await E.getPrices();
  assert.equal(r.ok, true);
  assert.deepEqual(r.prices['base-sepolia'].USDC, { usd: 1, ch24: null, src: 'peg' });
  const eth = r.prices['base-sepolia'].ETH; assert.equal(eth.src, 'pool'); assert.ok(eth.usd > 2900 && eth.usd < 3100, String(eth.usd)); assert.equal(eth.ch24, null);
  const calls0 = net.sent.length; assert.equal(calls0, 0);                     // prices sign and send nothing
  clock.add(24 * 3600000); net.priceX = 20;                                    // a day later the pool became absurd (x20): no price, not $60,000
  r = await E.getPrices(); assert.equal(r.prices['base-sepolia'].ETH.usd, null); assert.equal(r.prices['base-sepolia'].ETH.why, 'absurd');
  net.priceX = null; clock.add(61000);
  r = await E.getPrices(); const e2 = r.prices['base-sepolia'].ETH; assert.equal(e2.src, 'pool'); assert.equal(typeof e2.ch24, 'number');
  assert.ok(Object.keys((await store.get(['tm.priceHist']))['tm.priceHist'] || {}).includes('base-sepolia:ETH'));
  net.down = true; clock.add(61000); r = await E.getPrices(); assert.equal(r.ok, true); assert.equal(r.prices.sepolia.ETH.usd, null); assert.equal(r.prices.sepolia.ETH.why, 'rpc');
});

test('prices: host reference snapshot (demo) wins over the pool, with its 24h change', async () => {
  const { E } = await setup({ refPrices: { ETH: { usd: 3100, ch24: 1.72 } } }); await E.importVault(PHRASE, PW);
  const r = await E.getPrices();
  assert.deepEqual(r.prices.sepolia.ETH, { usd: 3100, ch24: 1.72, src: 'ref' });
});

// ---------- SDK: tide_check (dry run for the site's own agent) ----------
test('sites: tide_check runs the same rails as tide_propose but writes, counts and signs nothing; only verdict/rail/code/message', async () => {
  const T = await connected({ perTxLimit: 30, canSwap: true }); const { E, net } = T;
  const before = await dump(T), acts0 = (await E.getActivity()).length;
  const ck = x => E.siteCheck(SITE, { chain: 'base-sepolia', amount: 5, to: PEER, source: 'price feed', ...x });
  let r = await ck({}); assert.equal(r.ok, true); assert.equal(r.check, true); assert.equal(r.verdict, 'allowed'); assert.equal(r.code, undefined);
  r = await ck({ to: PEER2 }); assert.deepEqual([r.verdict, r.rail, r.code], ['refused', 'chart', 'UNKNOWN_ADDRESS']);
  r = await ck({ source: '' }); assert.equal(r.code, 'NO_SOURCE');
  r = await ck({ amount: 31 }); assert.equal(r.code, 'PER_TX_LIMIT');
  r = await ck({ amount: 25 }); assert.deepEqual([r.verdict, r.rail, r.code], ['needs_approval', 'lighthouse', 'NEEDS_APPROVAL']);
  r = await ck({ amount: 60 }); assert.equal(r.code, 'PER_TX_LIMIT');
  r = await ck({ chain: 'sepolia' }); assert.equal(r.code, 'NOT_ALLOWED');
  r = await E.siteCheck(SITE, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'pool' }); assert.equal(r.verdict, 'allowed');
  assert.deepEqual(Object.keys(r).sort(), ['check', 'message', 'ok', 'verdict'], 'no quote, usd or internal fields leak');
  r = await E.siteCheck(SITE, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 25, source: 'pool' }); assert.equal(r.verdict, 'needs_approval');
  assert.deepEqual(Object.keys(r).sort(), ['check', 'code', 'message', 'ok', 'rail', 'verdict']);
  assert.equal(await dump(T), before, 'storage and nonce unchanged');
  assert.equal((await E.getActivity()).length, acts0); assert.equal((await E.listApprovals()).length, 0); assert.equal(net.sent.length, 0);
  assert.equal((await E.siteCheck(OTHER, { chain: 'base-sepolia', amount: 1, to: PEER, source: 's' })).code, 'NOT_CONNECTED', 'another site sees nothing');
  assert.equal((await E.siteCheck('http://evil.example', {})).code, 'BAD_ORIGIN');
  assert.equal((await ck({ amount: 0 })).code, 'BAD_ARG');
  await E.pauseAgent(T.agentId); assert.equal((await ck({})).code, 'PAUSED'); await E.resumeAgent(T.agentId);
  await E.lock(); assert.equal((await ck({})).code, 'LOCKED');
});
test('sites: tide_check counts against the same 30/min rate limit as other site calls', async () => {
  const { E } = await connected();
  let last; for (let i = 0; i < 31; i++) last = await E.siteCheck(SITE, { chain: 'base-sepolia', amount: 1, to: PEER, source: 's' });
  assert.equal(last.code, 'RATE_LIMIT');
});

// anim: send steps for the UI. Only the 'txstep' event was added: send behaviour, signing and rails are the same.
test('txstep: approve emits approved -> signed -> broadcast (hash) -> confirmed (block) in order, send is unchanged', async () => {
  const { E, net } = await connected();
  const w = await sp(E, SITE, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  const seen = []; E.on('txstep', d => seen.push(d));
  const ev = []; E.on('approval', d => ev.push(d.status));
  assert.ok((await E.approve(w.approvalId)).ok);
  await new Promise(r => setTimeout(r, 30));                                  // the fake network's receipt arrives at once; wait for a tick
  assert.deepEqual(seen.map(s => s.step), ['approved', 'signed', 'broadcast', 'confirmed']);
  assert.ok(seen.every(s => s.approvalId === w.approvalId && s.agentId), 'every step names the approval and the agent');
  assert.ok(/^0x[0-9a-f]{64}$/i.test(seen[2].hash) && seen[3].hash === seen[2].hash, 'hash at broadcast and confirmed');
  assert.equal(net.sent.length, 1, 'exactly one transaction was sent');
  assert.deepEqual(ev.slice(-1), ['approved']);
});
test('txstep: a payment inside the rails (no approval) emits no steps; a listener that throws cannot break the send', async () => {
  const { E, net } = await connected();
  const seen = []; E.on('txstep', d => seen.push(d)); E.on('txstep', () => { throw new Error('bad listener'); });
  const r = await sp(E, SITE, { amount: 5 }); assert.equal(r.verdict, 'allowed'); assert.equal(net.sent.length, 1); assert.equal(seen.length, 0);
  const w = await sp(E, SITE, { amount: 25 }); assert.ok((await E.approve(w.approvalId)).ok); assert.equal(net.sent.length, 2);
  assert.ok(seen.length >= 3);
});

test('v0.2.2 connect sheet: a mainnet agent needs the explicit real-funds confirmation; test networks do not', async () => {
  const T = await setup(); await T.E.importVault(PHRASE, PW); await T.E.allowSite(SITE);
  const c = await T.E.siteConnect(SITE, { name: 'bot' });
  const no = await T.E.approveConnect(c.requestId, { create: { dailyLine: 20, chains: ['base'] } });
  assert.equal(no.code, 'BAD_ARG', 'mainnet without realFunds refused'); assert.equal((await T.E.listAgents()).length, 0, 'no agent created');
  const yes = await T.E.approveConnect(c.requestId, { create: { dailyLine: 20, chains: ['base'], realFunds: true } }); assert.ok(yes.ok, JSON.stringify(yes));
  const a = (await T.E.listAgents()).find(x => x.id === yes.agentId);
  assert.deepEqual(a.chains, ['base'], 'the chosen mainnet is the enabled chain'); assert.equal(a.realFunds, undefined, 'the flag is not stored on the agent');
  assert.equal(a.dailyLine, 20, 'rails unchanged');
  const c2 = await T.E.siteConnect(OTHER, {}); await T.E.allowSite(OTHER); const c3 = await T.E.siteConnect(OTHER, { name: 'b2' });
  const t = await T.E.approveConnect((c3.requestId || c2.requestId), { create: { dailyLine: 5, chains: ['sepolia'] } }); assert.ok(t.ok, 'a test network needs no confirmation');
  const nb = await T.E.siteConnect('https://third.example', {}); assert.equal(nb.code, 'SITE_NOT_ALLOWED');
});

// ---------- x402: an agent pays an API that answered 402 ----------
const X_USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e', X_PAYEE = '0x' + '7e'.repeat(20), X_URL = 'https://api.weather.example/v1/today';
const xOffer = (o = {}) => ({ scheme: 'exact', network: 'eip155:84532', amount: '10000', asset: X_USDC, payTo: X_PAYEE, maxTimeoutSeconds: 60, extra: { name: 'USDC', version: '2' }, ...o });
const xHeader = (offers, res = { url: X_URL, description: 'Weather today' }) => Buffer.from(JSON.stringify({ x402Version: 2, resource: res, accepts: offers })).toString('base64');
const x402 = (E, p) => E.siteX402(SITE, { url: X_URL, header: xHeader([xOffer()]), ...p });
const decodePay = v => JSON.parse(Buffer.from(v, 'base64').toString('utf8'));

test('x402: off by default; a new API waits for the owner; "Always allow this API" signs once and lets the next call through', async () => {
  const { recoverTypedDataAddress } = await import('viem');
  const { E, net, agentId } = await connected();
  assert.equal((await x402(E)).code, 'X402_OFF');
  assert.ok((await E.updateAgent(agentId, { canX402: true })).ok);
  const w = await x402(E); assert.equal(w.verdict, 'needs_approval'); assert.match(w.message, /new API \(api\.weather\.example\)/);
  assert.ok((await E.approve(w.approvalId, { allowApi: true })).ok);
  const st = await E.siteStatus(SITE, { approvalId: w.approvalId }); assert.equal(st.status, 'approved');
  const pay = st.receipt.payment; assert.equal(pay.header, 'PAYMENT-SIGNATURE');
  const pl = decodePay(pay.value); assert.equal(pl.x402Version, 2); assert.deepEqual(pl.accepted, xOffer()); assert.equal(pl.resource.url, X_URL);
  const au = pl.payload.authorization; assert.equal(au.from, ADDR0); assert.equal(au.to.toLowerCase(), X_PAYEE); assert.equal(au.value, '10000');
  assert.ok(Number(au.validBefore) - Number(au.validAfter) <= 360, 'valid for minutes, not hours'); assert.match(au.nonce, /^0x[0-9a-f]{64}$/);
  // a facilitator checks: the signature recovers to authorization.from under the USDC domain on this chain
  const signer = await recoverTypedDataAddress({ domain: { name: 'USDC', version: '2', chainId: 84532, verifyingContract: X_USDC }, types: { TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] },
    primaryType: 'TransferWithAuthorization', message: { ...au, value: BigInt(au.value), validAfter: BigInt(au.validAfter), validBefore: BigInt(au.validBefore) }, signature: pl.payload.signature });
  assert.equal(signer, ADDR0);
  assert.deepEqual((await E.siteInfo(SITE)).agent.x402Apis, ['api.weather.example']);
  const a2 = await x402(E); assert.equal(a2.verdict, 'allowed'); assert.equal(a2.payment.header, 'PAYMENT-SIGNATURE');
  assert.equal(net.sent.length, 0, 'the wallet broadcasts nothing: the API facilitator settles');
  assert.ok(Math.abs((await E.listAgents()).find(x => x.id === agentId).spentToday - 0.02) < 1e-9, 'both calls count on the daily line');
});

test('x402: the rails and the offer checks refuse; v1 bodies work with X-PAYMENT', async () => {
  const { E, agentId } = await connected({ approveAbove: 1, dailyLine: 2 });
  await E.updateAgent(agentId, { canX402: true, x402Apis: ['api.weather.example'] });
  assert.equal((await x402(E, { header: xHeader([xOffer({ amount: '3000000' })]) })).code, 'LINE_REACHED');
  assert.equal((await x402(E, { header: xHeader([xOffer({ amount: '1500000' })]) })).verdict, 'needs_approval', 'above "ask me above"');
  for (const bad of [{ asset: '0x' + '11'.repeat(20) }, { network: 'eip155:8453' }, { scheme: 'upto' }, { extra: { name: 'USDC', version: '2', assetTransferMethod: 'permit2' } }, { extra: { name: 'USDC', version: '2', splits: [] } }, { extra: {} }])
    assert.equal((await x402(E, { header: xHeader([xOffer(bad)]) })).code, 'NO_OFFER', JSON.stringify(bad));
  const ok = await x402(E, { header: xHeader([xOffer({ asset: '0x' + '11'.repeat(20) }), xOffer({ amount: '5000' })]) }); assert.equal(ok.verdict, 'allowed', 'the payable offer is picked');
  assert.equal((await x402(E, { header: xHeader([xOffer()], { url: 'https://evil.example/x' }) })).code, 'BAD_ARG', 'request for another site');
  assert.equal((await x402(E, { header: 'not base64 json' })).code, 'BAD_ARG');
  const v1 = await E.siteX402(SITE, { url: X_URL, body: { x402Version: 1, accepts: [{ scheme: 'exact', network: 'base-sepolia', maxAmountRequired: '10000', resource: X_URL, description: 'w', payTo: X_PAYEE, asset: X_USDC, maxTimeoutSeconds: 60, extra: { name: 'USDC', version: '2' } }] } });
  assert.equal(v1.verdict, 'allowed'); assert.equal(v1.payment.header, 'X-PAYMENT'); const p1 = decodePay(v1.payment.value); assert.equal(p1.x402Version, 1); assert.equal(p1.network, 'base-sepolia');
  assert.ok((await E.pauseAgent(agentId)).ok); assert.equal((await x402(E)).code, 'PAUSED');
});
