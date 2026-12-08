// Agent trading: pure functions (no network, no storage) called by engine.js. Everything here is validation and arithmetic;
// only engine.js moves money, and only through the rails (<switch> -> <chart> -> <sounding> -> <buoy> -> <lighthouse>).
//
// Trading rails ("Trading" group in the agent card; off or conservative by default):
//   maxSlippageBps     — slippage ceiling the agent may request (default 50 = 0.5 %); above -> <sounding> SLIPPAGE_LIMIT
//   positionLimitPct   — at most X % of the "agent portfolio" value in one coin AFTER the trade -> <buoy> POSITION_LIMIT
//                        agent portfolio = coins of its swap list on its networks, at wallet prices; stablecoins (USDC) are not limited
//   tradeDailyUsd      — daily swap volume in USD (00:00 UTC) -> <buoy> TRADE_VOLUME_REACHED. A separate line for swaps ONLY;
//                        swaps still count toward the shared day/week/month lines together with payments
//   cooldownSec        — pause between the agent's trades -> <switch> COOLDOWN
//   pairs              — allowed pairs 'ETH/USDC' (both directions); empty = any pair from the swap list -> <chart> PAIR_NOT_ALLOWED
//   drawdownPct        — drawdown stop: the same agent portfolio coins now vs their value at prices 24 h ago
//                        (24 h price change from DefiLlama; on testnets, the wallet's test price). Owner deposits and withdrawals
//                        do not trigger the stop. Triggered -> the agent pauses itself, <switch> DRAWDOWN_STOP, event for the owner
//   deviationPct       — protection from a skewed pool: quote rate vs reference price (DefiLlama) -> <sounding> PRICE_DEVIATION
//   noRefPrice         — no reference price: 'auto' (default: mainnet refuses NO_REF_PRICE, testnet skips), 'refuse', 'allow'
//   orderAutoUsd       — an order up to this amount is placed by the agent without approval (null = every order waits for the owner)

export const TRADE_DEFAULTS = { maxSlippageBps: 50, positionLimitPct: null, tradeDailyUsd: null, cooldownSec: null, pairs: [], drawdownPct: null, deviationPct: 2, noRefPrice: 'auto', orderAutoUsd: null };
export const TRADE_FIELDS = Object.keys(TRADE_DEFAULTS);
// templates: Careful has swaps off, but if the owner turns them on the rails are narrow; Open is wider, small orders without approval
export const TRADE_TEMPLATES = {
  careful: { maxSlippageBps: 30, positionLimitPct: 20, tradeDailyUsd: 20, cooldownSec: 900, pairs: [], drawdownPct: 5, deviationPct: 1, noRefPrice: 'auto', orderAutoUsd: null },
  standard: { maxSlippageBps: 50, positionLimitPct: 35, tradeDailyUsd: 100, cooldownSec: 300, pairs: [], drawdownPct: 10, deviationPct: 2, noRefPrice: 'auto', orderAutoUsd: null },
  open: { maxSlippageBps: 100, positionLimitPct: 60, tradeDailyUsd: 500, cooldownSec: 60, pairs: [], drawdownPct: 20, deviationPct: 3, noRefPrice: 'auto', orderAutoUsd: 25 }
};
export const PAIRS_MAX = 20;
export const PLAN_TYPES = ['dca', 'rebalance', 'recurring_payment'];
export const ORDER_TYPES = ['limit_buy', 'limit_sell', 'take_profit', 'stop_loss'];
export const APPROVE_TTL = 15 * 60000;                                      // a plan or order waits 15 min for the owner's decision
export const EVERY_MIN = 60, EVERY_MAX = 90 * 86400;                        // plan step: from 1 min to 90 days (Chrome alarm fires once a minute)
export const EVERY = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '7d': 604800, '30d': 2592000 };
export const RUNS_MAX = 1000, PLAN_DAYS_MAX = 366, ORDER_DAYS_MAX = 90, ORDER_DAYS_DEFAULT = 7;
export const FAILS_TO_PAUSE = 3;                                            // three rail refusals in a row (not <switch>) -> the plan pauses itself
export const HISTORY_MAX = 40;

