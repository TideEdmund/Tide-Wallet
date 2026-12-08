// TESTS ONLY. Fake Bitcoin (Esplora), Solana (JSON-RPC), Tron (HTTP API) and Stellar (Horizon) nodes in memory.
// They answer on the same URLs and in the same shape as the public nodes from chains.js, so they replace fetch entirely:
// unit tests (test/nonevm.test.js, test/nonevm-net.test.js) and e2e (test/e2e-nonevm.cjs via page.route). No network access.
// Transactions are real in shape: the signature is verified (BIP143 / ed25519 / secp256k1 recover / Stellar), amounts are deducted.
// Balances are SAMPLES. seedAll: any new address gets a sample balance on its first request.
import { base58, base64 } from '@scure/base';
import { ed25519 } from '@noble/curves/ed25519';
import * as btc from '../../src/core/nonevm/btc.js';
import * as sol from '../../src/core/nonevm/sol.js';
import * as tron from '../../src/core/nonevm/tron.js';
import * as xlm from '../../src/core/nonevm/xlm.js';
import { hexOf, fromHex } from '../../src/core/nonevm/bytes.js';

export const DEMO_NONEVM_SEED = { btc: 0.0123, sol: 1.75, solUsdc: 42, trx: 120, usdt: 35, xlm: 250, xlmUsdc: 18 };
const HOSTS = { 'mempool.space': 'btc', 'blockstream.info': 'btc', 'api.mainnet-beta.solana.com': 'sol', 'solana-rpc.publicnode.com': 'sol', 'api.trongrid.io': 'tron', 'tron-rpc.publicnode.com': 'tron', 'horizon.stellar.org': 'xlm', 'horizon.stellar.lobstr.co': 'xlm' };
export const FAKE_HOSTS = Object.keys(HOSTS);
const USDC_SOL = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', USDT_SOL = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';

