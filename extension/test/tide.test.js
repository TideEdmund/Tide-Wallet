// TIDE in the token list of Robinhood Chain: added at runtime once the address is known (pass.js PASS_TOKEN or the server feed).
// 0.2.9: an address from the server counts only with the owner's offline Ed25519 signature; a new signed address replaces the old entry;
// "Is this TIDE?" (tideCheck) tells the official address from imitations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '@noble/curves/ed25519';
import { TOKENS, TIDE, addRuntimeToken, setOfficialToken, findToken } from '../src/core/chains.js';
import { createEngine } from '../src/core/engine.js';
import { TIDE_SIGN_PUBKEY, tideSigMessage, verifyTideSig, looksLikeTide } from '../src/core/pass.js';

const mem = () => { const m = new Map(); return { m, get: async k => (Array.isArray(k) ? Object.fromEntries(k.filter(x => m.has(x)).map(x => [x, m.get(x)])) : m.has(k) ? { [k]: m.get(k) } : {}), set: async o => { for (const [k, v] of Object.entries(o)) m.set(k, v); }, remove: async k => { for (const x of [].concat(k)) m.delete(x); } }; };
const rpc = { request: async () => '0x0' };
const without = () => { TOKENS.robinhood.splice(0, TOKENS.robinhood.length, ...TOKENS.robinhood.filter(t => t.symbol !== 'TIDE')); };
const hex = b => Buffer.from(b).toString('hex');
const PRIV = ed25519.utils.randomPrivateKey(), PUB = hex(ed25519.getPublicKey(PRIV));
const signed = a => hex(ed25519.sign(new TextEncoder().encode(tideSigMessage(a)), PRIV));
const A3 = '0x3333333333333333333333333333333333333333', A4 = '0x4444444444444444444444444444444444444444', A5 = '0x5555555555555555555555555555555555555555';
const eng = (o = {}) => createEngine({ store: o.store || mem(), session: mem(), rpc: o.rpc || rpc, nonevm: {}, kdfIterations: 1000, passToken: null, tidePubKey: PUB, ...o.opts });

test('TIDE: not in the list while the address is unknown', () => {
  without();
  assert.equal(TOKENS.robinhood.some(t => t.symbol === 'TIDE'), false);
  assert.equal(TIDE.chain, 'robinhood'); assert.equal(TIDE.decimals, 18);
});

test('TIDE: addRuntimeToken adds once, rejects bad or duplicate entries', () => {
  without();
  const a = '0x1111111111111111111111111111111111111111';
  assert.equal(addRuntimeToken('robinhood', { ...TIDE, address: a }), true);
  assert.equal(addRuntimeToken('robinhood', { ...TIDE, address: a }), false, 'same address twice');
  assert.equal(addRuntimeToken('robinhood', { ...TIDE, address: '0x2222222222222222222222222222222222222222' }), false, 'same symbol, other address');
  assert.equal(addRuntimeToken('robinhood', { ...TIDE, symbol: 'X1', address: 'not an address' }), false);
  assert.equal(addRuntimeToken('nowhere', { ...TIDE, address: a }), false);
  assert.equal(findToken('robinhood', a).symbol, 'TIDE');
  without();
});

test('TIDE: setOfficialToken moves the official entry to a new address, never touches an entry it did not make', () => {
  without();
  assert.equal(setOfficialToken('robinhood', { ...TIDE, address: A3 }), true);
  assert.equal(setOfficialToken('robinhood', { ...TIDE, address: A4 }), true);
  const l = TOKENS.robinhood.filter(t => t.symbol === 'TIDE'); assert.equal(l.length, 1); assert.equal(l[0].address, A4); assert.equal(l[0].official, true);
  without(); addRuntimeToken('robinhood', { ...TIDE, address: A3 });            // a TIDE entry not made as official (e.g. a registry token)
  assert.equal(setOfficialToken('robinhood', { ...TIDE, address: A4 }), false, 'a non-official TIDE is not replaced');
  without();
});

test('signature: the built-in key is 32 bytes; only the exact address verifies', () => {
  assert.match(TIDE_SIGN_PUBKEY, /^[0-9a-f]{64}$/);
  const s = signed(A3);
  assert.equal(verifyTideSig(A3, s, PUB), true);
  assert.equal(verifyTideSig(A3.toUpperCase().replace('0X', '0x'), s, PUB), true, 'case of the address does not matter');
  assert.equal(verifyTideSig(A4, s, PUB), false, 'another address');
  assert.equal(verifyTideSig(A3, s.replace(/^./, c => (c === '0' ? '1' : '0')), PUB), false, 'tampered signature');
  assert.equal(verifyTideSig(A3, s), false, 'not signed by the built-in key');
  assert.equal(verifyTideSig(A3, null, PUB), false); assert.equal(verifyTideSig('0xnope', s, PUB), false);
});

