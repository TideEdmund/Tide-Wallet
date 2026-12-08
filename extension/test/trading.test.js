// Agent trading: trading rails, plans (one approval, each step through the rails), orders (trigger, price deviation, expiry), FIFO P&L.
// No network: a fake RPC as in engine.test.js (pool prices by fee tier); reference prices are a host snapshot (refPrices, as in the demo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverTransactionAddress, decodeFunctionData, erc20Abi, parseUnits, parseEther } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { DEX } from '../src/core/chains.js';
import { fifoPnl, cleanPlan, cleanOrder, nextAfter, orderHit, deviationPct, drawdownOf, refuseWithoutRef, cleanTradeFields, pairAllowed, TRADE_TEMPLATES } from '../src/core/trading.js';

const PRICE = { 500: 3000n, 3000: 3100n, 10000: 2900n };   // USDC per ETH by tier: selling ETH is best at 3100, buying at 2900
function quoteOut(c, tin, raw, fee) {
  const weth = tin.toLowerCase() === DEX[c.id].weth.toLowerCase();
  if (weth) { const o = raw * PRICE[fee] / 10n ** 12n; return o - o * raw / (10n ** 21n); }
  const o = raw * 10n ** 12n / PRICE[fee]; return o - o * raw / (10n ** 10n);
}
const PHRASE = 'test test test test test test test test test test test junk', ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PW = 'correct horse 1';
const PEER = '0x' + 'ab'.repeat(20), PEER2 = '0x' + 'cd'.repeat(20), SITE = 'https://agent.example', OTHER = 'https://other.example';
function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
function chain() {
  const net = { eth: {}, usdc: {}, allow: {}, sent: [] };
  const rpc = c => ({
    getChainId: async () => c.chainId,
    getBalance: async ({ address }) => net.eth[c.id + address.toLowerCase()] ?? 0n,
    readContract: async ({ functionName, args }) => functionName === 'allowance' ? (net.allow[c.id + args[0].toLowerCase()] ?? 0n) : (net.usdc[c.id + args[0].toLowerCase()] ?? 0n),
    simulateContract: async ({ args }) => { const q = args[0]; if (net.down) throw new Error('fetch failed'); return { result: [quoteOut(c, q.tokenIn, q.amountIn, q.fee), 0n, 0, 0n] }; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async ({ data }) => (data ? 60000n : 21000n),
    getTransactionCount: async () => net.sent.filter(s => s.chain === c.id).length,
    sendRawTransaction: async ({ serializedTransaction }) => { const tx = parseTransaction(serializedTransaction); const from = await recoverTransactionAddress({ serializedTransaction }); net.sent.push({ chain: c.id, tx, from });
      try { const d = decodeFunctionData({ abi: erc20Abi, data: tx.data }); if (d.functionName === 'approve') net.allow[c.id + from.toLowerCase()] = d.args[1]; } catch (e) { /* */ } return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }),
    getTransactionReceipt: async () => ({ status: 'success' })
  });
  return { net, rpc };
}
const fund = (net, addr, eth, usdc) => { net.eth['base-sepolia' + addr.toLowerCase()] = parseEther(String(eth)); net.usdc['base-sepolia' + addr.toLowerCase()] = parseUnits(String(usdc), 6); };
async function setup(o = {}) {
  const store = mem(), session = mem(), { net, rpc } = chain(); let t = Date.UTC(2026, 10, 25, 10, 0, 0);
  const ref = o.ref || {};                                                   // testnet reference prices (like the host snapshot in the demo); the test changes them
  const E = createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000, refPrices: ref });
  await E.importVault(PHRASE, PW); await E.setAutolock(60); fund(net, ADDR0, o.eth == null ? 0.01 : o.eth, o.usdc == null ? 100 : o.usdc);
  const r = await E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }], canSwap: true, ...(o.agent || {}) });
  const step = async ms => { t += ms; await E.unlock(PW); };               // the owner unlocked the wallet again (otherwise auto-lock: steps wait)
  return { E, net, store, ref, id: r.id, clock: { add: ms => { t += ms; }, get: () => t }, step };
}
const sw = (E, id, x = {}) => E.agentSwap({ agentId: id, chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'pool quote', what: 'trade', ...x });
const swapsSent = net => net.sent.filter(s => s.tx.to && s.tx.to.toLowerCase() === DEX['base-sepolia'].router.toLowerCase()).length;
async function site(o = {}) {
  const T = await setup(o);
  await T.E.allowSite(SITE); const c = await T.E.siteConnect(SITE, { name: 'bot' });
  const r = await T.E.approveConnect(c.requestId, { agentId: T.id }); assert.ok(r.ok);
  return T;
}
const dca = (x = {}) => ({ type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 300 }, budget: 12, source: 'pool quote', what: 'DCA', ...x });

