// Incoming transfers: balance diff between two reads (src/core/incoming.js) and the engine wiring (getBalances -> Activity "Received").
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEther, parseUnits, parseTransaction, recoverTransactionAddress } from 'viem';
import { snapOf, diffSnap, mergeSnap, ownTouch, cleanSnap, OWN_WINDOW_MS } from '../src/core/incoming.js';
import { createEngine } from '../src/core/engine.js';
import { CHAINS } from '../src/core/chains.js';

const PHRASE = 'test test test test test test test test test test test junk', PW = 'correct horse 1';
const ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PEER = '0x' + 'ab'.repeat(20);

test('diff: no previous snapshot is a baseline; an increase is reported; a decrease is not', () => {
  const a = snapOf(1, { sepolia: { ETH: 10n, USDC: 5n } });
  assert.deepEqual(diffSnap(null, a), []);
  const b = snapOf(2, { sepolia: { ETH: 15n, USDC: 2n } });
  const d = diffSnap(a, b);
  assert.equal(d.length, 1); assert.equal(d[0].chain, 'sepolia'); assert.equal(d[0].symbol, 'ETH'); assert.equal(d[0].delta, 5n);
  assert.deepEqual(diffSnap(b, snapOf(3, { sepolia: { ETH: 1n } })), [], 'decreases (and a coin going to zero) are silent');
});
test('diff: a coin that appears (0 before) counts; a network that did not answer before is a baseline for that network', () => {
  const a = snapOf(1, { sepolia: { ETH: 10n } });
  const b = snapOf(2, { sepolia: { ETH: 10n, USDC: 7n }, 'base-sepolia': { ETH: 99n } });
  const d = diffSnap(a, b);
  assert.deepEqual(d.map(x => x.chain + ':' + x.symbol + ':' + x.delta), ['sepolia:USDC:7']);
  const m = mergeSnap(a, b); assert.ok(m.chains.includes('base-sepolia'));
  assert.deepEqual(diffSnap(m, snapOf(3, { 'base-sepolia': { ETH: 100n } })).map(x => x.delta), [1n]);
});
test('diff: a network missing from this read keeps its last values (no false "received" when it comes back)', () => {
  const a = snapOf(1, { sepolia: { ETH: 10n }, 'base-sepolia': { USDC: 3n } });
  const b = snapOf(2, { sepolia: { ETH: 10n } });                         // base-sepolia did not answer
  const m = mergeSnap(a, b);
  assert.equal(m.v['base-sepolia|USDC'], '3');
  assert.deepEqual(diffSnap(m, snapOf(3, { sepolia: { ETH: 10n }, 'base-sepolia': { USDC: 3n } })), []);
});
test('own action explains an increase: same account, network and coin, within the window', () => {
  const now = 10_000_000, acts = [{ kind: 'swap', from: 'USDC', to: 'ETH', chain: 'sepolia', walletId: 'w1', ts: now - 60000 }];
  assert.equal(ownTouch(acts, 'w1', 'sepolia', 'ETH', now), true);
  assert.equal(ownTouch(acts, 'w2', 'sepolia', 'ETH', now), false, 'another account');
  assert.equal(ownTouch(acts, 'w1', 'base-sepolia', 'ETH', now), false, 'another network');
  assert.equal(ownTouch(acts, 'w1', 'sepolia', 'DAI', now), false, 'another coin');
  assert.equal(ownTouch(acts, 'w1', 'sepolia', 'ETH', now + OWN_WINDOW_MS), false, 'too old');
  const d = diffSnap(snapOf(1, { sepolia: { ETH: 1n } }), snapOf(2, { sepolia: { ETH: 2n } }), (c, s) => ownTouch(acts, 'w1', c, s, now));
  assert.deepEqual(d, []);
});
test('snapshot from storage is cleaned', () => {
  assert.equal(cleanSnap(null), null); assert.equal(cleanSnap({ chains: 'x' }), null);
  const s = cleanSnap({ at: 5, chains: ['sepolia'], v: { 'sepolia|ETH': '12', 'bad key': '1', 'sepolia|USDC': 'NaN' } });
  assert.deepEqual(s, { at: 5, chains: ['sepolia'], v: { 'sepolia|ETH': '12' } });
});

// ---------- engine: getBalances -> "Received" in Activity ----------
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
function fakeNet() {
  const net = { eth: {}, usdc: {}, sent: [], down: {} };
  const rpc = c => ({
    getChainId: async () => c.chainId,
    getBalance: async ({ address }) => { if (net.down[c.id]) throw new Error('fetch failed'); return net.eth[c.id + address.toLowerCase()] ?? 0n; },
    readContract: async ({ functionName, args }) => { if (net.down[c.id]) throw new Error('fetch failed'); return functionName === 'balanceOf' ? (net.usdc[c.id + args[0].toLowerCase()] ?? 0n) : 0n; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async ({ data }) => (data ? 60000n : 21000n),
    getTransactionCount: async () => net.sent.filter(s => s.chain === c.id).length,
    sendRawTransaction: async ({ serializedTransaction }) => { const tx = parseTransaction(serializedTransaction); net.sent.push({ chain: c.id, tx, from: await recoverTransactionAddress({ serializedTransaction }) }); return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success', gasUsed: 21000n, effectiveGasPrice: 1_000_000_000n, blockNumber: 7n }),
    getTransactionReceipt: async () => ({ status: 'success', gasUsed: 21000n, effectiveGasPrice: 1_000_000_000n, blockNumber: 7n })
  });
  return { net, rpc };
}
const C = CHAINS[0].id, CH = CHAINS[0];
const setEth = (net, addr, v) => { net.eth[C + addr.toLowerCase()] = parseEther(String(v)); };
const setUsdc = (net, addr, v) => { net.usdc[C + addr.toLowerCase()] = parseUnits(String(v), 6); };
async function engine() {
  const store = mem(), session = mem(), { net, rpc } = fakeNet(); let t = 1_764_000_000_000;
  const E = createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000 });
  await E.importVault(PHRASE, PW);
  return { E, net, store, clock: { add: ms => { t += ms; } } };
}
const receives = async E => (await E.getActivity(200)).filter(a => a.kind === 'receive');