const num = v => (v === '' || v == null ? null : Number(v));
const r6 = x => Math.round(x * 1e6) / 1e6;
export const r2 = x => Math.round(x * 100) / 100;

// pair as string 'A/B' (case is kept: registry symbols include cbBTC); 'B/A' is the same pair
export function cleanPair(x) {
  const m = /^\s*([\w.$+\-]{1,12})\s*\/\s*([\w.$+\-]{1,12})\s*$/.exec(String(x == null ? '' : x));
  return m && m[1] !== m[2] ? m[1] + '/' + m[2] : null;
}
export function pairAllowed(pairs, a, b) {
  if (!pairs || !pairs.length) return true;
  return pairs.some(p => { const [x, y] = p.split('/'); return (x === a && y === b) || (x === b && y === a); });
}
// trading rail fields from owner input -> { ok, set } or { error }
export function cleanTradeFields(p) {
  const set = {};
  const optPos = (k, lo, hi, msg) => {
    if (p[k] === undefined) return null;
    const v = num(p[k]); if (v === null || v === 0) { set[k] = null; return null; }
    if (!(v >= lo && v <= hi)) return msg; set[k] = v; return null;
  };
  if (p.maxSlippageBps !== undefined) { const v = num(p.maxSlippageBps); if (!(Number.isInteger(v) && v >= 1 && v <= 500)) return { error: 'Max slippage: 1 to 500 bps (0.01 % to 5 %).' }; set.maxSlippageBps = v; }
  let e = optPos('positionLimitPct', 1, 100, 'Position limit: 1 to 100 % of the agent portfolio (or empty to turn it off).')
    || optPos('tradeDailyUsd', 0.01, 1e6, 'Daily trade volume must be above zero (or empty to turn it off).')
    || optPos('cooldownSec', 10, 7 * 86400, 'Cooldown: 10 s to 7 days (or empty to turn it off).')
    || optPos('drawdownPct', 1, 90, 'Drawdown stop: 1 to 90 % (or empty to turn it off).')
    || optPos('orderAutoUsd', 0.01, 1e6, 'Orders without approval: an amount above zero (or empty: every order waits for you).');
  if (e) return { error: e };
  if (p.deviationPct !== undefined) { const v = num(p.deviationPct); if (!(v >= 0.1 && v <= 20)) return { error: 'Price deviation guard: 0.1 to 20 %.' }; set.deviationPct = v; }
  if (p.noRefPrice !== undefined) { if (!['auto', 'refuse', 'allow'].includes(p.noRefPrice)) return { error: 'No reference price: auto, refuse or allow.' }; set.noRefPrice = p.noRefPrice; }
  if (p.pairs !== undefined) {
    if (p.pairs == null || p.pairs === '') set.pairs = [];
    else {
      const raw = Array.isArray(p.pairs) ? p.pairs : String(p.pairs).split(/[,\s]+/).filter(Boolean), out = [];
      for (const x of raw) { const c = cleanPair(x); if (!c) return { error: 'Pairs look like ETH/USDC, separated by commas.' }; const [a, b] = c.split('/'); if (!out.some(q => q === c || q === b + '/' + a)) out.push(c); }
      if (out.length > PAIRS_MAX) return { error: 'Up to ' + PAIRS_MAX + ' pairs.' };
      set.pairs = out;
    }
  }
  return { ok: true, set };
}
// no reference price: refuse or skip (auto: mainnet refuses, testnet skips)
export const refuseWithoutRef = (mode, testnet) => (mode === 'refuse' ? true : mode === 'allow' ? false : !testnet);

// quote rate vs reference: implied = how much T per 1 F from the pool; ref = pF / pT. -> deviation in percent (>= 0)
export function deviationPct(implied, pF, pT) {
  if (!(implied > 0) || !(pF > 0) || !(pT > 0)) return null;
  return Math.abs(implied / (pF / pT) - 1) * 100;
}
// drawdown: holdings [{ usd (value now), ch24 (% over 24 h or null) }] -> { now, before, dropPct }
export function drawdownOf(holdings) {
  let now = 0, before = 0;
  for (const h of holdings || []) {
    if (!(h.usd > 0)) continue;
    now += h.usd; before += Number.isFinite(h.ch24) && h.ch24 > -100 ? h.usd / (1 + h.ch24 / 100) : h.usd;
  }
  return { now: r2(now), before: r2(before), dropPct: before > 0 ? Math.max(0, Math.round((1 - now / before) * 10000) / 100) : 0 };
}