// ---------- pure functions ----------
test('trading pure: pairs, fields, deviation, drawdown, schedule catch-up, order triggers', () => {
  assert.ok(pairAllowed([], 'ETH', 'USDC')); assert.ok(pairAllowed(['ETH/USDC'], 'USDC', 'ETH')); assert.ok(!pairAllowed(['ETH/USDC'], 'ETH', 'DAI'));
  assert.deepEqual(cleanTradeFields({ pairs: 'ETH/USDC, usdc/eth, USDC/ETH' }).set.pairs, ['ETH/USDC', 'usdc/eth']);
  assert.ok(cleanTradeFields({ maxSlippageBps: 900 }).error); assert.ok(cleanTradeFields({ deviationPct: 0 }).error); assert.equal(cleanTradeFields({ cooldownSec: '' }).set.cooldownSec, null);
  assert.ok(Math.abs(deviationPct(1 / 2900, 1, 3000) - 3.448) < 0.01);
  assert.deepEqual(drawdownOf([{ usd: 80, ch24: -20 }, { usd: 20, ch24: null }]), { now: 100, before: 120, dropPct: 16.67 });
  assert.deepEqual(nextAfter(1000, 60, 500), { next: 1000, missed: 0 });
  assert.deepEqual(nextAfter(1000, 60, 1000 + 60000 * 3 + 5), { next: 1000 + 60000 * 4, missed: 3 }, 'three missed runs: one step now, the rest skipped');
  assert.ok(orderHit({ type: 'limit_buy', triggerPrice: 3000 }, 2999) && !orderHit({ type: 'limit_buy', triggerPrice: 3000 }, 3001));
  assert.ok(orderHit({ type: 'stop_loss', triggerPrice: 2500 }, 2400) && orderHit({ type: 'take_profit', triggerPrice: 3500 }, 3600) && !orderHit({ type: 'limit_sell', triggerPrice: 3500 }, 3400));
  assert.equal(refuseWithoutRef('auto', false), true, 'mainnet without a DefiLlama price: refuse'); assert.equal(refuseWithoutRef('auto', true), false); assert.equal(refuseWithoutRef('refuse', true), true);
  assert.ok(cleanPlan({ type: 'dca', params: { from: 'USDC', to: 'ETH', amount: 5 }, schedule: { everySec: 30 }, budget: 10 }, 0).error, 'faster than a minute is refused');
  assert.ok(cleanPlan({ type: 'dca', params: { from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d' }, 0).error, 'budget is required');
  assert.ok(cleanPlan({ type: 'rebalance', params: { targets: { ETH: 60, USDC: 30 }, maxStepUsd: 5 }, schedule: '1d', budget: 50 }, 0).error, 'targets add up to 100');
  assert.equal(cleanOrder({ type: 'limit_buy', pair: 'ETH/USDC', amount: 10, triggerPrice: 3000 }, 0).order.from, 'USDC');
  assert.equal(cleanOrder({ type: 'stop_loss', pair: 'ETH/USDC', amount: 0.1, triggerPrice: 2500 }, 0).order.from, 'ETH');
  assert.ok(cleanOrder({ type: 'market', pair: 'ETH/USDC', amount: 1, triggerPrice: 1 }, 0).error);
});

test('P&L FIFO: realized from the oldest lots in USD at trade time, unrealized at the current price, unknown basis marked', () => {
  const st = (c, s) => s === 'USDC';
  const rc = [
    { id: 'a', ts: 1, kind: 'swap', chain: 'x', from: 'USDC', to: 'ETH', amount: 2000, receive: 1, usd: 2000 },
    { id: 'b', ts: 2, kind: 'swap', chain: 'x', from: 'USDC', to: 'ETH', amount: 3000, receive: 1, usd: 3000 },
    { id: 'c', ts: 3, kind: 'swap', chain: 'x', from: 'ETH', to: 'USDC', amount: 1.5, receive: 4500, usd: 4500 },
    { id: 'p', ts: 4, chain: 'x', asset: 'USDC', amount: 7, usd: 7 }
  ].reverse();
  const R = fifoPnl(rc, st, () => 2500);
  assert.equal(R.realizedUsd, 1000, '4500 - (2000 + 1500)'); assert.equal(R.unrealizedUsd, -250, '0.5 ETH cost 1500, worth 1250');
  assert.equal(R.paidUsd, 7); assert.equal(R.swapVolumeUsd, 9500); assert.equal(R.best[0].id, 'c'); assert.equal(R.positions[0].amount, 0.5);
  const U = fifoPnl([{ id: 'z', ts: 1, kind: 'swap', chain: 'x', from: 'ETH', to: 'USDC', amount: 1, receive: 3000, usd: 3000 }], st, () => 3000);
  assert.equal(U.realizedUsd, 0); assert.equal(U.trades[0].unmatched, 1, 'coins the agent did not buy: basis unknown, P&L 0');
});

// ---------- trading rails ----------
test('trading rails: defaults are off or conservative; templates fill them; changes are validated and logged', async () => {
  const { E, id } = await setup();
  const a = (await E.listAgents())[0];
  assert.equal(a.maxSlippageBps, 50); assert.equal(a.positionLimitPct, null); assert.equal(a.tradeDailyUsd, null); assert.equal(a.cooldownSec, null);
  assert.deepEqual(a.pairs, []); assert.equal(a.drawdownPct, null); assert.equal(a.deviationPct, 2); assert.equal(a.noRefPrice, 'auto'); assert.equal(a.orderAutoUsd, null);
  assert.equal((await E.updateAgent(id, { maxSlippageBps: 2000 })).code, 'BAD_ARG');
  assert.ok((await E.updateAgent(id, { template: 'careful' })).ok);
  const c = (await E.listAgents())[0]; for (const k of Object.keys(TRADE_TEMPLATES.careful)) assert.deepEqual(c[k], TRADE_TEMPLATES.careful[k], k);
  assert.ok((await E.updateAgent(id, { cooldownSec: 120, pairs: ['ETH/USDC'] })).ok);
  const row = (await E.getActivity()).find(x => /rails changed/.test(x.title)); assert.match(row.detail, /cooldown 15 min → 2 min/); assert.match(row.detail, /pairs any pair on the swap list → ETH\/USDC/);
});

test('<sounding> SLIPPAGE_LIMIT: the agent may ask up to its max slippage; minOut follows the asked value', async () => {
  const { E, net, id } = await setup();
  const r = await sw(E, id, { slippageBps: 80 }); assert.equal(r.code, 'SLIPPAGE_LIMIT'); assert.equal(r.rail, 'sounding'); assert.equal(net.sent.length, 0);
  const ok = await sw(E, id, { slippageBps: 30 }); assert.equal(ok.verdict, 'allowed', JSON.stringify(ok)); assert.equal(ok.receipt.slippageBps, 30);
  assert.ok(Math.abs(ok.receipt.minOut - ok.receipt.receive * 0.997) < 1e-9);
  await E.updateAgent(id, { maxSlippageBps: 100 }); assert.equal((await sw(E, id, { slippageBps: 80 })).verdict, 'allowed');
  assert.equal((await sw(E, id, { slippageBps: 0.5 })).code, 'BAD_ARG');
});

test('<chart> PAIR_NOT_ALLOWED and <switch> COOLDOWN', async () => {
  const { E, id, clock } = await setup();
  await E.updateAgent(id, { pairs: ['ETH/DAI'] });
  const r = await sw(E, id); assert.equal(r.code, 'PAIR_NOT_ALLOWED'); assert.equal(r.rail, 'chart');
  await E.updateAgent(id, { pairs: ['ETH/USDC'], cooldownSec: 300 });
  assert.equal((await sw(E, id)).verdict, 'allowed', 'ETH/USDC allows USDC → ETH too');
  const c = await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.001 }); assert.equal(c.code, 'COOLDOWN'); assert.equal(c.rail, 'switch'); assert.match(c.message, /next trade in 5 min/);
  assert.equal((await E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 1, to: PEER, source: 'feed' })).verdict, 'allowed', 'cooldown is for trades only');
  clock.add(301000); await E.unlock(PW);
  assert.equal((await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.001 })).verdict, 'allowed');
});

