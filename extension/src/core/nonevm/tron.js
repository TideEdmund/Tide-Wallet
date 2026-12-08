// Tron: address (0x41 + last 20 bytes of keccak256(pubkey), base58check with sha256d), protobuf raw_data of the transaction,
// secp256k1 signature over txID = sha256(raw_data). The wallet builds the transaction ITSELF (the node's createtransaction / triggersmartcontract
// are not used): ref_block comes from the node's latest block, the rest from the owner's request. Before signing, raw_data
// is parsed back (decodeRaw) and checked against the intent (verifyRaw): owner, recipient, amount, contract, fee limit.
// The same check rejects a tampered node response if raw_data ever comes from a node (test: test/nonevm.test.js).
// Schema: github.com/tronprotocol/protocol (core/Tron.proto: Transaction.raw; core/contract/balance_contract.proto, smart_contract.proto).
import { sha256 } from '@noble/hashes/sha2';
import { keccak_256 } from '@noble/hashes/sha3';
import { secp256k1 } from '@noble/curves/secp256k1';
import { createBase58check } from '@scure/base';
import { concat, hexOf, fromHex, eq, utf8 } from './bytes.js';

const b58c = createBase58check(sha256);
export const SUN = 1e6;
export const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';                // Tether USD (TRC-20), tether.to/supported-protocols
export const TRANSFER_SEL = 'a9059cbb';                                     // transfer(address,uint256)

export function addrFromPub(pub33) {
  const u = secp256k1.ProjectivePoint.fromHex(pub33).toRawBytes(false);    // 65 bytes, 0x04…
  return b58c.encode(concat(new Uint8Array([0x41]), keccak_256(u.slice(1)).slice(12)));
}
export const addrToBytes = a => { const b = b58c.decode(a); if (b.length !== 21 || b[0] !== 0x41) throw new Error('bad Tron address'); return b; };
export const bytesToAddr = b => b58c.encode(b);
export function decodeAddress(s) {
  s = String(s || '').trim();
  if (!s) return { error: 'empty' };
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { error: 'This is an EVM (0x…) address. On Tron, send to a Tron address that starts with T.' };
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return { error: 'Not a Tron address. It starts with T and has 34 characters.' };
  try { addrToBytes(s); } catch (e) { return { error: 'The Tron address checksum does not match. Check every character.' }; }
  return { address: s, bytes: addrToBytes(s) };
}

// ---------- protobuf (only what is needed: varint, length-delimited) ----------
function varint(n) { n = BigInt(n); const out = []; while (n > 0x7fn) { out.push(Number(n & 0x7fn) | 0x80); n >>= 7n; } out.push(Number(n)); return new Uint8Array(out); }
const tag = (f, wt) => varint((f << 3) | wt);
const fVar = (f, v) => (BigInt(v) === 0n ? new Uint8Array(0) : concat(tag(f, 0), varint(v)));       // proto3: zero is not written
const fBytes = (f, b) => (b.length ? concat(tag(f, 2), varint(b.length), b) : new Uint8Array(0));
export function pbDecode(b) {                                               // -> [{ f, wt, v }] (v: BigInt or Uint8Array)
  const out = []; let o = 0;
  const rv = () => { let r = 0n, s = 0n; for (;;) { if (o >= b.length) throw new Error('pb: short'); const x = b[o++]; r |= BigInt(x & 0x7f) << s; if (!(x & 0x80)) return r; s += 7n; if (s > 70n) throw new Error('pb: varint'); } };
  while (o < b.length) {
    const k = Number(rv()), f = k >> 3, wt = k & 7;
    if (wt === 0) out.push({ f, wt, v: rv() });
    else if (wt === 2) { const n = Number(rv()); if (o + n > b.length) throw new Error('pb: short'); out.push({ f, wt, v: b.slice(o, o + n) }); o += n; }
    else if (wt === 1) { out.push({ f, wt, v: b.slice(o, o + 8) }); o += 8; }
    else if (wt === 5) { out.push({ f, wt, v: b.slice(o, o + 4) }); o += 4; }
    else throw new Error('pb: wire type ' + wt);
  }
  return out;
}
const one = (fs, f) => { const x = fs.filter(y => y.f === f); if (x.length > 1) throw new Error('pb: repeated field ' + f); return x[0] ? x[0].v : undefined; };