// ---------- plans ----------
export function everyOf(s) {
  if (s == null) return null;
  const v = typeof s === 'object' ? (s.everySec != null ? Number(s.everySec) : EVERY[s.every]) : (EVERY[s] != null ? EVERY[s] : Number(s));
  return Number.isInteger(v) && v >= EVERY_MIN && v <= EVERY_MAX ? v : null;
}
export function everyText(sec) {
  const n = Number(sec);
  if (n % 86400 === 0) { const d = n / 86400; return d === 1 ? 'every day' : d === 7 ? 'every week' : 'every ' + d + ' days'; }
  if (n % 3600 === 0) { const h = n / 3600; return h === 1 ? 'every hour' : 'every ' + h + ' hours'; }
  if (n % 60 === 0) { const m = n / 60; return m === 1 ? 'every minute' : 'every ' + m + ' minutes'; }
  return 'every ' + n + ' s';
}
// next run after the step that was due at `due`: missed ones (browser closed, wallet locked) are not caught up;
// ONE step runs, the rest are skipped (missed), the schedule stays on its grid
export function nextAfter(due, everySec, t) {
  const p = everySec * 1000; if (t < due) return { next: due, missed: 0 };
  const k = Math.floor((t - due) / p) + 1; return { next: due + k * p, missed: k - 1 };
}
// plan from an agent -> normalized plan or { error }. t is now. Prices and rails are checked by engine.js
export function cleanPlan(p, t) {
  p = p && typeof p === 'object' ? p : {};
  const type = String(p.type || ''); if (!PLAN_TYPES.includes(type)) return { error: 'Plan type: dca, rebalance or recurring_payment.' };
  const P = p.params && typeof p.params === 'object' ? p.params : {};
  const chain = String(P.chain || p.chain || '');
  const every = everyOf(p.schedule != null ? p.schedule : p.every); if (!every) return { error: 'Schedule: every 1 minute to 90 days, for example { everySec: 86400 } or "1d".' };
  const budget = num(p.budget); if (!(budget > 0 && budget <= 1e6)) return { error: 'Budget: the total cap of the plan in USD, above zero.' };
  let until = p.until == null || p.until === '' ? null : Number(p.until);
  if (until != null && !(until > t && until <= t + PLAN_DAYS_MAX * 86400000)) return { error: 'Until: a time in the future, at most one year ahead (ms since epoch).' };
  const maxRuns = p.maxRuns == null || p.maxRuns === '' ? null : Number(p.maxRuns);
  if (maxRuns != null && !(Number.isInteger(maxRuns) && maxRuns >= 1 && maxRuns <= RUNS_MAX)) return { error: 'Max runs: 1 to ' + RUNS_MAX + '.' };
  if (until == null && maxRuns == null) until = t + PLAN_DAYS_MAX * 86400000;   // no end date and no run count: at most one year (the budget is a ceiling anyway)
  const out = { type, chain, everySec: every, budget: r6(budget), until, maxRuns };
  if (type === 'dca') {
    const amount = num(P.amount); if (!(amount > 0 && amount <= 1e9)) return { error: 'DCA: amount per run above zero (in the coin you give).' };
    if (!P.from || !P.to || String(P.from) === String(P.to)) return { error: 'DCA: give two different coins, from and to.' };
    out.params = { from: String(P.from).slice(0, 12), to: String(P.to).slice(0, 12), amount };
  } else if (type === 'rebalance') {
    const tg = P.targets && typeof P.targets === 'object' && !Array.isArray(P.targets) ? P.targets : null; if (!tg) return { error: 'Rebalance: targets like { ETH: 50, USDC: 50 } (percent).' };
    const targets = {}; let sum = 0;
    for (const k of Object.keys(tg).slice(0, 8)) { const v = Number(tg[k]); if (!/^[\w.$+\-]{1,12}$/.test(k) || !(v >= 0 && v <= 100)) return { error: 'Rebalance: each target is 0 to 100 %.' }; targets[k] = v; sum += v; }
    if (Object.keys(targets).length < 2 || Math.abs(sum - 100) > 0.01) return { error: 'Rebalance: two or more coins whose targets add up to 100 %.' };
    const tol = num(P.tolerancePct == null ? 5 : P.tolerancePct); if (!(tol >= 0.5 && tol <= 50)) return { error: 'Rebalance: tolerance 0.5 to 50 %.' };
    const step = num(P.maxStepUsd); if (!(step > 0 && step <= budget)) return { error: 'Rebalance: maxStepUsd — the largest single swap in USD, above zero and not above the budget.' };
    out.params = { targets, tolerancePct: tol, maxStepUsd: r6(step) };
  } else {
    const amount = num(P.amount); if (!(amount > 0 && amount <= 1e6)) return { error: 'Recurring payment: amount per run above zero (USDC).' };
    const asset = P.asset == null ? 'USDC' : String(P.asset); if (asset !== 'USDC') return { error: 'Recurring payments are in USDC only.' };
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(P.to || ''))) return { error: 'Recurring payment: to must be an address from the agent allow-list.' };
    out.params = { to: String(P.to), amount, asset };
  }
  return { ok: true, plan: out };
}
// human-readable plan description for the owner's card
export function planText(pl) {
  const P = pl.params || {};
  const what = pl.type === 'dca' ? 'Buy ' + P.to + ' with ' + P.amount + ' ' + P.from
    : pl.type === 'rebalance' ? 'Keep ' + Object.entries(P.targets).map(([k, v]) => k + ' ' + v + ' %').join(' / ') + ' (±' + P.tolerancePct + ' %), swaps up to ' + P.maxStepUsd + ' USD'
      : 'Pay ' + P.amount + ' USDC to ' + String(P.to).slice(0, 6) + '…' + String(P.to).slice(-4);
  return what + ', ' + everyText(pl.everySec);
}

