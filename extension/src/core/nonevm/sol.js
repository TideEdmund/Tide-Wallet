// Solana: address = base58(ed25519 pubkey), ATA (associated token account), legacy message and transaction, instructions
// System.transfer, SPL Token.transferChecked, AssociatedToken.createIdempotent. Format: docs.solana.com "Transactions" (legacy message).
import { sha256 } from '@noble/hashes/sha2';
import { ed25519 } from '@noble/curves/ed25519';
import { base58, base64 } from '@scure/base';
import { concat, u32le, u64le, utf8, eq } from './bytes.js';

export const SYSTEM = '11111111111111111111111111111111';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const LAMPORTS = 1e9;
export const RENT_SYSTEM = 890880;                                          // lamports: minimum for a new system account (0 bytes of data)
export const RENT_TOKEN_ACCOUNT = 2039280;                                  // lamports: SPL token account (165 bytes), refreshed from the network

export const addrOf = pub32 => base58.encode(pub32);
export function onCurve(b) { try { ed25519.ExtendedPoint.fromHex(b); return true; } catch (e) { return false; } }
// address -> { bytes } or { error }
export function decodeAddress(s) {
  s = String(s || '').trim();
  if (!s) return { error: 'empty' };
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { error: 'This is an EVM (0x…) address. On Solana, send to a Solana address (base58, 32–44 characters).' };
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return { error: 'Not a Solana address. It is 32–44 letters and digits (base58, no 0, O, I or l).' };
  let b; try { b = base58.decode(s); } catch (e) { return { error: 'Not a Solana address.' }; }
  if (b.length !== 32) return { error: 'Not a Solana address: it must decode to 32 bytes.' };
  return { bytes: b, onCurve: onCurve(b), address: s };
}
const key = x => (typeof x === 'string' ? base58.decode(x) : x);
// PDA: sha256(seeds || bump || programId || "ProgramDerivedAddress"), first off-curve point from bump 255 downwards
export function findPda(seeds, programId) {
  const p = key(programId);
  for (let bump = 255; bump >= 0; bump--) {
    const h = sha256(concat(...seeds.map(key), new Uint8Array([bump]), p, utf8('ProgramDerivedAddress')));
    if (!onCurve(h)) return { address: base58.encode(h), bump };
  }
  throw new Error('no PDA');
}
export const ataOf = (owner, mint) => findPda([owner, TOKEN, mint], ATA_PROGRAM).address;