test('<buoy> TRADE_VOLUME_REACHED is a swap-only line; swaps still count in the shared day line; resets at 00:00 UTC', async () => {
  const { E, id, clock } = await setup();
  await E.updateAgent(id, { tradeDailyUsd: 8 });
  assert.equal((await sw(E, id)).verdict, 'allowed');
  const r = await sw(E, id); assert.equal(r.code, 'TRADE_VOLUME_REACHED'); assert.equal(r.rail, 'buoy'); assert.match(r.message, /5 \+ 5 = 10 USD would cross the daily trade volume at 8/);
  assert.equal((await E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 5, to: PEER, source: 'feed' })).verdict, 'allowed');
  const a = (await E.listAgents())[0]; assert.equal(a.spentToday, 10, 'swap 5 + payment 5 on the shared line'); assert.equal(a.tradeToday, 5);
  clock.add(15 * 3600000); await E.unlock(PW); assert.equal((await sw(E, id)).verdict, 'allowed', 'new UTC day');
});

test('<buoy> POSITION_LIMIT: share of one coin in the agent portfolio after the swap; selling to USDC is never limited', async () => {
  const { E, id } = await setup({ eth: 0.01, usdc: 100 });                // ETH ≈ 31 USD by the pool, USDC 100
  await E.updateAgent(id, { positionLimitPct: 30 });
  assert.equal((await sw(E, id, { amount: 5 })).verdict, 'allowed', '31 + 5 of 131 = 27 %');
  const r = await sw(E, id, { amount: 19 }); assert.equal(r.code, 'POSITION_LIMIT'); assert.equal(r.rail, 'buoy'); assert.match(r.message, /ETH would be 3\d(\.\d+)? % of the agent portfolio \(limit 30 %\)/);
  assert.equal((await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.005 })).verdict, 'allowed');
});