export const TYPE = { TransferContract: 1, TriggerSmartContract: 31 };
const TYPE_URL = { 1: 'type.googleapis.com/protocol.TransferContract', 31: 'type.googleapis.com/protocol.TriggerSmartContract' };
// raw_data: ref_block_bytes(1) ref_block_hash(4) expiration(8) data(10) contract(11) timestamp(14) fee_limit(18)
export function encodeRaw(r) {
  let param;
  if (r.type === 1) param = concat(fBytes(1, r.owner), fBytes(2, r.to), fVar(3, r.amount));
  else if (r.type === 31) param = concat(fBytes(1, r.owner), fBytes(2, r.contract), fVar(3, r.callValue || 0), fBytes(4, r.data));
  else throw new Error('unsupported contract type');
  const any = concat(fBytes(1, utf8(TYPE_URL[r.type])), fBytes(2, param));
  const contract = concat(fVar(1, r.type), fBytes(2, any));
  return concat(fBytes(1, r.refBlockBytes), fBytes(4, r.refBlockHash), fVar(8, r.expiration), r.memo && r.memo.length ? fBytes(10, r.memo) : new Uint8Array(0),
    fBytes(11, contract), fVar(14, r.timestamp), fVar(18, r.feeLimit || 0));
}
// raw_data parsing (untrusted bytes): exactly one contract of a known type, no extra money fields
export function decodeRaw(bytes) {
  const top = pbDecode(bytes), allowedTop = new Set([1, 3, 4, 8, 10, 11, 14, 18]);
  for (const x of top) if (!allowedTop.has(x.f)) throw new Error('unexpected raw_data field ' + x.f);
  const cs = top.filter(x => x.f === 11); if (cs.length !== 1) throw new Error('expected exactly one contract');
  const c = pbDecode(cs[0].v), type = Number(one(c, 1) || 0n), any = pbDecode(one(c, 2) || new Uint8Array(0));
  for (const x of c) if (![1, 2].includes(x.f)) throw new Error('unexpected contract field ' + x.f);   // provider / ContractName / Permission_id: not our case
  const url = new TextDecoder().decode(one(any, 1) || new Uint8Array(0)), p = pbDecode(one(any, 2) || new Uint8Array(0));
  if (TYPE_URL[type] !== url) throw new Error('contract type and type_url disagree');
  const out = { type, refBlockBytes: one(top, 1), refBlockHash: one(top, 4), expiration: Number(one(top, 8) || 0n), timestamp: Number(one(top, 14) || 0n), feeLimit: Number(one(top, 18) || 0n), memo: one(top, 10) || null };
  if (type === 1) { for (const x of p) if (![1, 2, 3].includes(x.f)) throw new Error('unexpected transfer field ' + x.f); Object.assign(out, { owner: one(p, 1), to: one(p, 2), amount: one(p, 3) || 0n }); }
  else if (type === 31) { for (const x of p) if (![1, 2, 3, 4].includes(x.f)) throw new Error('unexpected trigger field ' + x.f); Object.assign(out, { owner: one(p, 1), contract: one(p, 2), callValue: one(p, 3) || 0n, data: one(p, 4) || new Uint8Array(0) }); }
  else throw new Error('unsupported contract type ' + type);
  return out;
}
// TRC-20 transfer(address,uint256) call data: address is 20 bytes without 0x41, left-padded with zeros
export function trc20TransferData(toBytes21, amount) {
  return concat(fromHex(TRANSFER_SEL), new Uint8Array(12), toBytes21.slice(1), fromHex(BigInt(amount).toString(16).padStart(64, '0')));
}
// check raw_data against the owner's intent. want: { kind:'trx'|'trc20', owner, to, amount, contract?, maxFeeLimit, now }
// -> null (matches) or the refusal reason text
export function verifyRaw(rawBytes, want) {
  let d; try { d = decodeRaw(rawBytes); } catch (e) { return 'cannot read the transaction: ' + e.message; }
  const owner = addrToBytes(want.owner), to = addrToBytes(want.to);
  if (!d.owner || !eq(d.owner, owner)) return 'the sender is not this account';
  if (d.memo && d.memo.length) return 'unexpected memo';
  if (want.now && (d.expiration <= want.now || d.expiration > want.now + 24 * 3600 * 1000)) return 'bad expiration';
  if (want.kind === 'trx') {
    if (d.type !== 1) return 'not a TRX transfer';
    if (!eq(d.to, to)) return 'the recipient differs from the one you entered';
    if (BigInt(d.amount) !== BigInt(want.amount)) return 'the amount differs from the one you entered';
    if (d.feeLimit) return 'unexpected fee limit';
    return null;
  }
  if (d.type !== 31) return 'not a token transfer';
  if (!eq(d.contract, addrToBytes(want.contract))) return 'the token contract differs';
  if (BigInt(d.callValue || 0) !== 0n) return 'the call also sends TRX';
  if (!eq(d.data, trc20TransferData(to, want.amount))) return 'the recipient or the amount differs from the one you entered';
  if (!(d.feeLimit > 0) || d.feeLimit > want.maxFeeLimit) return 'the fee limit is above what you saw';
  return null;
}
export const txIdOf = raw => hexOf(sha256(raw));
// signature: r || s || v, v = 0/1, as transactions on the network are signed (test/fixtures/nonevm-live.json); java-tron also accepts 27/28
export function signRaw(raw, priv) {
  const id = sha256(raw), s = secp256k1.sign(id, priv, { lowS: true });
  return { txID: hexOf(id), signature: concat(s.toCompactRawBytes(), new Uint8Array([s.recovery])) };
}
export function recoverSigner(raw, sig65) {
  const id = sha256(raw), rec = sig65[64] >= 27 ? sig65[64] - 27 : sig65[64];
  const pub = secp256k1.Signature.fromCompact(sig65.slice(0, 64)).addRecoveryBit(rec).recoverPublicKey(id).toRawBytes(true);
  return addrFromPub(pub);
}
// Transaction { raw_data = 1; signature = 2 } for /wallet/broadcasthex
export const txHex = (raw, sig) => hexOf(concat(fBytes(1, raw), fBytes(2, sig)));
// ref_block from the node's block: block_header.raw_data.number and blockID
export function refFromBlock(block) {
  const num = BigInt(block.block_header.raw_data.number), id = fromHex(block.blockID);
  const nb = new Uint8Array(8); new DataView(nb.buffer).setBigUint64(0, num, false);
  return { refBlockBytes: nb.slice(6, 8), refBlockHash: id.slice(8, 16), blockTs: Number(block.block_header.raw_data.timestamp) };
}
// size in bytes for bandwidth: signed transaction + 64 (MAX_RESULT_SIZE_IN_TX)
export const bandwidthOf = raw => raw.length + 65 + 2 + 3 + 64;
