// Live check of Bitcoin / Solana / Tron / Stellar nodes (read-only, sends nothing): every URL from chains.js
// (primary and fallback) separately, on known public addresses. Plus checks of wallet formats against the live network:
// Solana getFeeForMessage and simulateTransaction (sigVerify) on a message built by the wallet; ATA vs getTokenAccountsByOwner;
// Tron validateaddress on a derived address; Stellar parse and rebuild of a fresh transaction XDR from the network.
// Tempo: only eth_chainId (the "soon" decision is in chains.js). No transaction is sent: simulateTransaction is a simulation.
//   node tools/check-nonevm.mjs
import { NONEVM } from '../src/core/chains.js';
import { mnemonicToSeedSync } from '@scure/bip39';
import { keysFor, addressFor } from '../src/core/nonevm/adapters.js';
import * as sol from '../src/core/nonevm/sol.js';
import * as xlm from '../src/core/nonevm/xlm.js';
import { hexOf } from '../src/core/nonevm/bytes.js';

const ABANDON = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about', seed = mnemonicToSeedSync(ABANDON);
const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', USDC_SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', SOL_OWNER = 'EHcege7dok1iYs7SxL2XzDPvhg6XzMVcx2V5SkMUurJP';
let pass = 0, fail = 0;
const line = (ok, name, info) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (info ? ' · ' + info : '')); };
async function get(url, o = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000), t0 = Date.now();
  try { const r = await fetch(url, { ...o, signal: ctl.signal }); const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) { /* text */ } return { status: r.status, ok: r.ok, j, txt, ms: Date.now() - t0 }; }
  finally { clearTimeout(t); }
}
const post = (url, body, ct = 'application/json') => get(url, { method: 'POST', headers: { 'content-type': ct }, body: typeof body === 'string' ? body : JSON.stringify(body) });
async function check(name, fn) { try { const r = await fn(); line(r.ok, name, r.info); } catch (e) { line(false, name, String(e && e.message || e).slice(0, 120)); } }