test('<sounding> PRICE_DEVIATION against the reference price; NO_REF_PRICE by the setting; tide_check sees the same', async () => {
  const { E, net, id, ref } = await site();
  ref.ETH = { usd: 3000, ch24: 0 };                                        // the pool sells ETH at ~2900: 3.4 % off the reference
  const r = await sw(E, id); assert.equal(r.code, 'PRICE_DEVIATION'); assert.equal(r.rail, 'sounding'); assert.match(r.message, /3\.4\d* % away from the DefiLlama price \(guard 2 %\)/);
  const chk = await E.siteCheck(SITE, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'q' }); assert.equal(chk.code, 'PRICE_DEVIATION');
  await E.updateAgent(id, { deviationPct: 5 }); assert.equal((await sw(E, id)).verdict, 'allowed');
  delete ref.ETH;                                                           // no reference price: a testnet skips by default
  assert.equal((await sw(E, id)).verdict, 'allowed');
  await E.updateAgent(id, { noRefPrice: 'refuse' }); const n = await sw(E, id); assert.equal(n.code, 'NO_REF_PRICE'); assert.equal(n.rail, 'sounding');
  assert.equal(swapsSent(net), 2);
});

test('<switch> DRAWDOWN_STOP: the agent pauses itself, payments stop too, an event goes to the owner; Resume turns it back on', async () => {
  const { E, id, ref } = await setup({ eth: 1, usdc: 100, ref: { ETH: { usd: 3000, ch24: -20 } } });
  await E.updateAgent(id, { drawdownPct: 10, deviationPct: 5 });
  const ev = []; E.on('agent', d => ev.push(d));
  const r = await sw(E, id); assert.equal(r.code, 'DRAWDOWN_STOP'); assert.equal(r.rail, 'switch'); assert.match(r.message, /fell 19\.\d+ % in 24 h/);
  const a = (await E.listAgents())[0]; assert.equal(a.paused, true); assert.equal(a.pausedBy, 'drawdown');
  assert.ok(ev.some(x => x.event === 'drawdown')); assert.ok((await E.getActivity()).some(x => /drawdown stop/.test(x.title)));
  assert.equal((await E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 1, to: PEER, source: 'feed' })).code, 'DRAWDOWN_STOP');
  assert.equal((await E.dryRun(id, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'q' })).code, 'DRAWDOWN_STOP');
  ref.ETH.ch24 = 0; await E.resumeAgent(id); assert.equal((await sw(E, id)).verdict, 'allowed');
});