test('engine: first read is a baseline, an increase from outside becomes one "Received" record', async () => {
  const { E, net, store } = await engine();
  setEth(net, ADDR0, 1); setUsdc(net, ADDR0, 10);
  await E.getBalances();
  assert.equal((await receives(E)).length, 0, 'baseline: nothing reported');
  setEth(net, ADDR0, 1.00119);
  await E.getBalances();
  let r = await receives(E);
  assert.equal(r.length, 1);
  assert.equal(r[0].title, 'Received 0.00119 ' + CH.symbol); assert.equal(r[0].detail, 'on ' + CH.name);
  assert.equal(r[0].chain, C); assert.equal(r[0].asset, CH.symbol); assert.equal(r[0].status, 'done'); assert.equal(r[0].hash, null, 'native coin: no made-up hash');
  assert.ok(Math.abs(r[0].amount - 0.00119) < 1e-12);
  await E.getBalances(); await E.getBalances();
  assert.equal((await receives(E)).length, 1, 'the same increase is reported once');
  setUsdc(net, ADDR0, 12.5); await E.getBalances();
  r = await receives(E); assert.equal(r.length, 2); assert.equal(r[0].asset, 'USDC'); assert.equal(r[0].amount, 2.5);
  assert.ok(store.m.get('tm.balSnaps'), 'snapshot persists in storage');
});
test('engine: a decrease is silent; a network that failed is not "0 before"', async () => {
  const { E, net } = await engine();
  setEth(net, ADDR0, 2); await E.getBalances();
  setEth(net, ADDR0, 1); await E.getBalances();
  assert.equal((await receives(E)).length, 0);
  net.down[C] = true; await E.getBalances(); net.down[C] = false;
  await E.getBalances();
  assert.equal((await receives(E)).length, 0, 'the network came back with the same balance');
});
test('engine: the wallet\'s own recent action on that coin explains the change (no record)', async () => {
  const { E, net, clock } = await engine();
  await E.setAutolock(60);                                               // the window test moves the clock past the default auto-lock
  setEth(net, ADDR0, 1); await E.getBalances();
  const q = await E.transferQuote({ chain: C, asset: CH.symbol, to: PEER, amount: 0.1 });
  assert.ok(q.id, JSON.stringify(q));
  const x = await E.transferExecute(q.id); assert.ok(x.ok, JSON.stringify(x));
  const sent = (await E.getActivity(10)).find(a => a.kind === 'send');
  assert.equal(sent.toAddr.toLowerCase(), PEER); assert.equal(sent.fromAddr, ADDR0); assert.ok(sent.feeEst > 0); assert.equal(sent.feeSymbol, CH.symbol);
  setEth(net, ADDR0, 1.05);                                              // e.g. a refund / swap output inside the window: explained
  await E.getBalances();
  assert.equal((await receives(E)).length, 0);
  clock.add(16 * 60000); setEth(net, ADDR0, 1.06); await E.getBalances();
  assert.equal((await receives(E)).length, 1, 'outside the window it is an incoming transfer again');
});
test('engine: snapshots are per account (switching accounts is not an incoming transfer)', async () => {
  const { E, net } = await engine();
  setEth(net, ADDR0, 1); await E.getBalances();
  const w2 = await E.createWallet('Second'); assert.ok(w2.ok, JSON.stringify(w2));
  const ws = await E.listWallets(), a2 = ws.find(w => w.id === w2.id).address;
  setEth(net, a2, 3);
  await E.setActiveWallet(w2.id); await E.getBalances();
  assert.equal((await receives(E)).length, 0, 'first read of account 2 = its baseline');
  setEth(net, a2, 3.5); await E.getBalances();
  const r = await receives(E); assert.equal(r.length, 1); assert.equal(r[0].walletId, w2.id);
  const w1 = ws.find(w => w.index === 0).id;
  await E.setActiveWallet(w1); await E.getBalances();
  assert.equal((await receives(E)).length, 0, 'account 1 sees only its own history');
});
test('engine: the send receipt stores the real network fee on the record', async () => {
  const { E, net } = await engine();
  setEth(net, ADDR0, 1);
  const q = await E.transferQuote({ chain: C, asset: CH.symbol, to: PEER, amount: 0.1 });
  await E.transferExecute(q.id);
  await new Promise(r => setTimeout(r, 20));
  const a = (await E.getActivity(10)).find(x => x.kind === 'send');
  assert.equal(a.status, 'done'); assert.equal(a.feeNative, 0.000021); assert.equal(a.feeReal, true); assert.equal(a.block, 7); assert.ok(a.doneAt > 0);
});
