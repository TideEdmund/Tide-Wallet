// Bitcoin: addresses (bech32 / bech32m / base58check), output scripts, P2WPKH transaction (BIP141/BIP143), signing, coin selection.
// The wallet keeps one address per account: BIP84 native SegWit m/84'/0'/i'/0/0 (bc1q…). Change returns to the same address:
// simpler and more transparent (visible in history), at the cost of privacy: an observer links the payments. This is stated in STORE.md and on the send sheet.
// Transaction: version 2, RBF on (nSequence 0xfffffffd), nLockTime 0, all inputs are our own P2WPKH outputs.
import { sha256 } from '@noble/hashes/sha2';
import { ripemd160 } from '@noble/hashes/legacy';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bech32, bech32m, createBase58check } from '@scure/base';
import { concat, u32le, u64le, hexOf, fromHex, eq } from './bytes.js';

const b58c = createBase58check(sha256);
export const sha256d = b => sha256(sha256(b));
export const hash160 = b => ripemd160(sha256(b));
export const SEQ_RBF = 0xfffffffd;
export const MAX_FEE_RATE = 1000;                                           // sat/vB: above this is almost certainly a fee source error
export const MIN_RELAY = 1;                                                 // sat/vB: Bitcoin Core default minimum relay fee

// ---------- addresses ----------
export function p2wpkhAddress(pub33) { return bech32.encode('bc', [0, ...bech32.toWords(hash160(pub33))]); }
// address -> { type, script } or { error }. Mainnet accepted: P2PKH (1…), P2SH (3…), P2WPKH / P2WSH (bc1q…), P2TR (bc1p…).
export function decodeAddress(s) {
  s = String(s || '').trim();
  if (!s) return { error: 'empty' };
  if (/^(bc1|BC1)/.test(s)) {
    if (s !== s.toLowerCase() && s !== s.toUpperCase()) return { error: 'Mixed upper and lower case: not a valid bc1 address.' };
    const low = s.toLowerCase();
    let d = null, m = false;
    try { d = bech32.decode(low, 90); } catch (e) { try { d = bech32m.decode(low, 90); m = true; } catch (e2) { return { error: 'The bc1 address checksum does not match. Check every character.' }; } }
    if (d.prefix !== 'bc') return { error: 'Not a Bitcoin mainnet address.' };
    const ver = d.words[0], prog = Uint8Array.from(bech32.fromWords(d.words.slice(1)));
    if (ver === 0 && m) return { error: 'The bc1 address checksum does not match (wrong encoding for version 0).' };
    if (ver > 0 && !m) return { error: 'The bc1 address checksum does not match (wrong encoding for this version).' };
    if (ver === 0 && prog.length === 20) return { type: 'p2wpkh', script: concat(new Uint8Array([0x00, 0x14]), prog), address: low };
    if (ver === 0 && prog.length === 32) return { type: 'p2wsh', script: concat(new Uint8Array([0x00, 0x20]), prog), address: low };
    if (ver === 1 && prog.length === 32) return { type: 'p2tr', script: concat(new Uint8Array([0x51, 0x20]), prog), address: low };
    return { error: 'Unsupported bc1 address version.' };
  }
  if (/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(s)) {
    let b; try { b = b58c.decode(s); } catch (e) { return { error: 'The address checksum does not match. Check every character.' }; }
    if (b.length !== 21) return { error: 'Not a valid Bitcoin address.' };
    const h = b.slice(1);
    if (b[0] === 0x00) return { type: 'p2pkh', script: concat(new Uint8Array([0x76, 0xa9, 0x14]), h, new Uint8Array([0x88, 0xac])), address: s };
    if (b[0] === 0x05) return { type: 'p2sh', script: concat(new Uint8Array([0xa9, 0x14]), h, new Uint8Array([0x87])), address: s };
    return { error: 'Not a Bitcoin mainnet address.' };
  }
  if (/^(tb1|bcrt1|[mn2])/.test(s)) return { error: 'This is a Bitcoin testnet address. This wallet sends on Bitcoin mainnet only.' };
  return { error: 'Not a Bitcoin address. Bitcoin addresses start with bc1, 1 or 3.' };
}
// output size in vbytes and dust threshold (Bitcoin Core, dustRelayFee 3 sat/vB) by type
export const OUT_VB = { p2pkh: 34, p2sh: 32, p2wpkh: 31, p2wsh: 43, p2tr: 43 };
export const DUST = { p2pkh: 546, p2sh: 540, p2wpkh: 294, p2wsh: 330, p2tr: 330 };
export const IN_VB = 68;                                                    // P2WPKH input: 41 bytes + witness ~108 WU / 4
export const OVERHEAD_VB = 11;                                              // version, counters, nLockTime, SegWit marker and flag
export function vsizeOf(nIn, outTypes) { return OVERHEAD_VB + nIn * IN_VB + outTypes.reduce((s, t) => s + (OUT_VB[t] || 43), 0); }

