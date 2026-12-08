// Check of the pinned swap contracts (Uniswap v3) on testnets and mainnets (--mainnets), without trusting a single source:
// router.factory() and quoter.factory() = factory; router.WETH9() = quoter.WETH9() = WETH; the factory has WETH/USDC pools; a 0.001 ETH -> USDC quote.
import { createPublicClient, http, parseAbi, parseEther, formatUnits } from 'viem';
import { CHAINS, TOKENS, DEX } from '../src/core/chains.js';

const RA = parseAbi(['function factory() view returns (address)', 'function WETH9() view returns (address)']);
const FA = parseAbi(['function getPool(address,address,uint24) view returns (address)']);
const PA = parseAbi(['function liquidity() view returns (uint128)']);
const QA = parseAbi(['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)']);
let bad = 0;
// node tools/check-dex.mjs            testnets
// node tools/check-dex.mjs --mainnets mainnets with a pinned Uniswap v3 (read-only: factory/WETH9/getPool/quote)
const MAIN = process.argv.includes('--mainnets');
for (const c of CHAINS.filter(x => DEX[x.id] && (MAIN ? !x.testnet : x.testnet))) {
  const d = DEX[c.id], U = TOKENS[c.id].find(t => t.symbol === 'USDC'), usdc = U.address;
  const pc = createPublicClient({ transport: http(c.rpc, { timeout: 20000 }) });
  try {
    const [rf, qf, rw, qw, code] = await Promise.all([
      pc.readContract({ address: d.router, abi: RA, functionName: 'factory' }), pc.readContract({ address: d.quoter, abi: RA, functionName: 'factory' }),
      pc.readContract({ address: d.router, abi: RA, functionName: 'WETH9' }), pc.readContract({ address: d.quoter, abi: RA, functionName: 'WETH9' }),
      pc.getCode({ address: d.factory })]);
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const okLinks = same(rf, d.factory) && same(qf, d.factory) && same(rw, d.weth) && same(qw, d.weth) && code && code.length > 2;
    console.log(c.name, okLinks ? 'links ok' : 'LINKS MISMATCH', { rf, qf, rw, qw });
    if (!okLinks) bad++;
    for (const fee of d.fees) {
      const pool = await pc.readContract({ address: d.factory, abi: FA, functionName: 'getPool', args: [d.weth, usdc, fee] });
      if (/^0x0{40}$/.test(pool)) { console.log('  fee', fee, 'no pool'); continue; }
      const liq = await pc.readContract({ address: pool, abi: PA, functionName: 'liquidity' });
      let q = '-'; try { const r = await pc.simulateContract({ address: d.quoter, abi: QA, functionName: 'quoteExactInputSingle', args: [{ tokenIn: d.weth, tokenOut: usdc, amountIn: parseEther('0.001'), fee, sqrtPriceLimitX96: 0n }] }); q = formatUnits(r.result[0], U.decimals) + ' USDC'; } catch (e) { q = 'quote failed: ' + (e.shortMessage || e.message).slice(0, 60); }
      console.log('  fee', fee, 'pool', pool, 'liquidity', liq.toString(), '0.001 ' + c.symbol + ' ->', q);
    }
  } catch (e) { bad++; console.log(c.name, 'ERR', e.shortMessage || e.message); }
}
process.exit(bad ? 1 : 0);