// compact-u16 (short_vec)
export function shortVec(n) {
  const out = []; let v = n;
  for (;;) { let b = v & 0x7f; v >>= 7; if (v) { out.push(b | 0x80); } else { out.push(b); break; } }
  return new Uint8Array(out);
}
// instructions: { program, keys: [{ pubkey, signer, writable }], data: Uint8Array }
export const ix = {
  transfer: (from, to, lamports) => ({ program: SYSTEM, keys: [{ pubkey: from, signer: true, writable: true }, { pubkey: to, signer: false, writable: true }], data: concat(u32le(2), u64le(lamports)) }),
  transferChecked: (src, mint, dst, owner, amount, decimals) => ({ program: TOKEN, keys: [{ pubkey: src, writable: true }, { pubkey: mint }, { pubkey: dst, writable: true }, { pubkey: owner, signer: true }], data: concat(new Uint8Array([12]), u64le(amount), new Uint8Array([decimals])) }),
  createAtaIdempotent: (payer, ata, owner, mint) => ({ program: ATA_PROGRAM, keys: [{ pubkey: payer, signer: true, writable: true }, { pubkey: ata, writable: true }, { pubkey: owner }, { pubkey: mint }, { pubkey: SYSTEM }, { pubkey: TOKEN }], data: new Uint8Array([1]) })
};
// legacy message: header, keys (writable signers, read-only signers, writable, read-only; fee payer first), blockhash, instructions
export function compileMessage(payer, instructions, blockhash) {
  const metas = new Map();
  const touch = (pubkey, signer, writable) => { const m = metas.get(pubkey) || { pubkey, signer: false, writable: false }; m.signer = m.signer || !!signer; m.writable = m.writable || !!writable; metas.set(pubkey, m); };
  touch(payer, true, true);
  for (const i of instructions) { for (const k of i.keys) touch(k.pubkey, k.signer, k.writable); touch(i.program, false, false); }
  const all = [...metas.values()], rest = all.filter(m => m.pubkey !== payer);
  const grp = (s, w) => rest.filter(m => m.signer === s && m.writable === w);
  const ordered = [metas.get(payer), ...grp(true, true), ...grp(true, false), ...grp(false, true), ...grp(false, false)];
  const idx = new Map(ordered.map((m, i) => [m.pubkey, i]));
  const nSig = ordered.filter(m => m.signer).length, roSigned = ordered.filter(m => m.signer && !m.writable).length, roUnsigned = ordered.filter(m => !m.signer && !m.writable).length;
  const parts = [new Uint8Array([nSig, roSigned, roUnsigned]), shortVec(ordered.length), ...ordered.map(m => key(m.pubkey)), key(blockhash), shortVec(instructions.length)];
  for (const i of instructions) parts.push(new Uint8Array([idx.get(i.program)]), shortVec(i.keys.length), new Uint8Array(i.keys.map(k => idx.get(k.pubkey))), shortVec(i.data.length), i.data);
  return { bytes: concat(...parts), accounts: ordered.map(m => m.pubkey), nSig };
}
// transaction = shortVec(signature count) + signatures + message; ed25519 signature over the message bytes
export function signTx(msg, priv) {
  const sig = ed25519.sign(msg.bytes, priv);
  return { bytes: concat(shortVec(1), sig, msg.bytes), signature: base58.encode(sig), base64: base64.encode(concat(shortVec(1), sig, msg.bytes)) };
}
export const msgBase64 = msg => base64.encode(msg.bytes);
// legacy message parsing (to verify what we sign, and for tests)
export function parseMessage(b) {
  let o = 0; const rd = n => { const x = b.slice(o, o + n); o += n; if (x.length !== n) throw new Error('short message'); return x; };
  const sv = () => { let v = 0, s = 0; for (;;) { const x = rd(1)[0]; v |= (x & 0x7f) << s; if (!(x & 0x80)) return v; s += 7; } };
  const header = rd(3), nKeys = sv(), keys = []; for (let k = 0; k < nKeys; k++) keys.push(base58.encode(rd(32)));
  const blockhash = base58.encode(rd(32)), nIx = sv(), ins = [];
  for (let k = 0; k < nIx; k++) { const p = rd(1)[0], na = sv(), acc = Array.from(rd(na)), dl = sv(), data = rd(dl); ins.push({ program: keys[p], accounts: acc.map(i => keys[i]), data }); }
  if (o !== b.length) throw new Error('trailing bytes');
  return { header: Array.from(header), keys, blockhash, ins };
}
// what exactly we sign: one SOL transfer or one token transfer (+ creating the recipient's ATA); anything else is refused
export function checkIntent(msgBytes, want) {
  const m = parseMessage(msgBytes);
  if (m.keys[0] !== want.from) return 'fee payer is not this account';
  const body = m.ins.filter(i => !(i.program === ATA_PROGRAM && i.data.length === 1 && i.data[0] === 1));
  if (body.length !== 1) return 'unexpected instructions';
  const i = body[0], dv = new DataView(i.data.buffer, i.data.byteOffset, i.data.byteLength);
  if (want.kind === 'sol') {
    if (i.program !== SYSTEM || i.data.length !== 12 || dv.getUint32(0, true) !== 2) return 'not a SOL transfer';
    if (i.accounts[0] !== want.from || i.accounts[1] !== want.to) return 'wrong recipient';
    if (dv.getBigUint64(4, true) !== BigInt(want.amount)) return 'wrong amount';
    return null;
  }
  if (i.program !== TOKEN || i.data.length !== 10 || i.data[0] !== 12) return 'not a token transfer';
  if (i.accounts[1] !== want.mint || i.accounts[2] !== want.dstAta || i.accounts[3] !== want.from) return 'wrong token, recipient or owner';
  if (dv.getBigUint64(1, true) !== BigInt(want.amount) || i.data[9] !== want.decimals) return 'wrong amount';
  return null;
}
export { eq };
