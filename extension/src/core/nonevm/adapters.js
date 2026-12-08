// Network adapters for Bitcoin, Solana, Tron, Stellar: addresses, balances, send quote (fee, checks), signing and sending,
// transaction status, address history. Nodes are only the public URLs from chains.js (CSP + host_permissions). Keys arrive here
// from the engine for the duration of one signature (keys = { privateKey, publicKey }) and are never stored. The phrase never comes here.
// Node responses are untrusted data: numbers are validated, amounts are computed in integer minimal units (BigInt).
import { base64 } from '@scure/base';
import { makeRest } from './net.js';
import { slip10Ed25519, bip32Secp, PATHS } from './derive.js';
import { hexOf, fromHex, fromUnits, utf8 } from './bytes.js';
import * as btc from './btc.js';
import * as sol from './sol.js';
import * as tron from './tron.js';
import * as xlm from './xlm.js';

export function keysFor(id, seed, index) {
  if (id === 'bitcoin' || id === 'tron') return bip32Secp(seed, PATHS[id](index));
  if (id === 'solana' || id === 'stellar') return slip10Ed25519(seed, PATHS[id](index));
  throw new Error('unknown network ' + id);
}
export function addressFor(id, seed, index) {
  const k = keysFor(id, seed, index);
  if (id === 'bitcoin') return btc.p2wpkhAddress(k.publicKey);
  if (id === 'solana') return sol.addrOf(k.publicKey);
  if (id === 'tron') return tron.addrFromPub(k.publicKey);
  return xlm.addrOf(k.publicKey);
}
// wrong network: a clear "this is an X address, but you are sending on Y"
export function guessFamily(s) {
  s = String(s || '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return 'EVM (0x…)';
  if (/^(bc1|BC1)[a-zA-Z0-9]{8,87}$/.test(s) || /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(s)) return 'Bitcoin';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return 'Tron';
  if (/^G[A-Z2-7]{55}$/.test(s)) return 'Stellar';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return 'Solana';
  return null;
}
const DECODE = { bitcoin: btc.decodeAddress, solana: sol.decodeAddress, tron: tron.decodeAddress, stellar: xlm.decodeAddress };
const NAMES = { bitcoin: 'Bitcoin', solana: 'Solana', tron: 'Tron', stellar: 'Stellar' };
// address check for the network: { ok, address, warn? } or { ok:false, error }
export function checkAddress(id, s) {
  const d = DECODE[id] && DECODE[id](s);
  if (!d) return { ok: false, error: 'Unknown network.' };
  if (d.error) {
    if (d.error === 'empty') return { ok: false, error: '' };
    const fam = guessFamily(s);
    if (fam && fam !== NAMES[id] && !(id === 'solana' && fam === 'Solana')) return { ok: false, error: 'This is ' + (fam.startsWith('E') ? 'an ' : 'a ') + fam + ' address, not ' + NAMES[id] + '. Sending across networks loses the coins. Use a ' + NAMES[id] + ' address.' };
    return { ok: false, error: d.error };
  }
  const out = { ok: true, address: d.address };
  if (id === 'solana' && !d.onCurve) out.warn = 'This Solana address is not a normal wallet key (program-derived). Make sure the recipient expects coins here.';
  if (id === 'bitcoin' && d.type !== 'p2wpkh') out.warn = 'Bitcoin ' + d.type.toUpperCase() + ' address: fine to send to; this wallet itself uses bc1q (P2WPKH).';
  return out;
}

const big = x => { try { return BigInt(x); } catch (e) { return 0n; } };
const num = x => (Number.isFinite(Number(x)) ? Number(x) : 0);
const errOf = (code, message) => Object.assign(new Error(message), { code });
// send outcome unknown (connection drop / timeout while sending, odd response, refusal after node switch): the transaction id was computed
// locally before sending; use it to check history and the explorer. We do not say "Nothing was sent" here.
const UNSURE = 'The network did not confirm whether it was sent. Check the activity or the explorer before trying again.';
const unsure = hash => Object.assign(new Error(UNSURE), { code: 'UNCERTAIN', hash });
async function sendOnce(fn, hash) { try { return await fn(); } catch (e) { if (e && (e.network || e.code === 'RPC' || !e.code)) throw unsure(hash); throw e; } }

// ================= Bitcoin (mempool.space, fallback blockstream.info: Esplora REST) =================
function bitcoinAdapter(c, o) {
  const R = makeRest(c, o), now = o.now || (() => Date.now());
  async function get(path) { const r = await R.call(path); if (!r.ok) throw errOf('RPC', 'Bitcoin node answered ' + r.status); return r.data; }
  async function balances(addr) {
    const a = await get('/address/' + addr);
    const cs = a.chain_stats || {}, ms = a.mempool_stats || {};
    const conf = big(cs.funded_txo_sum) - big(cs.spent_txo_sum), pend = big(ms.funded_txo_sum) - big(ms.spent_txo_sum);
    return { BTC: conf + pend, _pending: pend };
  }
  async function utxos(addr) {
    const l = await get('/address/' + addr + '/utxo');
    return (Array.isArray(l) ? l : []).filter(u => u && /^[0-9a-f]{64}$/.test(u.txid) && Number.isInteger(u.vout) && Number.isSafeInteger(u.value) && u.value > 0)
      .map(u => ({ txid: u.txid, vout: u.vout, value: u.value, confirmed: !!(u.status && u.status.confirmed) }));
  }
  // rates: slow / normal / fast, sat/vB (mempool.space /v1/fees/recommended, else Esplora /fee-estimates)
  async function feeRates() {
    let r = null;
    try { const x = await R.call('/v1/fees/recommended'); if (x.ok && x.data && x.data.fastestFee) r = { slow: x.data.hourFee, normal: x.data.halfHourFee, fast: x.data.fastestFee, min: x.data.minimumFee }; } catch (e) { /* below */ }
    if (!r) { const e = await get('/fee-estimates'); r = { slow: e['6'] || e['12'] || e['3'], normal: e['3'] || e['2'] || e['6'], fast: e['1'] || e['2'] || e['3'], min: e['1008'] || e['144'] || 1 }; }
    const clamp = v => Math.min(btc.MAX_FEE_RATE, Math.max(btc.MIN_RELAY, Math.ceil(num(v) || btc.MIN_RELAY)));
    return { slow: clamp(r.slow), normal: clamp(r.normal), fast: clamp(r.fast), min: clamp(r.min) };
  }
  async function quote({ from, to, token, units, level }) {
    const d = btc.decodeAddress(to), rates = await feeRates(), lv = ['slow', 'normal', 'fast'].includes(level) ? level : 'normal', rate = rates[lv];
    const [us, bal] = await Promise.all([utxos(from), balances(from)]);
    const out = { errors: [], warnings: [], notes: [], fee: 0n, feeRate: rate, feeLevel: lv, feeRates: rates };
    if (Number(units) < btc.DUST[d.type]) out.errors.push('Below the dust limit: send at least ' + fromUnits(BigInt(btc.DUST[d.type]), 8) + ' BTC to this address type.');
    const pick = btc.selectCoins(us, Number(units), rate, d.type);
    if (pick.error) {
      const conf = us.filter(u => u.confirmed).reduce((s, u) => s + u.value, 0);
      out.errors.push(bal._pending > 0n && conf < Number(units) ? 'Not enough confirmed BTC: incoming coins are spendable after the first confirmation.' : 'Not enough BTC for the amount and the network fee.');
      out.fee = BigInt(Math.ceil(btc.vsizeOf(1, [d.type, 'p2wpkh']) * rate));
      return out;
    }
    out.fee = BigInt(pick.fee); out.vsize = pick.vsize;
    out.plan = { inputs: pick.inputs, change: pick.change, amount: Number(units), to: d.address, rate };
    out.notes.push('Change goes back to your own address (' + pick.inputs.length + ' input' + (pick.inputs.length > 1 ? 's' : '') + ', ' + pick.vsize + ' vB at ' + rate + ' sat/vB). Replace-by-fee is on.');
    if (pick.dustToFee) out.notes.push('The leftover ' + pick.dustToFee + ' sat is below the dust limit and goes to the fee.');
    if (rate * pick.vsize > Number(units) * 0.2) out.warnings.push('The network fee is more than 20 % of the amount.');
    return out;
  }
  async function send(plan, keys) {
    const tx = btc.buildSigned({ priv: keys.privateKey, pub: keys.publicKey, inputs: plan.inputs, to: plan.to, amount: plan.amount, change: plan.change });
    const r = await sendOnce(() => R.call('/tx', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: tx.hex, text: true }), tx.txid);
    const body = String(r.data || '').trim();
    if (r.ok && /^[0-9a-f]{64}$/.test(body)) { if (body !== tx.txid) throw unsure(tx.txid); return { hash: tx.txid }; }
    if (/already|txn-already-known|already in block chain/i.test(body)) return { hash: tx.txid };
    if (r.failedOver) throw unsure(tx.txid);                              // a fallback refusal after a primary failure proves nothing (coins may have left with the first request)
    if (/insufficient fee|min relay fee|mempool min fee/i.test(body)) throw errOf('REJECTED', 'The network rejected the fee as too low. Pick a faster fee and try again. Nothing was sent.');
    if (/missingorspent|bad-txns-inputs/i.test(body)) throw errOf('REJECTED', 'Some coins were already spent (another send is pending?). Wait for it and try again. Nothing was sent.');
    throw errOf('REJECTED', 'The Bitcoin node rejected the transaction: ' + body.slice(0, 120) + '. Nothing was sent.');
  }
  async function status(hash) {
    const r = await R.call('/tx/' + hash + '/status'); if (r.status === 404) return null; if (!r.ok || !r.data) return null;
    return r.data.confirmed ? 'done' : 'pending';                       // the node knows the id (mempool): sent
  }
  async function history(addr) {
    const l = await get('/address/' + addr + '/txs');
    return (Array.isArray(l) ? l : []).slice(0, 25).map(t => {
      const inV = (t.vout || []).filter(v => v.scriptpubkey_address === addr).reduce((s, v) => s + num(v.value), 0);
      const outV = (t.vin || []).filter(v => v.prevout && v.prevout.scriptpubkey_address === addr).reduce((s, v) => s + num(v.prevout.value), 0);
      const delta = inV - outV;
      return { hash: String(t.txid), ts: t.status && t.status.block_time ? t.status.block_time * 1000 : now(), status: t.status && t.status.confirmed ? 'done' : 'pending', dir: delta >= 0 ? 'in' : 'out', asset: 'BTC', amount: Math.abs(delta) / 1e8, fee: num(t.fee) / 1e8 };
    });
  }
  return { rest: R, balances, quote, send, status, history, feeRates };
}

