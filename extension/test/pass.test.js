// Tide Pass: tiers from the TIDE share of supply on Robinhood Chain, perks, the opt-in proof message.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverMessageAddress } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { TIERS, BASE_PERKS, perksOf, tierOf, proofMessage, PASS_TOKEN, PASS_CHAIN, tideSigMessage } from '../src/core/pass.js';
import { ed25519 } from '@noble/curves/ed25519';
import { PANEL_METHODS } from '../src/core/methods.js';

const PHRASE = 'test test test test test test test test test test test junk';
const ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const PW = 'correct horse 1';
const TOKEN = '0x' + '7e'.repeat(20);
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
// fake Robinhood Chain: TIDE with 18 decimals, 1e9 supply; balances by address
function tideNet() {
  const net = { bal: {}, calls: 0, down: false, chains: new Set() };
  const SUPPLY = 1000000000n * 10n ** 18n;
  const rpc = c => ({
    getChainId: async () => c.chainId, getBalance: async () => 0n,
    readContract: async ({ address, functionName, args }) => {
      net.chains.add(c.id); if (net.down) throw new Error('rpc down');
      if (String(address).toLowerCase() !== TOKEN.toLowerCase()) return 0n;
      net.calls++;
      return functionName === 'totalSupply' ? SUPPLY : functionName === 'decimals' ? 18 : net.bal[String(args[0]).toLowerCase()] ?? 0n;
    }
  });
  return { net, rpc };
}
async function eng(o = {}) {
  const { net, rpc } = tideNet(); let t = Date.parse('2026-12-08T12:00:00Z');
  const E = createEngine({ store: mem(), session: mem(), rpc, nonevm: {}, kdfIterations: 1000, now: () => t, ...(o.noToken ? {} : { passToken: 'token' in o ? o.token : TOKEN }), tidePubKey: SIGN.pub });
  await E.ready; await E.importVault(PHRASE, PW);
  return { E, net, tick: ms => { t += ms; } };
}
// the owner's offline key, a test copy: the feed address counts only when signed (pass.js verifyTideSig)
const SIGN = (() => { const k = ed25519.utils.randomPrivateKey(), hx = b => Buffer.from(b).toString('hex'); const f = a => hx(ed25519.sign(new TextEncoder().encode(tideSigMessage(a)), k)); f.pub = hx(ed25519.getPublicKey(k)); return f; })();
const tok = n => BigInt(Math.round(n * 1e6)) * 10n ** 12n;   // n TIDE -> raw

test('pass.js: thresholds, perks only add, the token is not live yet', () => {
  assert.equal(PASS_TOKEN, null, 'no TIDE address before launch'); assert.equal(PASS_CHAIN, 'robinhood');
  assert.deepEqual(TIERS.map(t => [t.id, t.minPct]), [['ripple', 0.01], ['current', 0.1], ['tide', 0.5]]);
  const S = 1000000000n;
  assert.equal(tierOf(0n, S).tier, null); assert.equal(tierOf(99999n, S).tier, null);
  assert.equal(tierOf(100000n, S).tier, 'ripple'); assert.equal(tierOf(1000000n, S).tier, 'current'); assert.equal(tierOf(8000000n, S).tier, 'tide');
  assert.equal(tierOf(8000000n, S).pct, 0.8); assert.equal(tierOf(8000000n, S).next, null);
  assert.equal(tierOf(2300000n, S).next, 'tide'); assert.equal(tierOf(2300000n, S).toNextPct, 0.27);
  assert.equal(tierOf(5n, 0n).tier, null, 'no supply: no tier');
  for (const t of TIERS) for (const k of ['openPerAgent', 'sessionHours']) assert.ok(t.perks[k] >= BASE_PERKS[k], t.id + ' ' + k + ' never below today');
  for (const t of TIERS) for (const th of BASE_PERKS.themes) assert.ok(t.perks.themes.includes(th));
  assert.deepEqual(perksOf(null), BASE_PERKS); assert.equal(perksOf('tide').vote, true); assert.equal(perksOf('current').vote, false);
  assert.ok(PANEL_METHODS.has('getPass')); assert.ok(!PANEL_METHODS.has('passProof'), 'the proof is signed only through bg.js (Link pass)'); assert.ok(!PANEL_METHODS.has('_setPassToken'));
});

