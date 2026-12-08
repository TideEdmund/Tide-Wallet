// Stellar: StrKey (G…: base32, version byte 6<<3, CRC16-XModem little-endian), transaction XDR v1 (ENVELOPE_TYPE_TX = 2)
// with create_account and payment operations (XLM or an alphanum4 credit asset, e.g. Circle USDC), memo text / id,
// time condition (timebounds), ed25519 signature over sha256(networkId || ENVELOPE_TYPE_TX || tx). Schema: stellar-xdr (Stellar-transaction.x).
import { sha256 } from '@noble/hashes/sha2';
import { ed25519 } from '@noble/curves/ed25519';
import { base32nopad, base64 } from '@scure/base';
import { concat, u32be, i64be, u64be, utf8, eq, hexOf } from './bytes.js';

export const PUBLIC_PASSPHRASE = 'Public Global Stellar Network ; September 2015';
export const NETWORK_ID = sha256(utf8(PUBLIC_PASSPHRASE));
export const STROOPS = 1e7;
export const BASE_RESERVE = 0.5;                                            // XLM per reserve unit; account minimum = (2 + subentries) × 0.5 = 1 XLM without trustlines
export const USDC_ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';   // Circle, developers.circle.com/stablecoins/usdc-contract-addresses
const VER_G = 6 << 3, VER_S = 18 << 3;

