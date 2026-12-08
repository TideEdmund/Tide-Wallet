// "Run without me" trading session: a key lease only for accounts with running plans / orders, no phrase.
// Auto-lock erases the phrase, the lease lives until its end (at most 24 h); tradeTick with the wallet locked executes only covered items.
// No network: a fake RPC as in trading.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverTransactionAddress, parseUnits, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { createEngine, SESSION_MAX_MS } from '../src/core/engine.js';
import { DEX } from '../src/core/chains.js';

const PHRASE = 'test test test test test test test test test test test junk', ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PW = 'correct horse 1';
const PEER = '0x' + 'ab'.repeat(20), SITE = 'https://agent.example';
const PRICE = { 500: 3000n, 3000: 3100n, 10000: 2900n };
function quoteOut(c, tin, raw, fee) {
  const weth = tin.toLowerCase() === DEX[c.id].weth.toLowerCase();
  if (weth) { const o = raw * PRICE[fee] / 10n ** 12n; return o - o * raw / (10n ** 21n); }
  const o = raw * 10n ** 12n / PRICE[fee]; return o - o * raw / (10n ** 10n);
}
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
function chain() {
  const net = { eth: {}, usdc: {}, allow: {}, sent: [] };
  const rpc = c => ({
    getChainId: async () => c.chainId,
    getBalance: async ({ address }) => net.eth[c.id + address.toLowerCase()] ?? 0n,
    readContract: async ({ functionName, args }) => functionName === 'allowance' ? (net.allow[c.id + args[0].toLowerCase()] ?? 0n) : (net.usdc[c.id + args[0].toLowerCase()] ?? 0n),
    simulateContract: async ({ args }) => { const q = args[0]; return { result: [quoteOut(c, q.tokenIn, q.amountIn, q.fee), 0n, 0, 0n] }; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async ({ data }) => (data ? 60000n : 21000n),
    getTransactionCount: async () => net.sent.filter(s => s.chain === c.id).length,
    sendRawTransaction: async ({ serializedTransaction }) => { const tx = parseTransaction(serializedTransaction); const from = await recoverTransactionAddress({ serializedTransaction }); net.sent.push({ chain: c.id, tx, from }); return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }),
    getTransactionReceipt: async () => ({ status: 'success' })
  });
  return { net, rpc };
}
const fund = (net, addr, eth, usdc) => { net.eth['base-sepolia' + addr.toLowerCase()] = parseEther(String(eth)); net.usdc['base-sepolia' + addr.toLowerCase()] = parseUnits(String(usdc), 6); };
const swapsSent = net => net.sent.filter(s => s.tx.to && s.tx.to.toLowerCase() === DEX['base-sepolia'].router.toLowerCase());
const dca = (x = {}) => ({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 300 }, budget: 100, source: 'pool quote', what: 'DCA', ...x });
async function setup(o = {}) {
  const store = mem(), session = mem(), { net, rpc } = chain(); let t = Date.UTC(2026, 10, 25, 10, 0, 0);
  const ref = o.ref || {};
  const mk = () => createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000, refPrices: ref });
  const E = mk();
  await E.importVault(PHRASE, PW); await E.setAutolock(60); fund(net, ADDR0, 0.01, 100);
  const r = await E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }], canSwap: true });
  await E.allowSite(SITE); const c = await E.siteConnect(SITE, { name: 'bot' }); assert.ok((await E.approveConnect(c.requestId, { agentId: r.id })).ok);
  const ev = []; E.on('session', d => ev.push(d));
  return { E, net, store, session, ref, id: r.id, ev, mk, clock: { add: ms => { t += ms; }, get: () => t } };
}
async function running(T, x) { const p = await T.E.sitePlan(SITE, dca(x)); assert.equal(p.verdict, 'needs_approval', JSON.stringify(p)); assert.ok((await T.E.approvePlan(p.planId)).ok); return p.planId; }

test('session start: password checked against the vault; length 1/4/8 h or until the plan ends; nothing to cover is refused', async () => {
  const T = await setup();
  assert.equal((await T.E.startTradeSession({ password: PW, hours: 1 })).code, 'NOTHING', 'no running plan or order: nothing to cover');
  await running(T);
  const bad = await T.E.startTradeSession({ password: 'wrong password', hours: 1 });
  assert.equal(bad.code, 'BAD_PASSWORD'); assert.match(bad.message, /No session started/);
  assert.equal((await T.E.startTradeSession({ password: PW, hours: 2 })).code, 'BAD_ARG');
  assert.equal((await T.E.startTradeSession({ password: PW, hours: 48 })).code, 'BAD_ARG', 'no way past the 24 h cap');
  assert.equal((await T.E.startTradeSession({ password: PW })).code, 'BAD_ARG');
  assert.equal(T.session.m.has('tm.lease'), false);
  const r = await T.E.startTradeSession({ password: PW, hours: 8 });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.until, T.clock.get() + 8 * 3600000); assert.equal(r.accounts, 1); assert.equal(r.items, 1);
  assert.deepEqual(T.E.getState().tradeSession, { active: true, until: r.until, accounts: 1, items: 1 });
  assert.ok((await T.E.getActivity()).some(a => /Trading session started/.test(a.title)));
});