test('lookalikes: names that imitate TIDE are caught, ordinary tokens are not', () => {
  for (const [s, n] of [['TIDE', 'Tide'], ['T1DE', 'x'], ['TlDE', 'x'], ['$TIDE', 'x'], ['\u0422IDE', 'x'], ['TIDΕ', 'x'], ['TIDY', 'x'], ['TIDEE', 'x'], ['TW', 'Tide Wallet'], ['TIDEAI', 'x'], ['tide', 'x']]) assert.equal(looksLikeTide(s, n), true, s + ' / ' + n);
  for (const [s, n] of [['USDC', 'USD Coin'], ['WIDE', 'Wide'], ['RIDE', 'Ride'], ['TIED', 'Tied'], ['ETH', 'Ether'], [null, null], ['HOOD', 'Robinhood']]) assert.equal(looksLikeTide(s, n), false, s + ' / ' + n);
});

test('TIDE: the engine adds it from the pass address (opts.passToken) after load, marked official', async () => {
  without();
  const E = eng({ opts: { passToken: A3 } });
  await E.status();
  const t = TOKENS.robinhood.find(x => x.symbol === 'TIDE');
  assert.ok(t, 'TIDE listed'); assert.equal(t.address, A3); assert.equal(t.decimals, 18); assert.equal(t.logo, 'logos/tokens/tide.webp');
  assert.equal((await E.listTokens('robinhood')).find(x => x.symbol === 'TIDE').official, true);
  without();
});

test('TIDE: a server address without a valid signature is ignored (BAD_SIG); a signed one is listed', async () => {
  without();
  const E = eng(); await E.status();
  assert.equal(TOKENS.robinhood.some(t => t.symbol === 'TIDE'), false);
  assert.equal((await E._setPassToken(A4)).code, 'BAD_SIG', 'no signature');
  assert.equal((await E._setPassToken(A4, signed(A5))).code, 'BAD_SIG', 'signature of another address');
  assert.equal(TOKENS.robinhood.some(t => t.symbol === 'TIDE'), false, 'nothing listed');
  assert.equal((await E.getPass()).status, 'soon', 'the pass does not read a fake token');
  assert.equal((await E._setPassToken(A4, signed(A4))).ok, true);
  assert.equal(TOKENS.robinhood.find(x => x.symbol === 'TIDE').address, A4);
  assert.equal((await E._setPassToken('0xnope', signed(A4))).ok, false);
  without();
});

test('TIDE: a new signed address replaces the old one in the list and in the pass (the 0.2.8 list kept the old one)', async () => {
  without();
  const E = eng({ rpc: () => ({ getCode: async () => '0x' }) }); await E.status();
  await E._setPassToken(A4, signed(A4)); await E._setPassToken(A5, signed(A5));
  const l = TOKENS.robinhood.filter(t => t.symbol === 'TIDE'); assert.equal(l.length, 1); assert.equal(l[0].address, A5);
  assert.equal((await E.tideCheck(A5)).official, true); assert.equal((await E.tideCheck(A4)).official, false);
  without();
});

test('TIDE: a stored address that does not verify is dropped on load; a verified one stays', async () => {
  without();
  const bad = mem(); bad.m.set('tm.passToken', A4); bad.m.set('tm.passTokenSig', signed(A5));
  const E1 = eng({ store: bad }); await E1.status();
  assert.equal(TOKENS.robinhood.some(t => t.symbol === 'TIDE'), false); assert.equal(bad.m.get('tm.passToken'), null);
  const good = mem(); good.m.set('tm.passToken', A4); good.m.set('tm.passTokenSig', signed(A4));
  const E2 = eng({ store: good }); await E2.status(); await new Promise(r => setTimeout(r, 0));
  assert.equal(TOKENS.robinhood.find(t => t.symbol === 'TIDE').address, A4);
  without();
});

test('Is this TIDE? official / imitation / other token / no contract / not launched', async () => {
  without();
  const tokens = { [A3.toLowerCase()]: ['T1DE', 'Tide Wallet Token'], [A4.toLowerCase()]: ['USDC', 'USD Coin'] };
  const chainRpc = () => ({ getCode: async ({ address }) => (tokens[address.toLowerCase()] ? '0x6080' : '0x'), readContract: async ({ address, functionName }) => tokens[address.toLowerCase()][functionName === 'symbol' ? 0 : 1] });
  const E0 = eng({ rpc: chainRpc }); await E0.status();
  const pre = await E0.tideCheck(A3); assert.equal(pre.live, false); assert.equal(pre.official, false); assert.equal(pre.lookalike, true);
  const E = eng({ rpc: chainRpc, opts: { passToken: A5 } }); await E.status();
  assert.equal((await E.tideCheck(A5.toLowerCase())).official, true);
  const fake = await E.tideCheck(A3); assert.equal(fake.official, false); assert.equal(fake.lookalike, true); assert.equal(fake.symbol, 'T1DE');
  const other = await E.tideCheck(A4); assert.equal(other.lookalike, false); assert.equal(other.symbol, 'USDC');
  const none = await E.tideCheck('0x' + '9'.repeat(40)); assert.equal(none.contract, false); assert.equal(none.official, false);
  assert.equal((await E.tideCheck('hello')).code, 'BAD_ARG');
  const down = eng({ rpc: () => ({ getCode: async () => { throw new Error('down'); } }), opts: { passToken: A5 } }); await down.status();
  const d = await down.tideCheck(A3); assert.equal(d.official, false); assert.equal(d.rpc, false);
  without();
});