// ---------- orders ----------
// pair 'BASE/QUOTE', price = QUOTE per 1 BASE. amount is in the coin the agent GIVES: QUOTE for limit_buy, BASE for the others
export function cleanOrder(p, t) {
  p = p && typeof p === 'object' ? p : {};
  const type = String(p.type || ''); if (!ORDER_TYPES.includes(type)) return { error: 'Order type: limit_buy, limit_sell, take_profit or stop_loss.' };
  const pair = cleanPair(p.pair); if (!pair) return { error: 'Pair like ETH/USDC (price = USDC per 1 ETH).' };
  const amount = num(p.amount); if (!(amount > 0 && amount <= 1e9)) return { error: 'Amount above zero (in the coin you give: the quote coin for limit_buy, the base coin otherwise).' };
  const trig = num(p.triggerPrice); if (!(trig > 0 && trig < 1e12)) return { error: 'Trigger price above zero.' };
  let exp = p.expiresAt == null || p.expiresAt === '' ? t + ORDER_DAYS_DEFAULT * 86400000 : Number(p.expiresAt);
  if (!(exp > t + 60000 && exp <= t + ORDER_DAYS_MAX * 86400000)) return { error: 'Expires at: at least a minute ahead, at most ' + ORDER_DAYS_MAX + ' days (ms since epoch).' };
  const [base, quote] = pair.split('/'), buy = type === 'limit_buy';
  return { ok: true, order: { type, chain: String(p.chain || ''), pair, base, quote, amount, triggerPrice: trig, expiresAt: exp, from: buy ? quote : base, to: buy ? base : quote } };
}
// did the order trigger at price (QUOTE per BASE)
export function orderHit(o, price) {
  if (!(price > 0)) return false;
  return o.type === 'limit_buy' || o.type === 'stop_loss' ? price <= o.triggerPrice : price >= o.triggerPrice;
}
export function orderText(o) {
  const w = { limit_buy: 'Buy ' + o.base + ' with ' + o.amount + ' ' + o.quote + ' when ' + o.base + ' ≤ ' + o.triggerPrice + ' ' + o.quote,
    limit_sell: 'Sell ' + o.amount + ' ' + o.base + ' when ' + o.base + ' ≥ ' + o.triggerPrice + ' ' + o.quote,
    take_profit: 'Take profit: sell ' + o.amount + ' ' + o.base + ' when ' + o.base + ' ≥ ' + o.triggerPrice + ' ' + o.quote,
    stop_loss: 'Stop loss: sell ' + o.amount + ' ' + o.base + ' when ' + o.base + ' ≤ ' + o.triggerPrice + ' ' + o.quote };
  return w[o.type] || o.type;
}
// refusals while executing an order: these codes wait for the next price check (the order stays active); others mean the order failed
export const ORDER_RETRY = new Set(['COOLDOWN', 'OUTSIDE_HOURS', 'PRICE_DEVIATION', 'NO_QUOTE', 'NO_REF_PRICE', 'BUSY', 'RPC', 'LOCKED', 'NONCE', 'SLIPPAGE', 'PAUSED', 'EXPIRED', 'DRAWDOWN_STOP']);

