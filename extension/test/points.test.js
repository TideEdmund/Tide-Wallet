// Tide Points in the wallet engine: the signed link message, watch-only refusal, the level from our server merged into the perks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverMessageAddress } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { pointsMessage, perksFor } from '../src/core/pass.js';

const PHRASE = 'test test test test test test test test test test test junk', ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => { for (const k of [].concat(ks)) m.delete(k); } }; }
async function setup() {
  const store = mem(), session = mem(), rpc = () => ({ getChainId: async () => 1, getBalance: async () => 0n, readContract: async () => 0n });
  const mk = () => createEngine({ store, session, rpc, now: () => 1_765_000_000_000, kdfIterations: 1000, passToken: null });
  const E = mk(); assert.ok((await E.importVault(PHRASE, 'correct horse 1')).ok); return { E, mk, store };
}

test('pointsProof: the exact server message, signed by the current account; another account by id; watch-only refused', async () => {
  const { E } = await setup();
  const r = await E.pointsProof(); assert.ok(r.ok); assert.equal(r.address, ADDR0);
  assert.match(r.message, /^Tide Points\nLink this address to Tide Points\.\nThis is not a transaction and costs nothing\.\nAddress: 0x[0-9a-fA-F]{40}\nTime: .+\nNonce: [0-9a-f]{24}$/);
  assert.equal(r.message, pointsMessage(ADDR0, 1_765_000_000_000, r.message.split('Nonce: ')[1]));
  assert.equal(await recoverMessageAddress({ message: r.message, signature: r.signature }), ADDR0);
  const w2 = await E.createWallet('Two'); const r2 = await E.pointsProof(w2.id); assert.equal(r2.address, w2.address);
  const wa = await E.importAccount({ kind: 'watch', address: '0x' + '5a'.repeat(20) }); assert.equal((await E.pointsProof(wa.id)).code, 'WATCH_ONLY');
  await E.lock(); assert.equal((await E.pointsProof()).code, 'LOCKED');
});

test('points level from the server: stored, merged into the perks with the TIDE tier, survives a restart, never boosts the chat', async () => {
  const { E, mk } = await setup();
  let p = await E.getPass(); assert.equal(p.status, 'soon'); assert.equal(p.points.level, 0); assert.equal(p.perks.badge, false); assert.deepEqual(p.points.levels.map(x => x.min), [500, 2000]);
  await E._setPointsLevel(1); p = await E.getPass(); assert.equal(p.points.level, 1); assert.equal(p.perks.badge, true); assert.ok(p.perks.themes.includes('abyss')); assert.equal(p.perks.chatBoost, 0); assert.equal(p.perks.vote, true); assert.equal(p.perks.early, false);
  await E._setPointsLevel(2); assert.equal((await mk().getPass()).perks.early, true, 'stored');
  await E._setPointsLevel(9); assert.equal((await E.getPass()).points.level, 0, 'out of range = 0');
  assert.deepEqual(perksFor('current', 2).themes.sort(), ['abyss', 'coral', 'tide'].sort()); assert.equal(perksFor('current', 2).chatBoost, 2, 'TIDE tier keeps its chat perk');
});
