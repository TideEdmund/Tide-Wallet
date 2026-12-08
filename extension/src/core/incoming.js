// Incoming transfers without an indexer: the wallet compares two balance reads of the same account.
// A snapshot is { at, chains: [ids that answered], v: { 'chain|SYM': '<raw units>' } } (only non-zero values are kept).
// Rules (pure functions, unit-tested in test/incoming.test.js):
//   - no previous snapshot for the account = a baseline: nothing is reported;
//   - a network is compared only if it answered in BOTH reads (a network that failed earlier is not "0 before");
//   - an increase is reported unless the wallet's own recent action on that network touched that coin (swap in/out, send, agent swap);
//   - decreases are never reported (sends from elsewhere are out of scope).
export const OWN_WINDOW_MS = 15 * 60000;                                  // own action this recent explains a balance change
export const SNAP_ACCOUNTS_MAX = 20;
const key = (chain, sym) => chain + '|' + sym;

// cur: { chainId: { SYM: bigint } } (only networks that answered)
export function snapOf(at, cur) {
  const v = {};
  for (const chain of Object.keys(cur)) for (const sym of Object.keys(cur[chain] || {})) {
    const x = cur[chain][sym]; if (typeof x === 'bigint' && x > 0n) v[key(chain, sym)] = x.toString();
  }
  return { at, chains: Object.keys(cur), v };
}
export function cleanSnap(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.chains) || !s.v || typeof s.v !== 'object') return null;
  const v = {}; for (const k of Object.keys(s.v)) if (/^[a-z0-9-]{2,32}\|[A-Za-z0-9.$-]{1,20}$/.test(k) && /^\d{1,80}$/.test(String(s.v[k]))) v[k] = String(s.v[k]);
  return { at: Number(s.at) || 0, chains: s.chains.filter(x => typeof x === 'string' && x.length < 33), v };
}
// -> [{ chain, symbol, delta: bigint, before: bigint, after: bigint }]
export function diffSnap(prev, cur, explained) {
  if (!prev || !cur) return [];
  const out = [], was = new Set(prev.chains);
  for (const k of Object.keys(cur.v)) {
    const i = k.indexOf('|'), chain = k.slice(0, i), symbol = k.slice(i + 1);
    if (!was.has(chain)) continue;
    const before = BigInt(prev.v[k] || '0'), after = BigInt(cur.v[k]);
    if (after > before && !(explained && explained(chain, symbol))) out.push({ chain, symbol, delta: after - before, before, after });
  }
  return out;
}
// the new snapshot keeps the previous values of networks that did not answer this time
export function mergeSnap(prev, cur) {
  if (!prev) return cur;
  const now = new Set(cur.chains), v = { ...cur.v };
  for (const k of Object.keys(prev.v)) { const chain = k.slice(0, k.indexOf('|')); if (!now.has(chain)) v[k] = prev.v[k]; }
  return { at: cur.at, chains: [...new Set([...prev.chains, ...cur.chains])], v };
}
// own action of this account on that network that touched the coin, within the window
export function ownTouch(activity, walletId, chain, sym, now, windowMs = OWN_WINDOW_MS) {
  return (activity || []).some(a => a && a.walletId === walletId && a.chain === chain && a.kind !== 'receive' && now - (Number(a.ts) || 0) <= windowMs
    && (a.asset === sym || a.from === sym || a.to === sym || a.toAsset === sym));
}
