// 0.3.0: TIDE priced from Pons (via our server), sends to a token's own contract, and the badge recount queue (bg.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519 } from '@noble/curves/ed25519';
import { TOKENS } from '../src/core/chains.js';
import { createEngine } from '../src/core/engine.js';

const mem = () => { const m = new Map(); return { m, get: async k => (Array.isArray(k) ? Object.fromEntries(k.filter(x => m.has(x)).map(x => [x, m.get(x)])) : m.has(k) ? { [k]: m.get(k) } : {}), set: async o => { for (const [k, v] of Object.entries(o)) m.set(k, v); }, remove: async k => { [].concat(k).forEach(x => m.delete(x)); } }; };
const rpc = { request: async () => '0x0' };
const without = () => { TOKENS.robinhood.splice(0, TOKENS.robinhood.length, ...TOKENS.robinhood.filter(t => t.symbol !== 'TIDE')); };
const PUB = Buffer.from(ed25519.getPublicKey(ed25519.utils.randomPrivateKey())).toString('hex');
const A3 = '0x3333333333333333333333333333333333333333', A4 = '0x4444444444444444444444444444444444444444';
const eng = tidePrice => createEngine({ store: mem(), session: mem(), rpc, nonevm: {}, kdfIterations: 1000, passToken: A3, tidePubKey: PUB, tidePrice });

test('0.3.0 price: the official TIDE gets the Pons dollar price from the server, labelled, no 24h change', async () => {
  without();
  const E = eng(async () => ({ token: A3.toUpperCase().replace('0X', '0x'), usd: 0.0000025, at: 1_765_000_000_000, stale: false }));
  await E.status();
  const p = (await E.getPrices()).prices.robinhood.TIDE;
  assert.deepEqual(p, { usd: 0.0000025, ch24: null, src: 'pons', at: 1_765_000_000_000, stale: false });
  without();
});

test('0.3.0 price: no price for another address, a zero, a broken number, or a failed request', async () => {
  for (const f of [async () => ({ token: A4, usd: 1 }), async () => ({ token: A3, usd: 0 }), async () => ({ token: A3, usd: NaN }), async () => null, async () => { throw new Error('offline'); }]) {
    without(); const E = eng(f); await E.status();
    const p = (await E.getPrices()).prices.robinhood.TIDE;
    assert.equal(p.usd, null, String(f)); assert.notEqual(p.src, 'pons');
  }
  without();
});

test('0.3.0 bg: badge recounts run one at a time and the newest state always wins', async () => {
  const src = fs.readFileSync(new URL('../src/bg.js', import.meta.url), 'utf8');
  const m = src.replace(/\r/g, '').match(/let badgeRun = null, badgeAgain = false;\nfunction badge\(\) \{[\s\S]*?\n\}\n(?=async function badgeOnce)/); assert.ok(m, 'badge queue in bg.js');
  let waiting = 0, shown = null, running = 0, maxRun = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // a recount reads the count, then takes a while to write it (as chrome.action does); the first one is the slowest
  let n = 0;
  const badgeOnce = async () => { running++; maxRun = Math.max(maxRun, running); const v = waiting; await sleep(n++ === 0 ? 40 : 5); shown = v; running--; };
  const badge = new Function('badgeOnce', m[0] + 'return badge;')(badgeOnce);
  const p1 = badge();                       // starts with 0 waiting
  waiting = 1; const p2 = badge();          // a request arrives during the slow recount
  await Promise.all([p1, p2]);
  assert.equal(shown, 1, 'the badge shows the waiting request'); assert.equal(maxRun, 1, 'never two at once');
  waiting = 0; await badge(); assert.equal(shown, 0);
});