test('getPass: soon without a token; reads all own accounts on Robinhood Chain; caches 10 min; refresh re-reads', async () => {
  const s = await eng({ token: null }); const p0 = await s.E.getPass();
  assert.equal(p0.status, 'soon'); assert.equal(p0.tier, null); assert.deepEqual(p0.perks, BASE_PERKS); assert.equal(s.net.calls, 0, 'no chain reads before launch');
  const { E, net, tick } = await eng(); await E.createWallet('Second');
  const ws = await E.listWallets(), a1 = ws.find(w => w.name === 'Second').address;
  net.bal[ADDR0.toLowerCase()] = tok(1500000); net.bal[a1.toLowerCase()] = tok(900000);   // 0.15% + 0.09% = 0.24% -> Current
  let p = await E.getPass();
  assert.equal(p.status, 'ok'); assert.equal(p.tier, 'current'); assert.equal(p.pct, 0.24); assert.equal(p.next, 'tide'); assert.equal(p.perks.openPerAgent, 40); assert.equal(p.linkable, true);
  assert.deepEqual([...net.chains], ['robinhood'], 'only Robinhood Chain is read');
  const n = net.calls; net.bal[ADDR0.toLowerCase()] = tok(9000000);
  p = await E.getPass(); assert.equal(net.calls, n, 'cached'); assert.equal(p.tier, 'current');
  p = await E.getPass({ refresh: true }); assert.equal(p.tier, 'tide'); assert.equal(p.pct, 0.99);
  tick(11 * 60000); net.bal[ADDR0.toLowerCase()] = 0n; net.bal[a1.toLowerCase()] = 0n; p = await E.getPass(); assert.equal(p.tier, null, 'after 10 min the chain is read again');
  net.down = true; tick(11 * 60000); p = await E.getPass(); assert.equal(p.status, 'ok'); assert.equal(p.stale, true, 'chain down: the last read, marked stale');
});

test('perks: open plans per agent and the trading-session cap follow the tier; base users keep today’s limits', async () => {
  const { E, net } = await eng();
  net.bal[ADDR0.toLowerCase()] = tok(8000000); const p = await E.getPass(); assert.equal(p.tier, 'tide');
  assert.equal(p.perks.sessionHours, 72); assert.equal(p.perks.openPerAgent, 60);
  // hours 1/4/8 stay the only fixed choices; the cap applies to "until the plan ends"
  assert.equal((await E.startTradeSession({ password: PW, hours: 48 })).code, 'BAD_ARG');
});

test('passProof: signs the exact proof text with the holding account; nothing without a tier or when locked', async () => {
  const { E, net } = await eng();
  assert.equal((await E.passProof()).code, 'NO_PASS');
  net.bal[ADDR0.toLowerCase()] = tok(200000); await E.getPass({ refresh: true });
  const r = await E.passProof(); assert.equal(r.ok, true); assert.equal(r.address, ADDR0);
  assert.ok(r.message.startsWith('Tide Pass\n')); assert.match(r.message, /This is not a transaction/);
  assert.equal(await recoverMessageAddress({ message: r.message, signature: r.signature }), ADDR0);
  assert.equal(r.message, proofMessage(ADDR0, Date.parse('2026-12-08T12:00:00Z'), r.message.split('Nonce: ')[1]));
  await E.lock(); assert.equal((await E.passProof()).code, 'LOCKED');
});

test('_setPassToken (bg.js, from the server feed): only while pass.js has no token; a bad address is ignored', async () => {
  const s = await eng({ noToken: true });                               // no opts.passToken: PASS_TOKEN (null) applies
  assert.equal((await s.E.getPass()).status, 'soon');
  assert.equal((await s.E._setPassToken('not an address')).ok, false);
  assert.equal((await s.E._setPassToken(TOKEN)).code, 'BAD_SIG', '0.2.9: no signature, no token');
  assert.equal((await s.E.getPass()).status, 'soon');
  assert.equal((await s.E._setPassToken(TOKEN, SIGN(TOKEN))).ok, true);
  s.net.bal[ADDR0.toLowerCase()] = tok(100000);
  const p = await s.E.getPass(); assert.equal(p.status, 'ok'); assert.equal(p.tier, 'ripple');
});

test('A2 (0.2.9): a watch-only address never counts toward the tier, even when it holds a lot of TIDE', async () => {
  const { E, net } = await eng();
  const WHALE = '0x' + 'c1'.repeat(20);
  const w = await E.importAccount({ kind: 'watch', address: WHALE, name: 'Whale' }); assert.ok(w.ok || w.id, JSON.stringify(w));
  net.bal[WHALE] = tok(50000000);                                        // 5% of supply on someone else's address
  let p = await E.getPass({ refresh: true }); assert.equal(p.tier, null, 'no tier from a watched address'); assert.equal(p.linkable, false);
  net.bal[ADDR0.toLowerCase()] = tok(200000);                            // 0.02% on our own account -> Ripple
  p = await E.getPass({ refresh: true }); assert.equal(p.tier, 'ripple'); assert.equal(p.pct, 0.02);
});
