// Tide Pass: holder tiers of the future TIDE token (Robinhood Chain, ERC-20).
// The wallet reads balanceOf(own accounts) and totalSupply() itself; nothing about the holder leaves the device.
// Perks are product features, never payouts: no yield, no fee share, no staking rewards.
// Until the token exists, TOKEN is null and the pass answers status 'soon'. At launch: set TOKEN (and the same address in server/chat-proxy, PASS_TOKEN).

export const PASS_CHAIN = 'robinhood';
export const PASS_TOKEN = null;                         // '0x…' (checksummed) once TIDE is deployed on Robinhood Chain
export const PASS_SYMBOL = 'TIDE';
export const PASS_CACHE_MS = 10 * 60000;                // re-read balances at most every 10 minutes (Refresh in the Hub forces it)

// ---------- the official TIDE address: trusted from the server only with the owner's offline signature (0.2.9) ----------
// Ed25519 over tideSigMessage(address); the private key stays offline (Tidemark/tools/tide-sign.mjs), so a hacked server, Cloudflare
// or DNS can serve a fake address but cannot sign it. Same message in the tool, the server (tide-token.mjs) and here.
import { ed25519 } from '@noble/curves/ed25519';
export const TIDE_SIGN_PUBKEY = '5eb5afca7bb7945c5668bf489bedbfdb6e390f0c3a827d1267840079addbf815';
export const tideSigMessage = addr => 'tide-wallet/official-token/v1\nsymbol: TIDE\nchainId: 4663\naddress: ' + String(addr).toLowerCase();
const hexBytes = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
export function verifyTideSig(addr, sig, pub = TIDE_SIGN_PUBKEY) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(String(addr || '')) || !/^[0-9a-f]{128}$/.test(String(sig || '')) || !/^[0-9a-f]{64}$/.test(String(pub || ''))) return false;
  try { return ed25519.verify(hexBytes(sig), new TextEncoder().encode(tideSigMessage(addr)), hexBytes(pub)); } catch (e) { return false; }
}
// lookalikes of TIDE by symbol or name: T1DE, TlDE, TIDΕ (Greek), TIDE with a Cyrillic T, "Tide Wallet", $TIDE, TIDEE… -> true.
const GLYPH = { '1': 'i', l: 'i', '|': 'i', '!': 'i', 'í': 'i', 'ì': 'i', 'ï': 'i', '0': 'o', '3': 'e', '7': 't', '\u0442': 't', '\u0422': 't', '\u0456': 'i', '\u0406': 'i', '\u04cf': 'i', '\u0435': 'e', '\u0415': 'e', '\u0501': 'd', 'ɗ': 'd', 'Τ': 't', 'τ': 't', 'Ι': 'i', 'ι': 'i', 'Ε': 'e', 'ε': 'e', 'Δ': 'd' };
const skel = s => [...String(s || '').normalize('NFKC')].map(c => GLYPH[c] || c).join('').toLowerCase().replace(/[^a-z0-9]/g, '');
function near(a, b) {                                                         // edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export function looksLikeTide(symbol, name) {
  const s = skel(symbol), n = skel(name);
  const nt = x => x[0] === 't' && x.length >= 3 && x.length <= 6 && near(x, 'tide');           // TIDY, TIDEE, TDE; not WIDE or RIDE
  return s.includes('tide') || n.includes('tide') || nt(s) || nt(n);
}

// Base = what every wallet gets today. A tier only ever adds; nobody loses a feature they have now.
export const BASE_PERKS = { openPerAgent: 20, sessionHours: 24, themes: ['tide'], badge: false, chatBoost: 0, early: false, vote: false };

