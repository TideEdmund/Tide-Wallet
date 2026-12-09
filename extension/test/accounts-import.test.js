// v0.2.6: adding existing wallets after the first one: an imported recovery phrase, a private key, a watch-only address.
// Fake network as in engine.test.js; every sent transaction is recovered and must come from the imported address.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverTransactionAddress, parseEther, parseUnits } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { createEngine } from '../src/core/engine.js';

const PHRASE = 'test test test test test test test test test test test junk';
const OTHER = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const OTHER0 = mnemonicToAccount(OTHER).address, OTHER2 = mnemonicToAccount(OTHER, { addressIndex: 2 }).address;
const KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d', KEY_ADDR = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const WATCH = '0x' + '5a'.repeat(20), PEER = '0x' + 'ab'.repeat(20);
const PW = 'correct horse 1';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => { for (const k of [].concat(ks)) m.delete(k); } }; }
function chain() {
  const net = { eth: {}, sent: [] };
  const rpc = c => ({
    getChainId: async () => c.chainId,
    getBalance: async ({ address }) => net.eth[c.id + address.toLowerCase()] ?? 0n,
    readContract: async () => 0n,
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async () => 21000n,
    getTransactionCount: async ({ address }) => net.sent.filter(s => s.chain === c.id && s.from.toLowerCase() === String(address).toLowerCase()).length,
    sendRawTransaction: async ({ serializedTransaction }) => { const tx = parseTransaction(serializedTransaction); const from = await recoverTransactionAddress({ serializedTransaction }); net.sent.push({ chain: c.id, tx, from }); return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }),
    getTransactionReceipt: async () => ({ status: 'success' })
  });
  return { net, rpc };
}
async function setup() {
  const store = mem(), session = mem(), { net, rpc } = chain(); const t = 1_764_000_000_000;
  const mk = () => createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000 });
  const E = mk(); assert.ok((await E.importVault(PHRASE, PW)).ok);
  return { E, store, session, net, mk };
}
const fund = (net, addr) => { net.eth['base-sepolia' + addr.toLowerCase()] = parseEther('1'); };
async function sendFrom(E, walletId) {
  const q = await E.transferQuote({ walletId, chain: 'base-sepolia', asset: 'ETH', to: PEER, amount: 0.01 });
  if (!q.ok && !q.id) return q;
  return E.transferExecute(q.id);
}

test('import a recovery phrase: new current account, signs with that phrase, the phrase is never on disk in plain text', async () => {
  const { E, store, net } = await setup();
  const r = await E.importAccount({ kind: 'phrase', phrase: '  ' + OTHER.toUpperCase() + ' ', name: 'Old wallet' });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.address, OTHER0); assert.equal(r.kind, 'imported-phrase'); assert.equal(r.name, 'Old wallet');
  assert.equal((await E.status()).activeWalletId, r.id, 'the imported account becomes the current one');
  const l = await E.listWallets(); const w = l.find(x => x.id === r.id);
  assert.equal(w.source, 'phrase'); assert.equal(w.canSign, true); assert.equal(w.evmOnly, false); assert.equal(w.path, "m/44'/60'/0'/0/0");
  assert.ok(w.addresses.bitcoin && w.addresses.solana, 'an imported phrase has non-EVM addresses too');
  const disk = JSON.stringify([...store.m.entries()]);
  assert.ok(!disk.includes('abandon abandon'), 'imported phrase must not be on disk');
  assert.ok(store.m.get('tm.keyring').ct, 'keyring is encrypted');
  fund(net, OTHER0); const s = await sendFrom(E, r.id); assert.ok(s.ok, JSON.stringify(s));
  assert.equal(net.sent.at(-1).from, OTHER0, 'signed by the imported phrase');
  const r2 = await E.importAccount({ kind: 'phrase', phrase: OTHER, index: 2 });
  assert.ok(r2.ok); assert.equal(r2.address, OTHER2); assert.equal(r2.name, 'Imported 2');
  assert.equal(Object.keys(JSON.parse(JSON.stringify(store.m.get('tm.keyring')))).length > 0, true);
});