// ================= Solana (JSON-RPC: api.mainnet-beta.solana.com, fallback publicnode) =================
function solanaAdapter(c, o, tokens) {
  const R = makeRest(c, o), now = o.now || (() => Date.now());
  const mints = tokens.filter(t => !t.native);
  // tokens = only the wallet's ATAs (address derived locally), in one getMultipleAccounts: this is not an "indexed" call, so
  // free public nodes serve it too (getTokenAccountsByOwner on publicnode needs a key). Owner and mint in the response are verified.
  async function tokenAccounts(owner) {
    const atas = mints.map(t => sol.ataOf(owner, t.address));
    const r = await R.rpc('getMultipleAccounts', [atas, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    return ((r && r.value) || []).map((a, k) => {
      const i = a && a.owner === sol.TOKEN && a.data && a.data.parsed && a.data.parsed.info;
      return i && i.mint === mints[k].address && i.owner === owner ? { pubkey: atas[k], mint: i.mint, amount: big(i.tokenAmount && i.tokenAmount.amount), decimals: i.tokenAmount && i.tokenAmount.decimals } : null;
    }).filter(Boolean);
  }
  async function balances(addr) {
    const [b, ta] = await Promise.all([R.rpc('getBalance', [addr, { commitment: 'confirmed' }]), tokenAccounts(addr)]);
    const out = { SOL: big(b && b.value) };
    for (const t of mints) out[t.symbol] = ta.filter(a => a.mint === t.address).reduce((s, a) => s + a.amount, 0n);
    return out;
  }
  async function accountInfo(a) { const r = await R.rpc('getAccountInfo', [a, { encoding: 'base64', commitment: 'confirmed' }]); return r ? r.value : null; }
  async function build(from, to, t, units, blockhash, needAta) {
    if (t.native) return sol.compileMessage(from, [sol.ix.transfer(from, to, units)], blockhash);
    const src = sol.ataOf(from, t.address), dst = sol.ataOf(to, t.address), ins = [];
    if (needAta) ins.push(sol.ix.createAtaIdempotent(from, dst, to, t.address));
    ins.push(sol.ix.transferChecked(src, t.address, dst, from, units, t.decimals));
    return sol.compileMessage(from, ins, blockhash);
  }
  async function fee(msg) { const r = await R.rpc('getFeeForMessage', [sol.msgBase64(msg), { commitment: 'confirmed' }]); const v = r && r.value; return v == null ? 5000n * BigInt(msg.nSig) : big(v); }
  async function quote({ from, to, token, units }) {
    const t = tokens.find(x => x.symbol === token), out = { errors: [], warnings: [], notes: [], fee: 0n };
    const [bh, bal, info] = await Promise.all([R.rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]), balances(from), accountInfo(to)]);
    if (info && info.owner === sol.TOKEN) { out.errors.push('This is a token account, not a wallet address. Ask the recipient for their Solana wallet address.'); return out; }
    if (info && info.executable) { out.errors.push('This is a program, not a wallet address.'); return out; }
    let needAta = false, rent = 0n;
    if (!t.native) {
      const dst = sol.ataOf(to, t.address), di = await accountInfo(dst);
      if (!di) { needAta = true; rent = big(await R.rpc('getMinimumBalanceForRentExemption', [165])) || BigInt(sol.RENT_TOKEN_ACCOUNT); }
      const mine = await tokenAccounts(from), ata = sol.ataOf(from, t.address), own = mine.find(a => a.pubkey === ata && a.mint === t.address);
      if (!own || own.amount < units) out.errors.push('Not enough ' + t.symbol + (own || !(bal[t.symbol] > 0n) ? '.' : ' in your main token account.'));
    }
    const msg = await build(from, to, t, units, bh.value.blockhash, needAta), f = await fee(msg);
    out.fee = f + rent; out.networkFee = f; out.rent = rent;
    if (needAta) out.notes.push('The recipient has no ' + t.symbol + ' account yet: this send creates it and pays its rent of ' + fromUnits(rent, 9) + ' SOL (refundable only to the recipient, who owns it).');
    const solNeed = (t.native ? units : 0n) + f + rent;
    if (t.native && units > bal.SOL) out.errors.push('Not enough SOL.');
    else if (solNeed > bal.SOL) out.errors.push('Not enough SOL for the network fee' + (rent ? ' and the account rent' : '') + '.');
    if (t.native) {
      const toBal = info ? big(info.lamports) : 0n;
      if (toBal === 0n && units < BigInt(sol.RENT_SYSTEM)) out.errors.push('This address has no SOL yet: a new Solana account needs at least ' + fromUnits(BigInt(sol.RENT_SYSTEM), 9) + ' SOL. Send more.');
      const left = bal.SOL - units - f;
      if (left > 0n && left < BigInt(sol.RENT_SYSTEM)) out.errors.push('This would leave ' + fromUnits(left, 9) + ' SOL: keep at least ' + fromUnits(BigInt(sol.RENT_SYSTEM), 9) + ' SOL (rent) or send everything.');
    }
    out.plan = { to, token: t.symbol, units: units.toString(), needAta, netFee: f.toString() };
    return out;
  }
  async function send(plan, keys) {
    const from = sol.addrOf(keys.publicKey), t = tokens.find(x => x.symbol === plan.token), units = BigInt(plan.units);
    const bh = await R.rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]);
    const msg = await build(from, plan.to, t, units, bh.value.blockhash, plan.needAta);
    const why = sol.checkIntent(msg.bytes, t.native ? { kind: 'sol', from, to: plan.to, amount: units } : { kind: 'spl', from, mint: t.address, dstAta: sol.ataOf(plan.to, t.address), amount: units, decimals: t.decimals });
    if (why) throw errOf('REJECTED', 'The transaction did not match what you confirmed (' + why + '). Nothing was sent.');
    const f = await fee(msg); if (f > BigInt(plan.netFee) + 5000n) throw errOf('QUOTE_EXPIRED', 'The network fee went up since the quote. Check it again. Nothing was sent.');
    const tx = sol.signTx(msg, keys.privateKey);
    try {
      const sig = await R.rpc('sendTransaction', [tx.base64, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5 }]);
      if (sig !== tx.signature) throw unsure(tx.signature);
      return { hash: tx.signature };
    } catch (e) {
      if (e.code === 'UNCERTAIN') throw e;
      if (e.code === 'RPC' || e.network) throw unsure(tx.signature);       // drop / timeout: the signature may have arrived
      if (e.code) throw e;
      const m = String(e.message || '');
      if (/already been processed/i.test(m)) return { hash: tx.signature };
      if (e.failedOver) throw unsure(tx.signature);
      if (/insufficient (funds|lamports)|0x1\b/i.test(m)) throw errOf('FUNDS', 'Not enough funds for the amount and the network fee. Nothing was sent.');
      throw errOf('REJECTED', 'The Solana node rejected the transaction: ' + m.slice(0, 140) + '. Nothing was sent.');
    }
  }
  async function status(hash) {
    const r = await R.rpc('getSignatureStatuses', [[hash], { searchTransactionHistory: true }]), s = r && r.value && r.value[0];
    if (!s) return null; if (s.err) return 'failed';
    return s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized' ? 'done' : 'pending';
  }
  async function history(addr) {
    const l = await R.rpc('getSignaturesForAddress', [addr, { limit: 20, commitment: 'confirmed' }]);
    return (Array.isArray(l) ? l : []).map(x => ({ hash: String(x.signature), ts: x.blockTime ? x.blockTime * 1000 : now(), status: x.err ? 'failed' : 'done', dir: null, asset: null, amount: null, memo: x.memo ? String(x.memo).slice(0, 60) : null }));
  }
  return { rest: R, balances, quote, send, status, history };
}