// ---------- coin selection ----------
// utxos: [{ txid, vout, value(number, sat), confirmed }]. Confirmed only. Largest first (fewer inputs -> lower fee).
// -> { inputs, change, fee, vsize } or { error, need }
export function selectCoins(utxos, amount, rate, toType, o = {}) {
  amount = Number(amount); rate = Number(rate);
  const list = utxos.filter(u => u.confirmed !== false && u.value > 0).sort((a, b) => b.value - a.value).slice(0, o.maxInputs || 200);
  let sum = 0; const inputs = [];
  for (const u of list) {
    inputs.push(u); sum += u.value;
    const feeWith = Math.ceil(vsizeOf(inputs.length, [toType, 'p2wpkh']) * rate), feeNo = Math.ceil(vsizeOf(inputs.length, [toType]) * rate);
    if (sum >= amount + feeWith && sum - amount - feeWith >= DUST.p2wpkh) return { inputs, change: sum - amount - feeWith, fee: feeWith, vsize: vsizeOf(inputs.length, [toType, 'p2wpkh']) };
    if (sum >= amount + feeNo) return { inputs, change: 0, fee: sum - amount, vsize: vsizeOf(inputs.length, [toType]), dustToFee: sum - amount - feeNo };   // a remainder below dust goes to the fee
  }
  const need = amount + Math.ceil(vsizeOf(Math.max(1, inputs.length), [toType]) * rate);
  return { error: 'FUNDS', have: sum, need };
}

