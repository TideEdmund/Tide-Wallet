// Tests for tide-token.mjs: a fake RPC answers like the Pons contracts (v2 curve, v2 graduated pool, v3 pool, not a Pons token, RPC down).
// Run: node test-tide.mjs
import assert from 'node:assert/strict';
import { encodeAbiParameters } from './lib/evm.mjs';
import { createTideToken } from './tide-token.mjs';
import { tideSig, tideSigMessage, TIDE_SIGN_PUBKEY } from './tide-sig.mjs';
import { generateKeyPairSync, createPublicKey, sign } from 'node:crypto';
import fs from 'node:fs';

const T = '0x1111111111111111111111111111111111111111', CURVE = '0x2222222222222222222222222222222222222222', HOOK3 = '0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc';
const F2 = '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e', F3 = '0x134216de473810945cd63d6c874e7a5c42e64ced', SV = '0xf3334192d15450cdd385c8b70e03f9a6bd9e673b';
const ZERO = '0x0000000000000000000000000000000000000000', E18 = 10n ** 18n;
const enc = (types, vals) => encodeAbiParameters(types.map(type => ({ type })), vals);
const LT = ['address', 'address', 'address', 'address', 'address', 'uint256', 'uint24', 'int24', 'uint16', 'bool', 'uint8', 'uint256', 'uint256', 'uint256', 'bool'];
const launch = (curve, thr, phase, exists = true, pair = ZERO) => enc(LT, [T, curve, ZERO, ZERO, pair, thr, 0, 200, 0, false, phase, 0n, 0n, 0n, exists]);
const USDG = '0x3333333333333333333333333333333333333333', RDDT = '0x4444444444444444444444444444444444444444';
const none = launch(ZERO, 0n, 0, false);

function fakeRpc(world, log = []) {
  return async (url, init) => {
    if (String(url).includes('llama')) return { json: async () => ({ coins: { 'coingecko:ethereum': { price: 2000 } } }) };
    if (world.down) throw new Error('down');
    const { method, params } = JSON.parse(init.body); log.push(method);
    const to = params[0].to.toLowerCase(), d = params[0].data, sel = d.slice(0, 10);
    let r = '0x';
    if (to === T.toLowerCase()) r = { '0x06fdde03': enc(['string'], ['Tide']), '0x95d89b41': enc(['string'], ['TIDE']), '0x313ce567': enc(['uint8'], [18]), '0x18160ddd': enc(['uint256'], [1000000000n * E18]) }[sel];
    else if (to === USDG.toLowerCase() || to === RDDT.toLowerCase()) r = { '0x95d89b41': enc(['string'], [to === USDG.toLowerCase() ? 'USDG' : 'RDDT']), '0x313ce567': enc(['uint8'], [18]) }[sel];
    else if (to === F2 && sel === '0x3cf28b5a') r = world.v2 || none;
    else if (to === F3 && sel === '0x3cf28b5a') r = world.v3 || none;
    else if (to === F3 && sel === '0xc8d5d871') r = enc(['address'], [HOOK3]);
    else if (to === F2 && sel === '0xc8d5d871') r = '0x';                       // v2 factory has no hookOf: default v2 hook
    else if (to === CURVE.toLowerCase()) r = { '0x4f1f58fd': enc(['uint256'], [1050000000000000000n]), '0x8b0bc501': enc(['uint256'], [4200000000000000000n]), '0x808bcddc': enc(['uint256'], [500000000n * E18]),
      '0x0902f1ac': enc(['uint256', 'uint256'], [2n * E18, 1000000000n * E18]) }[sel];
    else if (to === SV && sel === '0xc815641c') r = enc(['uint160', 'int24', 'uint24', 'uint24'], [world.sqrt || 0n, 0, 0, 0]);
    return { json: async () => ({ jsonrpc: '2.0', id: 1, result: r || '0x' }) };
  };
}
let clock = 1000; const now = () => clock;

// 1. no address yet
{ const d = await createTideToken({}, { fetch: fakeRpc({}), now }).get(); assert.equal(d.status, 'soon'); assert.equal(d.chainId, 4663); assert.equal(d.token, undefined); }

// 2. v2, on the curve: progress = raised / threshold, price from the curve reserves
{
  const d = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v2: launch(CURVE, 4200000000000000000n, 0) }), now }).get();
  assert.equal(d.status, 'live'); assert.equal(d.symbol, 'TIDE'); assert.equal(d.stack, 'v2'); assert.equal(d.stage, 'curve'); assert.equal(d.quote, 'ETH');
  assert.equal(d.curve.progress, 0.25); assert.equal(d.curve.raised, 1.05); assert.equal(d.curve.threshold, 4.2);
  assert.ok(Math.abs(d.price - 2e-9) < 1e-15); assert.ok(Math.abs(d.marketCap - 2) < 1e-6); assert.ok(Math.abs(d.marketCapUsd - 4000) < 1e-3);
  assert.equal(d.links.pons, 'https://ponsfamily.com/launchpad/' + T.toLowerCase());
}