test('24 h cap: "until the plan ends" with no end date stops at 24 h; with an end date, at that date', async () => {
  const T = await setup();
  await running(T);
  const r = await T.E.startTradeSession({ password: PW, untilPlan: true });
  assert.equal(r.until, T.clock.get() + SESSION_MAX_MS);
  await T.E.stopTradeSession();
  const T2 = await setup();
  await running(T2, { until: T2.clock.get() + 3 * 3600000 });
  const r2 = await T2.E.startTradeSession({ password: PW, untilPlan: true });
  assert.equal(r2.until, T2.clock.get() + 3 * 3600000);
  const T3 = await setup();
  await running(T3, { until: T3.clock.get() + 300 * 86400000 });
  assert.equal((await T3.E.startTradeSession({ password: PW, untilPlan: true })).until, T3.clock.get() + SESSION_MAX_MS, 'a plan for months still gets at most 24 h');
});

test('lease: no recovery phrase anywhere, only the key of the account with a running plan; state has no keys', async () => {
  const T = await setup();
  await T.E.createWallet('Spare');                                            // second account without agents: its key is not in the lease
  await running(T);
  await T.E.startTradeSession({ password: PW, hours: 4 });
  const L = T.session.m.get('tm.lease'), raw = JSON.stringify(L);
  assert.deepEqual(Object.keys(L.keys), ['w1'], 'only the account of the agent with a running plan');
  assert.equal(privateKeyToAccount(L.keys.w1).address, ADDR0, 'the key signs as that account');
  assert.ok(!raw.includes('test test') && !raw.includes('junk'), 'no recovery phrase words in the lease');
  assert.ok(!raw.includes(PW), 'no password in the lease');
  assert.ok(!raw.includes('"m"'));
  const st = JSON.stringify(T.E.getState()), view = JSON.stringify(await T.E.tradeSessionStatus());
  assert.ok(!st.includes(L.keys.w1.slice(2, 20)) && !view.includes(L.keys.w1.slice(2, 20)), 'state and status carry no key');
  assert.ok(!JSON.stringify(await T.E.listPlans()).includes(L.keys.w1.slice(2, 20)));
  const mark = T.store.m.get('tm.leaseMark'); assert.ok(mark && !JSON.stringify(mark).includes(L.keys.w1.slice(2, 20)), 'the local mark has no key');
});

test('locked + lease: tradeTick runs the covered step with the lease key; a plan approved after the start waits; auto-lock wipes the phrase, not the lease', async () => {
  const T = await setup();
  const p1 = await running(T);
  await T.E._tradeTick(); assert.equal(swapsSent(T.net).length, 1, 'first step while unlocked');
  assert.ok((await T.E.startTradeSession({ password: PW, hours: 4 })).ok);
  const p2 = await running(T, { what: 'new plan' });                          // approved AFTER the start: the lease does not cover it
  T.clock.add(61 * 60000);                                                    // auto-lock 60 min
  assert.equal((await T.E.status()).locked, true, 'auto-lock happened');
  assert.equal(T.session.m.has('tm.secret'), false, 'the phrase is wiped'); assert.ok(T.session.m.has('tm.lease'), 'the lease survives');
  const r = await T.E._tradeTick();
  assert.equal(r.session, true); assert.equal(r.plans, 1); assert.equal(r.waiting, 1, 'the new plan waits for the owner');
  const sent = swapsSent(T.net); assert.equal(sent.length, 2, 'one covered step while locked'); assert.equal(sent[1].from, ADDR0, 'signed by the lease key of that account');
  const pls = Object.fromEntries((await (async () => { await T.E.unlock(PW); const l = await T.E.listPlans(); await T.E.lock(); return l; })()).map(x => [x.id, x]));
  assert.equal(pls[p1].runs, 2); assert.equal(pls[p2].runs, 0); assert.equal(pls[p1].inSession, true); assert.equal(pls[p2].inSession, false);
  assert.ok(T.ev.some(e => e.event === 'step' && e.id === p1 && e.locked === true), 'a session step event (notification)');
  assert.equal(T.E.getState().tradeSession.active, true);
});

