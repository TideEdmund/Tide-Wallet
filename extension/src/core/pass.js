// Tide Pass: holder tiers of the future TIDE token (Robinhood Chain, ERC-20).
// The wallet reads balanceOf(own accounts) and totalSupply() itself; nothing about the holder leaves the device.
// Perks are product features, never payouts: no yield, no fee share, no staking rewards.
// Until the token exists, TOKEN is null and the pass answers status 'soon'. At launch: set TOKEN (and the same address in server/chat-proxy, PASS_TOKEN).

export const PASS_CHAIN = 'robinhood';
export const PASS_TOKEN = null;                         // '0x…' (checksummed) once TIDE is deployed on Robinhood Chain
export const PASS_SYMBOL = 'TIDE';
export const PASS_CACHE_MS = 10 * 60000;                // re-read balances at most every 10 minutes (Refresh in the Hub forces it)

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