// ---------- plans ----------
test('plan DCA: one approval, each step through the rails, budget is a hard cap, receipts carry the plan', async () => {
  const { E, net, id, step } = await site();
  const p = await E.sitePlan(SITE, dca()); assert.equal(p.verdict, 'needs_approval', JSON.stringify(p)); assert.equal(swapsSent(net), 0);
  assert.equal((await E._tradeTick()).plans, 0, 'nothing runs before the owner approves');
  const card = (await E.listPlans())[0]; assert.match(card.text, /Buy ETH with 5 USDC, every 5 minutes/); assert.equal(card.budget, 12); assert.equal(card.status, 'pending');
  assert.ok((await E.approvePlan(p.planId)).ok); assert.equal((await E.approvePlan(p.planId)).code, 'NOT_PENDING');
  await E._tradeTick(); assert.equal(swapsSent(net), 1, 'first step right after approval');
  await E._tradeTick(); assert.equal(swapsSent(net), 1, 'not again before the next run');
  await step(301000); await E._tradeTick(); assert.equal(swapsSent(net), 2);
  await step(301000); await E._tradeTick(); assert.equal(swapsSent(net), 2, '10 spent, the next 5 would cross the budget of 12');
  const pl = (await E.listPlans())[0]; assert.equal(pl.status, 'completed'); assert.equal(pl.endReason, 'budget'); assert.ok(pl.spent <= 12); assert.equal(pl.runs, 2);
  assert.ok((await E.listReceipts(id)).filter(r => r.planId === p.planId).length === 2);
  const mine = await E.sitePlans(SITE); assert.equal(mine.plans.length, 1); assert.equal(mine.plans[0].origin, undefined, 'site view has no owner fields');
});

test('plan: a refused step is skipped and logged once, the plan goes on; three refusals in a row pause it', async () => {
  const { E, net, id, step } = await site();
  const p = await E.sitePlan(SITE, dca({ budget: 100 })); await E.approvePlan(p.planId);
  await E._tradeTick(); assert.equal(swapsSent(net), 1);
  await E.updateAgent(id, { tradeDailyUsd: 6 });                           // the owner narrowed the volume: steps do not pass <buoy>
  for (let i = 0; i < 2; i++) { await step(301000); await E._tradeTick(); }
  let pl = (await E.listPlans())[0]; assert.equal(pl.status, 'active'); assert.equal(pl.history[0].code, 'TRADE_VOLUME_REACHED'); assert.equal(pl.history[0].n, 2, 'same refusal twice = one row with a count');
  assert.equal((await E.getActivity()).filter(x => /plan step skipped/.test(x.title)).length, 1);
  await step(301000); await E._tradeTick();
  pl = (await E.listPlans())[0]; assert.equal(pl.status, 'paused'); assert.equal(pl.pausedBy, 'refusals'); assert.equal(swapsSent(net), 1);
  await E.updateAgent(id, { tradeDailyUsd: null }); assert.ok((await E.resumePlan(p.planId)).ok); await step(301000); await E._tradeTick(); assert.equal(swapsSent(net), 2, 'resumed: runs at its next scheduled time');
});

test('plan: rails are checked at proposal (swaps off, unknown address, step above the per-payment limit) — refused, nothing waits', async () => {
  const { E, id } = await site({ agent: { canSwap: false } });
  const a = await E.sitePlan(SITE, dca()); assert.equal(a.verdict, 'refused'); assert.equal(a.code, 'NOT_ALLOWED');
  const b = await E.sitePlan(SITE, { type: 'recurring_payment', params: { chain: 'base-sepolia', to: PEER2, amount: 3 }, schedule: '1d', budget: 30, source: 'invoice' }); assert.equal(b.code, 'UNKNOWN_ADDRESS');
  await E.updateAgent(id, { perTxLimit: 2 });
  const c = await E.sitePlan(SITE, { type: 'recurring_payment', params: { chain: 'base-sepolia', to: PEER, amount: 3 }, schedule: '1d', budget: 30, source: 'invoice' }); assert.equal(c.code, 'PER_TX_LIMIT');
  assert.equal((await E.sitePlan(SITE, { type: 'dca', params: { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5 }, schedule: '1d' })).code, 'BAD_ARG');
  assert.equal((await E.listPlans()).length, 0);
});