test('lease never opens the wallet: user actions stay LOCKED while the session runs', async () => {
  const T = await setup();
  const p1 = await running(T);
  await T.E.startTradeSession({ password: PW, hours: 4 });
  const p = await T.E.sitePlan(SITE, dca({ what: 'waiting' }));
  await T.E.lock();
  const L = 'LOCKED';
  assert.equal((await T.E.getBalances()).code, L);
  assert.equal((await T.E.transferQuote({ chain: 'base-sepolia', asset: 'USDC', amount: 1, to: PEER })).code, L);
  assert.equal((await T.E.swapQuote({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1 })).code, L);
  assert.equal((await T.E.approvePlan(p.planId)).code, L, 'approving a new plan needs the password');
  assert.equal((await T.E.resumePlan(p1)).code, L);
  assert.equal((await T.E.createAgent({ name: 'x', dailyLine: 5, approveAbove: 1, chains: ['base-sepolia'] })).code, L);
  assert.equal((await T.E.updateAgent(T.id, { dailyLine: 500 })).code, L, 'no rails change');
  assert.equal((await T.E.listPlans()).code, L);
  assert.equal((await T.E.allowSite('https://new.example')).code, L, 'no new site');
  assert.equal((await T.E.agentSwap({ agentId: T.id, chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 'x' })).code, L);
  assert.equal((await T.E.sitePlan(SITE, dca())).code, L, 'agent sites see a locked wallet');
  assert.equal((await T.E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 1, source: 'x' })).code, L);
  assert.equal((await T.E.revealPhrase('wrong')).code, 'BAD_PASSWORD', 'export still needs the password');
  assert.equal(T.E.getState().locked, true);
});

test('session ends: time is up — keys wiped, nothing runs locked, plans wait and catch up once after unlock', async () => {
  const T = await setup();
  const p1 = await running(T); await T.E._tradeTick();
  await T.E.startTradeSession({ password: PW, hours: 1 }); await T.E.lock();
  T.clock.add(61 * 60000);
  const r = await T.E._tradeTick();
  assert.equal(r.locked, true); assert.equal(swapsSent(T.net).length, 1);
  assert.equal(T.session.m.has('tm.lease'), false); assert.equal(T.E.getState().tradeSession.active, false);
  assert.ok(T.ev.some(e => e.event === 'ended' && e.reason === 'until'));
  await T.E.unlock(PW);
  assert.ok((await T.E.getActivity()).some(a => /Trading session ended/.test(a.title) && /time is up/.test(a.detail)));
  await T.E._tradeTick(); assert.equal(swapsSent(T.net).length, 2, 'after unlock: one catch-up step');
  assert.equal((await T.E.listPlans()).find(x => x.id === p1).status, 'active');
});

test('session ends: explicit End (no password, works locked) and Stop all', async () => {
  const T = await setup();
  await running(T); await T.E._tradeTick();
  await T.E.startTradeSession({ password: PW, hours: 4 }); await T.E.lock();
  const e = await T.E.stopTradeSession(); assert.ok(e.ok && e.ended);
  assert.equal(T.session.m.has('tm.lease'), false); assert.equal(T.store.m.has('tm.leaseMark'), false);
  T.clock.add(301000); assert.equal((await T.E._tradeTick()).locked, true); assert.equal(swapsSent(T.net).length, 1);
  assert.deepEqual(await T.E.stopTradeSession(), { ok: true, ended: false });
  await T.E.unlock(PW); assert.ok((await T.E.startTradeSession({ password: PW, hours: 4 })).ok);
  const s = await T.E.stopAllAgents(); assert.ok(s.ok);
  assert.equal(T.E.getState().tradeSession.active, false); assert.ok(T.ev.some(x => x.event === 'ended' && x.reason === 'stop_all'));
  await T.E.lock(); T.clock.add(301000); assert.equal((await T.E._tradeTick()).locked, true); assert.equal(swapsSent(T.net).length, 1, 'nothing runs after Stop all');
});

