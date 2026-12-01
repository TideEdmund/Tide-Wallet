// Trading agent (test network): proposes a DCA plan and a limit order through tide-bridge, waits for the owner's ONE approval of each,
// then reports how they are doing. The wallet runs the plan steps and watches the order price itself; every step goes through the rails.
//   node sdk/bridge/bridge.mjs            (once; open the printed link in Chrome, Connect this site, Connect agent)
//   node sdk/examples/trading-agent/agent.mjs [--dca 5] [--every 1d] [--budget 50] [--buy-below 2900] [--order 10]
// The owner must turn on "Can swap" for the bridge agent (agent card → Swaps). Network: base-sepolia unless CHAIN is set. No mainnet by default.
import { TideBridgeClient, TideError } from '../../agent-js/src/bridge-client.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const CHAIN = process.env.CHAIN || 'base-sepolia';
const DCA = Number(arg('dca', 5)), EVERY = arg('every', '1d'), BUDGET = Number(arg('budget', 50));
const BUY_BELOW = Number(arg('buy-below', 0)), ORDER_USDC = Number(arg('order', 10));
const tide = new TideBridgeClient({ name: 'trading-bot' });
const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);
const why = r => '<' + r.rail + '> ' + r.code + ': ' + (r.message || '');

async function main() {
  const L = await tide.limits();
  log('swaps', L.canSwap ? 'on' : 'OFF (ask the owner to turn on Can swap)', '· networks', L.chains.join(', '));
  if (L.trading) log('trading rails: max slippage', L.trading.maxSlippageBps, 'bps · trade volume', L.trading.tradeDailyUsd ?? 'off', 'USD/day · cooldown', L.trading.cooldownSec ?? 'off', 's');

  // 1. DCA: buy ETH with DCA USDC every EVERY, total budget BUDGET USD (a hard cap). One approval by the owner.
  const plan = await tide.plan({ type: 'dca', params: { chain: CHAIN, from: 'USDC', to: 'ETH', amount: DCA }, schedule: EVERY, budget: BUDGET, source: 'DefiLlama', what: 'DCA into ETH' });
  if (plan.status === 'refused') log('plan refused (final, not retried):', why(plan));
  else {
    log('plan waits for the owner until', new Date(plan.expiresAt).toISOString().slice(11, 19), '(' + plan.planId + ')');
    const p = await plan.wait();
    log('plan:', p.status, p.status === 'active' ? '· the wallet runs each step on schedule while the browser is open' : '· nothing runs');
  }

  // 2. Limit order: buy ETH with ORDER_USDC USDC when ETH ≤ BUY_BELOW (default: 3 % under the price now, from the report positions or a guess).
  const below = BUY_BELOW || 2900;
  const order = await tide.order({ type: 'limit_buy', chain: CHAIN, pair: 'ETH/USDC', amount: ORDER_USDC, triggerPrice: below, expiresAt: Date.now() + 7 * 864e5, source: 'DefiLlama', what: 'buy the dip' });
  if (order.status === 'refused') log('order refused (final):', why(order));
  else if (order.status === 'active') log('order active at once (within the owner\'s "orders without approval")', order.orderId);
  else { log('order waits for the owner (' + order.orderId + ')'); const o = await order.wait(); log('order:', o.status); }

  // 3. What the wallet says about this agent
  const [plans, orders, rep] = await Promise.all([tide.plans(), tide.orders(), tide.report({ days: 7 })]);
  plans.forEach(x => log('plan', x.id, x.status, '· spent', x.spent, 'of', x.budget, 'USD · next', x.nextAt ? new Date(x.nextAt).toISOString().slice(0, 16) : '-'));
  orders.forEach(x => log('order', x.id, x.status, '· trigger', x.triggerPrice, '· last price', x.lastPrice ?? '-'));
  log('report 7 days: swaps', rep.swapVolumeUsd, 'USD · realized P&L', rep.realizedUsd, '· unrealized', rep.unrealizedUsd, '· refusals', rep.refusals.total);
}

main().catch(e => { log(e instanceof TideError ? 'ERROR ' + e.code + ': ' + e.message : e); process.exitCode = 1; });