// ================= Tron (TronGrid HTTP API, fallback publicnode) =================
function tronAdapter(c, o, tokens) {
  const R = makeRest(c, o), now = o.now || (() => Date.now());
  const usdt = tokens.find(t => t.symbol === 'USDT');
  async function post(path, body, meta) { const r = await R.call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw errOf('RPC', 'Tron node answered ' + r.status); return meta ? { ...(r.data || {}), _failedOver: !!r.failedOver } : r.data || {}; }
  let params = null, paramsAt = 0;
  async function chainParams() {
    if (params && now() - paramsAt < 600000) return params;
    const p = await post('/wallet/getchainparameters', {}), m = {};
    for (const x of (p.chainParameter || [])) if (x && typeof x.key === 'string') m[x.key] = num(x.value);
    params = { energyFee: m.getEnergyFee || 100, byteFee: m.getTransactionFee || 1000, newAccount: m.getCreateNewAccountFeeInSystemContract || 1000000, createAccount: m.getCreateAccountFee || 100000 }; paramsAt = now();
    return params;
  }
  const word = h => BigInt('0x' + (String(h || '0').slice(0, 64) || '0'));
  async function trc20Balance(addr, t) {
    const a = tron.addrToBytes(addr);
    const r = await post('/wallet/triggerconstantcontract', { owner_address: addr, contract_address: t.address, function_selector: 'balanceOf(address)', parameter: '0'.repeat(24) + hexOf(a.slice(1)), visible: true });
    const h = r.constant_result && r.constant_result[0]; return h && /^[0-9a-f]{64}$/i.test(h) ? word(h) : 0n;
  }
  async function balances(addr) {
    const [acc, u] = await Promise.all([post('/wallet/getaccount', { address: addr, visible: true }), usdt ? trc20Balance(addr, usdt) : 0n]);
    return { TRX: big(acc.balance || 0), USDT: u, _active: !!(acc && acc.address) };
  }
  async function resources(addr) {
    const r = await post('/wallet/getaccountresource', { address: addr, visible: true });
    return { freeNet: Math.max(0, num(r.freeNetLimit) - num(r.freeNetUsed)), net: Math.max(0, num(r.NetLimit) - num(r.NetUsed)), energy: Math.max(0, num(r.EnergyLimit) - num(r.EnergyUsed)) };
  }
  const DUMMY_REF = { refBlockBytes: new Uint8Array(2).fill(1), refBlockHash: new Uint8Array(8).fill(1) };
  function rawFor(kind, from, to, units, ref, ts, feeLimit, t) {
    if (kind === 'trx') return tron.encodeRaw({ type: 1, owner: tron.addrToBytes(from), to: tron.addrToBytes(to), amount: units, ...ref, expiration: ts + 60000, timestamp: ts });
    return tron.encodeRaw({ type: 31, owner: tron.addrToBytes(from), contract: tron.addrToBytes(t.address), data: tron.trc20TransferData(tron.addrToBytes(to), units), ...ref, expiration: ts + 60000, timestamp: ts, feeLimit });
  }
  async function quote({ from, to, token, units }) {
    const t = tokens.find(x => x.symbol === token), kind = t.native ? 'trx' : 'trc20', out = { errors: [], warnings: [], notes: [], fee: 0n };
    const [P, res, bal, dst] = await Promise.all([chainParams(), resources(from), balances(from), post('/wallet/getaccount', { address: to, visible: true })]);
    const toActive = !!(dst && dst.address), ts = now();
    let energy = 0, burnEnergy = 0n, feeLimit = 0;
    if (kind === 'trc20') {
      const r = await post('/wallet/triggerconstantcontract', { owner_address: from, contract_address: t.address, function_selector: 'transfer(address,uint256)', parameter: hexOf(tron.trc20TransferData(tron.addrToBytes(to), units).slice(4)), visible: true });
      energy = num(r.energy_used) + num(r.energy_penalty);
      if (!(energy > 0)) energy = toActive ? 65000 : 130000;                // node gave no estimate: typical values for a USDT transfer
      burnEnergy = BigInt(Math.max(0, energy - res.energy)) * BigInt(P.energyFee);
      feeLimit = Math.min(150 * tron.SUN, Math.max(Number(burnEnergy) * 1.5, 5 * tron.SUN));   // cap on burning for energy; only the actual amount is charged
      feeLimit = Math.ceil(feeLimit / 1000) * 1000;
    }
    const bytes = tron.bandwidthOf(rawFor(kind, from, to, units, DUMMY_REF, ts, feeLimit, t));
    let burnBw = 0n, newAcc = 0n;
    if (kind === 'trx' && !toActive) { newAcc = BigInt(P.newAccount) + (res.net >= bytes ? 0n : BigInt(P.createAccount)); }   // recipient activation: free bandwidth is not used
    else if (res.freeNet + res.net < bytes) burnBw = BigInt(bytes) * BigInt(P.byteFee);
    const burn = burnEnergy + burnBw + newAcc;
    out.fee = burn; out.feeMax = kind === 'trc20' ? BigInt(feeLimit) + burnBw : burn; out.energy = energy; out.bandwidth = bytes;
    if (kind === 'trx' && !toActive) out.notes.push('The recipient address is not activated yet: this send activates it and burns ' + fromUnits(newAcc, 6) + ' TRX.');
    if (kind === 'trc20') {
      out.notes.push('A USDT transfer needs about ' + energy.toLocaleString('en-US') + ' energy' + (res.energy ? ' (you have ' + res.energy.toLocaleString('en-US') + ')' : '') + '. Missing energy is paid by burning TRX: about ' + fromUnits(burnEnergy, 6) + ' TRX, up to ' + fromUnits(BigInt(feeLimit), 6) + ' TRX (fee limit).');
      if (!toActive) out.notes.push('The recipient has never used Tron: the first USDT to a new address costs about twice the energy.');
    }
    out.notes.push(burnBw ? 'Bandwidth: ' + bytes + ' bytes, not enough free bandwidth today, burns ' + fromUnits(burnBw, 6) + ' TRX.' : 'Bandwidth: ' + bytes + ' bytes from your free daily allowance.');
    if (kind === 'trx') { if (units + burn > bal.TRX) out.errors.push(units > bal.TRX ? 'Not enough TRX.' : 'Not enough TRX for the amount and the network fee.'); }
    else {
      if (units > bal.USDT) out.errors.push('Not enough USDT.');
      if (burn > bal.TRX) out.errors.push('Not enough TRX to pay for energy and bandwidth: about ' + fromUnits(burn, 6) + ' TRX is needed, you have ' + fromUnits(bal.TRX, 6) + ' TRX. Nothing would be sent.');
    }
    if (!bal._active) out.errors.push('This Tron account is not activated yet: receive some TRX first.');
    out.plan = { kind, to, token: t.symbol, units: units.toString(), feeLimit };
    return out;
  }
  async function send(plan, keys) {
    const from = tron.addrFromPub(keys.publicKey), t = tokens.find(x => x.symbol === plan.token), units = BigInt(plan.units);
    const blk = await post('/wallet/getnowblock', {}); if (!blk || !blk.blockID || !blk.block_header) throw errOf('RPC', 'The Tron node did not give a recent block. Nothing was sent.');
    const ref = tron.refFromBlock(blk), ts = Math.max(now(), ref.blockTs);
    const raw = rawFor(plan.kind, from, plan.to, units, { refBlockBytes: ref.refBlockBytes, refBlockHash: ref.refBlockHash }, ts, plan.feeLimit, t);
    const why = tron.verifyRaw(raw, { kind: plan.kind, owner: from, to: plan.to, amount: units, contract: t.address, maxFeeLimit: plan.feeLimit, now: ts - 1 });
    if (why) throw errOf('REJECTED', 'The transaction did not match what you confirmed (' + why + '). Nothing was sent.');
    const s = tron.signRaw(raw, keys.privateKey);
    let r; try { r = await post('/wallet/broadcasthex', { transaction: tron.txHex(raw, s.signature) }, true); } catch (e) { throw unsure(s.txID); }
    if (r.result === true || (r.code === 'DUP_TRANSACTION_ERROR')) return { hash: s.txID };
    if (r._failedOver) throw unsure(s.txID);
    let m = String(r.message || r.code || 'rejected'); if (/^[0-9a-f]+$/i.test(m) && m.length % 2 === 0) { try { m = new TextDecoder().decode(fromHex(m)); } catch (e) { /* hex */ } }
    if (/balance is not sufficient|insufficient|not enough/i.test(m)) throw errOf('FUNDS', 'Not enough TRX or tokens for this send. Nothing was sent.');
    throw errOf('REJECTED', 'The Tron node rejected the transaction: ' + m.slice(0, 120) + '. Nothing was sent.');
  }
  async function status(hash) {
    const r = await post('/wallet/gettransactioninfobyid', { value: hash });
    if (!r || !r.id) return null;
    const res = r.receipt && r.receipt.result; if (res && res !== 'SUCCESS') return 'failed';
    if (r.result === 'FAILED') return 'failed';
    return r.blockNumber ? 'done' : null;
  }
  async function history(addr) {
    const [a, b] = await Promise.all([R.call('/v1/accounts/' + addr + '/transactions?limit=20&only_confirmed=true').catch(() => null), usdt ? R.call('/v1/accounts/' + addr + '/transactions/trc20?limit=20&contract_address=' + usdt.address).catch(() => null) : null]);
    const out = [];
    for (const x of ((a && a.ok && a.data && a.data.data) || [])) {
      const ct = x.raw_data && x.raw_data.contract && x.raw_data.contract[0]; if (!ct || ct.type !== 'TransferContract') continue;
      const v = ct.parameter.value; let toA = null; try { toA = tron.bytesToAddr(fromHex(v.to_address)); } catch (e) { /* */ }
      out.push({ hash: String(x.txID), ts: num(x.block_timestamp) || now(), status: x.ret && x.ret[0] && x.ret[0].contractRet === 'SUCCESS' ? 'done' : 'failed', dir: toA === addr ? 'in' : 'out', asset: 'TRX', amount: num(v.amount) / 1e6 });
    }
    for (const x of ((b && b.ok && b.data && b.data.data) || [])) out.push({ hash: String(x.transaction_id), ts: num(x.block_timestamp) || now(), status: 'done', dir: x.to === addr ? 'in' : 'out', asset: 'USDT', amount: num(x.value) / 1e6 });
    return out.sort((x, y) => y.ts - x.ts).slice(0, 30);
  }
  return { rest: R, balances, quote, send, status, history, chainParams };
}

