// Byte helpers for non-EVM networks (Bitcoin, Solana, Tron, Stellar). No dependencies besides @noble/@scure.
export const hexOf = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
export function fromHex(h) {
  h = String(h || '').replace(/^0x/i, '');
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new Error('bad hex');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export function concat(...parts) {
  const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const utf8 = s => new TextEncoder().encode(String(s));
// little-endian integers (Bitcoin, Solana) and big-endian (Stellar XDR)
export function u32le(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, Number(n) >>> 0, true); return b; }
export function u64le(n) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), true); return b; }
export function u32be(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, Number(n) >>> 0, false); return b; }
export function i64be(n) { const b = new Uint8Array(8); new DataView(b.buffer).setBigInt64(0, BigInt(n), false); return b; }
export function u64be(n) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n), false); return b; }
// decimal string -> integer in minimal units (no float): '1.5', 8 -> 150000000n
export function toUnits(s, decimals) {
  s = String(s).trim(); if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('bad amount');
  const [i, f = ''] = s.split('.'); if (f.length > decimals) throw new Error('too many decimals');
  return BigInt(i) * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0');
}
export function fromUnits(v, decimals) {
  v = BigInt(v); const neg = v < 0n; if (neg) v = -v;
  const d = 10n ** BigInt(decimals), i = v / d, f = (v % d).toString().padStart(decimals, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + i.toString() + (f ? '.' + f : '');
}
// BIP32 / SLIP-0010 path parsing: "m/44'/501'/0'/0'" -> [{ i, hard }]
export function parsePath(p) {
  if (!/^m(\/\d+'?)+$/.test(p)) throw new Error('bad path ' + p);
  return p.split('/').slice(1).map(x => ({ i: Number(x.replace("'", '')), hard: x.endsWith("'") }));
}