test('import a private key: EVM only, signs with the key; non-EVM networks say so', async () => {
  const { E, net, store } = await setup();
  const r = await E.importAccount({ kind: 'key', key: KEY.slice(2) });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.address, KEY_ADDR); assert.equal(r.kind, 'imported-key'); assert.equal(r.name, 'Key 1');
  const w = (await E.listWallets()).find(x => x.id === r.id); assert.equal(w.evmOnly, true); assert.equal(w.addresses.bitcoin, null); assert.equal(w.path, null);
  assert.ok(!JSON.stringify([...store.m.entries()]).includes(KEY.slice(4, 30)), 'key must not be on disk');
  fund(net, KEY_ADDR); const s = await sendFrom(E, r.id); assert.ok(s.ok, JSON.stringify(s)); assert.equal(net.sent.at(-1).from, KEY_ADDR);
  const b = await E.transferQuote({ walletId: r.id, chain: 'bitcoin', asset: 'BTC', to: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', amount: 0.001 });
  assert.equal(b.code, 'EVM_ONLY');
});

test('watch an address: balances only; send, swap and agents are refused with WATCH_ONLY; nothing is signed', async () => {
  const { E, net } = await setup();
  const r = await E.importAccount({ kind: 'watch', address: WATCH, name: 'Cold' });
  assert.ok(r.ok); assert.equal(r.kind, 'watch'); assert.equal(r.address.toLowerCase(), WATCH);
  const w = (await E.listWallets()).find(x => x.id === r.id); assert.equal(w.canSign, false);
  fund(net, WATCH);
  assert.equal((await E.transferQuote({ walletId: r.id, chain: 'base-sepolia', asset: 'ETH', to: PEER, amount: 0.01 })).code, 'WATCH_ONLY');
  assert.equal((await E.swapQuote({ walletId: r.id, chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: 0.01 })).code, 'WATCH_ONLY');
  assert.equal((await E.createAgent({ name: 'Bot', dailyLine: 10, walletId: r.id })).code, 'WATCH_ONLY');
  assert.equal(net.sent.length, 0);
});

test('import: bad input, duplicates and the wallet\'s own phrase are refused; nothing is added', async () => {
  const { E } = await setup();
  const n0 = (await E.listWallets()).length;
  assert.equal((await E.importAccount({ kind: 'phrase', phrase: 'abandon abandon' })).code, 'BAD_ARG');
  assert.equal((await E.importAccount({ kind: 'phrase', phrase: OTHER.replace('about', 'abandon') })).code, 'BAD_CHECKSUM');
  const bw = await E.importAccount({ kind: 'phrase', phrase: OTHER.replace('about', 'abuot') }); assert.equal(bw.code, 'BAD_ARG'); assert.equal(bw.word, 12);
  assert.equal((await E.importAccount({ kind: 'phrase', phrase: PHRASE })).code, 'MAIN_PHRASE');
  assert.equal((await E.importAccount({ kind: 'key', key: '0x1234' })).code, 'BAD_ARG');
  assert.equal((await E.importAccount({ kind: 'watch', address: '0x12' })).code, 'BAD_ARG');
  assert.equal((await E.importAccount({ kind: 'magic' })).code, 'BAD_ARG');
  assert.equal((await E.listWallets()).length, n0);
  assert.ok((await E.importAccount({ kind: 'key', key: KEY })).ok);
  const d = await E.importAccount({ kind: 'watch', address: KEY_ADDR }); assert.equal(d.code, 'DUPLICATE'); assert.match(d.message, /Key 1/);
  const d0 = await E.importAccount({ kind: 'watch', address: mnemonicToAccount(PHRASE).address }); assert.equal(d0.code, 'DUPLICATE');
});

test('imported keys survive lock, a restart and "Forgot password" with the same main phrase; locked = nothing readable', async () => {
  const { E, net, mk } = await setup();
  const r = await E.importAccount({ kind: 'key', key: KEY }); fund(net, KEY_ADDR);
  await E.lock();
  assert.equal((await E.importAccount({ kind: 'watch', address: WATCH })).code, 'LOCKED');
  const E2 = mk(); assert.ok((await E2.unlock(PW)).ok);
  const s = await sendFrom(E2, r.id); assert.ok(s.ok, JSON.stringify(s)); assert.equal(net.sent.at(-1).from, KEY_ADDR);
  assert.ok((await E2.recoverVault(PHRASE, 'a new password 2')).ok);
  const s2 = await sendFrom(E2, r.id); assert.ok(s2.ok, JSON.stringify(s2)); assert.equal(net.sent.at(-1).from, KEY_ADDR, 'same main phrase reads the keyring again');
});

test('remove: only imported and watch-only accounts; the key leaves the keyring; the current account moves to the main one', async () => {
  const { E, store } = await setup();
  const main = (await E.listWallets())[0];
  assert.equal((await E.removeAccount(main.id)).code, 'NOT_ALLOWED');
  const r = await E.importAccount({ kind: 'key', key: KEY }); const before = JSON.stringify(store.m.get('tm.keyring'));
  assert.ok((await E.removeAccount(r.id)).ok);
  assert.notEqual(JSON.stringify(store.m.get('tm.keyring')), before, 'keyring rewritten without the key');
  assert.equal((await E.status()).activeWalletId, main.id);
  assert.equal((await E.listWallets()).some(x => x.id === r.id), false);
  const again = await E.importAccount({ kind: 'key', key: KEY }); assert.ok(again.ok, 'can be imported again');
  const wa = await E.importAccount({ kind: 'watch', address: WATCH }); assert.ok((await E.removeAccount(wa.id)).ok);
});

test('createWallet still counts only the main phrase: the next index ignores imported accounts', async () => {
  const { E } = await setup();
  assert.ok((await E.importAccount({ kind: 'phrase', phrase: OTHER })).ok);
  const c = await E.createWallet(''); assert.ok(c.ok); assert.equal(c.index, 1); assert.equal(c.address, mnemonicToAccount(PHRASE, { addressIndex: 1 }).address);
});