// ================= Stellar (Horizon: horizon.stellar.org, fallback Horizon LOBSTR) =================
function stellarAdapter(c, o, tokens) {
  const R = makeRest(c, o), now = o.now || (() => Date.now());
  const usdc = tokens.find(t => t.symbol === 'USDC');
  async function account(id) { const r = await R.call('/accounts/' + id); if (r.status === 404) return null; if (!r.ok) throw errOf('RPC', 'Stellar Horizon answered ' + r.status); return r.data; }
  const isUsdc = b => b.asset_type === 'credit_alphanum4' && b.asset_code === 'USDC' && b.asset_issuer === xlm.USDC_ISSUER;
  function minBalance(a) { return (2n + BigInt(num(a.subentry_count)) + BigInt(num(a.num_sponsoring)) - BigInt(num(a.num_sponsored))) * 5000000n; }
  function view(a) {
    if (!a) return { XLM: 0n, USDC: 0n, _exists: false, _min: 0n, _trust: false };
    const bs = Array.isArray(a.balances) ? a.balances : [], nat = bs.find(b => b.asset_type === 'native'), u = bs.find(isUsdc);
    const sell = nat ? xlm.toStroops(nat.selling_liabilities || '0') : 0n;
    return { XLM: nat ? xlm.toStroops(nat.balance) : 0n, USDC: u ? xlm.toStroops(u.balance) : 0n, _exists: true, _min: minBalance(a) + sell, _trust: !!u, _seq: String(a.sequence || '0') };
  }
  async function balances(addr) { return view(await account(addr)); }
  async function baseFee() {
    try { const r = await R.call('/fee_stats'); const d = r.data || {}; const v = Math.max(num(d.last_ledger_base_fee) || 100, num(d.fee_charged && d.fee_charged.p50) || 100); return Math.min(10000, Math.max(100, Math.ceil(v))); } catch (e) { return 100; }
  }
  async function quote({ from, to, token, units, memo }) {
    const t = tokens.find(x => x.symbol === token), out = { errors: [], warnings: [], notes: [], fee: 0n };
    const mm = xlm.checkMemo(memo || {}); if (mm.error) { out.errors.push(mm.error); return out; }
    const [me, dst, fee] = await Promise.all([balances(from), account(to).then(view), baseFee()]);
    out.fee = BigInt(fee); out.reserve = me._min;
    let op = 'payment';
    if (!me._exists) { out.errors.push('This Stellar account is not funded yet: receive at least 1 XLM first (the base reserve).'); }
    if (t.native) {
      if (!dst._exists) { op = 'create_account'; if (units < 10000000n) out.errors.push('This address does not exist on Stellar yet. The first send creates it and must be at least 1 XLM (the base reserve).'); else out.notes.push('The address does not exist yet: this send creates the account (create_account) with ' + fromUnits(units, 7) + ' XLM.'); }
      const spendable = me.XLM - me._min - BigInt(fee);
      if (units > spendable) out.errors.push(units > me.XLM ? 'Not enough XLM.' : 'Not enough XLM: ' + fromUnits(me._min, 7) + ' XLM must stay as the reserve of your account, plus the fee.');
    } else {
      if (!dst._exists) out.errors.push('This address does not exist on Stellar yet, so it cannot hold USDC. Send it XLM first (at least 1 XLM).');
      else if (!dst._trust) out.errors.push('The recipient has no USDC trustline (USDC by Circle). They must add USDC in their Stellar wallet before they can receive it. Nothing was sent.');
      if (units > me.USDC) out.errors.push('Not enough USDC.');
      if (me.XLM - me._min < BigInt(fee)) out.errors.push('Not enough XLM for the network fee above your reserve.');
    }
    out.notes.push('Your account keeps a reserve of ' + fromUnits(me._min || 10000000n, 7) + ' XLM (1 XLM base reserve' + (me._min > 10000000n ? ' + 0.5 XLM per trustline or other entry' : '') + '): it cannot be sent.');
    if (mm.type === 'none') out.warnings.push('No memo. Exchanges usually need a memo to credit your deposit: check before sending to an exchange.');
    out.plan = { op, to, token: t.symbol, units: units.toString(), memo: mm, fee };
    return out;
  }
  async function send(plan, keys) {
    const from = xlm.addrOf(keys.publicKey), t = tokens.find(x => x.symbol === plan.token), me = await account(from); if (!me) throw errOf('FUNDS', 'This Stellar account is not funded. Nothing was sent.');
    const ts = Math.floor(now() / 1000);
    const op = plan.op === 'create_account' ? { type: 'create_account', dest: plan.to, amount: BigInt(plan.units) } : { type: 'payment', dest: plan.to, asset: t.native ? { native: true } : { code: 'USDC', issuer: xlm.USDC_ISSUER }, amount: BigInt(plan.units) };
    const txXdr = xlm.encodeTx({ source: from, fee: plan.fee, seq: BigInt(me.sequence) + 1n, minTime: 0, maxTime: ts + 300, memo: plan.memo, ops: [op] });
    const env = xlm.signEnvelope(txXdr, keys.privateKey, keys.publicKey);
    const d = xlm.decodeEnvelope(env.xdr), o0 = d.ops[0];   // check what was signed
    if (d.source !== from || d.ops.length !== 1 || o0.dest !== plan.to || o0.amount !== BigInt(plan.units) || o0.type !== op.type || !xlm.verifyEnvelope(d)) throw errOf('REJECTED', 'The transaction did not match what you confirmed. Nothing was sent.');
    const r = await sendOnce(() => R.call('/transactions', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'tx=' + encodeURIComponent(env.xdr), timeoutMs: 30000 }), env.hash);
    if (r.ok && r.data && r.data.hash === env.hash) return { hash: env.hash };
    if (r.status === 504 || (r.ok && !(r.data && r.data.extras))) throw unsure(env.hash);   // Horizon: 504 = "not known yet", the transaction may have made it into a ledger
    const codes = r.data && r.data.extras && r.data.extras.result_codes, tc = codes && codes.transaction, oc = codes && codes.operations && codes.operations[0];
    if (tc === 'tx_bad_seq') { const ch = await R.call('/transactions/' + env.hash).catch(() => null); if (ch && ch.ok) return { hash: env.hash }; }
    if (r.failedOver && tc !== 'tx_bad_seq') throw unsure(env.hash);
    const why = { op_underfunded: 'Not enough funds.', op_low_reserve: 'This would go below the reserve.', op_no_trust: 'The recipient has no trustline for this asset.', op_no_destination: 'The recipient account does not exist.', tx_insufficient_fee: 'The fee was too low.', tx_insufficient_balance: 'Not enough XLM for the fee.', tx_too_late: 'The transaction expired.' }[oc || tc];
    throw errOf(oc === 'op_underfunded' || tc === 'tx_insufficient_balance' ? 'FUNDS' : 'REJECTED', 'Stellar rejected the transaction' + (why ? ': ' + why : ' (' + (oc || tc || r.status) + ')') + ' Nothing was sent.');
  }
  async function status(hash) {
    const r = await R.call('/transactions/' + hash); if (r.status === 404 || !r.ok || !r.data) return null;
    return r.data.successful === false ? 'failed' : 'done';
  }
  async function history(addr) {
    const r = await R.call('/accounts/' + addr + '/payments?order=desc&limit=20'); if (r.status === 404) return [];
    const l = (r.data && r.data._embedded && r.data._embedded.records) || [];
    return l.filter(x => x.type === 'payment' || x.type === 'create_account').map(x => {
      const to = x.to || x.account, asset = x.type === 'create_account' || x.asset_type === 'native' ? 'XLM' : String(x.asset_code || '?').slice(0, 12);
      return { hash: String(x.transaction_hash), ts: Date.parse(x.created_at) || now(), status: x.transaction_successful === false ? 'failed' : 'done', dir: to === addr ? 'in' : 'out', asset, amount: num(x.amount || x.starting_balance) };
    });
  }
  return { rest: R, balances, quote, send, status, history };
}

export function makeAdapters(chains, tokensOf, o = {}) {
  const out = {};
  for (const c of chains) {
    const t = tokensOf(c.id) || [];
    out[c.id] = c.id === 'bitcoin' ? bitcoinAdapter(c, o) : c.id === 'solana' ? solanaAdapter(c, o, t) : c.id === 'tron' ? tronAdapter(c, o, t) : c.id === 'stellar' ? stellarAdapter(c, o, t) : null;
  }
  return out;
}
export { btc, sol, tron, xlm, base64, utf8 };