export function createNonEvmFake(o = {}) {
  // seedAll: true = any new address gets a sample; 'first' = only the first address of each network (demo: account 1; the second account is empty)
  const now = o.now || (() => Date.now()), seedAll = o.seedAll || false, S = o.seed || DEMO_NONEVM_SEED, seeded = {};
  const seedNow = fam => { if (!seedAll || (seedAll === 'first' && seeded[fam])) return false; seeded[fam] = true; return true; };
  const st = { btc: {}, sol: {}, tron: {}, xlm: {}, log: [], down: new Set(o.down || []), calls: [] };
  let n = 1;
  const res = (status, body, text) => ({ ok: status >= 200 && status < 300, status, text: async () => (text ? String(body) : JSON.stringify(body)), json: async () => body });

  // ---------- Bitcoin ----------
  function bAcc(a) { if (!st.btc[a]) { st.btc[a] = { utxos: [], txs: [] }; if (/^bc1q/.test(a) && seedNow('btc')) fundBtc(a, S.btc); } return st.btc[a]; }
  function fundBtc(a, btcAmt, confirmed = true) { const acc = st.btc[a] || (st.btc[a] = { utxos: [], txs: [] }); acc.utxos.push({ txid: hexOf(new Uint8Array(32).map((_, i) => (i * 7 + n++) & 255)), vout: 0, value: Math.round(btcAmt * 1e8), confirmed }); }
  const allUtxo = () => Object.entries(st.btc).flatMap(([a, x]) => x.utxos.map(u => ({ ...u, a })));
  async function btcCall(path, opt, host) {
    path = path.replace(/^\/api/, '');
    let m;
    if ((m = /^\/address\/([^/]+)$/.exec(path))) { const a = bAcc(m[1]), c = a.utxos.filter(u => u.confirmed).reduce((s, u) => s + u.value, 0), p = a.utxos.filter(u => !u.confirmed).reduce((s, u) => s + u.value, 0); return res(200, { address: m[1], chain_stats: { funded_txo_sum: c, spent_txo_sum: 0 }, mempool_stats: { funded_txo_sum: p, spent_txo_sum: 0 } }); }
    if ((m = /^\/address\/([^/]+)\/utxo$/.exec(path))) return res(200, bAcc(m[1]).utxos.map(u => ({ txid: u.txid, vout: u.vout, value: u.value, status: { confirmed: u.confirmed } })));
    if ((m = /^\/address\/([^/]+)\/txs$/.exec(path))) return res(200, bAcc(m[1]).txs.slice().reverse());
    if (path === '/v1/fees/recommended' && host === 'mempool.space') return res(200, { fastestFee: 12, halfHourFee: 8, hourFee: 4, economyFee: 2, minimumFee: 1 });
    if (path === '/fee-estimates') return res(200, { 1: 12.3, 3: 8.1, 6: 4.2, 144: 1.1 });
    if ((m = /^\/tx\/([0-9a-f]{64})\/status$/.exec(path))) { const known = st.log.some(x => x.chain === 'bitcoin' && x.hash === m[1]); return known ? res(200, { confirmed: true, block_height: 900000 }) : res(404, 'Transaction not found', true); }
    if (path === '/tx' && opt.method === 'POST') {
      let tx; try { tx = btc.parse(String(opt.body)); } catch (e) { return res(400, 'sendrawtransaction RPC error: TX decode failed', true); }
      const U = allUtxo(), ins = tx.ins.map(i => U.find(u => u.txid === i.txid && u.vout === i.vout));
      if (ins.some(x => !x)) return res(400, 'sendrawtransaction RPC error: bad-txns-inputs-missingorspent', true);
      if (!btc.verifyP2wpkh(tx, ins.map(u => u.value))) return res(400, 'sendrawtransaction RPC error: non-mandatory-script-verify-flag (Signature must be zero for failed CHECK(MULTI)SIG operation)', true);
      const id = btc.txid(tx), from = ins[0].a;
      for (const u of ins) st.btc[u.a].utxos = st.btc[u.a].utxos.filter(x => !(x.txid === u.txid && x.vout === u.vout));
      tx.outs.forEach((out, k) => { const owner = Object.keys(st.btc).find(a => { const d = btc.decodeAddress(a); return d.script && hexOf(d.script) === hexOf(out.script); }); if (owner) st.btc[owner].utxos.push({ txid: id, vout: k, value: out.value, confirmed: false }); });
      const fee = ins.reduce((s, u) => s + u.value, 0) - tx.outs.reduce((s, x) => s + x.value, 0);
      st.btc[from].txs.push({ txid: id, fee, status: { confirmed: false }, vin: ins.map(u => ({ prevout: { scriptpubkey_address: u.a, value: u.value } })), vout: tx.outs.map(x => ({ value: x.value, scriptpubkey_address: Object.keys(st.btc).find(a => { const d = btc.decodeAddress(a); return d.script && hexOf(d.script) === hexOf(x.script); }) || null })) });
      st.log.push({ chain: 'bitcoin', hash: id, hex: String(opt.body), fee, tx });
      return res(200, id, true);
    }
    return res(404, 'not found', true);
  }

  // ---------- Solana ----------
  function sAcc(a) { if (!st.sol[a]) { st.sol[a] = { lamports: 0, tokens: {}, sigs: [] }; if (seedWallet(a) && seedNow('sol')) { st.sol[a].lamports = Math.round(S.sol * 1e9); st.sol[a].tokens[USDC_SOL] = Math.round(S.solUsdc * 1e6); } } return st.sol[a]; }
  const seedWallet = a => { try { return base58.decode(a).length === 32 && sol.onCurve(base58.decode(a)); } catch (e) { return false; } };
  function ataOwner(ata) { for (const [w, x] of Object.entries(st.sol)) for (const mint of Object.keys(x.tokens)) if (sol.ataOf(w, mint) === ata) return { owner: w, mint }; return null; }
  const BH = base58.encode(new Uint8Array(32).fill(7));
  function solRpc(method, p) {
    if (method === 'getBalance') return { context: { slot: 1 }, value: sAcc(p[0]).lamports };
    if (method === 'getTokenAccountsByOwner') { const a = sAcc(p[0]); return { context: { slot: 1 }, value: Object.entries(a.tokens).filter(([mint]) => !(p[1] && p[1].mint) || p[1].mint === mint).map(([mint, amt]) => ({ pubkey: sol.ataOf(p[0], mint), account: { owner: sol.TOKEN, data: { parsed: { info: { mint, owner: p[0], tokenAmount: { amount: String(amt), decimals: 6 } } } } } })) }; }
    if (method === 'getMultipleAccounts') return { context: { slot: 1 }, value: p[0].map(k => { const o = ataOwner(k); return o ? { lamports: 2039280, owner: sol.TOKEN, executable: false, data: { parsed: { info: { mint: o.mint, owner: o.owner, tokenAmount: { amount: String(st.sol[o.owner].tokens[o.mint]), decimals: 6 } } } } } : null; }) };
    if (method === 'getAccountInfo') {
      const x = st.sol[p[0]]; if (x && x.lamports > 0) return { context: { slot: 1 }, value: { lamports: x.lamports, owner: sol.SYSTEM, executable: false, data: ['', 'base64'] } };
      if (ataOwner(p[0])) return { context: { slot: 1 }, value: { lamports: 2039280, owner: sol.TOKEN, executable: false, data: ['', 'base64'] } };
      return { context: { slot: 1 }, value: null };
    }
    if (method === 'getLatestBlockhash') return { context: { slot: 1 }, value: { blockhash: BH, lastValidBlockHeight: 100 } };
    if (method === 'getFeeForMessage') { const b = base64.decode(p[0]); return { context: { slot: 1 }, value: 5000 * b[0] }; }
    if (method === 'getMinimumBalanceForRentExemption') return p[0] === 165 ? 2039280 : 890880;
    if (method === 'getSignatureStatuses') return { context: { slot: 1 }, value: p[0].map(sg => (st.log.some(x => x.hash === sg) ? { confirmationStatus: 'confirmed', err: null } : null)) };
    if (method === 'getSignaturesForAddress') return (st.sol[p[0]] ? st.sol[p[0]].sigs : []).slice().reverse().map(sg => ({ signature: sg, blockTime: Math.floor(now() / 1000), err: null }));
    if (method === 'sendTransaction') {
      const b = base64.decode(p[0]); if (b[0] !== 1) throw { code: -32602, message: 'expected one signature' };
      const sig = b.slice(1, 65), msg = b.slice(65), m = sol.parseMessage(msg);
      if (!ed25519.verify(sig, msg, base58.decode(m.keys[0]))) throw { code: -32003, message: 'Transaction signature verification failure' };
      const payer = sAcc(m.keys[0]); let spend = 5000;
      for (const i of m.ins) {
        const dv = new DataView(i.data.buffer, i.data.byteOffset, i.data.byteLength);
        if (i.program === sol.SYSTEM) { const lam = Number(dv.getBigUint64(4, true)); spend += lam; sAcc(i.accounts[1]).lamports += lam; }
        else if (i.program === sol.ATA_PROGRAM) { spend += 2039280; const ow = sAcc(i.accounts[2]); if (ow.tokens[i.accounts[3]] == null) ow.tokens[i.accounts[3]] = 0; }
        else if (i.program === sol.TOKEN) { const amt = Number(dv.getBigUint64(1, true)), mint = i.accounts[1], dst = ataOwner(i.accounts[2]); if ((payer.tokens[mint] || 0) < amt) throw { code: -32002, message: 'Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1' }; if (!dst) throw { code: -32002, message: 'Transaction simulation failed: invalid account data for instruction' }; payer.tokens[mint] -= amt; sAcc(dst.owner).tokens[mint] += amt; }
      }
      if (payer.lamports < spend) throw { code: -32002, message: 'Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.' };
      payer.lamports -= spend;
      const s58 = base58.encode(sig); payer.sigs.push(s58); st.log.push({ chain: 'solana', hash: s58, msg: m });
      return s58;
    }
    throw { code: -32601, message: 'Method not found' };
  }

  // ---------- Tron ----------
  function tAcc(a) { if (!st.tron[a]) { st.tron[a] = { trx: 0, usdt: 0, energy: 0, active: false, txs: [] }; if (/^T/.test(a) && seedNow('tron')) Object.assign(st.tron[a], { trx: Math.round(S.trx * 1e6), usdt: Math.round(S.usdt * 1e6), active: true }); } return st.tron[a]; }
  let blockNum = 77000000;
  function tronCall(path, body) {
    if (path === '/wallet/getaccount') { const a = tAcc(body.address); return a.active ? { address: body.address, balance: a.trx } : {}; }
    if (path === '/wallet/getaccountresource') { const a = tAcc(body.address); return { freeNetLimit: 600, freeNetUsed: a.netUsed || 0, EnergyLimit: a.energy, EnergyUsed: 0 }; }
    if (path === '/wallet/getchainparameters') return { chainParameter: [{ key: 'getEnergyFee', value: 100 }, { key: 'getTransactionFee', value: 1000 }, { key: 'getCreateNewAccountFeeInSystemContract', value: 1000000 }, { key: 'getCreateAccountFee', value: 100000 }] };
    if (path === '/wallet/triggerconstantcontract') {
      if (body.function_selector === 'balanceOf(address)') return { result: { result: true }, constant_result: [BigInt(tAcc(body.owner_address).usdt).toString(16).padStart(64, '0')], energy_used: 935 };
      if (body.function_selector === 'transfer(address,uint256)') { const to = tron.bytesToAddr(fromHex('41' + body.parameter.slice(24, 64))); return { result: { result: true }, constant_result: ['0'.repeat(63) + '1'], energy_used: tAcc(to).usdt > 0 ? 64285 : 130285 }; }
    }
    if (path === '/wallet/getnowblock') { blockNum++; const id = blockNum.toString(16).padStart(16, '0') + hexOf(new Uint8Array(24).map((_, i) => (blockNum + i * 13) & 255)); return { blockID: id, block_header: { raw_data: { number: blockNum, timestamp: now() - 1500 } } }; }
    if (path === '/wallet/broadcasthex') {
      const fs = tron.pbDecode(fromHex(body.transaction)), raw = fs.find(x => x.f === 1).v, sig = fs.find(x => x.f === 2).v, d = tron.decodeRaw(raw), owner = tron.bytesToAddr(d.owner);
      if (tron.recoverSigner(raw, sig) !== owner) return { result: false, code: 'SIGERROR', message: hexOf(new TextEncoder().encode('Validate signature error')) };
      const me = tAcc(owner); let burn = 345;
      if (d.type === 1) { const to = tAcc(tron.bytesToAddr(d.to)); if (me.trx < Number(d.amount)) return { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: hexOf(new TextEncoder().encode('Validate TransferContract error, balance is not sufficient.')) }; me.trx -= Number(d.amount); if (!to.active) { burn += 1000000; to.active = true; } to.trx += Number(d.amount); }
      else { const toA = tron.bytesToAddr(fromHex('41' + hexOf(d.data.slice(16, 36)))), amt = Number(BigInt('0x' + hexOf(d.data.slice(36, 68)))), to = tAcc(toA); burn += (to.usdt > 0 ? 64285 : 130285) * 100; if (me.usdt < amt) return { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'REVERT' }; me.usdt -= amt; to.usdt += amt; }
      if (me.trx < burn) return { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: hexOf(new TextEncoder().encode('balance is not sufficient')) };
      me.trx -= burn; const id = tron.txIdOf(raw); me.txs.push(id); st.log.push({ chain: 'tron', hash: id, raw: d, burn });
      return { result: true, txid: id };
    }
    if (path === '/wallet/gettransactioninfobyid') return st.log.some(x => x.hash === body.value) ? { id: body.value, blockNumber: blockNum, receipt: { result: 'SUCCESS' } } : {};
    return null;
  }

  // ---------- Stellar ----------
  function xAcc(a, create) { if (!st.xlm[a] && (create || (/^G/.test(a) && seedNow('xlm')))) st.xlm[a] = { xlm: create ? 0n : BigInt(Math.round(S.xlm * 1e7)), usdc: create ? null : BigInt(Math.round(S.xlmUsdc * 1e7)), seq: 123456789000n, sub: create ? 0 : 1, ops: [] }; return st.xlm[a] || null; }
  const sStr = v => xlm.STROOPS && (v / 10000000n).toString() + '.' + (v % 10000000n).toString().padStart(7, '0');
  function xlmCall(path, opt) {
    let m;
    if ((m = /^\/accounts\/(G[A-Z2-7]{55})$/.exec(path))) { const a = xAcc(m[1]); if (!a) return res(404, { status: 404, title: 'Resource Missing' });
      return res(200, { id: m[1], sequence: a.seq.toString(), subentry_count: a.sub, num_sponsoring: 0, num_sponsored: 0, balances: [...(a.usdc != null ? [{ asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: xlm.USDC_ISSUER, balance: sStr(a.usdc) }] : []), { asset_type: 'native', balance: sStr(a.xlm), selling_liabilities: '0.0000000' }] }); }
    if ((m = /^\/accounts\/(G[A-Z2-7]{55})\/payments/.exec(path))) { const a = xAcc(m[1]); if (!a) return res(404, { status: 404 }); return res(200, { _embedded: { records: a.ops.slice().reverse() } }); }
    if (path === '/fee_stats') return res(200, { last_ledger_base_fee: '100', fee_charged: { p50: '100' } });
    if ((m = /^\/transactions\/([0-9a-f]{64})$/.exec(path))) return st.log.some(x => x.hash === m[1]) ? res(200, { hash: m[1], successful: true }) : res(404, { status: 404 });
    if (path === '/transactions' && opt.method === 'POST') {
      const env = xlm.decodeEnvelope(decodeURIComponent(String(opt.body).replace(/^tx=/, '')));
      const fail = (tc, oc) => res(400, { status: 400, extras: { result_codes: { transaction: tc, operations: oc ? [oc] : undefined } } });
      if (!xlm.verifyEnvelope(env)) return fail('tx_bad_auth');
      const me = xAcc(env.source); if (!me) return fail('tx_no_source_account');
      if (env.seq !== me.seq + 1n) return fail('tx_bad_seq');
      const op = env.ops[0], fee = BigInt(env.fee), hash = hexOf(xlm.txHash(env.txXdr));
      if (op.type === 'create_account') { if (xAcc(op.dest)) return fail('tx_failed', 'op_already_exists'); if (op.amount < 10000000n) return fail('tx_failed', 'op_low_reserve'); if (me.xlm - fee - op.amount < BigInt(2 + me.sub) * 5000000n) return fail('tx_failed', 'op_underfunded'); me.xlm -= op.amount; xAcc(op.dest, true).xlm = op.amount; }
      else { const to = xAcc(op.dest); if (!to) return fail('tx_failed', 'op_no_destination');
        if (op.asset.native) { if (me.xlm - fee - op.amount < BigInt(2 + me.sub) * 5000000n) return fail('tx_failed', 'op_underfunded'); me.xlm -= op.amount; to.xlm += op.amount; }
        else { if (to.usdc == null) return fail('tx_failed', 'op_no_trust'); if (me.usdc < op.amount) return fail('tx_failed', 'op_underfunded'); me.usdc -= op.amount; to.usdc += op.amount; } }
      me.xlm -= fee; me.seq += 1n;
      me.ops.push({ type: op.type === 'create_account' ? 'create_account' : 'payment', to: op.dest, account: op.dest, asset_type: op.asset && !op.asset.native ? 'credit_alphanum4' : 'native', asset_code: op.asset && op.asset.code, amount: sStr(op.amount), starting_balance: sStr(op.amount), transaction_hash: hash, created_at: new Date(now()).toISOString(), transaction_successful: true });
      st.log.push({ chain: 'stellar', hash, env });
      return res(200, { hash, successful: true });
    }
    return res(404, { status: 404 });
  }

  async function fetchFn(url, opt = {}) {
    const u = new URL(String(url)), fam = HOSTS[u.host];
    st.calls.push(u.host + u.pathname);
    if (!fam) throw new TypeError('fetch failed: ' + u.host + ' is not a fake host');
    if (st.down.has(u.host)) throw new TypeError('fetch failed');
    if (fam === 'btc') return btcCall(u.pathname, opt, u.host);
    if (fam === 'xlm') return xlmCall(u.pathname, opt);
    if (fam === 'tron') {
      if (u.pathname.startsWith('/v1/')) return res(200, { data: [], success: true });
      const r = tronCall(u.pathname, opt.body ? JSON.parse(opt.body) : {}); return r ? res(200, r) : res(404, { Error: 'not found' });
    }
    const j = JSON.parse(opt.body || '{}');
    try { return res(200, { jsonrpc: '2.0', id: j.id, result: solRpc(j.method, j.params || []) }); } catch (e) { return res(200, { jsonrpc: '2.0', id: j.id, error: { code: e.code || -32000, message: e.message || String(e) } }); }
  }
  return {
    fetch: fetchFn, state: st,
    fundBtc, sol: (a, sol_, usdc) => { const x = sAcc(a); x.lamports = Math.round(sol_ * 1e9); if (usdc != null) x.tokens[USDC_SOL] = Math.round(usdc * 1e6); return x; },
    tron: (a, trx, usdt, energy) => Object.assign(tAcc(a), { trx: Math.round(trx * 1e6), usdt: Math.round((usdt || 0) * 1e6), energy: energy || 0, active: true }),
    xlm: (a, x, usdc) => { const acc = xAcc(a, true); acc.xlm = BigInt(Math.round(x * 1e7)); acc.usdc = usdc == null ? null : BigInt(Math.round(usdc * 1e7)); acc.sub = usdc == null ? 0 : 1; return acc; },
    USDT_SOL
  };
}
