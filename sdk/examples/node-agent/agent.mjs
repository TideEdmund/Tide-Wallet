// Node agent: every N minutes "pays for API credits" through tide-bridge, logs every verdict, waits for the owner when asked.
//   node sdk/bridge/bridge.mjs            (once; open the printed link in Chrome, Connect this site, Connect agent)
//   SELLER=0x... node sdk/examples/node-agent/agent.mjs [--once] [--every 10] [--amount 1]
// SELLER must be on the agent's allow-list in Tide Wallet. Network: base-sepolia (test network) unless CHAIN is set.
import { TideBridgeClient, TideError } from '../../agent-js/src/bridge-client.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ONCE = process.argv.includes('--once');
const EVERY_MIN = Number(arg('every', process.env.EVERY_MIN || 10));
const AMOUNT = Number(arg('amount', process.env.AMOUNT || 1));
const CHAIN = process.env.CHAIN || 'base-sepolia';
const SELLER = process.env.SELLER || arg('seller', '');
const tide = new TideBridgeClient({ name: 'credits-bot' });
const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);

async function cycle() {
  const slot = Math.floor(Date.now() / (EVERY_MIN * 60000));          // one purchase per period: retries reuse the key
  const key = 'credits-' + slot;
  try {
    const L = await tide.limits();
    log('limits: today left', L.remaining.today, 'USDC · ask above', L.approveAbove, '· per payment', L.perTxLimit ?? 'off');
    const to = SELLER || (L.allowlist.find(x => x.chain === CHAIN) || {}).address;
    if (!to) { log('no SELLER and no allow-listed address on', CHAIN, '- ask the owner to add one'); return; }
    const c = await tide.check({ chain: CHAIN, amount: AMOUNT, to, source: 'api price list' });
    log('check:', c.verdict, c.code || '', c.estimate ? '(estimate)' : '(wallet)');
    if (c.verdict === 'refused') { log('skip: the wallet would refuse (' + c.code + '). Not sending.'); return; }
    let r = await tide.pay({ chain: CHAIN, amount: AMOUNT, to, source: 'api price list', what: 'API credits', idempotencyKey: key });
    if (r.status === 'pending') {
      log('pending: waiting for the owner until', new Date(r.expiresAt).toISOString().slice(11, 19), '(' + r.approvalId + ')');
      r = await r.wait();
    }
    if (r.status === 'sent') log('SENT', AMOUNT, 'USDC · tx', r.receipt && r.receipt.hash, r.replayed ? '(replayed, not paid twice)' : '');
    else if (r.status === 'refused') log('REFUSED <' + r.rail + '>', r.code, '-', r.explain || r.message, '· not retrying');
    else log(r.status.toUpperCase(), '-', r.message || 'nothing sent');
  } catch (e) {
    if (!(e instanceof TideError)) throw e;
    log('ERROR', e.code, '-', e.message, e.retryable ? '(nothing sent; next cycle will try again)' : '');
    if (e.code === 'IDEMPOTENCY_UNKNOWN' || e.code === 'BRIDGE_LOST') log('the last payment may have gone through: check Tide Wallet activity before anything else');
  }
}

await cycle();
if (!ONCE) { log('next run every', EVERY_MIN, 'min. Ctrl+C to stop.'); setInterval(cycle, EVERY_MIN * 60000); }