export function crc16xmodem(b) {
  let crc = 0;
  for (const x of b) { crc ^= x << 8; for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
  return crc;
}
function strEncode(ver, payload) { const b = concat(new Uint8Array([ver]), payload), c = crc16xmodem(b); return base32nopad.encode(concat(b, new Uint8Array([c & 0xff, c >> 8]))); }
function strDecode(ver, s) {
  const b = base32nopad.decode(s); if (b.length !== 35 || b[0] !== ver) throw new Error('bad strkey');
  const c = crc16xmodem(b.slice(0, 33)); if (b[33] !== (c & 0xff) || b[34] !== (c >> 8)) throw new Error('bad checksum');
  return b.slice(1, 33);
}
export const addrOf = pub32 => strEncode(VER_G, pub32);
export const secretOf = priv32 => strEncode(VER_S, priv32);               // tests only (SEP-0005 vector); the wallet never shows the secret
export const pubOf = g => strDecode(VER_G, g);
export function decodeAddress(s) {
  s = String(s || '').trim();
  if (!s) return { error: 'empty' };
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { error: 'This is an EVM (0x…) address. On Stellar, send to a Stellar address that starts with G.' };
  if (/^M[A-Z2-7]{68}$/.test(s)) return { error: 'Muxed (M…) addresses are not supported yet. Use the G… address and put the number in Memo.' };
  if (/^S[A-Z2-7]{55}$/.test(s)) return { error: 'This looks like a SECRET key (S…), not an address. Never share it. Send to a G… address.' };
  if (!/^G[A-Z2-7]{55}$/.test(s)) return { error: 'Not a Stellar address. It starts with G and has 56 capital letters and digits 2–7.' };
  try { return { address: s, bytes: pubOf(s) }; } catch (e) { return { error: 'The Stellar address checksum does not match. Check every character.' }; }
}
// memo: text (up to 28 bytes UTF-8) or id (integer 0…2^64-1)
export function checkMemo(m) {
  if (!m || m.value == null || String(m.value) === '') return { type: 'none' };
  const v = String(m.value);
  if (m.type === 'id') { if (!/^\d{1,20}$/.test(v) || BigInt(v) > 18446744073709551615n) return { error: 'Memo ID is a whole number (up to 20 digits).' }; return { type: 'id', value: v }; }
  if (utf8(v).length > 28) return { error: 'Memo text is at most 28 bytes.' };
  if (/[\u0000-\u001f\u007f]/.test(v)) return { error: 'Memo text has control characters.' };
  return { type: 'text', value: v };
}

// ---------- XDR ----------
const pad4 = b => (b.length % 4 ? concat(b, new Uint8Array(4 - (b.length % 4))) : b);
const varOpaque = b => concat(u32be(b.length), pad4(b));
const muxed = pub => concat(u32be(0), pub);                                 // KEY_TYPE_ED25519
const accountId = pub => concat(u32be(0), pub);                             // PUBLIC_KEY_TYPE_ED25519
function asset(a) {
  if (!a || a.native) return u32be(0);
  const code = utf8(a.code); if (code.length < 1 || code.length > 4) throw new Error('alphanum4 only');
  return concat(u32be(1), pad4(code), accountId(pubOf(a.issuer)));
}
function memo(m) {
  if (!m || m.type === 'none') return u32be(0);
  if (m.type === 'text') return concat(u32be(1), varOpaque(utf8(m.value)));
  if (m.type === 'id') return concat(u32be(2), u64be(BigInt(m.value)));
  throw new Error('memo type');
}
// tx: { source(G), fee(stroops, total), seq(BigInt/string), minTime, maxTime, memo, ops: [{ type:'create_account', dest, amount } | { type:'payment', dest, asset, amount }] }
// amount is in stroops (BigInt)
export function encodeTx(tx) {
  const ops = tx.ops.map(o => {
    if (o.type === 'create_account') return concat(u32be(0), u32be(0), accountId(pubOf(o.dest)), i64be(o.amount));
    if (o.type === 'payment') return concat(u32be(0), u32be(1), muxed(pubOf(o.dest)), asset(o.asset), i64be(o.amount));
    throw new Error('op type');
  });
  const cond = tx.cond === 0 ? u32be(0) : concat(u32be(1), u64be(tx.minTime || 0), u64be(tx.maxTime || 0));   // the wallet always writes timebounds (cond 1); 0 only for checking third-party transactions
  return concat(muxed(pubOf(tx.source)), u32be(tx.fee), i64be(BigInt(tx.seq)), cond, memo(tx.memo), u32be(ops.length), ...ops, u32be(0));
}
export function txHash(txXdr, networkId = NETWORK_ID) { return sha256(concat(networkId, u32be(2), txXdr)); }
export function signEnvelope(txXdr, priv, pub) {
  const sig = ed25519.sign(txHash(txXdr), priv);
  const env = concat(u32be(2), txXdr, u32be(1), pub.slice(28, 32), varOpaque(sig));
  return { xdr: base64.encode(env), hash: hexOf(txHash(txXdr)) };
}
// envelope parsing (untrusted bytes: check before signing, and tests on real network transactions)
export function decodeEnvelope(b64) {
  const b = typeof b64 === 'string' ? base64.decode(b64) : b64; let o = 0;
  const rd = n => { const x = b.slice(o, o + n); o += n; if (x.length !== n) throw new Error('xdr: short'); return x; };
  const u32 = () => new DataView(rd(4).buffer).getUint32(0, false), i64 = () => new DataView(rd(8).buffer).getBigInt64(0, false), u64 = () => new DataView(rd(8).buffer).getBigUint64(0, false);
  const opaque = () => { const n = u32(), x = rd(n); if (n % 4) rd(4 - (n % 4)); return x; };
  const mux = () => { const t = u32(); if (t === 0) return addrOf(rd(32)); if (t === 0x100) { u64(); return addrOf(rd(32)); } throw new Error('xdr: muxed type ' + t); };
  const acc = () => { if (u32() !== 0) throw new Error('xdr: key type'); return addrOf(rd(32)); };
  const ast = () => { const t = u32(); if (t === 0) return { native: true }; if (t === 1) { const code = new TextDecoder().decode(rd(4)).replace(/\0+$/, ''); return { code, issuer: acc() }; } if (t === 2) { const code = new TextDecoder().decode(rd(12)).replace(/\0+$/, ''); return { code, issuer: acc() }; } throw new Error('xdr: asset ' + t); };
  if (u32() !== 2) throw new Error('xdr: not ENVELOPE_TYPE_TX');
  const start = o;
  const source = mux(), fee = u32(), seq = i64(), cond = u32(); let minTime = 0n, maxTime = 0n;
  if (cond === 1) { minTime = u64(); maxTime = u64(); } else if (cond !== 0) throw new Error('xdr: preconditions v2 not supported');
  const mt = u32(); let mm = { type: 'none' };
  if (mt === 1) mm = { type: 'text', value: new TextDecoder().decode(opaque()) }; else if (mt === 2) mm = { type: 'id', value: u64().toString() }; else if (mt === 3 || mt === 4) { rd(32); mm = { type: mt === 3 ? 'hash' : 'return' }; } else if (mt !== 0) throw new Error('xdr: memo');
  const n = u32(), ops = [];
  for (let k = 0; k < n; k++) {
    const hasSrc = u32(), src = hasSrc ? mux() : null, t = u32();
    if (t === 0) ops.push({ type: 'create_account', source: src, dest: acc(), amount: i64() });
    else if (t === 1) ops.push({ type: 'payment', source: src, dest: mux(), asset: ast(), amount: i64() });
    else throw new Error('xdr: op type ' + t);
  }
  if (u32() !== 0) throw new Error('xdr: tx ext');
  const txXdr = b.slice(start, o);
  const ns = u32(), sigs = []; for (let k = 0; k < ns; k++) sigs.push({ hint: rd(4), sig: opaque() });
  if (o !== b.length) throw new Error('xdr: trailing bytes');
  return { source, fee, seq, cond, minTime, maxTime, memo: mm, ops, txXdr, sigs };
}
export function verifyEnvelope(env, networkId = NETWORK_ID) {
  const pub = pubOf(env.source), h = txHash(env.txXdr, networkId);
  return env.sigs.some(s => eq(s.hint, pub.slice(28, 32)) && ed25519.verify(s.sig, h, pub));
}
export const toStroops = s => { s = String(s); if (!/^\d+(\.\d{1,7})?$/.test(s)) throw new Error('amount'); const [i, f = ''] = s.split('.'); return BigInt(i) * 10000000n + BigInt((f + '0000000').slice(0, 7)); };