// 3. v3: no curve, pool from the first block; ETH is currency0, the token currency1: sqrtP^2 = tokens per ETH
{
  const tokensPerEth = 5n * 10n ** 8n, sqrt = BigInt(Math.round(Math.sqrt(Number(tokensPerEth)) * 2 ** 96));
  const d = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v3: launch(ZERO, 0n, 2), sqrt }), now }).get();
  assert.equal(d.stack, 'v3'); assert.equal(d.stage, 'pool'); assert.equal(d.curve, undefined); assert.equal(d.pool.hook, HOOK3); assert.equal(d.pool.uniswap, 'v4');
  assert.ok(Math.abs(d.price - 2e-9) / 2e-9 < 1e-9, 'price ' + d.price); assert.ok(Math.abs(d.marketCap - 2) < 1e-6);
}

// 4. v2 after graduation: the pool on the default v2 hook
{ const d = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v2: launch(CURVE, 4200000000000000000n, 2), sqrt: 1n << 96n }), now }).get(); assert.equal(d.stack, 'v2'); assert.equal(d.stage, 'pool'); assert.equal(d.pool.hook, '0xE5e702641Ea86F4ae6cC3cDaeD2B886f976Be044'); }

// 5. swept, pool not created yet
{ const d = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v2: launch(CURVE, 4200000000000000000n, 1) }), now }).get(); assert.equal(d.stage, 'graduating'); assert.equal(d.price, undefined); }

// 6. a token neither factory launched: still shown as a token, without launchpad data
{ const d = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({}), now }).get(); assert.equal(d.status, 'live'); assert.equal(d.launchpad, null); assert.equal(d.stage, 'token'); }

// 7. cache: one read per 30 s; RPC down after a good read -> last data marked stale; down from the start -> ok:false
{
  const world = { v2: launch(CURVE, 4200000000000000000n, 0) }, log = [];
  const tt = createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc(world, log), now });
  await tt.get(); const n = log.length; await tt.get(); assert.equal(log.length, n, 'served from cache');
  clock += 31000; world.down = true; const d = await tt.get(); assert.equal(d.stale, true); assert.equal(d.stage, 'curve');
  const fresh = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ down: true }), now }).get(); assert.equal(fresh.ok, false);
}

// 8. a bad address in .env is ignored (status soon), never echoed
{ const d = await createTideToken({ PASS_TOKEN: '0x123' }, { fetch: fakeRpc({}), now }).get(); assert.equal(d.status, 'soon'); }

// 9. 0.2.9: the owner's offline signature is relayed only when it checks; the server holds no private key
{
  const { privateKey } = generateKeyPairSync('ed25519'), pub = Buffer.from(createPublicKey(privateKey).export({ format: 'jwk' }).x, 'base64url').toString('hex');
  const sg = a => sign(null, Buffer.from(tideSigMessage(a), 'utf8'), privateKey).toString('hex');
  assert.deepEqual(tideSig({ PASS_TOKEN: T, PASS_TOKEN_SIG: sg(T) }, pub), { sig: sg(T), ok: true });
  assert.equal(tideSig({ PASS_TOKEN: T.toUpperCase().replace('0X', '0x'), PASS_TOKEN_SIG: sg(T) }, pub).ok, true, 'address case does not matter');
  assert.equal(tideSig({ PASS_TOKEN: T, PASS_TOKEN_SIG: sg(CURVE) }, pub).why, 'bad_sig');
  assert.equal(tideSig({ PASS_TOKEN: T }, pub).why, 'no_sig');
  assert.equal(tideSig({ PASS_TOKEN: T, PASS_TOKEN_SIG: sg(T) }).ok, false, 'a test key is not the built-in key');
  const d = await createTideToken({ PASS_TOKEN: T, PASS_TOKEN_SIG: 'ab'.repeat(64) }, { fetch: fakeRpc({ v2: launch(CURVE, 0n, 0) }), now, quiet: true }).get();
  assert.equal(d.sig, null, 'an invalid signature is not relayed');
  const ext = fs.readFileSync(new URL('../../extension/src/core/pass.js', import.meta.url), 'utf8');
  assert.ok(ext.includes("TIDE_SIGN_PUBKEY = '" + TIDE_SIGN_PUBKEY + "'"), 'server and extension use the same public key');
  assert.ok(ext.includes(tideSigMessage('X').split('address:')[0].replace(/\n/g, '\\n')), 'same message format as the extension');
}

// 10. A2 finding: Pons pairs with other tokens too (USDG, stock tokens). USD stablecoin = 1:1; any other pair: no USD figure, never a guess
{
  const g = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v2: launch(CURVE, 4200000000000000000n, 0, true, USDG) }), now, quiet: true }).get();
  assert.equal(g.quote, 'USDG'); assert.ok(Math.abs(g.marketCapUsd - g.marketCap) < 1e-9, 'USDG 1:1');
  const r = await createTideToken({ PASS_TOKEN: T }, { fetch: fakeRpc({ v2: launch(CURVE, 4200000000000000000n, 0, true, RDDT) }), now, quiet: true }).get();
  assert.equal(r.quote, 'RDDT'); assert.equal(r.marketCapUsd, undefined, 'no USD for a stock-token pair');
}

console.log('tide token: 10 groups passed');