// ---------- serialization ----------
function varint(n) {
  if (n < 0xfd) return new Uint8Array([n]);
  if (n <= 0xffff) return new Uint8Array([0xfd, n & 0xff, n >> 8]);
  return concat(new Uint8Array([0xfe]), u32le(n));
}
const rev = b => Uint8Array.from(b).reverse();
// tx: { version, locktime, ins: [{ txid(hex, as in the API), vout, sequence, witness?: [Uint8Array] }], outs: [{ value, script }] }
export function serialize(tx, withWitness = true) {
  const parts = [u32le(tx.version)];
  const seg = withWitness && tx.ins.some(i => i.witness && i.witness.length);
  if (seg) parts.push(new Uint8Array([0x00, 0x01]));
  parts.push(varint(tx.ins.length));
  for (const i of tx.ins) parts.push(rev(fromHex(i.txid)), u32le(i.vout), varint(0), u32le(i.sequence));
  parts.push(varint(tx.outs.length));
  for (const o of tx.outs) parts.push(u64le(o.value), varint(o.script.length), o.script);
  if (seg) for (const i of tx.ins) { const w = i.witness || []; parts.push(varint(w.length)); for (const x of w) parts.push(varint(x.length), x); }
  parts.push(u32le(tx.locktime));
  return concat(...parts);
}
export const txid = tx => hexOf(rev(sha256d(serialize(tx, false))));
// BIP143: signature hash of input k (SIGHASH_ALL) for P2WPKH; scriptCode = 76a914{hash160(pub)}88ac, amount is the value of the spent output
export function sighashP2wpkh(tx, k, pubHash20, amount) {
  const hashPrevouts = sha256d(concat(...tx.ins.map(i => concat(rev(fromHex(i.txid)), u32le(i.vout)))));
  const hashSequence = sha256d(concat(...tx.ins.map(i => u32le(i.sequence))));
  const hashOutputs = sha256d(concat(...tx.outs.map(o => concat(u64le(o.value), varint(o.script.length), o.script))));
  const inp = tx.ins[k], scriptCode = concat(new Uint8Array([0x19, 0x76, 0xa9, 0x14]), pubHash20, new Uint8Array([0x88, 0xac]));
  const pre = concat(u32le(tx.version), hashPrevouts, hashSequence, rev(fromHex(inp.txid)), u32le(inp.vout), scriptCode, u64le(amount), u32le(inp.sequence), hashOutputs, u32le(tx.locktime), u32le(1));
  return { hash: sha256d(pre), hashPrevouts, hashSequence, hashOutputs };
}
// sign all inputs (all are our P2WPKH): DER (low-S, RFC6979) + SIGHASH_ALL
export function signP2wpkh(tx, priv, pub33, amounts) {
  const h160 = hash160(pub33);
  tx.ins.forEach((inp, k) => {
    const { hash } = sighashP2wpkh(tx, k, h160, amounts[k]);
    const sig = secp256k1.sign(hash, priv, { lowS: true });
    inp.witness = [concat(sig.toDERRawBytes(), new Uint8Array([0x01])), pub33];
  });
  return tx;
}
// check: every input signature matches the key and amounts (before sending and in tests)
export function verifyP2wpkh(tx, amounts) {
  return tx.ins.every((inp, k) => {
    const [sigH, pub] = inp.witness || []; if (!sigH || !pub || sigH[sigH.length - 1] !== 0x01) return false;
    const { hash } = sighashP2wpkh(tx, k, hash160(pub), amounts[k]);
    try { return secp256k1.verify(secp256k1.Signature.fromDER(sigH.slice(0, -1)), hash, pub, { lowS: false }); } catch (e) { return false; }
  });
}
// raw transaction parsing (for tests on real network transactions)
export function parse(raw) {
  const b = typeof raw === 'string' ? fromHex(raw) : raw; let o = 0;
  const rd = n => { const x = b.slice(o, o + n); o += n; if (x.length !== n) throw new Error('short tx'); return x; };
  const u32 = () => new DataView(rd(4).buffer).getUint32(0, true);
  const vi = () => { const f = rd(1)[0]; if (f < 0xfd) return f; if (f === 0xfd) { const x = rd(2); return x[0] | (x[1] << 8); } if (f === 0xfe) return u32(); throw new Error('varint too big'); };
  const tx = { version: u32(), ins: [], outs: [], locktime: 0 };
  let seg = false; if (b[o] === 0 && b[o + 1] === 1) { seg = true; o += 2; }
  const nIn = vi();
  for (let k = 0; k < nIn; k++) { const txid = hexOf(rd(32).reverse()), vout = u32(), sl = vi(), script = rd(sl), sequence = u32(); tx.ins.push({ txid, vout, script, sequence }); }
  const nOut = vi();
  for (let k = 0; k < nOut; k++) { const v = new DataView(rd(8).buffer).getBigUint64(0, true), sl = vi(); tx.outs.push({ value: Number(v), script: rd(sl) }); }
  if (seg) for (const inp of tx.ins) { const n = vi(); inp.witness = []; for (let k = 0; k < n; k++) inp.witness.push(rd(vi())); }
  tx.locktime = u32();
  if (o !== b.length) throw new Error('trailing bytes');
  return tx;
}
// build and sign: own address (pub), selected inputs, recipient, change to own address
export function buildSigned({ priv, pub, inputs, to, amount, change }) {
  const me = concat(new Uint8Array([0x00, 0x14]), hash160(pub));
  const dst = decodeAddress(to); if (dst.error) throw new Error(dst.error);
  const outs = [{ value: Number(amount), script: dst.script }];
  if (change > 0) outs.push({ value: Number(change), script: me });
  const tx = { version: 2, locktime: 0, ins: inputs.map(u => ({ txid: u.txid, vout: u.vout, sequence: SEQ_RBF })), outs };
  signP2wpkh(tx, priv, pub, inputs.map(u => u.value));
  if (!verifyP2wpkh(tx, inputs.map(u => u.value))) throw new Error('signature check failed');
  return { hex: hexOf(serialize(tx)), txid: txid(tx), vsize: Math.ceil((serialize(tx, false).length * 3 + serialize(tx).length) / 4) };
}
export { eq };