// minPct: share of the total supply held across the wallet's own EVM accounts on Robinhood Chain.
export const TIERS = [
  { id: 'ripple', name: 'Ripple', minPct: 0.01, perks: { openPerAgent: 20, sessionHours: 24, themes: ['tide', 'abyss'], badge: true, chatBoost: 1, early: false, vote: false } },
  { id: 'current', name: 'Current', minPct: 0.1, perks: { openPerAgent: 40, sessionHours: 48, themes: ['tide', 'abyss', 'coral'], badge: true, chatBoost: 2, early: false, vote: false } },
  { id: 'tide', name: 'Tide', minPct: 0.5, perks: { openPerAgent: 60, sessionHours: 72, themes: ['tide', 'abyss', 'coral', 'kelp', 'gold'], badge: true, chatBoost: 3, early: true, vote: true } }
];
export const THEMES = { tide: 'Tide', abyss: 'Abyss', coral: 'Coral', kelp: 'Kelp', gold: 'Gold' };
export const tierById = id => TIERS.find(t => t.id === id) || null;
export const perksOf = id => { const t = tierById(id); return t ? { ...t.perks } : { ...BASE_PERKS }; };

// balance, supply: bigint (raw units). -> { pct (number, % of supply), tier (id|null), next (tier id|null), toNextPct (number|null) }
export function tierOf(balance, supply) {
  const b = typeof balance === 'bigint' ? balance : 0n, s = typeof supply === 'bigint' ? supply : 0n;
  if (s <= 0n || b <= 0n) return { pct: 0, tier: null, next: TIERS[0].id, toNextPct: TIERS[0].minPct };
  // % with 6 decimals, exact in bigint first (no float overflow for 18-decimal supplies)
  const pct = Number((b * 100000000n) / s) / 1e6;
  let tier = null; for (const t of TIERS) if (pct + 1e-12 >= t.minPct) tier = t.id;
  const i = tier ? TIERS.findIndex(t => t.id === tier) : -1, nx = TIERS[i + 1] || null;
  return { pct, tier, next: nx ? nx.id : null, toNextPct: nx ? Math.max(0, Number((nx.minPct - pct).toFixed(6))) : null };
}

// The message a holder signs to link the pass to the chat server (opt-in). Plain text, no transaction, no approval.
export function proofMessage(address, ts, nonce) {
  return 'Tide Pass\nLink this address to the Tide Wallet assistant.\nThis is not a transaction and costs nothing.\nAddress: ' + address + '\nChain: Robinhood Chain\nTime: ' + new Date(ts).toISOString() + '\nNonce: ' + nonce;
}

// ---------- Tide Points (server: points.mjs) ----------
// Points come from actions the server can check and from team awards. They open the same perks without holding TIDE:
// level 1 = the Ripple perks and roadmap votes, level 2 = also early posts. No chat boost: points are never sent with chat messages.
// No payouts and no conversion is promised; points unlock features only.
export const POINT_LEVELS = [
  { level: 1, min: 500, name: 'Ripple by points', perks: { ...TIERS[0].perks, chatBoost: 0, vote: true } },
  { level: 2, min: 2000, name: 'Early access', perks: { ...TIERS[0].perks, chatBoost: 0, vote: true, early: true } }
];
export const pointsLevelOf = total => POINT_LEVELS.reduce((l, x) => (total >= x.min ? x.level : l), 0);
// perks of a TIDE tier and a points level together: the better of each perk, themes joined
export function mergePerks(a, b) {
  if (!b) return { ...a };
  return { openPerAgent: Math.max(a.openPerAgent, b.openPerAgent), sessionHours: Math.max(a.sessionHours, b.sessionHours), themes: [...new Set([...a.themes, ...b.themes])],
    badge: a.badge || b.badge, chatBoost: Math.max(a.chatBoost, b.chatBoost), early: a.early || b.early, vote: a.vote || b.vote };
}
export const perksFor = (tier, level) => mergePerks(perksOf(tier), (POINT_LEVELS.filter(x => x.level <= (level || 0)).pop() || {}).perks || null);
// The message an owner signs to link one address to Tide Points (opt-in). Plain text, no transaction.
export function pointsMessage(address, ts, nonce) {
  return 'Tide Points\nLink this address to Tide Points.\nThis is not a transaction and costs nothing.\nAddress: ' + address + '\nTime: ' + new Date(ts).toISOString() + '\nNonce: ' + nonce;
}