for (const c of NONEVM) {
  for (const [k, base] of [['main', c.rpc], ['backup', c.rpcFallback[0]]]) {
    const tag = c.name + ' ' + k + ' ' + new URL(base).host;
    if (c.id === 'bitcoin') {
      await check(tag + ': tip height', async () => { const r = await get(base + '/blocks/tip/height'); return { ok: r.ok && Number(r.txt) > 900000, info: r.txt + ' · ' + r.ms + ' ms' }; });
      await check(tag + ': genesis address balance', async () => { const r = await get(base + '/address/' + GENESIS); const v = r.j && r.j.chain_stats ? (r.j.chain_stats.funded_txo_sum - r.j.chain_stats.spent_txo_sum) / 1e8 : null; return { ok: v > 50, info: v + ' BTC' }; });
      await check(tag + ': UTXO list of the BIP84 test address', async () => { const r = await get(base + '/address/' + addressFor('bitcoin', seed, 0) + '/utxo'); return { ok: r.ok && Array.isArray(r.j), info: (r.j || []).length + ' UTXO' }; });
      await check(tag + ': fee rates', async () => { const a = await get(base + '/v1/fees/recommended'); if (a.ok && a.j && a.j.fastestFee) return { ok: true, info: 'fast ' + a.j.fastestFee + ' / normal ' + a.j.halfHourFee + ' / slow ' + a.j.hourFee + ' sat/vB' }; const b = await get(base + '/fee-estimates'); return { ok: b.ok && b.j && b.j['1'] > 0, info: 'Esplora: 1 blk ' + (b.j && b.j['1']) + ', 3 blk ' + (b.j && b.j['3']) + ', 6 blk ' + (b.j && b.j['6']) + ' sat/vB' }; });
    }
    if (c.id === 'solana') {
      const rpc = async (m, p) => { const r = await post(base, { jsonrpc: '2.0', id: 1, method: m, params: p }); if (!r.j) throw new Error('HTTP ' + r.status); if (r.j.error) throw Object.assign(new Error(r.j.error.message), { rpc: r.j.error }); return r.j.result; };
      await check(tag + ': getHealth', async () => ({ ok: (await rpc('getHealth', [])) === 'ok' }));
      await check(tag + ': balance + derived USDC ATA of a mainnet owner exists with that owner (getMultipleAccounts, what the wallet uses)', async () => { const b = await rpc('getBalance', [SOL_OWNER]); const ata = sol.ataOf(SOL_OWNER, USDC_SOL), t = await rpc('getMultipleAccounts', [[ata], { encoding: 'jsonParsed' }]); const i = t.value[0] && t.value[0].data.parsed.info; return { ok: b.value >= 0 && !!i && i.owner === SOL_OWNER && i.mint === USDC_SOL, info: (b.value / 1e9) + ' SOL · ATA ' + ata.slice(0, 8) + '… holds ' + (i ? i.tokenAmount.uiAmountString : '?') + ' USDC' }; });
      await check(tag + ': getFeeForMessage on a wallet-built SOL transfer (message format accepted)', async () => { const k = keysFor('solana', seed, 0), from = sol.addrOf(k.publicKey), bh = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]); const m = sol.compileMessage(from, [sol.ix.transfer(from, SOL_OWNER, 1000000n)], bh.value.blockhash); const f = await rpc('getFeeForMessage', [sol.msgBase64(m), { commitment: 'confirmed' }]); return { ok: f.value === 5000, info: 'fee ' + f.value + ' lamports' }; });
      await check(tag + ': simulateTransaction (sigVerify) of a wallet-signed SPL transfer: signature valid, fails only for missing funds', async () => {
        const k = keysFor('solana', seed, 0), from = sol.addrOf(k.publicKey), bh = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]);
        const m = sol.compileMessage(from, [sol.ix.createAtaIdempotent(from, sol.ataOf(SOL_OWNER, USDC_SOL), SOL_OWNER, USDC_SOL), sol.ix.transferChecked(sol.ataOf(from, USDC_SOL), USDC_SOL, sol.ataOf(SOL_OWNER, USDC_SOL), from, 1n, 6)], bh.value.blockhash);
        const tx = sol.signTx(m, k.privateKey), sim = async b64 => { try { const r = await rpc('simulateTransaction', [b64, { encoding: 'base64', sigVerify: true, commitment: 'confirmed' }]); return JSON.stringify(r.value.err); } catch (e) { return e.message; } };
        const why = await sim(tx.base64), bad = Uint8Array.from(Buffer.from(tx.base64, 'base64')); bad[5] ^= 1; const whyBad = await sim(Buffer.from(bad).toString('base64'));   // control: a corrupted signature must be rejected
        return { ok: /AccountNotFound|InvalidAccountForFee|InsufficientFunds|insufficient/i.test(why || '') && /signature/i.test(whyBad || ''), info: 'own tx: ' + String(why).slice(0, 40) + ' (signature passed; the test key holds no SOL) · tampered signature: ' + String(whyBad).slice(0, 60) };
      });
    }
    if (c.id === 'tron') {
      await check(tag + ': now block', async () => { const r = await post(base + '/wallet/getnowblock', {}); const n = r.j && r.j.block_header && r.j.block_header.raw_data.number; return { ok: n > 70000000, info: '#' + n + ' · ' + r.ms + ' ms' }; });
      await check(tag + ': USDT (TRC-20) totalSupply via triggerconstantcontract', async () => { const r = await post(base + '/wallet/triggerconstantcontract', { owner_address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', contract_address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', function_selector: 'totalSupply()', parameter: '', visible: true }); const h = r.j && r.j.constant_result && r.j.constant_result[0]; return { ok: !!h && BigInt('0x' + h) > 10n ** 15n, info: h ? Math.round(Number(BigInt('0x' + h) / 10n ** 6n) / 1e9) + ' bn USDT' : '' }; });
      await check(tag + ': chain parameters (energy and bandwidth prices)', async () => { const r = await post(base + '/wallet/getchainparameters', {}); const m = Object.fromEntries((r.j.chainParameter || []).map(x => [x.key, x.value])); return { ok: m.getEnergyFee > 0 && m.getTransactionFee > 0, info: 'energy ' + m.getEnergyFee + ' sun, byte ' + m.getTransactionFee + ' sun, new account ' + m.getCreateNewAccountFeeInSystemContract + ' sun' }; });
      await check(tag + ': validateaddress of the derived TUEZ… address', async () => { const a = addressFor('tron', seed, 0), r = await post(base + '/wallet/validateaddress', { address: a, visible: true }); return { ok: r.j && r.j.result === true, info: a }; });
    }
    if (c.id === 'stellar') {
      await check(tag + ': Circle USDC issuer account', async () => { const r = await get(base + '/accounts/' + xlm.USDC_ISSUER); return { ok: r.ok && r.j.id === xlm.USDC_ISSUER, info: 'sequence ' + (r.j && r.j.sequence) + ' · ' + r.ms + ' ms' }; });
      await check(tag + ': unfunded (random) address answers 404 (create_account path)', async () => { const r = await get(base + '/accounts/' + xlm.addrOf(crypto.getRandomValues(new Uint8Array(32)))); return { ok: r.status === 404, info: 'HTTP ' + r.status }; });
      await check(tag + ': fee_stats', async () => { const r = await get(base + '/fee_stats'); return { ok: r.ok && Number(r.j.last_ledger_base_fee) >= 100, info: 'base fee ' + (r.j && r.j.last_ledger_base_fee) + ' stroops' }; });
      await check(tag + ': latest payment envelope decodes and re-encodes byte-exact (wallet XDR)', async () => {
        const r = await get(base + '/payments?order=desc&limit=100&join=transactions'); let n = 0, same = 0;
        let left = 6;
        for (const x of r.j._embedded.records) { if (x.type !== 'payment' && x.type !== 'create_account') continue; if (x.asset_type === 'credit_alphanum12') continue;
          if (!x.transaction && left-- > 0) { const t = await get(base + '/transactions/' + x.transaction_hash); if (t.ok) x.transaction = t.j; }
          if (!x.transaction || x.transaction.operation_count !== 1 || x.transaction.source_account_muxed || x.transaction.memo_type === 'hash' || x.transaction.memo_type === 'return' || (x.to_muxed)) continue; let e; try { e = xlm.decodeEnvelope(x.transaction.envelope_xdr); } catch (er) { continue; } n++; if (hexOf(xlm.encodeTx({ source: e.source, fee: e.fee, seq: e.seq, cond: e.cond, minTime: e.minTime, maxTime: e.maxTime, memo: e.memo, ops: e.ops })) === hexOf(e.txXdr) && hexOf(xlm.txHash(e.txXdr)) === x.transaction.hash && xlm.verifyEnvelope(e)) same++; }
        return { ok: n > 0 && same === n, info: same + '/' + n + ' plain (G…, no memo hash) payment envelopes: hash and signature check out' };
      });
    }
  }
}
await check('Tempo (info only, not live): rpc.tempo.xyz eth_chainId', async () => { const r = await post('https://rpc.tempo.xyz', { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }); return { ok: r.j && parseInt(r.j.result, 16) === 4217, info: 'chainId ' + (r.j && parseInt(r.j.result, 16)) + ' · stays «soon» (no native coin; fees in TIP-20 via tx type 0x76)' }; });
console.log('\n' + pass + ' ok, ' + fail + ' fail');
process.exit(0);