test('plan recurring payment: USDC to an allow-listed address; the plan approval covers the lighthouse; budget cap', async () => {
  const { E, net, step } = await site();
  const p = await E.sitePlan(SITE, { type: 'recurring_payment', params: { chain: 'base-sepolia', to: PEER, amount: 25 }, schedule: { everySec: 3600 }, budget: 60, maxRuns: 12, source: 'invoice', what: 'API plan' });
  assert.equal(p.verdict, 'needs_approval'); await E.approvePlan(p.planId);
  await E._tradeTick(); assert.equal(net.sent.length, 1, '25 > approveAbove 20, but the owner approved the plan');
  const tx = decodeFunctionData({ abi: erc20Abi, data: net.sent[0].tx.data }); assert.equal(tx.args[0].toLowerCase(), PEER); assert.equal(tx.args[1], 25_000_000n);
  for (let i = 0; i < 2; i++) { await step(3600001); await E._tradeTick(); }
  assert.equal(net.sent.length, 2); const pl = (await E.listPlans())[0]; assert.equal(pl.status, 'completed'); assert.equal(pl.spent, 50);
});

test('plan rebalance: one swap from the overweight coin toward the target, capped at maxStepUsd; idle in balance', async () => {
  const { E, net, step } = await site({ eth: 0.01, usdc: 100 });
  const p = await E.sitePlan(SITE, { type: 'rebalance', params: { chain: 'base-sepolia', targets: { ETH: 50, USDC: 50 }, tolerancePct: 5, maxStepUsd: 10 }, schedule: '1h', budget: 40, source: 'pool quote' });
  assert.equal(p.verdict, 'needs_approval', JSON.stringify(p)); await E.approvePlan(p.planId); await E._tradeTick();
  assert.equal(swapsSent(net), 1); const rc = (await E.listReceipts())[0]; assert.equal(rc.from, 'USDC'); assert.equal(rc.to, 'ETH'); assert.ok(rc.usd <= 10.0001, String(rc.usd));
  net.eth['base-sepolia' + ADDR0.toLowerCase()] = parseEther('0.0323');   // now ≈ 50/50
  await step(3600001); await E._tradeTick(); assert.equal(swapsSent(net), 1); assert.equal((await E.listPlans())[0].history[0].status, 'idle');
});

test('plan: locked wallet runs nothing; missed runs are caught up once; Stop all pauses plans and orders; kill cancels', async () => {
  const { E, net, id, clock } = await site();
  const p = await E.sitePlan(SITE, dca({ budget: 100 })); await E.approvePlan(p.planId); await E._tradeTick(); assert.equal(swapsSent(net), 1);
  await E.lock(); clock.add(20 * 60000);
  assert.equal((await E._tradeTick()).locked, true); assert.equal(swapsSent(net), 1);
  await E.unlock(PW); await E._tradeTick(); assert.equal(swapsSent(net), 2, 'one catch-up step, not four');
  const pl = (await E.listPlans())[0]; assert.equal(pl.missed, 3); assert.equal(pl.history.find(h => h.status === 'missed').n, 3);
  await E.updateAgent(id, { orderAutoUsd: 10 });
  const o = await E.siteOrder(SITE, { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 5, triggerPrice: 100, source: 'q' }); assert.equal(o.status, 'active');
  const p2 = await E.sitePlan(SITE, dca()); assert.equal(p2.verdict, 'needs_approval');
  const s = await E.stopAllAgents(); assert.equal(s.plans, 2); assert.equal(s.orders, 1);
  const st = Object.fromEntries((await E.listPlans()).map(x => [x.id, x.status])); assert.equal(st[p.planId], 'paused'); assert.equal(st[p2.planId], 'cancelled');
  assert.equal((await E.listOrders())[0].status, 'paused');
  clock.add(10 * 60000); await E.unlock(PW); await E._tradeTick(); assert.equal(swapsSent(net), 2, 'nothing runs after Stop all');
  await E.killAgent(id); assert.ok((await E.listPlans()).every(x => x.status === 'cancelled')); assert.equal((await E.listOrders())[0].status, 'cancelled');
});

