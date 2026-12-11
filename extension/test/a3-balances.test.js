// A3 (0.2.9, TIDE launch day): a mainnet whose RPCs are overloaded. viem multicall with allowFailure reports a transport failure as
// "failure" for every call; before 0.2.9 that became 0 for every coin. Now: last known balances (stale) or an honest "unknown, not zero".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/core/engine.js';
import { CHAINS } from '../src/core/chains.js';

const PHRASE = 'test test test test test test test test test test test junk', PW = 'correct horse 1';
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries([].concat(ks).filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => { for (const k of [].concat(ks)) m.delete(k); } }; };

test('A3: every multicall result failed = the network did not answer, never "0 of everything"', async () => {
  const main = CHAINS.find(c => !c.testnet && c.multicall3); assert.ok(main, 'a mainnet with Multicall3');
  let down = false;
  const rpc = c => ({ getChainId: async () => c.chainId, getBalance: async () => 10n ** 18n, readContract: async () => 10n ** 18n,
    multicall: async ({ contracts }) => contracts.map(() => (down && c.id === main.id ? { status: 'failure', error: new Error(c.name + ': no RPC answered (HTTP 503)') } : { status: 'success', result: 10n ** 18n })) });
  let t = 1_764_000_000_000;
  const E = createEngine({ store: mem(), session: mem(), rpc, now: () => t, kdfIterations: 1000, nonevm: {} });
  await E.importVault(PHRASE, PW);
  let b = await E.getBalances();
  const n0 = b.assets.filter(a => a.chain === main.id).length; assert.ok(n0 > 0, 'balances on ' + main.id);
  down = true; t += 60000; b = await E.getBalances();
  const st = b.assets.filter(a => a.chain === main.id);
  assert.equal(st.length, n0, 'the same coins are still listed'); assert.ok(st.every(a => a.stale === true && a.balance > 0), 'last known, marked stale');
  assert.ok(b.errors.some(e => e.chain === main.id && e.stale), JSON.stringify(b.errors));
  const E2 = createEngine({ store: mem(), session: mem(), rpc, now: () => t, kdfIterations: 1000, nonevm: {} }); await E2.importVault(PHRASE, PW);
  const b2 = await E2.getBalances();
  assert.equal(b2.assets.filter(a => a.chain === main.id).length, 0, 'no zeros invented'); assert.ok(b2.errors.some(e => e.chain === main.id && e.down));
  down = false; const b3 = await E.getBalances(); assert.ok(b3.assets.filter(a => a.chain === main.id).every(a => !a.stale)); assert.ok(!b3.errors.some(e => e.chain === main.id));
});

test('A3: one token that reverts on its own still reads 0 (not a network failure)', async () => {
  const main = CHAINS.find(c => !c.testnet && c.multicall3);
  const rpc = c => ({ getChainId: async () => c.chainId, getBalance: async () => 0n, readContract: async () => 0n,
    multicall: async ({ contracts }) => contracts.map((x, i) => (i === 1 ? { status: 'failure', error: new Error('execution reverted') } : { status: 'success', result: 5n * 10n ** 18n })) });
  const E = createEngine({ store: mem(), session: mem(), rpc, now: () => 1_764_000_000_000, kdfIterations: 1000, nonevm: {} }); await E.importVault(PHRASE, PW);
  const b = await E.getBalances(); assert.ok(!b.errors.some(e => e.chain === main.id)); assert.ok(b.assets.some(a => a.chain === main.id && a.balance === 5));
});