test('session ends when every covered item is done; a plan pausing itself after 3 refusals ends it too', async () => {
  const T = await setup();
  await running(T, { maxRuns: 2 }); await T.E._tradeTick();
  await T.E.startTradeSession({ password: PW, hours: 4 }); await T.E.lock();
  T.clock.add(301000); await T.E._tradeTick();
  assert.equal(swapsSent(T.net).length, 2);
  assert.equal(T.E.getState().tradeSession.active, false, 'plan completed (2 runs): nothing left to cover');
  assert.ok(T.ev.some(x => x.event === 'ended' && x.reason === 'done'));

  const U = await setup();
  const p = await running(U); await U.E._tradeTick();
  await U.E.updateAgent(U.id, { tradeDailyUsd: 6 });                         // the next steps hit <buoy> TRADE_VOLUME_REACHED
  await U.E.startTradeSession({ password: PW, hours: 4 }); await U.E.lock();
  for (let i = 0; i < 3; i++) { U.clock.add(301000); await U.E._tradeTick(); }
  assert.equal(swapsSent(U.net).length, 1, 'rails apply exactly as before');
  assert.equal(U.E.getState().tradeSession.active, false);
  assert.ok(U.ev.some(x => x.event === 'ended' && x.reason === 'refusals'));
  assert.equal(U.ev.filter(x => x.event === 'refused' && x.id === p).length, 1, 'one notification for the same refusal in a row');
  assert.ok(U.ev.some(x => x.event === 'ended' && x.refusals === 3), 'all three refusals are counted');
  await U.E.unlock(PW); assert.equal((await U.E.listPlans())[0].status, 'paused');
});

test('two covered agents on two accounts: one is killed, the other keeps trading; the killed agent account key is wiped at once', async () => {
  const T = await setup();
  await T.E.createWallet('Second');
  const r2 = await T.E.createAgent({ name: 'second', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], canSwap: true, walletId: 'w2' });
  const OTHER = 'https://other.example'; await T.E.allowSite(OTHER); const c = await T.E.siteConnect(OTHER, { name: 'b2' }); await T.E.approveConnect(c.requestId, { agentId: r2.id });
  const a2 = (await T.E.listAgents()).find(a => a.id === r2.id); assert.equal(a2.walletId, 'w2');
  const p1 = await running(T);
  const q = await T.E.sitePlan(OTHER, dca()); await T.E.approvePlan(q.planId);
  await T.E.startTradeSession({ password: PW, hours: 4 });
  const keys = Object.keys(T.session.m.get('tm.lease').keys).sort();
  assert.deepEqual(keys, ['w1', 'w2'], 'both accounts with running plans, nothing else');
  await T.E.killAgent(r2.id); await T.E.lock();
  await T.E._tradeTick();
  assert.equal(T.E.getState().tradeSession.active, true, 'the other agent keeps its session');
  assert.deepEqual(Object.keys(T.session.m.get('tm.lease').keys), ['w1'], 'the killed agent account key is gone');
  assert.ok(swapsSent(T.net).some(s => s.from === ADDR0));
  assert.ok(p1);
});

test('service worker restart keeps the session (memory is the session store); a browser restart ends it with a note', async () => {
  const T = await setup();
  await running(T); await T.E._tradeTick();
  await T.E.startTradeSession({ password: PW, hours: 4 }); await T.E.lock();
  const E2 = T.mk(); await E2.ready;                                         // the service worker restarted: same session memory
  T.clock.add(301000);
  const r = await E2._tradeTick(); assert.equal(r.session, true); assert.equal(r.plans, 1); assert.equal(swapsSent(T.net).length, 2);
  assert.equal((await E2.status()).tradeSession.active, true);
  T.session.m.clear();                                                       // the browser was closed: chrome.storage.session is empty
  const E3 = T.mk(); await E3.ready; T.clock.add(301000);
  assert.equal((await E3._tradeTick()).locked, true); assert.equal(swapsSent(T.net).length, 2);
  await E3.unlock(PW); assert.ok((await E3.getActivity()).some(a => /Trading session ended/.test(a.title) && /browser was closed/.test(a.detail)));
});

test('drawdown stop of the only covered agent while locked ends the session; the agent stays paused for the owner', async () => {
  const T = await setup({ ref: { ETH: { usd: 3000, ch24: 0 } } });
  T.net.eth['base-sepolia' + ADDR0.toLowerCase()] = parseEther('0.05');
  await T.E.updateAgent(T.id, { drawdownPct: 5, deviationPct: 10 });
  await running(T); await T.E._tradeTick(); assert.equal(swapsSent(T.net).length, 1);
  await T.E.startTradeSession({ password: PW, hours: 4 }); await T.E.lock();
  T.ref.ETH = { usd: 2400, ch24: -20 };                                     // ETH −20 % over 24 h: the agent portfolio drops more than 5 %
  T.clock.add(301000); await T.E._tradeTick();
  assert.equal(swapsSent(T.net).length, 1, 'no swap after the drawdown stop');
  assert.equal(T.E.getState().tradeSession.active, false);
  assert.ok(T.ev.some(x => x.event === 'ended' && x.reason === 'drawdown'), JSON.stringify(T.ev));
  await T.E.unlock(PW); assert.equal((await T.E.listAgents())[0].pausedBy, 'drawdown');
});
