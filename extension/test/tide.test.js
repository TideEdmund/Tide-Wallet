// TIDE in the token list of Robinhood Chain: added at runtime once the address is known (pass.js PASS_TOKEN or the server feed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOKENS, TIDE, addRuntimeToken, findToken } from '../src/core/chains.js';
import { createEngine } from '../src/core/engine.js';

const mem = () => { const m = new Map(); return { get: async k => (Array.isArray(k) ? Object.fromEntries(k.filter(x => m.has(x)).map(x => [x, m.get(x)])) : m.has(k) ? { [k]: m.get(k) } : {}), set: async o => { for (const [k, v] of Object.entries(o)) m.set(k, v); }, remove: async k => { for (const x of [].concat(k)) m.delete(x); } }; };
const rpc = { request: async () => '0x0' };
const without = () => { TOKENS.robinhood.splice(0, TOKENS.robinhood.length, ...TOKENS.robinhood.filter(t => t.symbol !== 'TIDE')); };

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

test('TIDE: the engine adds it from the pass address (opts.passToken) after load', async () => {
  without();
  const a = '0x3333333333333333333333333333333333333333';
  const E = createEngine({ store: mem(), session: mem(), rpc, nonevm: {}, kdfIterations: 1000, passToken: a });
  await E.status();
  const t = TOKENS.robinhood.find(x => x.symbol === 'TIDE');
  assert.ok(t, 'TIDE listed'); assert.equal(t.address, a); assert.equal(t.decimals, 18); assert.equal(t.logo, 'logos/tokens/tide.webp');
  without();
});

test('TIDE: the address announced by the server feed adds it (when pass.js has none)', async () => {
  without();
  const E = createEngine({ store: mem(), session: mem(), rpc, nonevm: {}, kdfIterations: 1000, passToken: null });
  await E.status();
  assert.equal(TOKENS.robinhood.some(t => t.symbol === 'TIDE'), false);
  const r = await E._setPassToken('0x4444444444444444444444444444444444444444');
  assert.equal(r.ok, true);
  assert.equal(TOKENS.robinhood.find(x => x.symbol === 'TIDE').address, '0x4444444444444444444444444444444444444444');
  assert.equal((await E._setPassToken('0xnope')).ok, false);
  without();
});
