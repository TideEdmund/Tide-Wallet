// node test-wallet.js [path-to-mock]  (path lets a mutation test run against a broken copy)
const path = require('path');
const mod = require(path.resolve(process.argv[2] || path.join(__dirname, 'mock-api.js')));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

(async () => {
  let t = 1000000; const clock = () => t;
  const A = () => mod.create({ latency: 0, now: clock, seed: 11, timelockSec: 10, bridgeSpeed: 1 });
  let w = A();
  const S = () => w._internals.get();
  const bal = (id, c, s) => (S().bal[id][c] || {})[s] || 0;
  const usdAll = async () => (await w.getPortfolio()).totalUsd;

  // locked wallet
  ok((await w.getBalances()).code === 'LOCKED', 'locked: balances refused');
  ok((await w.unlock('12')).code === 'BAD_ARG', 'unlock: short PIN refused');
  ok((await w.unlock('demo-pin')).ok, 'unlock: demo PIN accepted');

  // reads
  const ws = await w.listWallets(); ok(ws.length === 2 && /^0x[0-9a-f]{40}$/.test(ws[0].address), 'wallets: two demo accounts with hex addresses');
  const b0 = await w.getBalances('w1'); ok(b0.demoPrices === true && b0.assets.length > 5, 'balances: assets listed, prices flagged demo');
  ok((await w.listTokens('base', 'usd')).every((x) => /usd/i.test(x.symbol + x.name)), 'tokens: search filters');
  ok((await w.listTokens('nope')).length === 0, 'tokens: unknown chain -> empty');

  // swap math and conservation
  const q = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 100 });
  ok(q.id && q.receive > 0 && q.receiveMin < q.receive, 'swap quote: receive and minimum');
  ok(near(q.receive, (100 / 3200) * (1 - 0.003) * (1 - q.priceImpactPct / 100), 1e-6), 'swap quote: price, 0.3% fee, impact');
  const usdBefore = await usdAll(), usdcB = bal('w1', 'base', 'USDC'), ethB = bal('w1', 'base', 'ETH');
  const ex = await w.swapExecute(q.id);
  ok(ex.ok && /^0x[0-9a-f]{64}$/.test(ex.hash), 'swap execute: hash returned');
  ok(near(bal('w1', 'base', 'USDC'), usdcB - 100, 1e-6), 'swap: source debited exactly the amount');
  ok(bal('w1', 'base', 'ETH') > ethB, 'swap: target credited');
  const usdAfter = await usdAll(); ok(usdAfter < usdBefore && usdBefore - usdAfter < 5, 'swap: value only drops by fees (no free money)');
  ok((await w.swapExecute(q.id)).code === 'BAD_ARG', 'swap: quote cannot be used twice');
  const qa = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 10 });
  const [e1, e2] = await Promise.all([w.swapExecute(qa.id), w.swapExecute(qa.id)]);
  ok([e1, e2].filter((x) => x.ok).length === 1, 'swap: double click executes once');
  const qx = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 3 }), qy = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 4 });
  const pair = await Promise.all([w.swapExecute(qx.id), w.swapExecute(qy.id)]);
  ok(pair.filter((x) => x.ok).length === 1 && pair.some((x) => x.code === 'BUSY'), 'swap: two different actions at once, the second gets BUSY');
  ok((await w.swapExecute(qy.id)).ok || (await w.swapExecute(qx.id)).ok, 'swap: after BUSY the other quote still works');
  ok(w.swapQuote({ chain: 'base', from: 'USDC', to: 'USDC', amount: 1 }).then ? (await w.swapQuote({ chain: 'base', from: 'USDC', to: 'USDC', amount: 1 })).ok === false : false, 'swap: same token refused');
  ok((await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: -3 })).ok === false, 'swap: negative amount refused');
  ok((await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ARB', amount: 1 })).ok === false, 'swap: token not on network refused');
  const big = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 999999 });
  ok(big.errors.length > 0 && (await w.swapExecute(big.id)).ok === false, 'swap: more than balance cannot execute');
  const qe = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 1 });
  t += 31000; ok((await w.swapExecute(qe.id)).code === 'QUOTE_EXPIRED', 'swap: expired quote refused');
  ok(Object.keys(S().bal.w1.base).every((s) => bal('w1', 'base', s) >= 0), 'invariant: no negative balances');
  w.setMode('volatile'); let slipHit = false;
  for (let k = 0; k < 40 && !slipHit; k++) { const qv = await w.swapQuote({ chain: 'base', from: 'USDC', to: 'ETH', amount: 5, slippageBps: 1 }); const r = await w.swapExecute(qv.id); if (r.code === 'SLIPPAGE') { slipHit = true; } }
  ok(slipHit, 'swap: volatile market can trip slippage and moves nothing');
  w.setMode('calm');

  // bridge
  const cmp = await w.bridgeCompare({ fromChain: 'base', toChain: 'arbitrum', asset: 'USDC', amount: 200 });
  ok(Array.isArray(cmp) && cmp.length === 3, 'bridge: compare returns three routes');
  ok(cmp.filter((o) => o.best).length === 1 && cmp.filter((o) => o.fastest).length === 1, 'bridge: one best and one fastest');
  const bestOpt = cmp.find((o) => o.best); ok(cmp.every((o) => o.quote.receive <= bestOpt.quote.receive), 'bridge: best has the highest receive');
  ok(cmp.every((o) => o.quote.from.chain === 'base' && o.quote.to.chain === 'arbitrum' && o.quote.fee.totalUsd > 0), 'bridge: quote shape (from, to, fee)');
  const baseB = bal('w1', 'base', 'USDC'), arbB = bal('w1', 'arbitrum', 'USDC');
  const be = await w.bridgeExecute(bestOpt.quote.id);
  ok(be.ok && be.id, 'bridge: execute returns id');
  ok(near(bal('w1', 'base', 'USDC'), baseB - 200, 1e-6) && bal('w1', 'arbitrum', 'USDC') === arbB, 'bridge: source debited, destination not yet credited');
  ok((await w.bridgeStatus(be.id)).status === 'pending', 'bridge: pending first');
  t += 400 * 1000; const st = await w.bridgeStatus(be.id);
  ok(st.status === 'done' && near(bal('w1', 'arbitrum', 'USDC'), arbB + bestOpt.quote.receive, 1e-6), 'bridge: done credits the destination once');
  await w.bridgeStatus(be.id); ok(near(bal('w1', 'arbitrum', 'USDC'), arbB + bestOpt.quote.receive, 1e-6), 'bridge: polling again does not credit twice');
  ok((await w.bridgeCompare({ fromChain: 'base', toChain: 'base', asset: 'USDC', amount: 1 })).code === 'BAD_ARG', 'bridge: same network refused');
  const tiny = await w.bridgeCompare({ fromChain: 'ethereum', toChain: 'base', asset: 'USDC', amount: 1 });
  ok(Array.isArray(tiny) && tiny.every((o) => o.error), 'bridge: tiny amount blocked by the 5 percent loss guard');

  // transfer
  const to = '0x' + 'ab'.repeat(20);
  ok((await w.transferQuote({ chain: 'base', asset: 'USDC', to: 'nope', amount: 1 })).ok === false, 'transfer: bad address refused');
  ok((await w.transferQuote({ chain: 'base', asset: 'USDC', to: ws[0].address, amount: 1 })).ok === false, 'transfer: to same account refused');
  const tq = await w.transferQuote({ chain: 'base', asset: 'USDC', to, amount: 25 });
  const tb = bal('w1', 'base', 'USDC'), te = await w.transferExecute(tq.id);
  ok(te.ok && near(bal('w1', 'base', 'USDC'), tb - 25), 'transfer: debited exactly the amount');
  const allEth = bal('w1', 'arbitrum', 'ETH'); const tq2 = await w.transferQuote({ chain: 'arbitrum', asset: 'ETH', to, amount: allEth });
  ok(tq2.errors.length > 0, 'transfer: sending all native keeps no fee, so it is blocked');

  // activity
  const act = await w.getActivity(); ok(act.length >= 4 && act[0].ts >= act[act.length - 1].ts, 'activity: newest first');

  // agents and rails
  w.reset(); await w.unlock('demo-pin'); t += 1;
  const ag = (await w.listAgents()).find((a) => a.name === 'ferry-07'); const al = ag.allowlist[0];
  const P = (o) => w.agentPropose(Object.assign({ agentId: ag.id, type: 'pay', chain: 'base', asset: 'USDC', to: al.address, source: 'price feed', what: 'data feed' }, o));
  ok(ag.spentToday === 40 && ag.dailyLine === 90, 'agents: seeded ferry-07 (spent 40 of 90)');
  const a1 = await P({ amount: 12 }); ok(a1.verdict === 'allowed' && a1.receipt.signature.indexOf('demo-') === 0, 'rails: small pay allowed with a demo receipt');
  ok((await w.listAgents()).find((a) => a.id === ag.id).spentToday === 52, 'rails: spent goes 40 to 52');
  const a2 = await P({ amount: 20 }); ok(a2.verdict === 'allowed' && !a2.approvalId, 'rails: 20 stays below the approval threshold 50');
  const usdcAg = bal('w1', 'base', 'USDC'), spentNow = S().agents.find((a) => a.id === ag.id).spentToday;
  const over = await P({ amount: 30 }); ok(over.verdict === 'refused' && over.code === 'LINE_REACHED', 'buoy: payment that would cross the line is refused whole');
  ok(near(bal('w1', 'base', 'USDC'), usdcAg) && S().agents.find((a) => a.id === ag.id).spentToday === spentNow, 'buoy: refused means nothing moved, nothing counted');
  ok((await P({ amount: 5, to: '0x' + 'cd'.repeat(20) })).code === 'UNKNOWN_ADDRESS', 'chart: unknown address refused');
  ok((await P({ amount: 5, chain: 'polygon' })).code === 'NOT_ALLOWED', 'chart: network not allowed refused');
  ok((await P({ amount: 5, source: undefined })).code === 'NO_SOURCE', 'sounding: no price source refused');
  const refusedLog = (await w.getActivity()).filter((x) => x.status === 'refused').length; ok(refusedLog >= 4, 'log: every refusal is written to activity');
  w.pauseAgent(ag.id); ok((await P({ amount: 1 })).code === 'PAUSED', 'switch: paused agent refused'); w.resumeAgent(ag.id);
  w.resetDay(); const big1 = await P({ amount: 60 });
  ok(big1.verdict === 'needs_approval' && big1.approvalId, 'lighthouse: above 50 waits for approval');
  ok(S().agents.find((a) => a.id === ag.id).spentToday === 0, 'lighthouse: nothing is spent while waiting');
  const rcBefore = (await w.listReceipts()).length, ap = await w.approve(big1.approvalId);
  ok(ap.ok && (await w.listReceipts()).length === rcBefore + 1 && S().agents.find((a) => a.id === ag.id).spentToday === 60, 'lighthouse: approve spends once and writes one receipt');
  ok((await w.approve(big1.approvalId)).code === 'NOT_PENDING', 'lighthouse: cannot approve twice');
  const big2 = await P({ amount: 20, what: 'x' }); // 60+20=80 allowed
  const big3 = await P({ amount: 55 }); ok(big3.code === 'LINE_REACHED' || big3.verdict === 'refused', 'lighthouse: request above the remaining line is refused up front');
  w.resetDay(); const w1p = await P({ amount: 55 }); ok((await w.cancel(w1p.approvalId)).ok && !(await w.approve(w1p.approvalId)).ok, 'lighthouse: cancel means never sent');
  const w2p = await P({ amount: 58 }); t += 11000; const lst = await w.listApprovals();
  ok(lst.find((x) => x.id === w2p.approvalId).status === 'expired', 'lighthouse: no answer in 10 s expires (safe default)');
  ok((await w.approve(w2p.approvalId)).code === 'NOT_PENDING', 'lighthouse: expired request cannot be approved');
  const w3p = await P({ amount: 52 }); w.pauseAgent(ag.id); ok((await w.approve(w3p.approvalId)).code === 'PAUSED', 'switch: approval dies when the agent is paused'); w.resumeAgent(ag.id);
  const w4p = await P({ amount: 51 }); w.killAgent(ag.id);
  ok(S().approvals.find((x) => x.id === w4p.approvalId).status === 'cancelled', 'switch: kill cancels pending requests');
  ok((await P({ amount: 1 })).code === 'KILLED', 'switch: killed agent stays refused');
  const nid = await w.createAgent({ name: 'new-1', dailyLine: 30, chains: ['base'], allowlist: [{ chain: 'base', address: to, label: 'x' }] });
  ok(nid.ok, 'agents: create with a line and allowlist');
  ok((await w.createAgent({ name: '', dailyLine: 30 })).ok === false && (await w.createAgent({ name: 'z', dailyLine: 0 })).ok === false, 'agents: name and positive line required');
  const xss = await w.createAgent({ name: '<img src=x onerror=1>', dailyLine: 10 }); const got = (await w.listAgents()).find((a) => a.id === xss.id);
  ok(got.name === '<img src=x onerror=1>', 'agents: names are stored as plain text (UI must escape)');
  // receipts equal executed actions
  const rcs = await w.listReceipts(); ok(rcs.every((x) => x.signature.indexOf('demo-') === 0 && x.usd > 0), 'receipts: every receipt is demo-signed with a value');
  ok(Object.keys(S().bal.w1).every((c) => Object.keys(S().bal.w1[c]).every((s) => S().bal.w1[c][s] >= 0)), 'invariant: no negative balances after agent traffic');

  // token page chart (DEMO): deterministic sample curve, ends at the sample price, honest errors
  const ch1 = await w.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1W' }), ch2 = await w.getPriceChart({ chain: 'ethereum', symbol: 'ETH', range: '1W' });
  ok(ch1.ok && ch1.points.length === 169 && JSON.stringify(ch1.points) === JSON.stringify(ch2.points) && ch1.points.every((p, i, a) => p[1] > 0 && (!i || p[0] > a[i - 1][0])), 'chart: deterministic, sorted, positive points (1W = 169)');
  ok(ch1.points[ch1.points.length - 1][1] === 3200 && ch1.from === ch1.points[0][0] && ch1.source === 'demo', 'chart: ends at the sample price, source demo');
  const chU = await w.getPriceChart({ chain: 'base', symbol: 'USDC', range: '1M' }); ok(chU.ok && chU.points.every((p) => Math.abs(p[1] - 1) < 0.01), 'chart: a stablecoin stays within 1 % of $1');
  ok((await w.getPriceChart({ chain: 'base', symbol: 'ARB', range: '1D' })).code === 'BAD_ARG' && (await w.getPriceChart({ chain: 'base', symbol: 'ETH', range: '5Y' })).code === 'BAD_ARG', 'chart: unknown token or range refused');

  console.log(fails ? `\nFAILED ${fails} of ${n}` : `\nALL ${n} PASSED`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