// ---------- orders ----------
test('order limit_buy: waits for the owner, watches the price, fills through the rails at the trigger', async () => {
  const { E, net, id, ref } = await site({ ref: { ETH: { usd: 3200, ch24: 0 } } });
  const o = await E.siteOrder(SITE, { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 5, triggerPrice: 3000, source: 'pool quote' });
  assert.equal(o.verdict, 'needs_approval', JSON.stringify(o)); assert.equal((await E.listOrders())[0].notionalUsd, 5);
  await E._tradeTick(); assert.equal(swapsSent(net), 0, 'pending: no price watching yet');
  await E.approveOrder(o.orderId); await E._tradeTick(); assert.equal(swapsSent(net), 0); assert.equal((await E.listOrders())[0].lastPrice, 3200);
  ref.ETH.usd = 2950; await E._tradeTick();                                // the price got there; pool ~2900, within 2 %
  const x = (await E.listOrders())[0]; assert.equal(x.status, 'filled', JSON.stringify(x.history)); assert.equal(swapsSent(net), 1);
  assert.ok(x.fill.price > 2800 && x.fill.price < 3000, String(x.fill.price)); assert.equal((await E.listReceipts(id))[0].orderId, o.orderId);
  assert.ok((await E.getActivity()).some(a => /order filled/.test(a.title)));
});

test('order: PRICE_DEVIATION at the trigger keeps it waiting (checked again next minute); expiry; cancel by the site; auto within orderAutoUsd', async () => {
  const { E, net, id, ref, clock } = await site({ ref: { ETH: { usd: 2800, ch24: 0 } }, eth: 1 });
  await E.updateAgent(id, { orderAutoUsd: 10 });
  const o = await E.siteOrder(SITE, { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 5, triggerPrice: 3000, source: 'q' });
  assert.equal(o.verdict, 'allowed'); assert.equal(o.status, 'active', 'within “orders without approval”');
  await E._tradeTick(); let x = (await E.listOrders())[0]; assert.equal(x.status, 'active'); assert.equal(x.history[0].code, 'PRICE_DEVIATION'); assert.equal(swapsSent(net), 0);
  ref.ETH.usd = 2880; await E._tradeTick(); x = (await E.listOrders())[0]; assert.equal(x.status, 'filled');
  assert.equal((await E.siteOrder(SITE, { type: 'limit_buy', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 15, triggerPrice: 3000, source: 'q' })).verdict, 'needs_approval', 'above orderAutoUsd');
  const e = await E.siteOrder(SITE, { type: 'stop_loss', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 0.001, triggerPrice: 2000, expiresAt: clock.get() + 120000, source: 'q' }); assert.equal(e.status, 'active');
  const k = await E.siteOrder(SITE, { type: 'take_profit', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 0.001, triggerPrice: 9000, source: 'q' });
  assert.ok((await E.siteOrderCancel(SITE, { orderId: k.orderId })).ok);
  clock.add(180000); await E.unlock(PW); await E._tradeTick();
  const by = Object.fromEntries((await E.listOrders()).map(z => [z.id, z.status])); assert.equal(by[e.orderId], 'expired'); assert.equal(by[k.orderId], 'cancelled');
  assert.equal(swapsSent(net), 1);
  await E.allowSite(OTHER); assert.equal((await E.siteOrders(OTHER)).code, 'NOT_CONNECTED', 'other sites see nothing');
});