// ---------- P&L: FIFO in USD at prices at the time of the trade ----------
// receipts: the agent's receipts (newest first, as in S.receipts). Swap = sale of `from` (proceeds usd) + purchase of `to` (cost usd).
// Stablecoins (isStable) are money: they have no lots. If the agent sells a coin it did not buy (the owner brought it in),
// the cost of that part is unknown: P&L on it is 0 and it is marked unmatched.
export function fifoPnl(receipts, isStable, priceOf) {
  const lots = {}, trades = []; let realized = 0, paid = 0, volume = 0;
  const list = (receipts || []).map((r, i) => [r, i]).sort((a, b) => (a[0].ts - b[0].ts) || (b[1] - a[1])).map(x => x[0]);   // newest first: at equal time, the one further down the list is older
  for (const r of list) {
    if (r.kind !== 'swap') { paid += Number(r.usd) || 0; continue; }
    const usd = Number(r.usd) || 0, amt = Number(r.amount) || 0, rec = Number(r.receive) || 0; volume += usd;
    let pnl = 0, unmatched = 0;
    if (!isStable(r.chain, r.from) && amt > 0) {
      const key = r.chain + ':' + r.from, q = lots[key] || (lots[key] = []); let left = amt, cost = 0;
      while (left > 1e-12 && q.length) { const l = q[0], take = Math.min(left, l.amt), c = l.cost * take / l.amt; cost += c; l.amt -= take; l.cost -= c; left -= take; if (l.amt <= 1e-12) q.shift(); }
      const matched = amt - left; unmatched = left > 1e-12 ? r6(left) : 0;
      pnl = usd * matched / amt - cost;
    }
    if (!isStable(r.chain, r.to) && rec > 0) (lots[r.chain + ':' + r.to] = lots[r.chain + ':' + r.to] || []).push({ amt: rec, cost: usd, ts: r.ts });
    realized += pnl;
    trades.push({ id: r.id, ts: r.ts, chain: r.chain, from: r.from, to: r.to, amount: amt, receive: rec, usd: r2(usd), pnl: r2(pnl), unmatched, planId: r.planId || null, orderId: r.orderId || null });
  }
  const positions = []; let unrealized = 0;
  for (const key of Object.keys(lots)) {
    const q = lots[key], amt = q.reduce((s, l) => s + l.amt, 0), cost = q.reduce((s, l) => s + l.cost, 0); if (!(amt > 1e-12)) continue;
    const [chain, sym] = key.split(':'), p = priceOf(chain, sym), value = p > 0 ? amt * p : null;
    if (value != null) unrealized += value - cost;
    positions.push({ chain, sym, amount: r6(amt), cost: r2(cost), price: p > 0 ? p : null, value: value == null ? null : r2(value), pnl: value == null ? null : r2(value - cost) });
  }
  const sold = trades.filter(x => x.pnl !== 0);
  return { method: 'FIFO', realizedUsd: r2(realized), unrealizedUsd: r2(unrealized), paidUsd: r2(paid), swapVolumeUsd: r2(volume), trades, positions,
    best: sold.slice().sort((a, b) => b.pnl - a.pnl).filter(x => x.pnl > 0).slice(0, 3), worst: sold.slice().sort((a, b) => a.pnl - b.pnl).filter(x => x.pnl < 0).slice(0, 3) };
}