test('order stop_loss: sells the base coin when the price falls; pending orders expire after 15 minutes without an answer', async () => {
  const { E, net, id, ref, clock } = await site({ ref: { ETH: { usd: 3100, ch24: 0 } }, eth: 1 });
  await E.updateAgent(id, { deviationPct: 10 });
  const o = await E.siteOrder(SITE, { type: 'stop_loss', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 0.002, triggerPrice: 2900, source: 'q' }); await E.approveOrder(o.orderId);
  await E._tradeTick(); assert.equal(swapsSent(net), 0);
  ref.ETH.usd = 2850; await E._tradeTick(); assert.equal((await E.listOrders())[0].status, 'filled'); assert.equal(net.sent[net.sent.length - 1].tx.value, parseEther('0.002'));
  const w = await E.siteOrder(SITE, { type: 'limit_sell', chain: 'base-sepolia', pair: 'ETH/USDC', amount: 0.002, triggerPrice: 5000, source: 'q' }); assert.equal(w.verdict, 'needs_approval');
  clock.add(15 * 60000 + 1); await E.unlock(PW); await E._tradeTick(); assert.equal((await E.listOrders()).find(z => z.id === w.orderId).status, 'expired');
  assert.equal((await E.approveOrder(w.orderId)).code, 'NOT_PENDING');
});

// ---------- report ----------
test('report: paid, swap volume, realized FIFO, unrealized, refusals by code, 7/30-day series; tide_report sees only its own agent', async () => {
  const { E, id } = await site({ eth: 1 });
  await E.updateAgent(id, { dailyLine: 500, approveAbove: 500 });
  assert.equal((await sw(E, id, { amount: 29 })).verdict, 'allowed');                       // bought ~0.01 ETH at ~2900
  assert.equal((await sw(E, id, { from: 'ETH', to: 'USDC', amount: 0.005 })).verdict, 'allowed');   // sold half at ~3100
  await E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 4, to: PEER, source: 'feed' });
  await sw(E, id, { slippageBps: 900 });                                                     // rail refusal
  const r = await E.agentPnl(id, { days: 7 });
  assert.equal(r.method, 'FIFO'); assert.equal(r.paidUsd, 4); assert.ok(r.swapVolumeUsd > 44 && r.swapVolumeUsd < 46, String(r.swapVolumeUsd));
  assert.ok(r.realizedUsd > 0.8 && r.realizedUsd < 1.2, 'sold 0.005 ETH at ~3100 bought at ~2900: ' + r.realizedUsd);
  assert.equal(r.positions[0].sym, 'ETH'); assert.ok(r.positions[0].amount > 0.004);
  assert.equal(r.refusals.byCode.SLIPPAGE_LIMIT, 1); assert.equal(r.series.length, 7); assert.equal((await E.agentPnl(id, { days: 30 })).series.length, 30);
  assert.equal(r.best[0].pnl, r.realizedUsd);
  const s = await E.siteReport(SITE, { days: 7 }); assert.equal(s.realizedUsd, r.realizedUsd); assert.equal(s.agentId, undefined);
});

test('dry runs stay write-free with trading rails on (storage byte-for-byte the same)', async () => {
  const { E, store, id } = await setup({ ref: { ETH: { usd: 2900, ch24: -1 } } });
  await E.updateAgent(id, { positionLimitPct: 50, drawdownPct: 30, tradeDailyUsd: 100, cooldownSec: 60, pairs: ['ETH/USDC'] });
  const before = JSON.stringify([...store.m.entries()]);
  for (let i = 0; i < 3; i++) await E.dryRun(id, { type: 'swap', chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: 5, source: 'q' });
  assert.equal(JSON.stringify([...store.m.entries()]), before);
});

test('chat: offline "how did the agent trade this week" (RU/EN) shows show_agent_pnl; view args are checked; new codes explained', async () => {
  const L = await import('../src/chat/local.js');
  const ctx = { agents: [{ name: 'Courier', paused: false, killed: false }], approvals: [] };
  for (const q of ['how did Courier trade this week', 'как торговал агент за неделю', 'P&L of Courier']) assert.deepEqual(L.localReply(q, ctx).views, [{ type: 'show_agent_pnl', agent: 'Courier', period: 'week' }], q);
  assert.equal(L.localReply('как торговал Courier за месяц', ctx).views[0].period, 'month');
  assert.deepEqual(L.checkView({ type: 'show_agent_pnl', agent: 'Courier', period: 'year' }), null);
  for (const c of ['COOLDOWN', 'DRAWDOWN_STOP', 'PRICE_DEVIATION', 'POSITION_LIMIT']) { assert.ok(L.REFUSAL_CODES.includes(c)); assert.ok(L.railOfCode(c)); assert.ok(!/refused the request/.test(L.refusalWhy(c, false))); }
});
