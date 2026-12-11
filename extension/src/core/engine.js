// Tide Wallet engine (v1, testnets). Lives in the extension service worker.
// The method contract mirrors wallet/API.md (same response shape), but everything is real: keys, signing, RPC.
// Self-custody: the recovery phrase is stored only encrypted (vault.js); the plain one lives in session memory
// (chrome.storage.session), which is erased when the browser closes, on auto-lock and on lock().
// Agent rails are checked here, before signing, in a fixed order:
//   <switch> KILLED / EXPIRED (temporary access ended -> the agent pauses itself) / PAUSED / OUTSIDE_HOURS (working hours, owner's local time)
//   -> <chart> NOT_ALLOWED/UNKNOWN_ADDRESS -> <sounding> NO_SOURCE
//   -> <buoy> PER_TX_LIMIT (one transaction) / LINE_REACHED (day, 00:00 UTC) / WEEK_LINE_REACHED (Monday 00:00 UTC) / MONTH_LINE_REACHED (1st of the month 00:00 UTC)
//   -> <lighthouse> NEEDS_APPROVAL (lighthouse timer: 10 / 30 / 60 / 300 s, an agent setting).
// Agents in v1 pay only in USDC (USD line = USDC amount 1:1), without an ETH price estimate.
// Agent swaps (tide_swap / agentSwap) go through the same rails, but entirely under guard(), because the check itself calls the network:
//   <switch> (as for payments) -> <chart> NOT_ALLOWED (network or "Can swap" off) / TOKEN_NOT_ALLOWED -> <sounding> NO_SOURCE / NO_QUOTE
//   -> <buoy> the same limits on the USD value of the input (quote in USDC) -> <lighthouse> NEEDS_APPROVAL. Slippage: AGENT_SLIP_BPS by default, the agent may ask up to maxSlippageBps.
// Trading (trading.js + the "strategies and orders" section below): trading rails are built into the same order (COOLDOWN/DRAWDOWN_STOP in <switch>,
//   PAIR_NOT_ALLOWED in <chart>, SLIPPAGE_LIMIT/PRICE_DEVIATION/NO_REF_PRICE in <sounding>, TRADE_VOLUME_REACHED/POSITION_LIMIT in <buoy>);
//   plans and orders are approved by the owner once; tradeTick executes each step through the same rails.
// RPC: each live network has a primary and a fallback URL (chains.js); makeFailover switches on failure or timeout, chainId is checked before signing.
// Non-EVM mainnets (Bitcoin, Solana, Tron, Stellar): adapters in nonevm/adapters.js. Keys come from the same phrase, only while the wallet is unlocked
// (seedOf: BIP39 seed in memory until lock, together with derived); only addresses go to storage (w.nx). Agents do not work there (EVM only).

import { createPublicClient, custom, keccak256, toHex, parseUnits, formatUnits, encodeFunctionData, erc20Abi, getAddress, isAddress, parseAbi } from 'viem';
import { generateMnemonic, mnemonicToAccount, privateKeyToAccount, english } from 'viem/accounts';
import { validateMnemonic } from '@scure/bip39';
import { wordlist as bip39en } from '@scure/bip39/wordlists/english';
import { seal, open, checkPassword, subKey, sealWith, openWith } from './vault.js';
import { CHAINS, ALL_CHAINS, LIVE_CHAINS, NONEVM, TOKENS, TIDE, setOfficialToken, clearOfficialToken, DEX, chainById, anyChainById, nonEvmById, tokenOf, findToken, cleanText, ADDR_RE, agentChainOk } from './chains.js';
import { mnemonicToSeedSync } from '@scure/bip39';
import { makeAdapters, keysFor, addressFor, checkAddress as nxCheck, guessFamily as addrFamily } from './nonevm/adapters.js';
import { PATHS as NX_PATHS } from './nonevm/derive.js';
import { toUnits, fromUnits } from './nonevm/bytes.js';
import { parseRequired, payable, authorizationFor, paymentHeader, hostOf, cleanApis } from './x402.js';
import { PASS_CHAIN, PASS_TOKEN, PASS_SYMBOL, PASS_CACHE_MS, TIERS, THEMES, BASE_PERKS, perksOf, tierOf, proofMessage, POINT_LEVELS, perksFor, pointsMessage, TIDE_SIGN_PUBKEY, verifyTideSig, looksLikeTide } from './pass.js';
import { snapOf, cleanSnap, diffSnap, mergeSnap, ownTouch, OWN_WINDOW_MS, SNAP_ACCOUNTS_MAX } from './incoming.js';
import { TRADE_DEFAULTS, TRADE_FIELDS, TRADE_TEMPLATES, cleanTradeFields, pairAllowed, refuseWithoutRef, deviationPct, drawdownOf, cleanPlan, cleanOrder, planText, orderText, orderHit, nextAfter, everyText,
  ORDER_RETRY, APPROVE_TTL, FAILS_TO_PAUSE, HISTORY_MAX, fifoPnl, r2 as tr2 } from './trading.js';

export const QUOTER_ABI = parseAbi(['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)']);
export const ROUTER_ABI = parseAbi(['function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)', 'function multicall(uint256 deadline, bytes[] data) payable returns (bytes[] results)', 'function unwrapWETH9(uint256 amountMinimum, address recipient) payable']);
const ADDRESS_THIS = '0x0000000000000000000000000000000000000002';
const GPO = '0x420000000000000000000000000000000000000F';                 // OP Stack GasPriceOracle (L1 data fee)
const GPO_ABI = parseAbi(['function getL1FeeUpperBound(uint256 unsignedTxSize) view returns (uint256)']);
const MC3_ABI = parseAbi(['function getEthBalance(address addr) view returns (uint256 balance)']);
const TRANSFER_EVENT = parseAbi(['event Transfer(address indexed from, address indexed to, uint256 value)'])[0];
// the network's fee coin in texts: "test ETH" on testnets, plain "ETH" / "BNB" on mainnets
const coinWord = c => (c && c.testnet ? 'test ' : '') + (c ? c.symbol : 'ETH');
// USDC for agent payments: only the network's official address (chains.js usdc); on Arc, the native coin (it is USDC)
function agentUsdc(c) {
  if (!agentChainOk(c)) return null;
  if (c.testnet) return tokenOf(c.id, 'USDC');
  return c.usdc.native ? (TOKENS[c.id] || []).find(t => t.native) || null : findToken(c.id, c.usdc.address);
}
const NO_DEX_MSG = 'Quote unavailable · no swaps on this network yet.';
const APPROVE_GAS = 60000n, SWAP_GAS = 220000n;                            // typical gas: router approval and swap (estimate before simulation)          // SwapRouter02: keep the output at the router (for unwrapWETH9)

const K = { vault: 'tm.vault', accounts: 'tm.accounts', active: 'tm.active', agents: 'tm.agents', approvals: 'tm.approvals', receipts: 'tm.receipts', activity: 'tm.activity', autolock: 'tm.autolock', connects: 'tm.connects',
  favorites: 'tm.favorites', lastSwap: 'tm.lastSwap', recent: 'tm.swapRecent', contacts: 'tm.contacts', backup: 'tm.backup', sites: 'tm.sites', fails: 'tm.pwFails', prices: 'tm.priceHist', llama: 'tm.llamaPrices', plans: 'tm.plans', orders: 'tm.orders', leaseMark: 'tm.leaseMark', snaps: 'tm.balSnaps', inflight: 'tm.inflight', pass: 'tm.pass', passToken: 'tm.passToken', passTokenSig: 'tm.passTokenSig', keyring: 'tm.keyring', ptsLevel: 'tm.ptsLevel' };
const ALIAS = { autolock: 'autolockMin', backup: 'backedUp', prices: 'priceHist', llama: 'llamaLast' };             // storage key -> field of S
// wrong password: after FAILS_FREE errors in a row, a 30 s pause, then twice as long each time, at most 15 min.
// The counter (not the password) lives in storage.local, so restarting the service worker or the panel does not reset it.
// ERC-8021 transaction attribution, schema 0: ASCII codes 'tide', their length (1 byte), schema id 0x00, then the 16-byte ERC-8021 marker.
// Appended to the calldata of AGENT payments (USDC transfer) and agent swaps (router call) only: contracts ignore trailing calldata,
// and anyone can see on chain that the payment went through Tide's rails. Owner sends and swaps, and native-coin transfers, carry nothing.
export const ERC8021_SUFFIX = '74696465' + '04' + '00' + '80218021802180218021802180218021';
export const FAILS_FREE = 5;
// Tide Pass cache in storage.local: last read of the chain (no keys, no addresses besides the holding account's own public address)
function cleanPassCache(x) {
  if (!x || typeof x !== 'object' || typeof x.token !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(x.token) || !Number.isFinite(x.at)) return null;
  const tier = TIERS.some(t => t.id === x.tier) ? x.tier : null, pct = Number(x.pct);
  return { token: x.token, at: x.at, tier, pct: Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : 0, balance: String(x.balance || '0').slice(0, 40), supply: String(x.supply || '0').slice(0, 40),
    top: typeof x.top === 'string' && /^0x[0-9a-fA-F]{40}$/.test(x.top) ? x.top : null };
}
const failDelay = n => (n < FAILS_FREE ? 0 : Math.min(15 * 60000, 30000 * 2 ** (n - FAILS_FREE)));
const secs = ms => { const s = Math.ceil(ms / 1000); return s >= 60 ? Math.ceil(s / 60) + ' min' : s + ' s'; };
// rail templates: a starting point; everything can be tuned afterwards (then templateOf = 'custom')
export const TEMPLATES = {
  careful: { label: 'Careful', dailyLine: 10, approveAbove: 5, perTxLimit: 5, canSwap: false },
  standard: { label: 'Standard', dailyLine: 50, approveAbove: 20, perTxLimit: 20, canSwap: false },
  open: { label: 'Open', dailyLine: 200, approveAbove: 100, perTxLimit: 100, canSwap: true, swapTokens: [] }
};
export const ACCESS = { '1h': 3600000, '1d': 86400000, '7d': 7 * 86400000, forever: null };   // agent's temporary access
export const TIMELOCKS = [10, 30, 60, 300];                                // lighthouse timer, seconds
// "Watch a test agent" (chat simulation, simulateAgent): a sample agent and its sample payments. Fixed sample addresses, never paid:
// the simulation only runs the rails on a throwaway object. Last payment: 3 + 9 already spent, 12 + 9 = 21 crosses the $20 line
// (a $15 payment would stop earlier, at the per-payment limit: <buoy> checks one payment before the day).
export const RAIL_ORDER = ['switch', 'chart', 'sounding', 'buoy', 'lighthouse'];
export const SIM_AGENT = { name: 'Coffee bot', dailyLine: 20, perTxLimit: 10, approveAbove: 8, chain: 'base', allowLabel: 'Café' };
export const SIM_PAYMENTS = [
  { amount: 3, to: 'allowed', what: 'Morning coffee' },
  { amount: 9, to: 'allowed', what: 'A bag of beans', approve: true },
  { amount: 5, to: 'unknown', what: 'A shop it never paid' },
  { amount: 12, to: 'allowed', what: 'Grinder deposit' },
  { amount: 9, to: 'allowed', what: 'Another bag of beans' }
];
export const SIM_ALLOWED = '0x' + 'cafe'.repeat(10), SIM_UNKNOWN = '0x' + '5e'.repeat(20);
const SITES_MAX = 50;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CONTACTS_MAX = 200;
const IMPORTS_MAX = 20;                                                    // imported phrases, keys and watch-only addresses
const ACCOUNTS_MAX = 20;                                                   // accounts from one phrase: m/44'/60'/0'/0/0 … /19
const FAV_LIMIT = 20, RECENT_PER_CHAIN = 5;
export const AGENT_SLIP_BPS = 50;                                          // default agent swap slippage: 0.5 %; the agent may ask for less or up to its maxSlippageBps
const PLANS_MAX = 200, ORDERS_MAX = 300;   // open plans / orders per agent: BASE_PERKS.openPerAgent (20), more with a Tide Pass tier (pass.js)
const SWAP_TOKENS_MAX = 20;
const UNKNOWN_NOTE = 'The wallet restarted while this payment was being sent. It may or may not have gone out. Check the history and the block explorer before paying again.';
const SECRET = 'tm.secret';
// trading session ("Run without me"): a lease of keys ONLY for accounts with running approved plans/orders, in session memory.
// The phrase is not in the lease. Duration: 1 / 4 / 8 h or "until the plan ends", at most SESSION_MAX_MS. A key-less marker lives in storage.local (shows the browser was closed).
const LEASE = 'tm.lease';
export const SESSION_HOURS = [1, 4, 8];
export const SESSION_MAX_MS = 24 * 3600000;                            // base; a Tide Pass tier may allow longer (perks().sessionHours)
const SESSION_END = { until: 'time is up', owner: 'ended by you', stop_all: 'Stop all agents', done: 'no covered plan or order is running any more', drawdown: 'a drawdown stop paused the agent',
  refusals: 'a plan paused itself after 3 refusals in a row', browser: 'the browser was closed (session memory is cleared with it)', replaced: 'replaced by a new session' };

function err(code, message, extra) { const e = { ok: false, code, message }; if (extra) Object.assign(e, extra); return e; }
function amountStr(n, decimals) {                       // number -> exact decimal string (as the user sees it), truncated to `decimals` places
  const x = Number(n); if (!(x > 0) || !isFinite(x)) return null;
  // toFixed(18) is wrong: (0.1).toFixed(18) = "0.100000000000000006", extra wei. String(0.1) = "0.1"; the exponent is expanded via toFixed(20).
  let s = typeof n === 'string' && /^\d+(\.\d+)?$/.test(n.trim()) ? n.trim() : String(x);
  if (/e/i.test(s)) s = x.toFixed(20);
  let [i, f = ''] = s.split('.'); f = f.slice(0, decimals).replace(/0+$/, '');
  const out = f ? i + '.' + f : i;
  return /^0(\.0*)?$/.test(out) ? null : out;
}
// RPC with a fallback URL. URLs only from chains.js (build.mjs checks them against CSP and host_permissions).
// Switch only on a transport failure (network, timeout, HTTP error, rate limit): a node error response (revert, etc.)
// is not retried on another URL. The primary is retried after RETRY_PRIMARY_MS. A retried eth_sendRawTransaction on the fallback
// that answers "already known" (the same signed bytes are already in the pool) returns its hash. "nonce too low" here does NOT mean "sent":
// the nonce may have been taken by another transfer; send() decides by looking up the hash and the 'latest' counter. An error after a primary failure is marked
// sentElsewhere: the signature may have reached the primary node, the fallback's refusal proves nothing.
const RETRY_PRIMARY_MS = 60000;
// Node error parsing. Providers answer the same thing differently: geth -32000 "insufficient funds for gas * price + value",
// Base/publicnode -32003 "Transaction creation failed" + details "insufficient funds…", estimateGas "gas required exceeds allowance" or
// "EVM error: OutOfFunds", Infura/Alchemy -32005/-32029/429 = rate limit. viem wraps the response in an error chain (cause), so
// we look at the text and codes of the whole chain. A node refusal (FUNDS, NONCE, REVERTED, REJECTED) is an answer, not "no connection".
const FUNDS_RE = /insufficient funds|insufficient balance|exceeds the balance|exceeds balance|outoffunds|out of funds|not enough funds|doesn'?t have enough funds|gas required exceeds allowance|balance too low/i;
const NONCE_RE = /nonce too low|nonce too high|nonce has already been used|invalid nonce|replacement transaction underpriced|transaction underpriced|already known|known transaction|future transaction tries to replace/i;
const REVERT_RE = /execution reverted|reverted|revert/i;
const LIMIT_RE = /rate.?limit|too many requests|limit exceeded|exceeded .*capacity|request limit|daily limit|\b429\b/i;
const TRANSIENT_RE = /header not found|missing trie node|upstream|bad gateway|service unavailable|gateway time|temporarily|try again later|internal server error|request timed out|connection (reset|refused)/i;
const KNOWN_RE = /already known|known transaction|alreadyknown|already imported|transaction already exists/i;        // the same bytes are already in the node's pool
const LOW_RE = /nonce too low|nonce has already been used|nonce is too low|oldnonce|replacement transaction underpriced|transaction underpriced/i;
const NETWORK_RE = /no RPC answered|fetch failed|HttpRequestError|TimeoutError|timed out|took too long|network ?error|socket hang up|ECONN|ENOTFOUND|aborted/i;
export function rpcErrorParts(e) {                                       // the whole viem chain: names, codes, texts
  const names = [], codes = [], texts = []; const seen = new Set();
  for (let x = e, n = 0; x && n < 8 && !seen.has(x); x = x.cause, n++) {
    seen.add(x);
    if (x.name) names.push(String(x.name)); if (x.code != null) codes.push(x.code); if (x.status != null) codes.push(x.status);
    for (const k of ['details', 'shortMessage', 'message']) if (typeof x[k] === 'string') texts.push(x[k]);
    if (x.data && typeof x.data === 'object' && typeof x.data.message === 'string') texts.push(x.data.message);
    if (x.error && typeof x.error === 'object' && typeof x.error.message === 'string') { texts.push(x.error.message); if (x.error.code != null) codes.push(x.error.code); }
  }
  return { names, codes, text: names.join(' ') + ' | ' + texts.join(' | ') };
}
// -> { code, message, network }. verb: "sent" / "paid" / "swapped". Engine string codes (DISABLED, RPC_CHAIN, …) are left untouched.
export function classifyRpcError(e, verb = 'sent') {
  if (e && typeof e.code === 'string' && /^[A-Z][A-Z_]+$/.test(e.code)) return { code: e.code, message: e.message || e.code, network: false };
  const { names, codes, text } = rpcErrorParts(e), nothing = ' Nothing was ' + verb + '.';
  if (names.includes('InsufficientFundsError') || FUNDS_RE.test(text)) return { code: 'FUNDS', message: 'Not enough funds for the amount and the network fee.' + nothing, network: false };
  if (names.includes('NonceTooLowError') || names.includes('NonceTooHighError') || NONCE_RE.test(text)) return { code: 'NONCE', message: 'Another transaction from this account is still pending (nonce). Wait a few seconds and try again.' + nothing, network: false };
  if (codes.includes(-32005) || codes.includes(-32029) || codes.includes(429) || LIMIT_RE.test(text)) return { code: 'RPC', message: 'The network is rate-limiting requests. Try again in a few seconds.' + nothing, network: true };
  // network before revert: viem calls it "no RPC answered" (-32603) from simulateContract ContractFunctionRevertedError
  if (NETWORK_RE.test(text) || TRANSIENT_RE.test(text)) return { code: 'RPC', message: 'The network did not answer.' + nothing, network: true };
  if (codes.includes(3) || names.includes('ContractFunctionRevertedError') || names.includes('ExecutionRevertedError') || REVERT_RE.test(text)) return { code: 'REVERTED', message: 'The transaction would fail on the network (simulation reverted).' + nothing, network: false };
  if (codes.includes(-32003) || names.includes('TransactionRejectedRpcError')) { const d = String((e && (e.details || (e.cause && e.cause.details))) || '').slice(0, 120); return { code: 'REJECTED', message: 'The network rejected the transaction' + (d ? ': ' + d : '') + '.' + nothing, network: false }; }
  return { code: 'RPC', message: ((e && e.shortMessage) || 'The network did not answer.') + nothing, network: false };   // unknown: not counted as a connection failure
}
export function makeFailover(c, o = {}) {
  const urls = [c.rpc, ...(c.rpcFallback || [])].filter(Boolean), fetchFn = o.fetch || ((...a) => fetch(...a)), clock = o.now || (() => Date.now());
  const timeoutMs = o.timeoutMs || 12000, st = { urls, active: 0, at: 0, switches: 0 };
  let seq = 1;
  async function one(url, body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!r) throw new Error('HTTP no response');
      if (!r.ok) {                                                       // some providers return a node refusal with HTTP 400 and a JSON-RPC body: that is an answer
        let j = null; if (r.status !== 429 && r.status < 500) { try { j = await r.json(); } catch (e) { /* not JSON */ } }
        if (j && j.error && typeof j.error === 'object') return j;
        throw new Error('HTTP ' + r.status);
      }
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function request({ method, params }) {
    if (st.active !== 0 && clock() - st.at >= RETRY_PRIMARY_MS) st.active = 0;          // the primary may be back
    const body = { jsonrpc: '2.0', id: seq++, method, params: params || [] };
    let last = null;
    for (let k = 0; k < urls.length; k++) {
      const i = (st.active + k) % urls.length;
      let j;
      try { j = await one(urls[i], body); } catch (e) { last = e; continue; }
      if (j && j.error) {                                               // rate limit and temporary node failure: try the next URL
        const m = String(j.error.message || ''), code = j.error.code;
        if (code === -32005 || code === -32029 || LIMIT_RE.test(m) || (TRANSIENT_RE.test(m) && !FUNDS_RE.test(m) && !NONCE_RE.test(m))) { last = new Error(m || 'limit'); continue; }
      }
      if (i !== st.active) { st.active = i; st.at = clock(); st.switches++; if (o.onSwitch) o.onSwitch(c.id, i); }
      if (j && j.error) {
        if (k > 0 && method === 'eth_sendRawTransaction' && KNOWN_RE.test(String(j.error.message))) return keccak256(params[0]);
        throw Object.assign(new Error(j.error.message || 'RPC error'), { code: j.error.code, data: j.error.data, ...(k > 0 && method === 'eth_sendRawTransaction' ? { sentElsewhere: true } : {}) });
      }
      return j ? j.result : null;
    }
    throw Object.assign(new Error((c.name || c.id) + ': no RPC answered' + (last && last.message ? ' (' + last.message + ')' : '')), { code: -32603 });
  }
  return { state: st, request, transport: custom({ request }, { retryCount: 0, key: 'failover', name: 'Failover RPC' }) };
}
export const makeTransport = c => makeFailover(c).transport;
const fmt = (v, d) => Number(formatUnits(v, d));
const day = t => new Date(t).toISOString().slice(0, 10);
const weekOf = t => { const d = new Date(t), dow = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow)).toISOString().slice(0, 10); };   // Monday 00:00 UTC
const monthOf = t => new Date(t).toISOString().slice(0, 7);                  // 1st of the month 00:00 UTC
const toMin = s => { const m = HHMM.exec(String(s)); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function cleanHours(x) { if (x == null) return null; if (typeof x !== 'object') return undefined; const f = toMin(x.from), t = toMin(x.to); return f == null || t == null || f === t ? undefined : { from: x.from, to: x.to }; }
const inHours = (h, m) => { const f = toMin(h.from), t = toMin(h.to); return f < t ? m >= f && m < t : m >= f || m < t; };   // window across midnight: 21:00–09:00
const optLine = v => (v == null || v === '' || Number(v) === 0 ? null : (Number(v) > 0 && Number(v) <= 1e6 ? Number(v) : undefined));   // null = off

// data from storage is validated as untrusted: shape, length, characters
// address book from storage: untrusted data, cleaned like input
function cleanContact(x) {
  if (!x || typeof x !== 'object') return null;
  const name = cleanText(x.name, 24), chain = String(x.chain || ''), id = String(x.id || '');
  if (!name || !/^ct-[a-z0-9-]{1,40}$/.test(id) || !ALL_CHAINS.some(c => c.id === chain)) return null;
  if (nonEvmById(chain)) { const a = nxCheck(chain, x.address); return a.ok ? { id, name, address: a.address, chain } : null; }
  if (!ADDR_RE.test(String(x.address || ''))) return null;
  return { id, name, address: getAddress(String(x.address)), chain };
}
function cleanFavorites(x) {
  const out = {};
  if (x && typeof x === 'object' && !Array.isArray(x)) for (const c of Object.keys(x)) {
    if (!anyChainById(c) || !Array.isArray(x[c])) continue;
    const keys = x[c].filter(k => typeof k === 'string' && (k === 'native' || ADDR_RE.test(k) || /^sym:[a-z0-9.]{1,12}$/.test(k))).map(k => k.toLowerCase());
    out[c] = [...new Set(keys)].slice(0, FAV_LIMIT);
  }
  return out;
}
function cleanSwap(x) {
  if (!x || typeof x !== 'object' || !anyChainById(x.chain)) return null;
  const from = cleanText(x.from, 12), to = cleanText(x.to, 12);
  return from && to && from !== to ? { chain: x.chain, from, to, at: Number.isFinite(x.at) ? x.at : 0 } : null;
}
const tokKey = t => t.native ? 'native' : ADDR_RE.test(t.address) ? t.address.toLowerCase() : 'sym:' + t.symbol.toLowerCase();   // non-EVM: mint / contract are case-sensitive; key by symbol
// coin list for agent swaps: symbols present on at least one working network; empty = USDC and the network's native coin
function cleanSwapTokens(x) {
  if (!Array.isArray(x)) return null;
  const out = [];
  for (const v of x) { const sym = cleanText(v, 12); if (!sym || out.includes(sym)) continue; if (!CHAINS.some(c => tokenOf(c.id, sym))) return null; out.push(sym); }
  return out.length > SWAP_TOKENS_MAX ? null : out;
}
const swapSet = (a, c) => (a.swapTokens && a.swapTokens.length ? a.swapTokens : ['USDC', c.symbol]);

// ---------- token prices ----------
// Mainnets, in order: peg = official USDC (chains.js, usd: 1), but if DefiLlama sees a deviation above DEPEG (2 %), we show its price;
// llama = DefiLlama coins API (coins.llama.fi, no key); ref = host snapshot (demo only); pool = Uniswap pool to USDC (native coin only).
// Testnets never query DefiLlama: peg -> ref -> pool, as before.
// DefiLlama privacy: the wallet address goes nowhere, and the request does not depend on balances: we ask for prices of ALL registry tokens
// of all live mainnets in batches (llamaCoins: sorted list, chunks of LLAMA_CHUNK), the same for every user. 60 s cache in memory,
// last good prices in storage (tm.llamaPrices) with a timestamp: on a network failure we show them marked stale, and if there are none, "—".
// Sanity: confidence < 0.9 (if the field exists), price <= 0 / not a number, or outside PRICE_BAND (ETH/stablecoins) = no price.
// Testnet sources: peg = price pinned in chains.js (test USDC = 1 USD); ref = reference snapshot provided by the host
// (demo page only: opts.refPrices, samples); pool = quote from the testnet Uniswap pool to USDC on the same network.
// Testnet pools can be absurd (0.0001 ETH -> 5.68 USDC), so a pool price is accepted only if (1) two amounts
// (0.01 and 0.001 of the token) give prices that differ by at most 5 % (otherwise the pool is too shallow: 'thin'), and (2) the price falls
// within a wide plausibility band for the coin class (PRICE_BAND; otherwise 'absurd'). Failed = no price, "—" in the UI.
export const PRICE_BAND = { ETH: [300, 30000], WETH: [300, 30000], USDC: [0.9, 1.1], USDT: [0.9, 1.1], DAI: [0.9, 1.1] };
export function priceSane(sym, pBig, pSmall) {
  if (!(Number.isFinite(pBig) && Number.isFinite(pSmall) && pBig > 0 && pSmall > 0)) return { usd: null, why: 'no_pool' };
  if (Math.abs(pBig / pSmall - 1) > 0.05) return { usd: null, why: 'thin' };
  const b = PRICE_BAND[sym] || [1e-6, 1e6];
  if (pBig < b[0] || pBig > b[1]) return { usd: null, why: 'absurd' };
  return { usd: Math.round(pBig * 1e6) / 1e6, why: null };
}
// pool price history for the 24 h change: { 'chain:SYM': [[ts, usd], ...] }, a snapshot at most once an hour, kept for 26 h
export const HIST_STEP = 3600000, HIST_KEEP = 26 * 3600000;
export function cleanPriceHist(o) {
  const out = {}; if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(o).slice(0, 64)) {
    if (!/^[a-z0-9-]{1,24}:[\w.$+\-]{1,12}$/.test(k) || !Array.isArray(o[k])) continue;
    const a = o[k].filter(x => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] > 0).slice(-40);
    if (a.length) out[k] = a.map(x => [x[0], x[1]]);
  }
  return out;
}
// ---- DefiLlama (mainnets only) ----
export const LLAMA_ORIGIN = 'https://coins.llama.fi', LLAMA_CHUNK = 60, LLAMA_TTL = 60000, LLAMA_MIN_CONF = 0.9, DEPEG = 0.02, LLAMA_TIMEOUT = 10000;
// token coin id at DefiLlama: native = 'coingecko:<id>', token = '<DefiLlama network>:<address>'; testnets = null (not queried)
export function llamaCoin(c, t) {
  if (!c || c.testnet || !t) return null;
  if (t.native) return c.nativeCg ? 'coingecko:' + c.nativeCg : null;
  return c.llama && t.address ? c.llama + ':' + t.address : null;
}
// all registry coins of all live mainnets, deduplicated and ordered: the request is the same for any balances
export function llamaCoins(chains = LIVE_CHAINS, tokens = TOKENS) {
  const s = new Set();
  for (const c of chains) if (c.enabled !== false && !c.testnet) for (const t of (tokens[c.id] || [])) { const k = llamaCoin(c, t); if (k) s.add(k); }
  return [...s].sort();
}
export function llamaUrls(coins) {
  const out = [];
  for (let i = 0; i < coins.length; i += LLAMA_CHUNK) {
    const j = coins.slice(i, i + LLAMA_CHUNK).join(',');
    out.push({ prices: LLAMA_ORIGIN + '/prices/current/' + j, pct: LLAMA_ORIGIN + '/percentage/' + j + '?period=24h' });
  }
  return out;
}
// one DefiLlama price -> { usd } or { usd: null, why }
export function llamaSane(sym, p, conf) {
  if (conf != null && !(Number(conf) >= LLAMA_MIN_CONF)) return { usd: null, why: 'low_confidence' };
  if (!(Number.isFinite(p) && p > 0)) return { usd: null, why: 'bad_price' };
  const b = PRICE_BAND[String(sym).toUpperCase()] || [1e-12, 1e7];
  if (p < b[0] || p > b[1]) return { usd: null, why: 'absurd' };
  return { usd: p >= 1 ? Math.round(p * 1e6) / 1e6 : Number(p.toPrecision(8)), why: null };
}
const LLAMA_KEY = /^[a-z0-9_-]{1,32}:[\w-]{1,64}$/;
// /prices/current and /percentage responses -> { coin(lowercase): { usd, conf, ts, ch24 } }; untrusted data: cleaned, extras dropped
export function parseLlama(pj, cj, t) {
  const out = {}, pc = pj && typeof pj.coins === 'object' && pj.coins ? pj.coins : {}, ch = cj && typeof cj.coins === 'object' && cj.coins ? cj.coins : {};
  const chl = {}; for (const k of Object.keys(ch)) chl[k.toLowerCase()] = ch[k];
  for (const k0 of Object.keys(pc).slice(0, 4000)) {
    const k = k0.toLowerCase(), e = pc[k0]; if (!LLAMA_KEY.test(k) || !e || typeof e !== 'object') continue;
    const usd = Number(e.price), ts = Number(e.timestamp), c = chl[k] == null ? NaN : Number(chl[k]);
    out[k] = { usd: Number.isFinite(usd) ? usd : null, conf: e.confidence == null || !Number.isFinite(Number(e.confidence)) ? null : Number(e.confidence),
      ts: Number.isFinite(ts) && ts > 0 ? Math.min(ts * 1000, t) : t, ch24: Number.isFinite(c) && Math.abs(c) < 1e4 ? Math.round(c * 100) / 100 : null };
  }
  return out;
}
export function cleanLlama(o) {
  if (!o || typeof o !== 'object' || !Number.isFinite(o.at) || !o.coins || typeof o.coins !== 'object') return null;
  const coins = {};
  for (const k of Object.keys(o.coins).slice(0, 4000)) {
    const e = o.coins[k]; if (!LLAMA_KEY.test(k) || !e || !Number.isFinite(e.usd) || !Number.isFinite(e.ts)) continue;
    coins[k] = { usd: e.usd, conf: Number.isFinite(e.conf) ? e.conf : null, ts: e.ts, ch24: Number.isFinite(e.ch24) ? e.ch24 : null };
  }
  return { at: o.at, coins };
}
// ---- price chart (token page): DefiLlama /chart, mainnets only ----
// The request holds ONLY the coin id and the time window (never the wallet address, never a balance). Ranges: points x period, DefiLlama
// allows at most 500 points a request. The start is rounded down to the period, so everyone asking in the same window sends the same URL.
// Cache in memory per coin + range: 60 s for 1D, 10 min for the rest; a failed refresh returns the last good chart marked stale.
export const CHART_ALL_START = 1483228800;                                  // 2017-01-01 UTC: "All" starts here or at the coin's first point
export const CHART_RANGES = {
  '1D': { period: '15m', sec: 900, span: 96, ttl: 60000 },
  '1W': { period: '1h', sec: 3600, span: 168, ttl: 600000 },
  '1M': { period: '4h', sec: 14400, span: 180, ttl: 600000 },
  '3M': { period: '1d', sec: 86400, span: 90, ttl: 600000 },
  '1Y': { period: '1d', sec: 86400, span: 365, ttl: 600000 },
  'All': { period: '2w', sec: 1209600, span: null, ttl: 600000 }
};
export const CHART_MAX_POINTS = 500, CHART_MEM_MAX = 40;
// range + clock (ms) -> { period, start (unix s), span } or null for an unknown range
export function chartPlan(range, tMs) {
  const r = Object.hasOwn(CHART_RANGES, range) ? CHART_RANGES[range] : null; if (!r) return null;
  const now = Math.floor(tMs / 1000);
  if (r.span == null) { const start = CHART_ALL_START; return { period: r.period, start, span: Math.min(CHART_MAX_POINTS, Math.floor((now - start) / r.sec) + 1), ttl: r.ttl }; }
  const start = Math.floor((now - r.span * r.sec) / r.sec) * r.sec;
  return { period: r.period, start, span: r.span + 1, ttl: r.ttl };
}
export function chartUrl(coin, plan) {
  return LLAMA_ORIGIN + '/chart/' + encodeURIComponent(coin).replace(/%3A/gi, ':') + '?start=' + plan.start + '&span=' + plan.span + '&period=' + plan.period;
}
// /chart answer -> [[ts ms, usd], ...] sorted, finite, > 0, unique timestamps; untrusted data. null = unusable (low confidence, no points)
export function parseChart(j, coin) {
  const cs = j && typeof j.coins === 'object' && j.coins ? j.coins : null; if (!cs) return null;
  const k = Object.keys(cs).find(x => x.toLowerCase() === String(coin).toLowerCase()); const e = k ? cs[k] : null;
  if (!e || typeof e !== 'object' || !Array.isArray(e.prices)) return null;
  if (e.confidence != null && !(Number(e.confidence) >= LLAMA_MIN_CONF)) return null;
  const seen = new Set(), out = [];
  for (const p of e.prices.slice(0, CHART_MAX_POINTS * 2)) {
    const ts = Number(p && p.timestamp), v = Number(p && p.price);
    if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(v) || v <= 0 || v > 1e12 || seen.has(ts)) continue;
    seen.add(ts); out.push([ts * 1000, v]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.length >= 2 ? out : null;
}
// 24 h change in percent: the snapshot aged 22–26 h closest to 24 h; none = null (no data, not 0 %)
export function change24(hist, usd, t) {
  if (!Array.isArray(hist) || !(usd > 0)) return null;
  let best = null;
  for (const [ts, p] of hist) { const age = t - ts; if (age >= 22 * 3600000 && age <= HIST_KEEP && (!best || Math.abs(age - 86400000) < Math.abs(t - best[0] - 86400000))) best = [ts, p]; }
  return best ? Math.round((usd / best[1] - 1) * 10000) / 100 : null;
}

export function createEngine(opts = {}) {
  const store = opts.store, session = opts.session;                       // { get(keys[]) -> obj, set(obj), remove(keys[]) }
  const now = opts.now || (() => Date.now());
  const timelockSec = opts.timelockSec == null ? 10 : opts.timelockSec;
  const sendingTimeoutSec = opts.sendingTimeoutSec == null ? 90 : opts.sendingTimeoutSec;   // how long to wait for a 'sending' answer before marking it 'unknown'
  const iter = opts.kdfIterations;
  const onWipe = opts.onWipe || null;                                     // bg.js: erase everything else (chat, notifications, icon mode) on a full wipe                                        // tests only; default 600 000
  const localMinutes = opts.localMinutes || (t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); });   // working hours: owner's local time
  const clients = {}, failovers = {};
  const failoverOf = c => failovers[c.id] || (failovers[c.id] = makeFailover(c, { fetch: opts.fetch, now, onSwitch: (id, i) => emit('rpc', { chain: id, active: i }) }));
  const rpcFor = opts.rpc || (c => clients[c.id] || (clients[c.id] = createPublicClient({ transport: failoverOf(c).transport })));
  // non-EVM adapters (real nodes). Tests with a fake EVM network (opts.rpc) do not reach real non-EVM nodes unless opts.nonevm is given.
  const NX = opts.nonevm || (opts.rpc ? {} : makeAdapters(NONEVM, id => TOKENS[id], { fetch: opts.fetch, now }));
  const nxBal = {};
  const evmBal = {};                                                      // last EVM balances read: { 'walletId:chain': { at, vals: { SYM: bigint } } } (memory only, A3)                                                       // last non-EVM balances: { 'walletId:chain': { at, vals } } (memory only)
  const listeners = {};
  let S = null, secret = null, busy = false, idc = 1;
  const quotes = {}, inflight = new Set();                                // inflight: requests sent by this particular service worker run

  function emit(ev, d) { if (ev === 'plan' || ev === 'order' || ev === 'agent') scSoon(); (listeners[ev] || []).slice().forEach(f => { try { f(d); } catch (e) { /* listener must not break the engine */ } }); }
  // plan / order / agent changed (done, cancel, pause, drawdown stop, kill): check whether the trading session is still alive
  let scQ = null;
  function scSoon() { if (!lease || scQ || trading) return;   // during tradeTick the check runs at its end
    scQ = Promise.resolve().then(() => { scQ = null; return sessionCheck(); }).catch(() => { scQ = null; }); }
  function uid(p) { return p + '-' + now().toString(36) + '-' + (idc++); }

  async function load() {
    const o = await store.get(Object.values(K));
    S = { vault: o[K.vault] || null, accounts: o[K.accounts] || [], active: o[K.active] || null, agents: o[K.agents] || [],
      approvals: o[K.approvals] || [], receipts: o[K.receipts] || [], activity: o[K.activity] || [], autolockMin: o[K.autolock] || 15, connects: o[K.connects] || [],
      favorites: cleanFavorites(o[K.favorites]), lastSwap: cleanSwap(o[K.lastSwap]), recent: (Array.isArray(o[K.recent]) ? o[K.recent] : []).map(cleanSwap).filter(Boolean),
      contacts: (Array.isArray(o[K.contacts]) ? o[K.contacts] : []).map(cleanContact).filter(Boolean).slice(0, CONTACTS_MAX),
      backedUp: o[K.backup] !== false,                                      // no flag (older wallet version) = no reminder
      sites: (Array.isArray(o[K.sites]) ? o[K.sites] : []).map(okOrigin).filter(Boolean),
      priceHist: cleanPriceHist(o[K.prices]), llamaLast: cleanLlama(o[K.llama]),
      plans: Array.isArray(o[K.plans]) ? o[K.plans].filter(x => x && typeof x === 'object' && x.id && x.agentId) : [], orders: Array.isArray(o[K.orders]) ? o[K.orders].filter(x => x && typeof x === 'object' && x.id && x.agentId) : [],
      inflight: (Array.isArray(o[K.inflight]) ? o[K.inflight] : []).filter(r => r && typeof r === 'object' && typeof r.key === 'string' && typeof r.chain === 'string' && /^0x[0-9a-f]{64}$/i.test(String(r.hash)) && /^0x[0-9a-f]+$/i.test(String(r.raw)) && Number.isSafeInteger(r.nonce) && ADDR_RE.test(String(r.from))).slice(-50),
      snaps: (o[K.snaps] && typeof o[K.snaps] === 'object' ? Object.fromEntries(Object.entries(o[K.snaps]).map(([k, x]) => [k, cleanSnap(x)]).filter(e => e[1])) : {}),
      keyring: o[K.keyring] && typeof o[K.keyring] === 'object' ? o[K.keyring] : null, ptsLevel: Number.isInteger(o[K.ptsLevel]) && o[K.ptsLevel] >= 0 && o[K.ptsLevel] <= POINT_LEVELS.length ? o[K.ptsLevel] : 0, pass: cleanPassCache(o[K.pass]), passToken: typeof o[K.passToken] === 'string' && /^0x[0-9a-fA-F]{40}$/.test(o[K.passToken]) ? o[K.passToken] : null, passTokenSig: typeof o[K.passTokenSig] === 'string' ? o[K.passTokenSig] : null,
      fails: o[K.fails] && Number.isFinite(o[K.fails].n) && o[K.fails].n > 0 ? { n: o[K.fails].n, until: Number(o[K.fails].until) || 0 } : { n: 0, until: 0 } };
    S.agents.forEach(a => {
      if (!a.origins) a.origins = []; if (a.canSwap == null) a.canSwap = false; if (!Array.isArray(a.swapTokens)) a.swapTokens = [];
      if (a.canX402 == null) a.canX402 = false; if (!Array.isArray(a.x402Apis)) a.x402Apis = [];   // x402: API payments, off by default
      for (const k of ['perTxLimit', 'weekLine', 'monthLine', 'hours', 'accessUntil', 'timelockSec', 'pausedBy']) if (a[k] === undefined) a[k] = null;
      if (!(a.spentWeek >= 0)) a.spentWeek = 0; if (!(a.spentMonth >= 0)) a.spentMonth = 0;
      if (!a.refused || typeof a.refused !== 'object') a.refused = {};
      for (const k of TRADE_FIELDS) if (a[k] === undefined) a[k] = Array.isArray(TRADE_DEFAULTS[k]) ? TRADE_DEFAULTS[k].slice() : TRADE_DEFAULTS[k];   // trading rails: agents created before trading get off/conservative values
      if (!(a.tradeToday >= 0)) a.tradeToday = 0; if (a.lastTradeAt === undefined) a.lastTradeAt = null;
      a.origins.forEach(x => { if (okOrigin(x) && !S.sites.includes(x)) S.sites.push(x); });   // sites connected before v2: they keep the script
    });
    S.sites = [...new Set(S.sites)].slice(0, SITES_MAX);
    // accounts: each history record has its own account. Records before v3 without walletId: agent records go to the agent's account, the rest to account 0 (as before)
    const first = (S.accounts.find(w => w.index === 0) || S.accounts[0] || {}).id || null;
    S.activity.forEach(a => { if (a && a.walletId === undefined) { const ag = a.agentId ? S.agents.find(x => x.id === a.agentId) : null; a.walletId = (ag && ag.walletId) || first; } });
    S.agents.forEach(a => { if (!a.walletId || !S.accounts.some(w => w.id === a.walletId)) a.walletId = first; });
  }
  async function save(...keys) { const o = {}; keys.forEach(k => { o[K[k]] = S[ALIAS[k] || k]; }); await store.set(o); }
  const ready = load();

  // ---------- session: the plain phrase only in session memory ----------
  async function restore() {
    await ready;
    if (secret && secret.until > now()) return secret;
    if (!secret) { const o = await session.get([SECRET]); secret = o[SECRET] || null; }
    if (secret && !(secret.until > now())) { await lockNow(); return null; }
    return secret;
  }
  async function touch() { if (!secret) return; secret.until = now() + S.autolockMin * 60000; await session.set({ [SECRET]: secret }); }
  async function lockNow() { secret = null; derived.clear(); chatK = null; await session.remove([SECRET]); emit('state', snapshot()); }
  let chatK = null;                                                       // v6: chat history key (HKDF from the session phrase), only while the wallet is unlocked
  const derived = new Map();
  function accountAt(i) { if (!derived.has(i)) derived.set(i, mnemonicToAccount(secret.m, { addressIndex: i })); return derived.get(i); }
  // BIP39 seed for non-EVM keys: memory only and only while unlocked (derived.clear() on lock erases it)
  function seedOf() { if (!derived.has('seed')) derived.set('seed', mnemonicToSeedSync(secret.m)); return derived.get('seed'); }
  // ---------- v0.2.6: imported accounts ----------
  // w.src: absent = an account of the main phrase (w.index); { t:'phrase', pid, index } = an imported recovery phrase; { t:'key', kid } = an imported
  // private key (EVM only); { t:'watch' } = an address without a key (watch-only: balances and history, nothing can be signed).
  // Imported phrases and keys live in the "keyring": AES-GCM with a sub-key of the MAIN phrase (HKDF, like the chat history). Readable only while
  // the wallet is unlocked; "Forgot password" with the same main phrase reads it again; a new password does not touch it.
  const RING_INFO = 'tide-keyring-v1';
  const srcOf = w => (w && w.src && typeof w.src === 'object' ? w.src : { t: 'main' });
  async function ringOf(m) {
    m = m || (secret && secret.m); if (!m) return null;
    const c = derived.get('ring'); if (c && c.m === m) return c.data;
    let data = { phrases: {}, keys: {} };
    if (S.keyring) { try { data = JSON.parse(await openWith(await subKey(m, RING_INFO), S.keyring)); } catch (e) { throw Object.assign(new Error('Imported keys cannot be read with this recovery phrase. Nothing was signed.'), { code: 'BAD_VAULT' }); } }
    if (!data.phrases) data.phrases = {}; if (!data.keys) data.keys = {};
    if (secret && secret.m === m) derived.set('ring', { m, data });
    return data;
  }
  async function ringSave(data) {
    S.keyring = await sealWith(await subKey(secret.m, RING_INFO), JSON.stringify(data)); derived.set('ring', { m: secret.m, data }); await save('keyring');
  }
  const badKey = w => Object.assign(new Error('Account ' + w.name + ' does not match its key. Nothing was signed.'), { code: 'BAD_VAULT' });
  // the signing account of w, or null for a watch-only account. m: the main phrase (default: session memory). The address is always checked.
  async function signerOf(w, m) {
    const s = srcOf(w); if (s.t === 'watch') return null;
    if (s.t === 'main') { const a = m ? mnemonicToAccount(m, { addressIndex: w.index }) : accountAt(w.index); if (a.address.toLowerCase() !== String(w.address).toLowerCase()) throw badKey(w); return a; }
    const ck = 'acc:' + w.id; if (!m && derived.has(ck)) return derived.get(ck);
    const R = await ringOf(m); if (!R) return null; let a;
    if (s.t === 'phrase') { const p = R.phrases[s.pid]; if (!p) throw badKey(w); a = mnemonicToAccount(p, { addressIndex: s.index || 0 }); }
    else { const k = R.keys[s.kid]; if (!k) throw badKey(w); a = privateKeyToAccount(k); }
    if (a.address.toLowerCase() !== String(w.address).toLowerCase()) throw badKey(w);
    if (!m) derived.set(ck, a); return a;
  }
  // the private key (hex) of w for the trading-session lease; null for watch-only
  async function keyHexOf(w, m) {
    const s = srcOf(w); if (s.t === 'watch') return null;
    let hex;
    if (s.t === 'main') hex = toHex(mnemonicToAccount(m, { addressIndex: w.index }).getHdKey().privateKey);
    else { const R = await ringOf(m); if (s.t === 'phrase') { const p = R.phrases[s.pid]; if (!p) throw badKey(w); hex = toHex(mnemonicToAccount(p, { addressIndex: s.index || 0 }).getHdKey().privateKey); } else { hex = R.keys[s.kid]; if (!hex) throw badKey(w); } }
    if (privateKeyToAccount(hex).address.toLowerCase() !== String(w.address).toLowerCase()) throw badKey(w);
    return hex;
  }
  // non-EVM: the seed and index of w (main phrase or an imported phrase); null for key and watch-only accounts (EVM address only)
  async function nxSeedOf(w) {
    const s = srcOf(w);
    if (s.t === 'main') return { seed: seedOf(), index: w.index };
    if (s.t !== 'phrase') return null;
    const k = 'seed:' + s.pid; if (!derived.has(k)) { const R = await ringOf(); const p = R && R.phrases[s.pid]; if (!p) return null; derived.set(k, mnemonicToSeedSync(p)); }
    return { seed: derived.get(k), index: s.index || 0 };
  }
  const watchErr = w => err('WATCH_ONLY', (w ? w.name : 'This account') + ' is watch-only: this wallet has no key for it, so it cannot sign or send. Import its recovery phrase or private key to use it.');
  const evmOnlyErr = (w, c) => err('EVM_ONLY', (w ? w.name : 'This account') + ' was imported with a private key and has an address on EVM networks only. ' + (c ? c.name : 'This network') + ' needs a recovery phrase.');
  // non-EVM addresses of the account (public, like the EVM address): derived from the phrase while unlocked and stored; keys are not
  async function ensureNx() {
    if (!secret || !S.accounts.length) return; let ch = false;
    for (const w of S.accounts) {
      if (w.nx && NONEVM.every(c => typeof w.nx[c.id] === 'string' && w.nx[c.id])) continue;
      const sd = await nxSeedOf(w); if (!sd) continue;                    // private key or watch-only: EVM address only
      w.nx = Object.fromEntries(NONEVM.map(c => [c.id, addressFor(c.id, sd.seed, sd.index)])); ch = true;
    }
    if (ch) await save('accounts');
  }
  const nxAddr = (w, id) => (w && w.nx && typeof w.nx[id] === 'string' ? w.nx[id] : null);
  // non-EVM account key for the duration of one signature; the address is checked against the stored one (tampered storage cannot redirect a send)
  async function nxKeys(w, id) {
    const sd = await nxSeedOf(w); if (!sd) throw Object.assign(new Error(srcOf(w).t === 'watch' ? w.name + ' is watch-only: nothing can be sent from it.' : w.name + ' has an address on EVM networks only.'), { code: srcOf(w).t === 'watch' ? 'WATCH_ONLY' : 'EVM_ONLY' });
    const k = keysFor(id, sd.seed, sd.index), a = addressFor(id, sd.seed, sd.index);
    if (a !== nxAddr(w, id)) throw Object.assign(new Error('Account ' + w.name + ' does not match the recovery phrase on ' + id + '. Nothing was sent.'), { code: 'BAD_VAULT' });
    return k;
  }
  async function needUnlocked() { await ready; if (!S.vault) return err('NO_WALLET', 'Create or import a wallet first.'); if (!(await restore())) return err('LOCKED', 'Wallet is locked. Enter your password.'); await touch(); return null; }
  function snapshot() { return { locked: !secret, initialized: !!S.vault, activeWalletId: S.active, testnet: true, demo: false, agentsRunning: false, mode: 'calm', autolockMin: S.autolockMin, backedUp: !S.vault || S.backedUp !== false, tradeSession: sessionSnap() }; }

  // ---------- trading session ("Run without me"): key lease for plans / orders while the owner is away ----------
  // lease = { keys: { walletId: privKeyHex }, until, startedAt, planIds, orderIds, steps, refusals }. Only chrome.storage.session (TRUSTED_CONTEXTS) + memory.
  // The phrase is not in the lease. Auto-lock and Lock erase the phrase (secret), not the lease. needUnlocked() does not see the lease:
  // everything the owner does (balances, send, swap, approvals, new plans, rails, sites, export) still asks for the password.
  // Signing: when the wallet is locked, tradeTick takes the account from the lease (privateKeyToAccount) and passes it into the same step path (x.acc).
  let lease = null, leaseBooted = null;
  const leaseAcc = new Map();                                              // walletId -> account from the lease key (memory only)
  const leaseOn = () => !!(lease && lease.until > now());
  function coveredItems(L) { return [...L.planIds.map(id => ['plan', planOf(id)]), ...L.orderIds.map(id => ['order', orderOf(id)])].filter(x => x[1]); }
  function liveItem(x) { const a = agent(x.agentId); return x.status === 'active' && !!a && !a.killed && !a.paused; }
  function sessionSnap() {
    if (!leaseOn()) return { active: false, until: null, accounts: 0, items: 0 };
    return { active: true, until: lease.until, accounts: Object.keys(lease.keys).length, items: coveredItems(lease).filter(x => liveItem(x[1])).length };
  }
  function sessionView() {
    const v = sessionSnap(); if (!v.active) return v;
    return { ...v, startedAt: lease.startedAt, planIds: lease.planIds.slice(), orderIds: lease.orderIds.slice(), steps: lease.steps || 0, refusals: lease.refusals || 0 };
  }
  async function leaseBoot() {                                            // once per engine start: the marker exists but there is no lease in session memory -> the browser was closed
    const [o, m] = await Promise.all([session.get([LEASE]), store.get([K.leaseMark])]);
    if (!o[LEASE] && m[K.leaseMark]) {
      const mk = m[K.leaseMark]; await store.remove([K.leaseMark]);
      await pushActivity({ kind: 'agent', trade: true, session: true, title: 'Trading session ended', detail: SESSION_END[mk.until && mk.until <= now() ? 'until' : 'browser'] + ' · plans and orders wait until you unlock', usd: 0, status: 'done', walletId: null });
    }
  }
  async function restoreLease() {
    await ready; if (!leaseBooted) leaseBooted = leaseBoot().catch(() => {}); await leaseBooted;
    if (!lease) { const o = await session.get([LEASE]); lease = o[LEASE] || null; leaseAcc.clear(); }
    if (lease && !(lease.until > now())) { await endSession('until'); return null; }
    return lease;
  }
  async function saveLease() { if (lease) await session.set({ [LEASE]: lease }); }
  // lease key -> account; the address is checked against the agent's wallet account (another account's key does not sign)
  function leaseSigner(L, agentId) {
    const a = agent(agentId), w = a && wallet(a.walletId); if (!w) return null;
    const hex = L.keys[w.id]; if (!hex) return null;
    let acc = leaseAcc.get(w.id);
    if (!acc) { try { acc = privateKeyToAccount(hex); } catch (e) { return null; } if (acc.address.toLowerCase() !== String(w.address).toLowerCase()) return null; leaseAcc.set(w.id, acc); }
    return acc;
  }
  async function endSession(reason, quiet) {
    const was = lease; lease = null; leaseAcc.clear();
    if (was) for (const k of Object.keys(was.keys)) delete was.keys[k];      // a running tradeTick may hold the same object: after the end it no longer signs
    await session.remove([LEASE]); await store.remove([K.leaseMark]);
    if (!was) return false;
    if (!quiet) await pushActivity({ kind: 'agent', trade: true, session: true, title: 'Trading session ended', detail: (SESSION_END[reason] || reason) + ' · ' + (was.steps || 0) + ' step(s) ran, ' + (was.refusals || 0) + ' refused · keys wiped; plans and orders wait until you unlock', usd: 0, status: 'done', walletId: null });
    emit('session', { active: false, event: 'ended', reason, steps: was.steps || 0, refusals: was.refusals || 0 }); emit('state', snapshot());
    return true;
  }
  // the session ends on its own: time limit, Stop all, no covered plan / order is running any more (done, cancelled, expired, paused, agent on drawdown stop).
  // While at least one covered item runs, the session continues; keys of accounts where nothing covered runs are erased at once.
  async function sessionCheck(hint) {
    if (!lease) return;
    if (!(lease.until > now())) { await endSession('until'); return; }
    if (hint) { await endSession(hint); return; }
    const items = coveredItems(lease), live = items.filter(x => liveItem(x[1]));
    if (!live.length) {
      const ags = items.map(x => agent(x[1].agentId)).filter(Boolean);
      await endSession(ags.some(a => a.pausedBy === 'drawdown') ? 'drawdown' : ags.some(a => a.pausedBy === 'panic') ? 'stop_all' : items.some(x => x[1].pausedBy === 'refusals') ? 'refusals' : 'done');
      return;
    }
    const need = new Set(live.map(x => agent(x[1].agentId).walletId));
    const drop = Object.keys(lease.keys).filter(w => !need.has(w));
    if (drop.length) { drop.forEach(w => { delete lease.keys[w]; leaseAcc.delete(w); }); await saveLease(); emit('state', snapshot()); }
  }
  // until: hours (1/4/8) or "until the plan ends" (latest end of covered items: plan until, estimate by maxRuns, order expiry); never more than 24 h
  function sessionUntil(o, plans, orders) {
    const cap = now() + sessionMaxMs();
    if (!o.untilPlan) return Math.min(cap, now() + Number(o.hours) * 3600000);
    let end = 0;
    for (const p of plans) {
      let e = p.until || Infinity;
      if (p.maxRuns) e = Math.min(e, (p.nextAt || now()) + Math.max(0, p.maxRuns - p.runs - 1) * p.everySec * 1000 + 60000);
      end = Math.max(end, e);
    }
    for (const x of orders) end = Math.max(end, x.expiresAt || Infinity);
    return Math.min(cap, end > now() ? end : cap);
  }
  async function startSession(m, o) {                                    // m is the phrase from the password check: it lives only in this function and never enters the lease
    const plans = S.plans.filter(liveItem), orders = S.orders.filter(liveItem);
    if (!plans.length && !orders.length) return err('NOTHING', 'No running plan or order to cover. Approve one first: a session covers only what runs now.');
    const ws = [...new Set([...plans, ...orders].map(x => agent(x.agentId).walletId))].map(wallet).filter(Boolean);
    const keys = {};
    for (const w of ws) {
      let hex; try { hex = await keyHexOf(w, m); } catch (e) { return err('BAD_VAULT', 'Account ' + w.name + ' does not match its key. No session started.'); }
      if (!hex) return watchErr(w);
      keys[w.id] = hex;
    }
    if (leaseOn()) await endSession('replaced');
    lease = { keys, until: sessionUntil(o, plans, orders), startedAt: now(), planIds: plans.map(x => x.id), orderIds: orders.map(x => x.id), steps: 0, refusals: 0 };
    leaseAcc.clear(); await saveLease(); await store.set({ [K.leaseMark]: { startedAt: lease.startedAt, until: lease.until } });
    await pushActivity({ kind: 'agent', trade: true, session: true, title: 'Trading session started', detail: 'Agents run without you until ' + new Date(lease.until).toISOString().slice(0, 16).replace('T', ' ') + ' UTC · ' + plans.length + ' plan(s), ' + orders.length + ' order(s) on ' + ws.length + ' account(s) · only these, each step through all rails · everything else still asks for the password', usd: 0, status: 'done', walletId: null });
    emit('session', { active: true, event: 'started', until: lease.until }); emit('state', snapshot());
    return { ok: true, until: lease.until, accounts: ws.length, items: plans.length + orders.length, planIds: lease.planIds.slice(), orderIds: lease.orderIds.slice() };
  }
  function wallet(id) { return S.accounts.find(w => w.id === id) || null; }
  // ---------- Tide Pass (pass.js): tier from the TIDE share of supply across this wallet's own accounts on Robinhood Chain ----------
  const passTokenOf = () => (opts.passToken !== undefined ? opts.passToken : PASS_TOKEN) || S.passToken || null;
  // TIDE in the token list of Robinhood Chain (balances, send, token page) as soon as its address is known
  // 0.2.9: an address from the server counts only with the owner's offline signature (pass.js verifyTideSig); a stored one is re-checked on load,
  // so a wallet that once took an unsigned or badly signed address forgets it. A new signed address replaces the old entry in the token list.
  const tidePub = () => (opts.tidePubKey !== undefined ? opts.tidePubKey : TIDE_SIGN_PUBKEY);
  const tideToken = () => { const a = passTokenOf(); if (a && isAddress(String(a))) setOfficialToken(TIDE.chain, { ...TIDE, address: a }); else clearOfficialToken(TIDE.chain, TIDE.symbol); };
  ready.then(async () => {
    if (S.passToken && !verifyTideSig(S.passToken, S.passTokenSig, tidePub())) { S.passToken = null; S.passTokenSig = null; S.pass = null; await save('passToken', 'passTokenSig', 'pass'); }
    tideToken();
  }).catch(() => {});
  // perks: the TIDE tier (read on chain) and the Tide Points level (from our server, bg.js) together, the better of each
  function perks() { const t = passTokenOf(); return perksFor(S.pass && t && S.pass.token === t ? S.pass.tier : null, S.ptsLevel); }
  function sessionMaxMs() { return Math.max(SESSION_MAX_MS, perks().sessionHours * 3600000); }
  let passFailAt = 0;                                                     // last failed chain read of the pass (A3)
  async function readPass(token) {
    const c = chainById(PASS_CHAIN); if (!c) throw new Error('no chain');
    // only accounts this wallet can sign for: a watch-only address (someone else's) must not lend its TIDE to the tier (A2 finding, 0.2.9)
    const pc = rpcFor(c), addrs = S.accounts.filter(w => srcOf(w).t !== 'watch').map(w => w.address).filter(a => isAddress(String(a)));
    const [supply, decimals, ...bals] = await Promise.all([pc.readContract({ address: token, abi: erc20Abi, functionName: 'totalSupply' }), pc.readContract({ address: token, abi: erc20Abi, functionName: 'decimals' }),
      ...addrs.map(a => pc.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [a] }))]);
    const total = bals.reduce((x, y) => x + BigInt(y), 0n), t = tierOf(total, BigInt(supply)), d = Number(decimals) || 18;
    const top = bals.map((b, i) => [BigInt(b), addrs[i]]).sort((x, y) => (y[0] > x[0] ? 1 : y[0] < x[0] ? -1 : 0))[0];
    return { token, at: now(), tier: t.tier, pct: t.pct, balance: formatUnits(total, d), supply: formatUnits(BigInt(supply), d), top: top && top[0] > 0n ? top[1] : null };
  }
  function agent(id) { return S.agents.find(a => a.id === id) || null; }
  // a history record belongs to an account: explicitly (walletId; null = shared, e.g. "Stop all"), else the agent's account, else the current one
  async function pushActivity(a) { if (a.walletId === undefined) { const ag = a.agentId ? agent(a.agentId) : null; a.walletId = (ag && ag.walletId) || S.active; } a.id = uid('act'); a.ts = now(); S.activity.unshift(a); if (S.activity.length > 200) S.activity.length = 200; await save('activity'); emit('activity', a); return a; }
  function guard(fn) {                                                    // one money action at a time: a double click does not pay twice
    if (busy) return Promise.resolve(err('BUSY', 'Another action is still running.'));
    busy = true;
    return Promise.resolve().then(fn).then(v => { busy = false; return v; }, e => { busy = false; const k = classifyRpcError(e); return err(k.code, k.message); });
  }
  const favSet = id => new Set((S.favorites[id] || []));
  const tokenView = (chain, t, fav) => ({ chain, symbol: t.symbol, name: t.name, decimals: t.decimals, priceUsd: t.usd || 0, native: !!t.native, address: t.address || null, logo: t.logo || null, rank: t.rank, favorite: fav.has(tokKey(t)), verified: !t.native && !t.demo, official: !!t.official });   // verified: on the built-in checked list (registry / pinned), not a demo extra
  const byFavRank = (a, b) => (b.favorite - a.favorite) || (a.rank - b.rank) || (a.symbol.toLowerCase() < b.symbol.toLowerCase() ? -1 : a.symbol.toLowerCase() > b.symbol.toLowerCase() ? 1 : 0);
  // swaps: only pairs whose tokens still exist on the network
  const pairOk = e => !!(e && tokenOf(e.chain, e.from) && tokenOf(e.chain, e.to));
  const recentFor = chain => S.recent.filter(e => (chain == null || e.chain === chain) && pairOk(e)).slice(0, RECENT_PER_CHAIN);
  const lastSwapFor = chain => { const l = S.lastSwap; if (l && pairOk(l) && (chain == null || l.chain === chain)) return l; return recentFor(chain)[0] || null; };
  async function recordSwap(chain, from, to) {                              // only after a successful swap send
    const e = { chain, from, to, at: now() }, per = {};
    S.lastSwap = e;
    S.recent = [e, ...S.recent.filter(x => !(x.chain === chain && x.from === from && x.to === to))].filter(x => (per[x.chain] = (per[x.chain] || 0) + 1) <= RECENT_PER_CHAIN);
    await save('lastSwap', 'recent');
  }
  function disabledChain(id) {                                              // the network is in the registry, but signing on it is disabled for now
    const n = nonEvmById(id);                                               // agent paths: non-EVM networks are unavailable to agents (the owner path intercepts them earlier)
    if (n) return err('BAD_ARG', 'Agents work on EVM networks only in this version: ' + n.name + ' is for your own sends and receives. Nothing was sent.');
    const c = anyChainById(id); if (!c || c.enabled) return null;
    return err('DISABLED', c.name + ' is shown for reference only. Signing, sending and swapping there are off for now.');
  }
  function rollDay(a) {                                                     // day, week (Mon 00:00 UTC) and month (1st 00:00 UTC)
    const t = now(), d = day(t), w = weekOf(t), m = monthOf(t);
    if (a.day !== d) { a.day = d; a.spentToday = 0; a.tradeToday = 0; }
    if (a.week !== w) { a.week = w; a.spentWeek = 0; }
    if (a.month !== m) { a.month = m; a.spentMonth = 0; }
  }
  function addSpend(a, usd) { rollDay(a); const r = x => Math.round(x * 1e6) / 1e6; a.spentToday = r(a.spentToday + usd); a.spentWeek = r((a.spentWeek || 0) + usd); a.spentMonth = r((a.spentMonth || 0) + usd); }
  const lockSecOf = a => (a && TIMELOCKS.includes(a.timelockSec) ? a.timelockSec : timelockSec);
  function templateOf(a) {
    for (const [k, t] of Object.entries(TEMPLATES)) {
      if (a.dailyLine === t.dailyLine && a.approveAbove === t.approveAbove && a.perTxLimit === t.perTxLimit && !!a.canSwap === t.canSwap && (!t.canSwap || !(a.swapTokens || []).length)) return k;
    }
    return 'custom';
  }
  // access ended: the agent pauses itself (once), then <switch> answers EXPIRED until the owner turns it on again
  function expireCheck(a) {
    if (a.killed || a.accessUntil == null || now() < a.accessUntil || a.pausedBy === 'expired') return false;
    a.paused = true; a.pausedBy = 'expired';
    S.approvals.forEach(x => { if (x.agentId === a.id && x.status === 'pending') { x.status = 'cancelled'; emit('approval', { id: x.id, status: 'cancelled' }); } });
    return true;
  }
  async function expireAll() {
    const hit = S.agents.filter(expireCheck); if (!hit.length) return;
    await save('agents', 'approvals');
    for (const a of hit) { await pushActivity({ kind: 'agent', title: a.name + ': access ended', detail: 'Temporary access ran out. The agent is paused; turn it on again in its card.', usd: 0, status: 'done', agentId: a.id }); emit('agent', { id: a.id, event: 'expired' }); }
  }
  function switchRail(a, verb, trade) {                                    // <switch>: killed, access ended, drawdown stop, paused, outside hours, cooldown between trades
    if (a.killed) return { rail: 'switch', code: 'KILLED', message: 'Agent was shut down. Nothing was ' + verb + '.' };
    if (a.pausedBy === 'expired' || (a.accessUntil != null && now() >= a.accessUntil)) return { rail: 'switch', code: 'EXPIRED', message: 'Temporary access ended. The agent is paused. Nothing was ' + verb + '.' };
    if (a.paused && a.pausedBy === 'drawdown') return { rail: 'switch', code: 'DRAWDOWN_STOP', message: 'Drawdown stop: the agent portfolio fell ' + (a.drawdownHit || a.drawdownPct) + ' % in 24 h. The agent is paused until you turn it on. Nothing was ' + verb + '.' };
    if (a.paused) return { rail: 'switch', code: 'PAUSED', message: 'Agent is paused. Nothing was ' + verb + '.' };
    if (a.hours && !inHours(a.hours, localMinutes(now()))) return { rail: 'switch', code: 'OUTSIDE_HOURS', message: 'Outside working hours (' + a.hours.from + '–' + a.hours.to + ', owner’s local time). Nothing was ' + verb + '.' };
    if (trade && a.cooldownSec && a.lastTradeAt && now() - a.lastTradeAt < a.cooldownSec * 1000) return { rail: 'switch', code: 'COOLDOWN', message: 'Cooldown: next trade in ' + secs(a.cooldownSec * 1000 - (now() - a.lastTradeAt)) + ' (pause between trades ' + secs(a.cooldownSec * 1000) + '). Nothing was ' + verb + '.' };
    return null;
  }
  function tradeVolRail(a, usd, verb) {                                   // <buoy>: daily swap volume (separate from payment lines)
    if (a.tradeDailyUsd == null || (a.tradeToday || 0) + usd <= a.tradeDailyUsd + 1e-9) return null;
    const r = x => Math.round(x * 100) / 100;
    return { rail: 'buoy', code: 'TRADE_VOLUME_REACHED', message: r(a.tradeToday || 0) + ' + ' + r(usd) + ' = ' + r((a.tradeToday || 0) + usd) + ' USD would cross the daily trade volume at ' + a.tradeDailyUsd + '. Nothing was ' + verb + '.' };
  }
  function budgetRail(a, usd, verb, perTx) {                               // <buoy>: one transaction, day, week, month; refused as a whole
    const r2 = x => Math.round(x * 100) / 100, cross = (spent, line, what) => r2(spent) + ' + ' + r2(usd) + ' = ' + r2(spent + usd) + ' would cross the ' + what + ' at ' + line + '. Nothing was ' + verb + '.';
    if (perTx !== false && a.perTxLimit != null && usd > a.perTxLimit + 1e-9) return { rail: 'buoy', code: 'PER_TX_LIMIT', message: r2(usd) + ' is above the per-payment limit of ' + a.perTxLimit + '. Nothing was ' + verb + '.' };
    if (a.spentToday + usd > a.dailyLine + 1e-9) return { rail: 'buoy', code: 'LINE_REACHED', message: cross(a.spentToday, a.dailyLine, 'line') };
    if (a.weekLine != null && (a.spentWeek || 0) + usd > a.weekLine + 1e-9) return { rail: 'buoy', code: 'WEEK_LINE_REACHED', message: cross(a.spentWeek || 0, a.weekLine, 'week line') };
    if (a.monthLine != null && (a.spentMonth || 0) + usd > a.monthLine + 1e-9) return { rail: 'buoy', code: 'MONTH_LINE_REACHED', message: cross(a.spentMonth || 0, a.monthLine, 'month line') };
    return null;
  }
  function countRefusal(a, rail) { a.refused = a.refused || {}; a.refused[rail] = (a.refused[rail] || 0) + 1; }
  // agent fields shared by createAgent and updateAgent; returns an error or null
  function applyRailFields(a, p) {
    if (p.template != null) {
      const t = TEMPLATES[p.template]; if (!t) return err('BAD_ARG', 'Template: careful, standard or open.');
      a.dailyLine = t.dailyLine; a.approveAbove = t.approveAbove; a.perTxLimit = t.perTxLimit; a.canSwap = t.canSwap; if (t.swapTokens) a.swapTokens = t.swapTokens.slice();
      const tt = TRADE_TEMPLATES[p.template]; for (const k of TRADE_FIELDS) a[k] = Array.isArray(tt[k]) ? tt[k].slice() : tt[k];   // template trading rails
    }
    const tf = cleanTradeFields(p); if (tf.error) return err('BAD_ARG', tf.error); Object.assign(a, tf.set);
    if (p.perTxLimit !== undefined) { const v = optLine(p.perTxLimit); if (v === undefined) return err('BAD_ARG', 'Per-payment limit must be above zero (or empty to turn it off).'); a.perTxLimit = v; }
    if (p.weekLine !== undefined) { const v = optLine(p.weekLine); if (v === undefined) return err('BAD_ARG', 'Week line must be above zero (or empty to turn it off).'); a.weekLine = v; }
    if (p.monthLine !== undefined) { const v = optLine(p.monthLine); if (v === undefined) return err('BAD_ARG', 'Month line must be above zero (or empty to turn it off).'); a.monthLine = v; }
    if (p.hours !== undefined) { const v = cleanHours(p.hours); if (v === undefined) return err('BAD_ARG', 'Working hours: two different times as HH:MM, for example 09:00 and 21:00.'); a.hours = v; }
    if (p.timelockSec !== undefined) { const v = Number(p.timelockSec); if (!TIMELOCKS.includes(v)) return err('BAD_ARG', 'Time-lock: 10 s, 30 s, 60 s or 5 min.'); a.timelockSec = v; }
    if (p.accessFor !== undefined) {
      if (!Object.hasOwn(ACCESS, String(p.accessFor))) return err('BAD_ARG', 'Access for: 1h, 1d, 7d or forever.');
      const d = ACCESS[p.accessFor]; a.accessUntil = d == null ? null : now() + d; a.accessFor = String(p.accessFor);
      if (a.pausedBy === 'expired') { a.pausedBy = null; a.paused = false; }   // new expiry = the agent works again
    }
    return null;
  }
  async function dropSite(o) {                                             // the site is no longer connected: bg.js removes the script and the Chrome permission
    if (!S.sites.includes(o)) return;
    S.sites = S.sites.filter(x => x !== o); await save('sites'); emit('sites', { origins: S.sites.slice(), removed: o });
  }

  // ---------- RPC ----------
  async function checkedClient(c) {                                       // protection from a spoofed RPC: chainId must match
    if (!c.enabled || !c.rpc) throw Object.assign(new Error(c.name + ' is shown for reference only. Nothing was sent.'), { code: 'DISABLED' });
    const pc = rpcFor(c); const id = await pc.getChainId();
    if (id !== c.chainId) throw Object.assign(new Error('Network ' + c.name + ' answered with chain id ' + id + '. Nothing was sent.'), { code: 'RPC_CHAIN' });
    return pc;
  }
  // network fee: EIP-1559 or legacy (gasPrice). The answer always has maxFeePerGas (for totals), legacy also has gasPrice (for signing).
  async function feesOf(pc, c) {
    if (c.gas === 'legacy') { const gp = await pc.getGasPrice(); return { gasPrice: gp, maxFeePerGas: gp, maxPriorityFeePerGas: null }; }
    const f = await pc.estimateFeesPerGas(); return { gasPrice: null, maxFeePerGas: f.maxFeePerGas, maxPriorityFeePerGas: f.maxPriorityFeePerGas };
  }
  // OP Stack: L1 data fee on top of L2 gas (upper bound by transaction size). Oracle did not answer = 0: the node itself refuses on shortfall (FUNDS)
  async function l1FeeOf(pc, c, data) {
    if (c.l1Fee !== 'op') return 0n;
    const size = 120n + BigInt(data && data !== '0x' ? (data.length - 2) / 2 : 0);
    try { const v = await pc.readContract({ address: GPO, abi: GPO_ABI, functionName: 'getL1FeeUpperBound', args: [size] }); return typeof v === 'bigint' ? v : 0n; } catch (e) { return 0n; }
  }
  async function balanceOf(pc, chain, t, address) {
    return t.native ? pc.getBalance({ address }) : pc.readContract({ address: t.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] });
  }
  // balances of all network tokens: on mainnets in one Multicall3 call (address from chains.js, eth_getCode verified), otherwise one by one
  async function balancesOf(pc, c, list, address) {
    if (c.multicall3 && typeof pc.multicall === 'function') {
      const calls = list.map(t => t.native ? { address: c.multicall3, abi: MC3_ABI, functionName: 'getEthBalance', args: [address] } : { address: t.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] });
      const r = await pc.multicall({ contracts: calls, multicallAddress: c.multicall3, allowFailure: true });
      // A3 (0.2.9): with allowFailure, viem reports a transport failure (both RPCs down, 429, timeout) as "failure" for every call, which
      // used to become 0 for every coin. Every call failed = the network did not answer: throw, so the caller shows last known / unknown.
      // One odd token that reverts on its own still reads as 0.
      if (r.length && r.every(x => !x || x.status !== 'success')) throw (r[0] && r[0].error) || new Error(c.name + ': no RPC answered');
      return r.map(x => (x && x.status === 'success' && typeof x.result === 'bigint' ? x.result : 0n));
    }
    return Promise.all(list.map(t => balanceOf(pc, c, t, address)));
  }
  function txFor(t, to, value) {
    return t.native ? { to, value, data: undefined } : { to: t.address, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, value] }) };
  }
  async function quoteTx(c, t, from, to, raw, suffix) {
    const pc = rpcFor(c), tx = txFor(t, to, raw);
    if (suffix && tx.data) tx.data = tx.data + suffix;                    // agent payments: the ERC-8021 tag, before the gas estimate
    const [fees, bal, nat, l1] = await Promise.all([feesOf(pc, c), balanceOf(pc, c, t, from), t.native ? null : pc.getBalance({ address: from }), l1FeeOf(pc, c, tx.data)]);
    // on insufficient funds the node rejects estimateGas; this is not a network failure: use typical gas, and the quote will honestly say "not enough"
    let gas;
    if (raw > bal) gas = t.native ? 21000n : 65000n;
    else {
      try { gas = await pc.estimateGas({ account: from, to: tx.to, value: tx.value, data: tx.data }); }
      catch (e) { if (classifyRpcError(e).code !== 'FUNDS') throw e; gas = t.native ? 21000n : 65000n; }   // not enough for gas: the quote will say FUNDS
      if (!t.native) gas += gas / 10n;                                   // token: the recipient's state may change before the block
    }
    return { tx, gas, gasPrice: fees.gasPrice, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas, feeWei: gas * fees.maxFeePerGas + l1, l1Fee: l1, bal, nat: t.native ? bal : nat };
  }
  // ---------- EVM send: the outcome is tied to the signature hash ----------
  // Hash = keccak256(signed bytes) is computed BEFORE sending, and an "in flight" record (tm.inflight: network, address, nonce, hash, bytes, context)
  // is stored before eth_sendRawTransaction. Three outcomes:
  //   sent      — the node accepted, or "already known" (same bytes in the pool), or a lookup by hash found the transaction;
  //   not_sent  — the node refused before accepting (funds, revert, -32000…) and there was NO connection failure before that; or the nonce is taken by ANOTHER transaction
  //               (a successful lookup did not find ours, and 'latest' > our nonce: ours will never make it into a block); then one retry with a fresh nonce;
  //   uncertain — connection failure / timeout while sending (the same bytes are retried a couple of times), lookup failure, "nonce too low" without our transaction.
  // uncertain: the record stays. Until it is resolved, no new nonce is signed from this account on this network (PENDING_UNKNOWN):
  // settle() first looks up the hash, then sends THE SAME bytes (one transaction per nonce, so a retry is safe), then checks 'latest'.
  const sendRetryMs = opts.sendRetryMs == null ? 1500 : opts.sendRetryMs, rebroadcastMs = opts.rebroadcastMs == null ? 800 : opts.rebroadcastMs;
  const sleep = ms => (ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve());
  const ikey = (chain, from) => chain + ':' + String(from).toLowerCase();
  const inflightOf = (chain, from) => S.inflight.find(r => r.key === ikey(chain, from)) || null;
  async function putInflight(rec) { S.inflight = S.inflight.filter(r => r.key !== rec.key); S.inflight.push(rec); if (S.inflight.length > 50) S.inflight.shift(); await save('inflight'); }
  async function dropInflight(rec) { const n = S.inflight.length; S.inflight = S.inflight.filter(r => r.hash !== rec.hash); if (S.inflight.length !== n) await save('inflight'); }
  async function noteInflight(hash, extra) { const r = S.inflight.find(x => x.hash === hash); if (r) { Object.assign(r, extra); await save('inflight'); } }
  const chainHas = (e, k) => { for (let x = e, n = 0; x && n < 8; x = x.cause, n++) if (x[k]) return true; return false; };
  const notFoundErr = e => { const p = rpcErrorParts(e); return p.names.includes('TransactionNotFoundError') || /could not be found/i.test(p.text); };
  async function lookup(pc, hash) {                                       // true / false; a lookup failure throws (it does NOT mean "not found")
    if (typeof pc.getTransaction !== 'function') throw new Error('no lookup');
    try { return !!(await pc.getTransaction({ hash })); } catch (e) { if (notFoundErr(e)) return false; throw e; }
  }
  // node refusal after which the bytes are certainly not accepted (if there was no connection failure before)
  function definitive(e) {
    const k = classifyRpcError(e); if (k.network) return false;
    if (['FUNDS', 'REVERTED', 'REJECTED', 'NONCE'].includes(k.code)) return true;
    const codes = rpcErrorParts(e).codes; return codes.includes(-32000) || codes.includes(-32602) || codes.includes(-32003);
  }
  async function probe(pc, rec, e, hadNet) {                              // "nonce too low" / "underpriced": is it ours, is the nonce taken
    try { if (await lookup(pc, rec.hash)) return { st: 'sent' }; } catch (x) { return { st: 'uncertain' }; }
    let latest; try { latest = Number(await pc.getTransactionCount({ address: rec.from, blockTag: 'latest' })); } catch (x) { return { st: 'uncertain' }; }
    if (latest > rec.nonce) {                                              // nonce taken; look for ours once more (a block may have arrived between calls)
      try { if (await lookup(pc, rec.hash)) return { st: 'sent' }; } catch (x) { return { st: 'uncertain' }; }
      return { st: 'not_sent', e, retry: true };
    }
    const t = rpcErrorParts(e).text;
    if (!hadNet && /underpriced/i.test(t) && !/nonce too low|already been used/i.test(t)) return { st: 'not_sent', e, retry: true };   // another transaction with this nonce is in the pool; ours was not accepted
    return { st: 'uncertain' };
  }
  async function broadcast(pc, rec) {
    let hadNet = false;
    for (let i = 0; i < 3; i++) {
      if (i) await sleep(rebroadcastMs * i);
      try { const h = await pc.sendRawTransaction({ serializedTransaction: rec.raw }); return { st: 'sent', hash: typeof h === 'string' && /^0x[0-9a-f]{64}$/i.test(h) ? h : rec.hash }; }
      catch (e) {
        const t = rpcErrorParts(e).text;
        if (KNOWN_RE.test(t)) return { st: 'sent' };
        if (chainHas(e, 'sentElsewhere')) hadNet = true;
        if (LOW_RE.test(t)) return probe(pc, rec, e, hadNet);
        if (definitive(e)) return hadNet ? { st: 'uncertain' } : { st: 'not_sent', e };
        hadNet = true;                                                    // network / timeout / unclear: the bytes may have arrived; send the same ones again
      }
    }
    return { st: 'uncertain' };
  }
  const PENDING_MSG = 'An earlier transaction from this account on this network has an unknown status. Nothing new was signed. Check the activity; the wallet sends nothing new from this account here until it finds out.';
  async function inflightBlock(c, from) {                                // -> err(PENDING_UNKNOWN) or null; first tries to resolve the record on the spot
    const rec = inflightOf(c.id, from); if (!rec) return null;
    const st = await settle(rec, true);
    return st === 'unknown' ? err('PENDING_UNKNOWN', PENDING_MSG, { hash: rec.hash, chain: c.id }) : null;
  }
  // -> { hash, unknown: false } (accepted) | { hash, unknown: true } (outcome unknown, the in-flight record stays); a node refusal throws.
  // ctx: { kind, agentId, approvalId, planId, orderId, usd, trade }, so that settling later can fix history, receipt and limits.
  async function send(c, acc, q, onStep, ctx) {
    const pc = await checkedClient(c);
    const bl = await inflightBlock(c, acc.address); if (bl) throw Object.assign(new Error(bl.message), { code: bl.code, hash: bl.hash });
    for (let attempt = 0; ; attempt++) {
      const nonce = Number(await pc.getTransactionCount({ address: acc.address, blockTag: 'pending' }));
      // chainId is always in the signature (EIP-1559, and EIP-155 for legacy): the signature is not valid on another network
      const signed = q.gasPrice != null
        ? await acc.signTransaction({ chainId: c.chainId, type: 'legacy', nonce, to: q.tx.to, value: q.tx.value, data: q.tx.data, gas: q.gas, gasPrice: q.gasPrice })
        : await acc.signTransaction({ chainId: c.chainId, type: 'eip1559', nonce, to: q.tx.to, value: q.tx.value, data: q.tx.data, gas: q.gas, maxFeePerGas: q.maxFeePerGas, maxPriorityFeePerGas: q.maxPriorityFeePerGas });
      const rec = { key: ikey(c.id, acc.address), chain: c.id, from: acc.address, nonce, hash: keccak256(signed), raw: signed, ts: now(), counted: false, ...(ctx || {}) };
      await putInflight(rec);                                             // before sending: a worker restart in the middle of sending does not lose the hash
      if (onStep) onStep('signed');
      const o = await broadcast(pc, rec);
      if (o.st === 'sent') { await dropInflight(rec); return { hash: o.hash || rec.hash, unknown: false }; }
      if (o.st === 'uncertain') return { hash: rec.hash, unknown: true };
      await dropInflight(rec);
      if (o.retry && attempt === 0) { await sleep(sendRetryMs); continue; }
      throw o.e;
    }
  }
  // settle an in-flight record: 'sent' | 'failed' | 'unknown'. force=false: at most once per 20 s (refreshPending calls it often).
  async function settle(rec, force) {
    if (!force && now() - (rec.tried || 0) < 20000) return 'unknown';
    rec.tried = now();
    const c = chainById(rec.chain); if (!c) { await dropInflight(rec); return 'failed'; }
    let pc; try { pc = await checkedClient(c); } catch (e) { return 'unknown'; }
    let lookOk = true;
    try { if (await lookup(pc, rec.hash)) return resolveInflight(rec, 'sent'); } catch (e) { lookOk = false; }
    try { await pc.sendRawTransaction({ serializedTransaction: rec.raw }); return resolveInflight(rec, 'sent'); }   // the same bytes: a second transfer is impossible
    catch (e) {
      const t = rpcErrorParts(e).text;
      if (KNOWN_RE.test(t)) return resolveInflight(rec, 'sent');
      if (lookOk && LOW_RE.test(t)) {
        try {
          const latest = Number(await pc.getTransactionCount({ address: rec.from, blockTag: 'latest' }));
          if (latest > rec.nonce) return resolveInflight(rec, (await lookup(pc, rec.hash)) ? 'sent' : 'failed');
        } catch (x) { /* unknown: stays unknown */ }
      }
    }
    return 'unknown';
  }
  function unSpend(a, rec) {                                              // give back what was counted (only if the day / week / month is the same)
    rollDay(a); const r = x => Math.max(0, Math.round(x * 1e6) / 1e6), u = Number(rec.usd) || 0;
    if (a.day === rec.day) { a.spentToday = r(a.spentToday - u); if (rec.trade) a.tradeToday = r((a.tradeToday || 0) - u); }
    if (a.week === rec.week) a.spentWeek = r((a.spentWeek || 0) - u);
    if (a.month === rec.month) a.spentMonth = r((a.spentMonth || 0) - u);
  }
  // the in-flight record resolved: history, receipt, approval, plan step / order and agent lines are brought in line with the outcome
  async function resolveInflight(rec, outcome, fromWatch) {
    if (!S.inflight.some(r => r.hash === rec.hash)) return outcome;           // already resolved by a parallel settle: not applied twice
    await dropInflight(rec);
    const sent = outcome === 'sent', c = chainById(rec.chain), a = rec.agentId ? agent(rec.agentId) : null;
    let act = rec.actId ? S.activity.find(x => x.id === rec.actId) : null;
    if (act && act.status === 'unknown') { act.status = sent ? 'pending' : 'failed'; if (!sent) act.detail = String(act.detail || '') + ' · not sent: its nonce was used by another transaction'; await save('activity'); emit('activity', act); }
    const rc = rec.receiptId ? S.receipts.find(x => x.id === rec.receiptId) : null;
    if (rc && rc.status === 'unknown') { if (sent) delete rc.status; else rc.status = 'failed'; await save('receipts'); }
    if (a && Number(rec.usd) > 0) {
      if (!sent && rec.counted) { unSpend(a, rec); await save('agents'); emit('agent', { id: a.id, event: 'reverted' }); }
      if (sent && !rec.counted) { addSpend(a, Number(rec.usd)); if (rec.trade) a.tradeToday = Math.round(((a.tradeToday || 0) + Number(rec.usd)) * 1e6) / 1e6; await save('agents'); }
    }
    const ap = rec.approvalId ? S.approvals.find(x => x.id === rec.approvalId) : null;
    if (ap && (ap.status === 'unknown' || ap.status === 'sending')) { ap.status = sent ? 'approved' : 'cancelled'; ap.note = sent ? 'Found on the network by its hash.' : 'Not sent: its nonce was used by another transaction.'; await save('approvals'); emit('approval', { id: ap.id, status: ap.status }); }
    const pl = rec.planId ? planOf(rec.planId) : null, he = pl && (pl.history || []).find(h => h.hash === rec.hash && h.status === 'unknown');
    if (he) { he.status = sent ? 'done' : 'failed'; if (!sent) { pl.spent = Math.max(0, Math.round((pl.spent - (Number(he.usd) || 0)) * 1e6) / 1e6); pl.runs = Math.max(0, pl.runs - 1); } await save('plans'); emit('plan', { id: pl.id, status: pl.status, event: sent ? 'run' : 'reverted' }); }
    const od = rec.orderId ? orderOf(rec.orderId) : null, oe = od && (od.history || []).find(h => h.hash === rec.hash && h.status === 'unknown');
    if (od && oe && od.status === 'unknown') {
      oe.status = sent ? 'done' : 'failed';
      if (sent) { od.status = 'filled'; od.endedAt = now(); od.fill = od.fill || { ts: now(), price: null, receive: oe.receive || null, usd: oe.usd || null, receiptId: oe.receiptId || null, hash: rec.hash }; }
      else { od.status = now() < od.expiresAt ? 'active' : 'expired'; if (od.status === 'expired') od.endedAt = now(); }
      await save('orders'); emit('order', { id: od.id, status: od.status });
    }
    if (sent && !act && a && rec.kind !== 'approve') {                    // the worker died before writing history: a record from the found hash
      act = await pushActivity({ kind: 'agent', title: a.name + ': transaction found on the network', detail: 'Sent after all (found by its hash after a restart) on ' + (c ? c.name : rec.chain), usd: Number(rec.usd) || 0, status: 'pending', agentId: a.id, hash: rec.hash, chain: rec.chain });
    }
    if (sent && c && act && !fromWatch) watch(c, rec.hash, act.id);
    emit('inflight', { chain: rec.chain, hash: rec.hash, outcome });
    return outcome;
  }
  // "unknown" outcome at the caller: the history record (and receipt) already exists; link them to the in-flight record
  const UNCERTAIN_MSG = 'The network did not confirm whether it was sent. Check the activity before trying again.';
  // send steps for the UI (presentation only, they do not change send behaviour): event 'txstep' {approvalId, step, ...}
  // step: approved -> signed -> broadcast (hash) -> confirmed (block) | failed. A listener error does not break the engine (see emit).
  function stepper(id, a, c, key) { return id ? (step, extra) => emit('txstep', Object.assign({ [key || 'approvalId']: id, agentId: a && a.id, chain: c && c.id, step }, extra || {})) : null; }
  function watch(c, hash, actId, st) {                                    // history status: pending / unknown -> done / failed
    rpcFor(c).waitForTransactionReceipt({ hash, timeout: 180000 }).then(async r => {
      const rec = S.inflight.find(x => x.hash === hash); if (rec) await resolveInflight(rec, 'sent', true);   // in a block = sent (the "unknown" outcome is resolved)
      if (st) st(r.status === 'success' ? 'confirmed' : 'failed', { hash, block: r.blockNumber != null ? Number(r.blockNumber) : null });
      return setStatus(actId, r.status === 'success' ? 'done' : 'failed', receiptExtra(c, r));
    }, () => { /* check later, refreshPending */ });
  }
  // what the transaction detail needs from the receipt: the real fee (gasUsed × effectiveGasPrice + OP Stack L1 fee) and the block
  function receiptExtra(c, r) {
    const o = {}; if (!r || !c) return o;
    if (r.blockNumber != null) o.block = Number(r.blockNumber);
    if (typeof r.gasUsed === 'bigint' && typeof r.effectiveGasPrice === 'bigint') { o.feeNative = Number(formatUnits(r.gasUsed * r.effectiveGasPrice + (typeof r.l1Fee === 'bigint' ? r.l1Fee : 0n), 18)); o.feeSymbol = c.symbol; o.feeReal = true; }
    return o;
  }
  async function setStatus(actId, st, extra) {
    const a = S.activity.find(x => x.id === actId); if (!a) return; let ch = false;
    if (extra) for (const k of Object.keys(extra)) if (extra[k] != null && a[k] !== extra[k] && !(k !== 'feeNative' && k !== 'feeReal' && a[k] != null)) { a[k] = extra[k]; ch = true; }
    if (a.status !== st) { a.status = st; if (st === 'done' || st === 'failed') a.doneAt = now(); ch = true; }
    if (!ch) return; await save('activity'); emit('activity', a);
  }
  async function refreshPending() {
    const pend = S.activity.filter(a => a.status === 'pending' && a.hash && a.chain);
    await Promise.all(pend.map(async a => { if (nonEvmById(a.chain)) { try { await nxStatus(a); } catch (e) { /* node did not answer: check later */ } return; } try { const c = chainById(a.chain), r = await rpcFor(c).getTransactionReceipt({ hash: a.hash }); if (r) await setStatus(a.id, r.status === 'success' ? 'done' : 'failed', receiptExtra(c, r)); } catch (e) { /* not in a block yet */ } }));
    // "unknown" outcome: EVM settles the in-flight record (at most once per 20 s); non-EVM checks status by the hash computed before sending
    await Promise.all(S.inflight.slice().map(r => settle(r, false).catch(() => 'unknown')));
    await Promise.all(S.activity.filter(a => a.status === 'unknown' && a.hash && a.chain && nonEvmById(a.chain)).map(a => nxStatus(a).catch(() => {})));
  }

  // ---------- incoming transfers: balance increase between two reads (incoming.js) ----------
  // The wallet has no indexer: an increase that the account's own recent action does not explain becomes a "Received" record.
  // Native coins: no hash (a plain transfer leaves no log to find cheaply). ERC-20: the hash from Transfer logs of the last ~5k blocks, best effort.
  const shortAmt = n => { const x = Math.abs(n); return String(x >= 1e6 ? Math.round(n) : Number(n.toPrecision(x >= 1 ? 8 : 6))); };
  async function noteIncoming(w, t0, raw) {
    if (busy) return;                                                     // a money action is running: compare on the next read
    if (!wallet(w.id)) return;                                            // the wallet was erased (or the account removed) while this read was in flight: write nothing
    const prev = S.snaps[w.id] || null;
    if (prev && prev.at > t0) return;                                     // an older read finished after a newer one
    const cur = snapOf(t0, raw), found = diffSnap(prev, cur, (chain, sym) => ownTouch(S.activity, w.id, chain, sym, now(), OWN_WINDOW_MS));
    const next = mergeSnap(prev, cur), same = !!prev && JSON.stringify([prev.chains, prev.v]) === JSON.stringify([next.chains, next.v]);
    S.snaps[w.id] = next;
    const ids = Object.keys(S.snaps); if (ids.length > SNAP_ACCOUNTS_MAX) ids.filter(id => !wallet(id)).forEach(id => delete S.snaps[id]);
    if (!same) await save('snaps');                                       // storage is written only when a balance changed (a read alone writes nothing)
    for (const f of found) {
      const c = anyChainById(f.chain), t = tokenOf(f.chain, f.symbol); if (!c || !t) continue;
      const amount = Number(nonEvmById(f.chain) ? fromUnits(f.delta, t.decimals) : formatUnits(f.delta, t.decimals));
      const a = await pushActivity({ kind: 'receive', asset: f.symbol, title: 'Received ' + shortAmt(amount) + ' ' + f.symbol, detail: 'on ' + c.name, chain: f.chain, amount, usd: t.usd ? amount * t.usd : 0,
        status: 'done', walletId: w.id, hash: null, toAddr: nonEvmById(f.chain) ? nxAddr(w, f.chain) : w.address });
      if (!t.native && !nonEvmById(f.chain)) receiveHash(c, t, w.address, f.delta, a.id).catch(() => {});
    }
  }
  async function receiveHash(c, t, address, delta, actId) {
    const pc = rpcFor(c); if (typeof pc.getLogs !== 'function' || typeof pc.getBlockNumber !== 'function') return;
    const latest = await pc.getBlockNumber();
    let logs = null;
    for (const span of [5000n, 1000n]) {                                // public nodes cap the range: a shorter one on refusal
      try { logs = await pc.getLogs({ address: t.address, event: TRANSFER_EVENT, args: { to: address }, fromBlock: latest > span ? latest - span : 0n, toBlock: latest }); break; } catch (e) { logs = null; }
    }
    if (!Array.isArray(logs) || !logs.length) return;
    const ok = logs.filter(l => l && /^0x[0-9a-f]{64}$/i.test(String(l.transactionHash)));
    const hit = ok.filter(l => l.args && l.args.value === delta).pop() || (ok.length === 1 ? ok[0] : null);
    if (!hit) return;
    const a = S.activity.find(x => x.id === actId); if (!a || a.hash) return;
    a.hash = hit.transactionHash; if (hit.args && ADDR_RE.test(String(hit.args.from))) a.fromAddr = getAddress(hit.args.from);
    if (hit.blockNumber != null) a.block = Number(hit.blockNumber);
    await save('activity'); emit('activity', a);
  }

  // ---------- non-EVM: balances, sending, status ----------
  // Non-EVM balances are awaited at most NX_SOFT_MS: a slow node (or a switch to the fallback) does not hold up the home screen. Too late: the last
  // known ones (stale) or "still loading"; when the answer arrives, the 'balances' event asks the panel to re-read.
  const NX_SOFT_MS = opts.nxSoftMs || 3500;
  function nxAssets(c, vals, stale) {
    const out = [];
    for (const t of TOKENS[c.id] || []) {
      const u = vals && typeof vals[t.symbol] === 'bigint' ? vals[t.symbol] : 0n; if (!(u > 0n)) continue;
      const b = Number(fromUnits(u, t.decimals));
      out.push({ chain: c.id, chainName: c.name, symbol: t.symbol, balance: b, usd: t.usd ? b * t.usd : 0, priceUsd: t.usd || 0, ...(stale ? { stale: true } : {}), ...(t.native && vals._pending > 0n ? { pending: Number(fromUnits(vals._pending, t.decimals)) } : {}) });
    }
    return out;
  }
  async function nxBalances(w, assets, errors) {
    const jobs = NONEVM.filter(c => NX[c.id] && nxAddr(w, c.id)).map(c => {
      const j = { c, k: w.id + ':' + c.id, done: false };
      j.p = Promise.resolve().then(() => NX[c.id].balances(nxAddr(w, c.id))).then(v => { j.done = true; j.v = v; nxBal[j.k] = { at: now(), vals: v }; }, e => { j.done = true; j.e = e; });
      return j;
    });
    if (!jobs.length) return;
    let tm; await Promise.race([Promise.all(jobs.map(j => j.p)), new Promise(r => { tm = setTimeout(r, NX_SOFT_MS); })]); clearTimeout(tm);
    let late = false;
    for (const j of jobs) {
      const cached = nxBal[j.k];
      if (j.done && !j.e) assets.push(...nxAssets(j.c, j.v));
      else if (cached && cached.vals) { assets.push(...nxAssets(j.c, cached.vals, true)); if (!j.done) late = true; else errors.push({ chain: j.c.id, message: j.c.name + ' did not answer: last known balance shown.' }); }
      else if (!j.done) { late = true; errors.push({ chain: j.c.id, message: j.c.name + ' is still loading.', loading: true }); }
      else errors.push({ chain: j.c.id, message: j.c.name + ' did not answer. Try again.' });
    }
    if (late) Promise.all(jobs.map(j => j.p)).then(() => emit('balances', { walletId: w.id }));
  }
  const nxErr = (e, verb) => (e && typeof e.code === 'string' && /^[A-Z_]+$/.test(e.code) && e.code !== 'RPC' ? err(e.code, e.message) : err('RPC', 'The network did not answer. Nothing was ' + (verb || 'sent') + '.'));
  async function nxTransferQuote(i, w, c) {
    const t = tokenOf(c.id, i.asset); if (!t) return err('BAD_ARG', 'Token is not on this network.');
    if (srcOf(w).t === 'watch') return watchErr(w); if (srcOf(w).t === 'key') return evmOnlyErr(w, c);
    const from = nxAddr(w, c.id); if (!from) return err('LOCKED', 'Unlock the wallet to load the ' + c.name + ' address of this account.');
    const a = nxCheck(c.id, i.to); if (!a.ok) return err('BAD_ADDRESS', a.error || 'Enter a ' + c.name + ' address.');
    if (a.address === from) return err('BAD_ARG', 'You are sending to the same account.');
    const s = amountStr(i.amount, t.decimals); if (!s) return err('BAD_ARG', 'Enter an amount above zero.');
    const units = toUnits(s, t.decimals);
    let q; try { q = await NX[c.id].quote({ from, to: a.address, token: t.symbol, units, level: i.feeLevel, memo: i.memo }); } catch (e) { return nxErr(e); }
    const native = TOKENS[c.id][0], nat = x => (x == null ? null : Number(fromUnits(x, native.decimals)));
    const out = { id: uid('tq'), kind: 'transfer', at: now(), ttlSec: 60, walletId: w.id, chain: c.id, asset: t.symbol, to: a.address, from, amount: Number(s), valueUsd: t.usd ? Number(s) * t.usd : 0,
      fee: { gasUsd: 0, gasNative: nat(q.fee || 0n), maxNative: nat(q.feeMax), symbol: c.symbol, type: c.family, rate: q.feeRate || null, level: q.feeLevel || null, rates: q.feeRates || null,
        energy: q.energy || null, bandwidth: q.bandwidth || null, rent: nat(q.rent), reserve: nat(q.reserve) },
      memo: q.plan && q.plan.memo && q.plan.memo.type !== 'none' ? q.plan.memo : null, nonEvm: true, mainnet: true, chainId: null,
      warnings: (a.warn ? [a.warn] : []).concat(q.warnings || []), notes: q.notes || [], errors: (q.errors || []).slice() };
    if (!q.plan && !out.errors.length) out.errors.push('Cannot build this send.');
    quotes[out.id] = { ...out, plan: q.plan };
    return out;
  }
  async function nxTransferExecute(Q) {
    const c = nonEvmById(Q.chain), w = wallet(Q.walletId);
    if (!w || !NX[c.id]) return err('BAD_ARG', 'Unknown account or network.');
    let keys; try { keys = await nxKeys(w, c.id); } catch (e) { return err(e.code || 'BAD_VAULT', e.message); }
    let r, unknown = false;
    try { r = await NX[c.id].send(Q.plan, keys); }
    catch (e) {
      // outcome unknown (drop while sending): the id was computed before sending; an "unknown" record with it; refreshPending / nxStatus checks the status
      if (e && e.code === 'UNCERTAIN' && typeof e.hash === 'string' && e.hash) { r = { hash: e.hash }; unknown = true; }
      else return nxErr(e);
    } finally { keys = null; }
    const explorer = c.explorer + c.txPath + r.hash;
    if (unknown) {
      const u = await pushActivity({ kind: 'send', asset: Q.asset, title: 'Send ' + Q.asset + ': status unknown', detail: Q.amount + ' ' + Q.asset + ' to ' + Q.to.slice(0, 6) + '…' + Q.to.slice(-4) + ' on ' + c.name + ' · check the explorer before sending again', usd: Q.valueUsd, status: 'unknown', hash: r.hash, chain: c.id, walletId: w.id, amount: Number(Q.amount), to: Q.to, toAddr: Q.to, fromAddr: Q.from, feeNative: Q.fee.gasNative, feeSymbol: c.symbol });
      delete nxBal[w.id + ':' + c.id];
      const t = setTimeout(() => { nxStatus(u).catch(() => {}); }, 15000); if (t && t.unref) t.unref();
      return err('UNCERTAIN', 'The network did not confirm whether it was sent. Check the activity or the explorer before trying again.', { hash: r.hash, explorer });
    }
    const a = await pushActivity({ kind: 'send', asset: Q.asset, title: 'Sent ' + Q.asset, detail: Q.amount + ' ' + Q.asset + ' to ' + Q.to.slice(0, 6) + '…' + Q.to.slice(-4) + ' on ' + c.name + (Q.memo ? ' · memo ' + Q.memo.value : ''), usd: Q.valueUsd, status: 'pending', hash: r.hash, chain: c.id, walletId: w.id, amount: Number(Q.amount), to: Q.to, toAddr: Q.to, fromAddr: Q.from, feeNative: Q.fee.gasNative, feeSymbol: c.symbol });
    delete nxBal[w.id + ':' + c.id];
    const t = setTimeout(() => { nxStatus(a).catch(() => {}); }, 15000); if (t && t.unref) t.unref();
    return { ok: true, hash: r.hash, explorer };
  }
  async function nxStatus(a) {
    const c = nonEvmById(a.chain); if (!c || !NX[c.id] || !a.hash) return;
    const st = await NX[c.id].status(a.hash); if (st) await setStatus(a.id, st);   // 'unknown' -> pending / done / failed once the node knows the id
  }

  // ---------- wallet: create, import, unlock ----------
  async function setupVault(m, password, backedUp) {
    const bad = checkPassword(password); if (bad) return err('BAD_ARG', bad);
    S.vault = await seal(m, password, iter);
    secret = { m, until: 0 }; derived.clear();
    const a0 = accountAt(0);
    S.accounts = [{ id: 'w1', name: 'Main', index: 0, address: a0.address, archived: false }];
    S.active = 'w1'; S.keyring = null; S.agents = []; S.approvals = []; S.receipts = []; S.activity = []; S.connects = []; S.backedUp = backedUp; S.sites = []; S.plans = []; S.orders = []; S.inflight = [];
    await save('vault', 'accounts', 'active', 'keyring', 'agents', 'approvals', 'receipts', 'activity', 'connects', 'backup', 'sites', 'plans', 'orders', 'inflight');
    await ensureNx();
    emit('sites', { origins: [] });
    await touch(); emit('state', snapshot());
    return { ok: true, address: a0.address };
  }

  // ---------- password: one check at a time, a pause after FAILS_FREE errors in a row ----------
  let pwChain = Promise.resolve();
  function withPassword(password, onWrong) {                              // -> { m } or an error answer
    const run = async () => {
      await ready; if (!S.vault) return err('NO_WALLET', 'Create or import a wallet first.');
      const wait = S.fails.until - now();
      if (wait > 0) return err('TOO_MANY', 'Too many wrong passwords. Try again in ' + secs(wait) + '.', { retryAt: S.fails.until });
      let m;
      try { m = await open(S.vault, password); } catch (e) {
        if (e.code !== 'BAD_PASSWORD') return err(e.code || 'BAD_VAULT', e.message);
        S.fails.n += 1; const d = failDelay(S.fails.n); S.fails.until = d ? now() + d : 0; await save('fails');
        return err('BAD_PASSWORD', (onWrong || 'Wrong password.') + (d ? ' Too many tries: wait ' + secs(d) + ' before the next one.' : ''), d ? { retryAt: S.fails.until } : undefined);
      }
      if (S.fails.n) { S.fails = { n: 0, until: 0 }; await save('fails'); }
      return { m };
    };
    const p = pwChain.then(run, run); pwChain = p.then(() => {}, () => {}); return p;
  }
  // full device wipe: everything the engine knows, plus what bg.js holds (onWipe). Sends 'sites' [] -> bg.js removes the bridge.
  async function wipe() {
    await store.remove(Object.values(K)); Object.keys(quotes).forEach(k => delete quotes[k]);
    await endSession('wiped', true); await lockNow(); await load();
    if (onWipe) { try { await onWipe(); } catch (e) { /* everything else is erased; the error is not shown */ } }
    emit('state', snapshot()); emit('sites', { origins: [] }); emit('wiped', {});
  }
  const normPhrase = x => String(x || '').trim().toLowerCase().split(/\s+/).join(' ');

  const API = {
    ready,
    getState: () => snapshot(),
    async status() { await restore(); await restoreLease(); return snapshot(); },
    // "Run without me" trading session: the password is checked against the vault; hours 1 / 4 / 8 or untilPlan:true (at most 24 h)
    async startTradeSession(o) {
      await ready; o = o || {};
      const untilPlan = o.untilPlan === true, hours = Number(o.hours);
      if (!untilPlan && !SESSION_HOURS.includes(hours)) return err('BAD_ARG', 'Session length: 1, 4 or 8 hours, or until the plan ends (at most 24 hours).');
      const r = await withPassword(o.password, 'Wrong password. No session started.'); if (!r.m) return r;
      await restoreLease(); return startSession(r.m, { hours, untilPlan });
    },
    // end the session: no password (a step toward safety), works on the lock screen too
    async stopTradeSession() { await restoreLease(); const was = await endSession('owner'); return { ok: true, ended: was }; },
    async tradeSessionStatus() { await restoreLease(); return { ok: true, ...sessionView() }; },
    async createVault(password) {
      await ready; if (S.vault) return err('EXISTS', 'A wallet already exists here. Reset it in Settings first.');
      const m = generateMnemonic(english);
      const r = await setupVault(m, password, false); if (!r.ok) return r;   // phrase not verified yet: the "Save your recovery phrase" banner
      return { ok: true, address: r.address, mnemonic: m };                // show once for backup
    },
    async importVault(mnemonic, password) {
      await ready; if (S.vault) return err('EXISTS', 'A wallet already exists here. Reset it in Settings first.');
      const m = String(mnemonic || '').trim().toLowerCase().split(/\s+/).join(' ');
      if (!validateMnemonic(m, bip39en)) return err('BAD_ARG', 'That recovery phrase is not valid. Check the words and their order.');
      return setupVault(m, password, true);                               // the owner already has the phrase
    },
    async confirmBackup() {                                                // the owner verified the words (3 of 12): the banner disappears for good
      await ready; if (!S.vault) return err('NO_WALLET', 'Create or import a wallet first.');
      S.backedUp = true; await save('backup'); emit('state', snapshot()); return { ok: true };
    },
    async unlock(password) {
      const r = await withPassword(password); if (!r.m) return r;
      secret = { m: r.m, until: 0 }; derived.clear(); await touch(); await ensureNx(); emit('state', snapshot()); return { ok: true };
    },
    async lock() { await lockNow(); return { ok: true }; },
    // v6: chat history encryption key for the service worker (not a panel method). null = wallet locked or absent.
    // Does not extend auto-lock. The same phrase (recovery with the same address) = the same key, history is readable.
    async chatKey() {
      await ready; if (!S.vault) return null; const s = await restore(); if (!s) return null;
      if (chatK && chatK.m === s.m) return chatK.key;
      const key = await subKey(s.m, 'tide-chat-history-v1'); chatK = { m: s.m, key }; return key;
    },
    async revealPhrase(password) {
      await ready; if (!S.vault) return err('NO_WALLET', 'No wallet here.');
      const r = await withPassword(password); return r.m ? { ok: true, mnemonic: r.m } : r;
    },
    async resetWallet(password) {                                          // erase the wallet from this device; password required
      await ready; if (!S.vault) return { ok: true };
      const r = await withPassword(password, 'Wrong password. Nothing was erased.'); if (!r.m) return r;
      await wipe(); return { ok: true };
    },
    // "Forgot password?" -> recovery with the phrase. The password is not checked or guessed: the phrase itself is the proof.
    // Same account 0 address: re-encrypt the vault with the new password, everything else stays. A different phrase: first OTHER_WALLET,
    // with { replace: true }: full wipe and import.
    async recoverVault(mnemonic, password, o) {
      await ready; if (!S.vault) return err('NO_WALLET', 'There is no wallet here to restore. Import the phrase instead.');
      const m = normPhrase(mnemonic), n = m ? m.split(' ').length : 0;
      if (n !== 12 && n !== 24) return err('BAD_ARG', 'A recovery phrase has 12 or 24 words. This one has ' + n + '.');
      const unknown = m.split(' ').findIndex(w => !bip39en.includes(w));
      if (unknown >= 0) return err('BAD_ARG', 'Word ' + (unknown + 1) + ' is not a recovery phrase word. Check its spelling.', { word: unknown + 1 });
      if (!validateMnemonic(m, bip39en)) return err('BAD_CHECKSUM', 'The words do not add up (checksum). One word is wrong or out of order.');
      const bad = checkPassword(password); if (bad) return err('BAD_ARG', bad);
      const a0 = mnemonicToAccount(m, { addressIndex: 0 }).address;
      const cur = (S.accounts.find(w => w.index === 0) || {}).address;
      if (cur && cur.toLowerCase() === a0.toLowerCase()) {
        S.vault = await seal(m, password, iter); S.fails = { n: 0, until: 0 }; S.backedUp = true;
        await save('vault', 'fails', 'backup');
        secret = { m, until: 0 }; derived.clear(); await touch(); await ensureNx(); emit('state', snapshot());
        return { ok: true, kept: true, address: a0 };
      }
      if (!(o && o.replace === true)) return err('OTHER_WALLET', 'This phrase belongs to a different wallet. The current wallet and its settings on this device will be replaced.', { address: a0, current: cur || null });
      await wipe();
      const r = await setupVault(m, password, true); if (!r.ok) return r;
      return { ok: true, replaced: true, address: r.address };
    },
    // "Forgot password?" -> erase the wallet without password and without phrase. Confirmation: the word ERASE. This does not reveal the password: everything is erased.
    async eraseWallet(word) {
      await ready; if (word !== 'ERASE') return err('BAD_ARG', 'Type ERASE in capital letters to confirm.');
      await wipe(); return { ok: true };
    },
    async setAutolock(min) { await ready; const m = Number(min); if (![5, 15, 30, 60].includes(m)) return err('BAD_ARG', 'Auto-lock: 5, 15, 30 or 60 minutes.'); S.autolockMin = m; await save('autolock'); await touch(); return { ok: true }; },
    setMode: () => err('NOT_AVAILABLE', 'Not used in the real wallet.'),
    async setActiveWallet(id) { const l = await needUnlocked(); if (l) return l; if (!wallet(id)) return err('BAD_ARG', 'Unknown account.'); S.active = id; await save('active'); emit('state', snapshot()); return { ok: true }; },
    async listWallets() {
      const l = await needUnlocked(); if (l) return l; await ensureNx();
      // addresses: the account address in each network family (EVM: one for all EVM networks); paths: derivation paths from the same phrase
      return S.accounts.map(w => { const s = srcOf(w), ix = s.t === 'phrase' ? s.index || 0 : w.index, hd = s.t === 'main' || s.t === 'phrase';
        return { id: w.id, name: w.name, address: w.address, kind: s.t === 'main' ? 'account' : s.t === 'phrase' ? 'imported-phrase' : s.t === 'key' ? 'imported-key' : 'watch',
        source: s.t, canSign: s.t !== 'watch', evmOnly: !hd, archived: w.archived, index: s.t === 'main' ? w.index : null, path: hd ? "m/44'/60'/0'/0/" + ix : null, importedAt: w.importedAt || null,
        addresses: { evm: w.address, ...Object.fromEntries(NONEVM.map(c => [c.id, hd ? nxAddr(w, c.id) : null])) }, paths: hd ? { evm: "m/44'/60'/0'/0/" + ix, ...Object.fromEntries(NONEVM.map(c => [c.id, NX_PATHS[c.id](ix)])) } : { evm: null } }; });
    },
    // next address from the same phrase (m/44'/60'/0'/0/i). The name is optional: "Account N". Keys only from the phrase in session memory.
    async createWallet(name) {
      const l = await needUnlocked(); if (l) return l;
      const mains = S.accounts.filter(w => srcOf(w).t === 'main');
      if (mains.length >= ACCOUNTS_MAX) return err('LIMIT', 'Up to ' + ACCOUNTS_MAX + ' accounts from one recovery phrase.');
      const index = mains.reduce((m, w) => Math.max(m, w.index), -1) + 1, a = accountAt(index);
      name = cleanText(name, 24) || 'Account ' + (index + 1);
      const w = { id: 'w' + (index + 1), name, index, address: a.address, archived: false };
      S.accounts.push(w); await save('accounts'); await ensureNx(); emit('state', snapshot()); return { ok: true, id: w.id, address: w.address, index, name, addresses: { evm: w.address, ...w.nx } };
    },
    async renameWallet(id, name) {
      const l = await needUnlocked(); if (l) return l;
      const w = wallet(id); if (!w) return err('BAD_ARG', 'Unknown account.');
      const n = cleanText(name, 24); if (!n) return err('BAD_ARG', 'Give the account a name.');
      w.name = n; await save('accounts'); emit('state', snapshot()); return { ok: true, name: n };
    },
    // v0.2.6: add an existing wallet. i: { kind:'phrase', phrase, index? } | { kind:'key', key } | { kind:'watch', address }; i.name optional.
    // A phrase adds account `index` (0 by default) of that phrase; a key adds one EVM account; watch adds an address without a key.
    // The new account becomes the current one. Phrases and keys go to the keyring (encrypted), never to plain storage.
    async importAccount(i) {
      const l = await needUnlocked(); if (l) return l;
      i = i || {}; const kind = String(i.kind || '');
      if (!['phrase', 'key', 'watch'].includes(kind)) return err('BAD_ARG', 'Choose how to add the wallet: recovery phrase, private key or watch an address.');
      if (S.accounts.filter(w => srcOf(w).t !== 'main').length >= IMPORTS_MAX) return err('LIMIT', 'Up to ' + IMPORTS_MAX + ' imported accounts. Remove one first.');
      const R = kind === 'watch' ? null : await ringOf(); let address, src, secretAdd = null;
      if (kind === 'phrase') {
        const m = normPhrase(i.phrase), n = m ? m.split(' ').length : 0;
        if (n !== 12 && n !== 24) return err('BAD_ARG', 'A recovery phrase has 12 or 24 words. This one has ' + n + '.');
        const unknown = m.split(' ').findIndex(w => !bip39en.includes(w));
        if (unknown >= 0) return err('BAD_ARG', 'Word ' + (unknown + 1) + ' is not a recovery phrase word. Check its spelling.', { word: unknown + 1 });
        if (!validateMnemonic(m, bip39en)) return err('BAD_CHECKSUM', 'The words do not add up (checksum). One word is wrong or out of order.');
        if (m === secret.m) return err('MAIN_PHRASE', 'This is the recovery phrase of this wallet. Use Create account to add its next address.');
        const index = i.index == null || i.index === '' ? 0 : Number(i.index);
        if (!Number.isInteger(index) || index < 0 || index > 99) return err('BAD_ARG', 'Account number: 0 to 99.');
        let pid = Object.keys(R.phrases).find(k => R.phrases[k] === m); if (!pid) { pid = uid('ph'); secretAdd = ['phrases', pid, m]; }
        address = mnemonicToAccount(m, { addressIndex: index }).address; src = { t: 'phrase', pid, index };
      } else if (kind === 'key') {
        let k = String(i.key || '').trim(); if (/^[0-9a-fA-F]{64}$/.test(k)) k = '0x' + k;
        if (!/^0x[0-9a-fA-F]{64}$/.test(k)) return err('BAD_ARG', 'A private key is 64 hex characters, with or without 0x.');
        k = k.toLowerCase(); let a; try { a = privateKeyToAccount(k); } catch (e) { return err('BAD_ARG', 'That is not a valid private key.'); }
        let kid = Object.keys(R.keys).find(x => R.keys[x] === k); if (!kid) { kid = uid('pk'); secretAdd = ['keys', kid, k]; }
        address = a.address; src = { t: 'key', kid };
      } else {
        const t = String(i.address || '').trim(); if (!ADDR_RE.test(t)) return err('BAD_ARG', 'Enter an EVM address: 0x and 40 letters or digits.');
        address = getAddress(t); src = { t: 'watch' };
      }
      const dup = S.accounts.find(w => String(w.address).toLowerCase() === address.toLowerCase());
      if (dup) return err('DUPLICATE', 'This address is already in your wallet as ' + dup.name + '.', { id: dup.id });
      if (secretAdd) { const data = { phrases: { ...R.phrases }, keys: { ...R.keys } }; data[secretAdd[0]][secretAdd[1]] = secretAdd[2]; await ringSave(data); }
      const label = kind === 'phrase' ? 'Imported' : kind === 'key' ? 'Key' : 'Watch';
      const name = cleanText(i.name, 24) || label + ' ' + (S.accounts.filter(w => srcOf(w).t === kind).length + 1);
      const w = { id: uid('w'), name, index: null, address, archived: false, src, importedAt: now() };
      S.accounts.push(w); S.active = w.id; await save('accounts', 'active'); await ensureNx();
      await pushActivity({ kind: 'account', walletId: w.id, title: kind === 'watch' ? 'Watching an address' : 'Wallet imported', detail: name + ' · ' + address.slice(0, 6) + '…' + address.slice(-4) + (kind === 'key' ? ' · EVM networks only' : kind === 'watch' ? ' · watch-only' : '') });
      emit('state', snapshot()); return { ok: true, id: w.id, name, address, kind: kind === 'phrase' ? 'imported-phrase' : kind === 'key' ? 'imported-key' : 'watch' };
    },
    // remove an imported or watch-only account (not the main phrase's accounts). Its phrase or key leaves the keyring when no other account uses it.
    async removeAccount(id) {
      const l = await needUnlocked(); if (l) return l;
      const w = wallet(id); if (!w) return err('BAD_ARG', 'Unknown account.');
      const s = srcOf(w); if (s.t === 'main') return err('NOT_ALLOWED', 'Accounts of your recovery phrase cannot be removed. You can rename them.');
      const ags = S.agents.filter(a => a.walletId === w.id && !a.killed); if (ags.length) return err('HAS_AGENTS', 'Agent ' + ags[0].name + ' uses this account. Disconnect its agents first.');
      if (S.plans.some(x => liveItem(x) && agent(x.agentId) && agent(x.agentId).walletId === w.id)) return err('HAS_AGENTS', 'A running plan uses this account. Cancel it first.');
      S.accounts = S.accounts.filter(x => x.id !== w.id);
      if (s.t !== 'watch') {
        const R = await ringOf(), data = { phrases: { ...R.phrases }, keys: { ...R.keys } };
        if (s.t === 'phrase' && !S.accounts.some(x => srcOf(x).t === 'phrase' && srcOf(x).pid === s.pid)) delete data.phrases[s.pid];
        if (s.t === 'key' && !S.accounts.some(x => srcOf(x).t === 'key' && srcOf(x).kid === s.kid)) delete data.keys[s.kid];
        derived.delete('acc:' + w.id); if (s.t === 'phrase') derived.delete('seed:' + s.pid);
        await ringSave(data);
      }
      if (S.active === w.id) S.active = (S.accounts.find(x => srcOf(x).t === 'main') || S.accounts[0]).id;
      await save('accounts', 'active'); await pushActivity({ kind: 'account', title: 'Account removed', detail: w.name + ' · ' + w.address.slice(0, 6) + '…' + w.address.slice(-4) });
      emit('state', snapshot()); return { ok: true };
    },
    listChains: () => ALL_CHAINS.map(c => ({ id: c.id, name: c.name, chainId: c.chainId, symbol: c.symbol, family: c.family, testnet: !!c.testnet, enabled: !!c.enabled, explorer: c.explorer, logo: c.logo || null, rpc: c.rpc || null, rpcFallback: (c.rpcFallback || []).slice(),
      group: c.group || (c.testnet ? 'test' : 'main'), mainnet: !!c.enabled && !c.testnet, swap: !!DEX[c.id], gas: c.gas || null, l1Fee: c.l1Fee || null,
      usdc: c.usdc ? { address: c.usdc.address, source: c.usdc.source, native: !!c.usdc.native } : null, agentOk: agentChainOk(c), soonReason: c.soonReason || null,
      ...(c.nonEvm ? { nonEvm: true, decimals: c.decimals, reserve: c.reserve, feeLevels: !!c.feeLevels, memo: !!c.memo, addressHint: c.addressHint, path: c.path, txUrl: c.explorer + c.txPath, agentNote: c.usdcNote } : {}) })),
    // which RPC answers now: active = index in urls (0 = primary)
    rpcStatus: () => LIVE_CHAINS.map(c => { const f = c.nonEvm ? NX[c.id] && NX[c.id].rest : failovers[c.id]; return { chain: c.id, urls: [c.rpc, ...(c.rpcFallback || [])], active: f ? f.state.active : 0, switches: f ? f.state.switches : 0 }; }),
    // ---------- contacts: name + address + network, only in chrome.storage.local; suggestions in Send ----------
    async listContacts() { const l = await needUnlocked(); if (l) return l; return S.contacts.map(c => ({ ...c })); },
    async saveContact(i) {
      const l = await needUnlocked(); if (l) return l;
      i = i || {};
      const name = cleanText(i.name, 24); if (!name) return err('BAD_ARG', 'Give the contact a name.');
      const addr = String(i.address == null ? '' : i.address).trim();
      const c = anyChainById(i.chain); if (!c) return err('BAD_ARG', 'Pick a network.');
      let address;
      if (c.nonEvm) { const a = nxCheck(c.id, addr); if (!a.ok) return err('BAD_ARG', a.error || 'That is not a valid ' + c.name + ' address.'); address = a.address; }
      else { if (!ADDR_RE.test(addr)) return err('BAD_ARG', 'That is not a valid address (0x and 40 letters or digits).'); address = getAddress(addr); }
      const id = i.id == null || i.id === '' ? null : String(i.id);
      const dup = S.contacts.find(x => x.id !== id && x.chain === c.id && (c.nonEvm ? x.address === address : x.address.toLowerCase() === address.toLowerCase()));
      if (dup) return err('DUPLICATE', 'This address on this network is already saved as ' + dup.name + '.');
      if (id) { const x = S.contacts.find(y => y.id === id); if (!x) return err('BAD_ARG', 'Unknown contact.'); Object.assign(x, { name, address, chain: c.id }); }
      else { if (S.contacts.length >= CONTACTS_MAX) return err('LIMIT', 'Up to ' + CONTACTS_MAX + ' contacts. Delete one first.'); S.contacts.push({ id: 'ct-' + now().toString(36) + '-' + (idc++), name, address, chain: c.id }); }
      await save('contacts'); return { ok: true };
    },
    async removeContact(id) {
      const l = await needUnlocked(); if (l) return l;
      const n = S.contacts.length; S.contacts = S.contacts.filter(x => x.id !== String(id));
      if (S.contacts.length === n) return err('BAD_ARG', 'Unknown contact.');
      await save('contacts'); return { ok: true };
    },
    // network tokens: favourites, then by rank, then the rest; search by symbol, name and address. List data is cleaned in chains.js.
    async listTokens(chain, query) {
      await ready; const c = anyChainById(chain); if (!c) return [];
      const q = cleanText(query, 80).toLowerCase(), fav = favSet(c.id);
      return (TOKENS[c.id] || []).filter(t => !q || t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || (t.address && t.address.toLowerCase().includes(q)))
        .map(t => tokenView(c.id, t, fav)).sort(byFavRank);
    },
    // Tide Pass: { status:'soon' } until the token exists; then tier, share of supply, perks. o.refresh: read the chain now.
    async getPass(o) {
      await ready; const token = passTokenOf();
      const base = { ok: true, chain: PASS_CHAIN, symbol: PASS_SYMBOL, tiers: TIERS.map(t => ({ id: t.id, name: t.name, minPct: t.minPct, perks: { ...t.perks } })), base: { ...BASE_PERKS }, themes: { ...THEMES } };
      const pts = { level: S.ptsLevel, levels: POINT_LEVELS.map(x => ({ level: x.level, min: x.min, name: x.name, perks: { ...x.perks } })) };
      base.points = pts;
      if (!token) return { ...base, status: 'soon', token: null, tier: null, perks: perksFor(null, S.ptsLevel) };
      const cached = S.pass && S.pass.token === token ? S.pass : null;
      if (!cached || o && o.refresh === true || now() - cached.at > PASS_CACHE_MS) {
        try { S.pass = await readPass(token); passFailAt = 0; await save('pass'); emit('pass', { tier: S.pass.tier }); }
        catch (e) { passFailAt = now(); if (!cached) return { ...base, status: 'error', token, tier: null, perks: perksFor(null, S.ptsLevel), message: 'Could not read Robinhood Chain. Try again later.' }; }
      }
      const p = S.pass, idx = TIERS.findIndex(x => x.id === p.tier), nx = TIERS[idx + 1] || null;
      // A3: a failed re-read keeps the last tier (perks do not flicker on launch day) but says it is stale
      return { ...base, status: 'ok', token, tier: p.tier, pct: p.pct, balance: p.balance, supply: p.supply, at: p.at, stale: now() - p.at > PASS_CACHE_MS || passFailAt > p.at,
        next: nx ? nx.id : null, toNextPct: nx ? Math.max(0, Number((nx.minPct - p.pct).toFixed(6))) : null, perks: perksFor(p.tier, S.ptsLevel), linkable: !!p.top && !!p.tier };
    },
    // bg.js only (not a panel method): the token address announced by our server feed, used while PASS_TOKEN in pass.js is still null
    // sig: the owner's offline Ed25519 signature of the address (tools/tide-sign.mjs). Without a valid one the address is ignored: BAD_SIG.
    async _setPassToken(a, sig) {
      await ready; if ((opts.passToken !== undefined ? opts.passToken : PASS_TOKEN) || !isAddress(String(a))) return { ok: false };
      if (!verifyTideSig(String(a), sig, tidePub())) return { ok: false, code: 'BAD_SIG' };
      const t = getAddress(String(a)); if (S.passToken !== t || S.passTokenSig !== sig) { if (S.passToken !== t) S.pass = null; S.passToken = t; S.passTokenSig = sig; await save('passToken', 'passTokenSig', 'pass'); }
      tideToken(); return { ok: true };
    },
    // Hub "Check a token": is this Robinhood Chain address the official TIDE? Otherwise its symbol and name from the chain and whether they imitate TIDE.
    async tideCheck(addr) {
      await ready; const a = String(addr == null ? '' : addr).trim(); if (!ADDR_RE.test(a)) return err('BAD_ARG', 'Paste a 0x address (42 characters).');
      const off = passTokenOf(), base = { ok: true, address: getAddress(a), live: !!off, official: !!off && off.toLowerCase() === a.toLowerCase() };
      if (base.official) return { ...base, symbol: TIDE.symbol, name: TIDE.name };
      const c = chainById(PASS_CHAIN), pc = c && rpcFor(c); let symbol = null, name = null, code = null;
      try {
        code = await pc.getCode({ address: base.address });
        if (code && code !== '0x') {
          const rd = fn => pc.readContract({ address: base.address, abi: [{ type: 'function', name: fn, stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] }], functionName: fn }).then(x => cleanText(x, 40), () => null);
          [symbol, name] = await Promise.all([rd('symbol'), rd('name')]);
        }
      } catch (e) { return { ...base, symbol: null, name: null, contract: null, lookalike: null, rpc: false }; }
      return { ...base, contract: !!code && code !== '0x', symbol, name, lookalike: looksLikeTide(symbol, name) };
    },
    // bg.js only: agent payments and swaps sent FROM this one address (the linked Tide Points address), settled, with a hash, newer than sinceMs.
    // Hashes of other accounts never leave the device. Each { chain, hash }.
    async pointsClaims(address, sinceMs) {
      const l = await needUnlocked(); if (l) return l;
      const k = String(address || '').toLowerCase(), ws = new Set(S.accounts.filter(w => String(w.address).toLowerCase() === k).map(w => w.id));
      if (!ws.size) return [];
      return S.receipts.filter(r => r && r.hash && r.agentId && r.status !== 'unknown' && r.ts > (sinceMs || 0) && ws.has((agent(r.agentId) || {}).walletId))
        .slice(0, 50).map(r => ({ chain: r.chain, hash: r.hash }));
    },
    // bg.js only (not a panel method): the Tide Points level our server reported for the linked address (0 = none / unlinked)
    async _setPointsLevel(n) { await ready; const v = Number.isInteger(n) && n >= 0 && n <= POINT_LEVELS.length ? n : 0; if (S.ptsLevel !== v) { S.ptsLevel = v; await save('ptsLevel'); emit('pass', { points: v }); } return { ok: true, level: v }; },
    // Opt-in: sign the Tide Points message with one account (the current one by default) to link it to our server. No transaction.
    // bg.js only. Watch-only accounts cannot sign.
    async pointsProof(walletId) {
      const e = await needUnlocked(); if (e) return e;
      const w = wallet(walletId || S.active); if (!w) return err('BAD_ARG', 'Unknown account.');
      let acc; try { acc = await signerOf(w); } catch (x) { return err('BAD_VAULT', x.message); } if (!acc) return watchErr(w);
      const ts = now(), nonce = toHex(crypto.getRandomValues(new Uint8Array(12))).slice(2);
      const message = pointsMessage(acc.address, ts, nonce);
      return { ok: true, address: acc.address, name: w.name, message, signature: await acc.signMessage({ message }) };
    },
    // Opt-in: sign a plain-text message with the account that holds the most TIDE, to link the pass to the chat server.
    // Returns { address, message, signature }. No transaction, nothing on chain. Needs the unlocked wallet.
    async passProof() {
      const e = await needUnlocked(); if (e) return e;
      const token = passTokenOf(); if (!token) return err('SOON', 'The TIDE token is not live yet.');
      if (!S.pass || S.pass.token !== token || !S.pass.top || !S.pass.tier) return err('NO_PASS', 'No Tide Pass tier on this wallet yet.');
      const w = S.accounts.find(x => String(x.address).toLowerCase() === String(S.pass.top).toLowerCase()); if (!w) return err('NO_PASS', 'The holding account is not in this wallet any more.');
      let acc; try { acc = await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);
      const ts = now(), nonce = toHex(crypto.getRandomValues(new Uint8Array(12))).slice(2);
      const message = proofMessage(acc.address, ts, nonce);
      return { ok: true, address: acc.address, message, signature: await acc.signMessage({ message }) };
    },
    async getFavorites(chain) {
      await ready;
      const one = id => { const fav = favSet(id); return (TOKENS[id] || []).filter(t => fav.has(tokKey(t))).map(t => tokenView(id, t, fav)).sort((a, b) => a.rank - b.rank || (a.symbol < b.symbol ? -1 : 1)); };
      if (chain != null) return anyChainById(chain) ? one(chain) : [];
      const out = {}; for (const c of ALL_CHAINS) { const l = one(c.id); if (l.length) out[c.id] = l; } return out;
    },
    // ref: { chain, symbol } or { chain, address }; toggles the favourite. Limit FAV_LIMIT per network (removing is always allowed).
    async toggleFavorite(ref) {
      await ready; ref = ref || {};
      const c = anyChainById(ref.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
      const key = ref.address != null && ref.address !== '' ? ref.address : ref.symbol;
      if (key == null || key === '') return err('BAD_ARG', 'Give a token symbol or address.');
      if (ref.address != null && ref.address !== '' && !ADDR_RE.test(String(ref.address)) && !c.nonEvm) return err('BAD_ARG', 'That is not a valid address.');
      const t = findToken(c.id, key); if (!t) return err('BAD_ARG', 'Token is not on this network.');
      const list = (S.favorites[c.id] || []).slice(), k = tokKey(t), at = list.indexOf(k);
      if (at >= 0) list.splice(at, 1);
      else { if (list.length >= FAV_LIMIT) return err('LIMIT', 'Favorites are limited to ' + FAV_LIMIT + ' per network. Remove one first.'); list.push(k); }
      S.favorites[c.id] = list; await save('favorites');
      return { ok: true, favorite: at < 0, count: list.length, limit: FAV_LIMIT };
    },
    async getLastSwap(chain) { await ready; const e = lastSwapFor(chain); return e ? { chain: e.chain, from: e.from, to: e.to } : null; },
    async getRecentSwaps(chain) { await ready; return recentFor(chain).map(e => ({ chain: e.chain, from: e.from, to: e.to, at: e.at })); },
    async getBalances(walletId) {
      const l = await needUnlocked(); if (l) return l;
      const w = wallet(walletId || S.active); if (!w) return err('BAD_ARG', 'Unknown account.');
      const assets = [], errors = [], raw = {}, t0 = now();
      await ensureNx();
      await Promise.all([Promise.all(CHAINS.map(async c => {
        try {
          const pc = rpcFor(c);
          const vals = await balancesOf(pc, c, TOKENS[c.id], w.address), r = {};
          TOKENS[c.id].forEach((t, i) => { r[t.symbol] = vals[i]; const b = fmt(vals[i], t.decimals); if (b > 0) assets.push({ chain: c.id, chainName: c.name, symbol: t.symbol, balance: b, usd: t.usd ? b * t.usd : 0, priceUsd: t.usd || 0 }); });
          raw[c.id] = r; evmBal[w.id + ':' + c.id] = { at: now(), vals: r };
        } catch (e) {
          // 0.2.9 (A3): both RPCs of a network down (e.g. Robinhood Chain on TIDE launch day). The coins must not vanish as if they were 0:
          // the last balances read in this session are shown, marked stale; no fresh read = an error the panel shows above the list.
          const k = evmBal[w.id + ':' + c.id];
          if (k) {
            for (const t of TOKENS[c.id]) { const v = k.vals[t.symbol]; if (typeof v !== 'bigint' || !(v > 0n)) continue; const b = fmt(v, t.decimals); assets.push({ chain: c.id, chainName: c.name, symbol: t.symbol, balance: b, usd: t.usd ? b * t.usd : 0, priceUsd: t.usd || 0, stale: true, staleAt: k.at }); }
            errors.push({ chain: c.id, message: c.name + ' did not answer: balances from ' + new Date(k.at).toISOString().slice(11, 16) + ' UTC shown.', stale: true, at: k.at });
          } else errors.push({ chain: c.id, message: c.name + ' did not answer. Balances on it are unknown, not zero. Try again.', down: true });
        }
      })), nxBalances(w, assets, errors)]);
      // non-EVM: only answers read during this call (not the last known ones) take part in the comparison
      for (const c of NONEVM) { const x = nxBal[w.id + ':' + c.id]; if (x && x.at >= t0 && x.vals) { const r = {}; for (const k of Object.keys(x.vals)) if (k[0] !== '_' && typeof x.vals[k] === 'bigint') r[k] = x.vals[k]; raw[c.id] = r; } }
      try { await noteIncoming(w, t0, raw); } catch (e) { /* comparison is best effort: balances are still returned */ }
      assets.sort((a, b) => LIVE_CHAINS.findIndex(c => c.id === a.chain) - LIVE_CHAINS.findIndex(c => c.id === b.chain));
      return { walletId: w.id, assets, totalUsd: Math.round(assets.reduce((s, a) => s + a.usd, 0) * 100) / 100, errors, testnet: CHAINS.every(c => c.testnet) };
    },
    // token prices of live networks: { ok, at, prices: { chain: { SYM: { usd|null, ch24|null, src:'peg'|'llama'|'ref'|'pool'|null, at?, stale?, depeg?, why? } } } }
    async getPrices() {
      await ready;
      if (priceCache && now() - priceAt < 60000) return priceCache;
      if (!pricePending) pricePending = fetchPrices().then(r => { priceCache = r; priceAt = now(); pricePending = null; return r; }, e => { pricePending = null; return err('RPC', 'Prices did not load.'); });
      return pricePending;
    },
    // token page chart: { chain, symbol, range } -> { ok, chain, symbol, range, points:[[ts ms, usd]...], from, to, source:'DefiLlama', at, stale? }
    // or { ok:false, code: TESTNET | NO_CHART | RPC | BAD_ARG, message }. Mainnets only; the request holds only the coin id (never the address).
    async getPriceChart(i) { await ready; return priceChart(i || {}); },
    // history of the current account (or walletId) + shared records (walletId: null)
    async getActivity(limit, walletId) {
      const l = await needUnlocked(); if (l) return l; refreshPending();
      const wid = walletId && wallet(walletId) ? walletId : S.active;
      return S.activity.filter(a => a.walletId == null || a.walletId === wid).slice(0, limit || 50);
    },
    // address for a network (Send: live hint): { ok, address, warn? } or { ok:false, error }. EVM: 0x format and EIP-55.
    async checkAddress(chain, s) {
      await ready; const t = String(s == null ? '' : s).trim();
      if (nonEvmById(chain)) return nxCheck(chain, t);
      if (!anyChainById(chain)) return { ok: false, error: 'Unknown network.' };
      if (ADDR_RE.test(t)) return /[a-f]/.test(t.slice(2)) && /[A-F]/.test(t.slice(2)) && !isAddress(t, { strict: true }) ? { ok: false, error: 'Address checksum does not match (EIP-55). Check every character, or paste it again.' } : { ok: true, address: getAddress(t) };
      const fam = t ? addrFamily(t) : null;
      return { ok: false, error: fam && fam !== 'EVM (0x…)' ? 'This is ' + (fam.startsWith('E') ? 'an ' : 'a ') + fam + ' address, not an EVM one. On ' + anyChainById(chain).name + ', send to a 0x address: sending across networks loses the coins.' : '' };
    },
    // address history on a non-EVM network (read-only, from a public node): [{ hash, ts, status, dir, asset, amount }]
    async getChainHistory(chain, walletId) {
      const l = await needUnlocked(); if (l) return l;
      const c = nonEvmById(chain); if (!c) return err('BAD_ARG', 'On-chain history is for Bitcoin, Solana, Tron and Stellar.');
      const w = wallet(walletId || S.active); if (!w) return err('BAD_ARG', 'Unknown account.'); await ensureNx();
      if (!NX[c.id]) return err('RPC', c.name + ' is not reachable in this build.');
      try { const h = await NX[c.id].history(nxAddr(w, c.id)); return { ok: true, chain: c.id, address: nxAddr(w, c.id), items: h, explorer: c.explorer + c.txPath }; } catch (e) { return err('RPC', c.name + ' did not answer. Try again.'); }
    },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); }; },

    // ---------- swap / bridge: v2 ----------
    swapQuote: i => swapQuote(i),
    swapExecute: id => swapExecute(id),
    bridgeCompare: async () => err('NOT_AVAILABLE', 'Bridge arrives in a later version.'),
    bridgeExecute: async () => err('NOT_AVAILABLE', 'Bridge arrives in a later version.'),
    bridgeStatus: async () => err('NOT_AVAILABLE', 'Bridge arrives in a later version.'),
    listBridges: async () => [],

    // ---------- send ----------
    async transferQuote(i) {
      const l = await needUnlocked(); if (l) return l;
      i = i || {}; const w = wallet(i.walletId || S.active); if (!w) return err('BAD_ARG', 'Unknown account.'); if (srcOf(w).t === 'watch') return watchErr(w);
      const nc = nonEvmById(i.chain); if (nc) { await ensureNx(); return nxTransferQuote(i, w, nc); }
      const dis = disabledChain(i.chain); if (dis) return dis;
      const c = chainById(i.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
      const t = tokenOf(c.id, i.asset); if (!t) return err('BAD_ARG', 'Token is not on this network.');
      if (!ADDR_RE.test(String(i.to || ''))) { const fam = String(i.to || '').trim() ? addrFamily(i.to) : null; return err('BAD_ARG', fam ? 'This is ' + (fam.startsWith('E') ? 'an ' : 'a ') + fam + ' address, not an EVM one. On ' + c.name + ', send to a 0x address: sending across networks loses the coins.' : 'That is not a valid address.'); }
      // a mixed-case address = EIP-55 checksummed: a one-letter typo is caught here, before signing
      if (/[a-f]/.test(String(i.to).slice(2)) && /[A-F]/.test(String(i.to).slice(2)) && !isAddress(String(i.to), { strict: true })) return err('BAD_ARG', 'Address checksum does not match (EIP-55). Check every character, or paste it again.');
      const to = getAddress(i.to);
      let wrapNote = null;
      if (to.toLowerCase() === w.address.toLowerCase()) return err('BAD_ARG', 'You are sending to the same account.');
      // 0.3.0: a token's own contract address is never a recipient: tokens sent there are lost for good (the commonest newcomer loss)
      { const tk = (TOKENS[c.id] || []).find(x => x.address && x.address.toLowerCase() === to.toLowerCase());
        // the network coin sent to its own wrapped-coin contract (ETH -> WETH) is not lost: the contract wraps it for the sender
        const wraps = tk && t.native && tk.symbol === 'W' + c.symbol;
        if (tk && !wraps) return err('BAD_ARG', 'This is the address of the ' + tk.symbol + ' token contract itself, not a person\'s account. Anything sent there is lost for good. Send to the account address of the person or exchange instead.');
        if (wraps) wrapNote = 'This is the ' + tk.symbol + ' contract: sending ' + c.symbol + ' to it turns it into ' + tk.symbol + ' in this same account, nothing goes to another person.'; }
      const s = amountStr(i.amount, t.decimals); if (!s) return err('BAD_ARG', 'Enter an amount above zero.');
      const raw = parseUnits(s, t.decimals);
      let q; try { q = await quoteTx(c, t, w.address, to, raw); } catch (e) { return err('RPC', (e.shortMessage || 'The network did not answer.') + ' Nothing was sent.'); }
      const out = { id: uid('tq'), kind: 'transfer', at: now(), ttlSec: 60, walletId: w.id, chain: c.id, asset: t.symbol, to, amount: Number(s), valueUsd: t.usd ? Number(s) * t.usd : 0,
        fee: { gasUsd: 0, gasNative: fmt(q.feeWei, 18), l1Native: fmt(q.l1Fee || 0n, 18), symbol: c.symbol, type: q.gasPrice != null ? 'legacy' : 'eip1559' }, mainnet: !c.testnet, chainId: c.chainId, warnings: [], errors: [] };
      // 0.3.0: a recipient that is a token contract not on our list (a new token, a lookalike TIDE): warn, best effort (one read, no failure if it does not answer)
      if (wrapNote) out.warnings.push(wrapNote);
      else try {
        const pc = rpcFor(c), code = await pc.getCode({ address: to });
        if (code && code !== '0x') {
          let sym = null; try { sym = cleanText(await pc.readContract({ address: to, abi: erc20Abi, functionName: 'symbol' }), 12); } catch (e) { /* not a token */ }
          if (sym) out.warnings.push('This address is a token contract (' + sym + '), not a person\'s account. Tokens sent to a token contract are almost always lost.' + (looksLikeTide(sym, '') ? ' It also calls itself ' + sym + ' to look like TIDE: it is not the official one.' : ''));
          else out.warnings.push('This address is a contract, not a regular account. Send only if you know it accepts ' + t.symbol + '.');
        }
      } catch (e) { /* the check is best effort */ }
      if (raw > q.bal) out.errors.push('Not enough ' + t.symbol + '.');
      if ((t.native ? raw + q.feeWei : q.feeWei) > q.nat) out.errors.push('Not enough ' + coinWord(c) + ' on ' + c.name + ' for the network fee.');
      quotes[out.id] = { ...out, raw, q };
      return out;
    },
    async transferExecute(quoteId) {
      const l = await needUnlocked(); if (l) return l;
      return guard(async () => {
        const Q = quotes[quoteId]; if (!Q) return err('BAD_ARG', 'Unknown quote. Ask for a new one.');
        if (Q.errors.length) return err('BAD_ARG', Q.errors[0]);
        if (now() - Q.at > Q.ttlSec * 1000) { delete quotes[quoteId]; return err('QUOTE_EXPIRED', 'Quote expired. Ask for a new one.'); }
        delete quotes[quoteId];
        if (Q.nonEvm) return nxTransferExecute(Q);
        const c = chainById(Q.chain), w = wallet(Q.walletId); let acc; try { acc = await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);
        const { hash, unknown } = await send(c, acc, Q.q, null, { kind: 'send' });
        const a = await pushActivity({ kind: 'send', asset: Q.asset, title: unknown ? 'Send ' + Q.asset + ': status unknown' : 'Sent ' + Q.asset, detail: Q.amount + ' ' + Q.asset + ' to ' + Q.to.slice(0, 6) + '…' + Q.to.slice(-4) + ' on ' + c.name, usd: Q.valueUsd, status: unknown ? 'unknown' : 'pending', hash, chain: c.id, walletId: w.id, amount: Number(Q.amount),
          to: Q.to, toAddr: Q.to, fromAddr: w.address, feeEst: Q.fee.gasNative, feeSymbol: c.symbol });
        if (unknown) await noteInflight(hash, { actId: a.id });
        watch(c, hash, a.id);
        return unknown ? err('UNCERTAIN', UNCERTAIN_MSG, { hash, explorer: c.explorer ? c.explorer + '/tx/' + hash : null }) : { ok: true, hash };
      });
    },

    // ---------- agents and rails ----------
    async listAgents() {
      const l = await needUnlocked(); if (l) return l; S.agents.forEach(rollDay); await expireAll();
      return S.agents.map(a => ({ ...JSON.parse(JSON.stringify(a)), template: templateOf(a), timelockSec: lockSecOf(a) }));
    },
    listTemplates: () => Object.entries(TEMPLATES).map(([id, t]) => ({ id, ...JSON.parse(JSON.stringify(t)) })),
    async createAgent(p) {
      const l = await needUnlocked(); if (l) return l;
      p = p || {}; const name = String(p.name == null ? '' : p.name).trim().slice(0, 24);
      if (!name) return err('BAD_ARG', 'Give the agent a name.');
      const T = p.template != null ? TEMPLATES[p.template] : null; if (p.template != null && !T) return err('BAD_ARG', 'Template: careful, standard or open.');
      const line = Number(p.dailyLine != null ? p.dailyLine : T ? T.dailyLine : NaN); if (!(line > 0) || line > 100000) return err('BAD_ARG', 'Set a daily line above zero.');
      const apv = p.approveAbove != null ? Number(p.approveAbove) : T ? T.approveAbove : line; if (!(apv > 0)) return err('BAD_ARG', 'Approval threshold must be above zero.');
      // by default an agent lives on a testnet; the owner enables mainnet explicitly (templates do not touch the network). A network without official USDC is unavailable to agents.
      const chains = (p.chains || ['base-sepolia']).filter(c => agentChainOk(chainById(c))); if (!chains.length) return err('BAD_ARG', 'Pick at least one network.');
      const allow = (p.allowlist || []).filter(x => x && ADDR_RE.test(String(x.address || '')) && agentChainOk(chainById(x.chain))).map(x => ({ chain: x.chain, address: getAddress(x.address), label: String(x.label || '').slice(0, 30) }));
      const walletId = p.walletId && wallet(p.walletId) ? p.walletId : S.active;
      if (srcOf(wallet(walletId)).t === 'watch') return err('WATCH_ONLY', 'An agent needs an account this wallet can sign for. ' + wallet(walletId).name + ' is watch-only: pick another account.');
      const swapTokens = p.swapTokens == null ? [] : cleanSwapTokens(p.swapTokens); if (!swapTokens) return err('BAD_ARG', 'Swap tokens: up to ' + SWAP_TOKENS_MAX + ' symbols from the test networks.');
      const a = { id: uid('ag'), name, walletId, dailyLine: line, spentToday: 0, day: day(now()), approveAbove: apv, requireSource: true, chains, allowlist: allow, paused: false, killed: false, createdAt: now(), origins: [],
        canSwap: p.canSwap != null ? !!p.canSwap : T ? T.canSwap : false, swapTokens, canX402: !!p.canX402, x402Apis: cleanApis(p.x402Apis) || [], perTxLimit: T ? T.perTxLimit : null, weekLine: null, monthLine: null, hours: null, accessUntil: null, accessFor: 'forever', timelockSec: null, pausedBy: null, spentWeek: 0, spentMonth: 0, week: weekOf(now()), month: monthOf(now()), refused: {},
        ...JSON.parse(JSON.stringify(T ? TRADE_TEMPLATES[p.template] : TRADE_DEFAULTS)), tradeToday: 0, lastTradeAt: null };
      const bad = applyRailFields(a, { ...p, template: undefined }); if (bad) return bad;   // the template is the base, explicit fields go on top
      S.agents.push(a); await save('agents'); emit('agent', { id: a.id, event: 'created' });
      await pushActivity({ kind: 'agent', title: 'Agent ' + a.name + ' created', detail: 'Daily line ' + a.dailyLine + ' USDC', usd: 0, status: 'done', agentId: a.id });
      return { ok: true, id: a.id };
    },
    async updateAgent(id, p) {
      const l = await needUnlocked(); if (l) return l;
      const a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.'); p = p || {};
      const was = railSnap(a);                                               // history record: before -> after (both from settings and from a chat card)
      const r = await updateAgentFields(a, id, p); if (r && r.ok) await logRailChange(a, was); return r;
    },
    // dry run: the same rails as a real agent request, on a COPY of the agent. Writes nothing: no counters, no journal,
    // no approvals, no receipts, no nonce; signs nothing. Wallet funds are not checked (that happens only on a real payment).
    async dryRun(id, act) {
      const l = await needUnlocked(); if (l) return l;
      const a0 = agent(id); if (!a0) return err('BAD_ARG', 'Unknown agent.');
      return dryRunOf(a0, act);
    },
    // "Watch a test agent" (chat): sample payments of a SAMPLE agent through the same railCheck as a real agent payment.
    // The agent object is built here and thrown away: it never enters S.agents. Nothing is signed, sent or saved
    // (no storage, no activity, no approvals, no receipts, no counters of real agents). Allowed payments, and the ones the
    // owner "approves" in the simulation (lines re-checked, as on a real approval), add to the sample agent's own spend only.
    async simulateAgent(config, payments) { return simulateAgentOf(config, payments); },
    async addAllowed(id, item) {
      const l = await needUnlocked(); if (l) return l;
      const a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.');
      if (!item || !ADDR_RE.test(String(item.address || '')) || !chainById(item.chain)) return err('BAD_ARG', 'Need a valid address and network.');
      a.allowlist.push({ chain: item.chain, address: getAddress(item.address), label: String(item.label || '').slice(0, 30) });
      await save('agents'); emit('agent', { id, event: 'updated' }); return { ok: true };
    },
    async pauseAgent(id) { await ready; const a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.'); a.paused = true; a.pausedBy = a.pausedBy === 'expired' || a.pausedBy === 'drawdown' ? a.pausedBy : 'owner'; await save('agents'); emit('agent', { id, event: 'paused' }); return { ok: true }; },
    async resumeAgent(id) {
      await ready; const a = agent(id); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.');
      if (a.accessUntil != null && now() >= a.accessUntil) { a.accessUntil = null; a.accessFor = 'forever'; }   // access expired, the owner turned it on again: until the owner stops it
      a.paused = false; a.pausedBy = null; a.drawdownHit = null; a.drawdownBase = null; await save('agents'); emit('agent', { id, event: 'resumed' }); return { ok: true, accessUntil: a.accessUntil };
    },
    async killAgent(id) {
      await ready; const a = agent(id); if (!a) return err('BAD_ARG', 'Unknown agent.'); const gone = (a.origins || []).slice(); a.killed = true; a.paused = true; a.origins = [];
      S.approvals.forEach(x => { if (x.agentId === id && x.status === 'pending') { x.status = 'cancelled'; emit('approval', { id: x.id, status: 'cancelled' }); } });
      endTrading(x => x.agentId === id, 'cancelled', 'agent shut down');
      await save('agents', 'approvals', 'plans', 'orders'); for (const o of gone) await dropSite(o); await sessionCheck(); emit('agent', { id, event: 'killed' }); return { ok: true };
    },
    async removeAgent(id) {                                                // remove a killed agent from the list; receipts and the journal stay
      await ready; const a = agent(id); if (!a) return err('BAD_ARG', 'Unknown agent.'); if (!a.killed) return err('BAD_ARG', 'Kill the agent first. Only a stopped agent can be removed.');
      S.agents = S.agents.filter(x => x.id !== id); await save('agents'); emit('agent', { id, event: 'removed' }); return { ok: true };
    },
    // panic button: all agents paused, all pending approvals and connection requests cancelled; turn them back on one by one
    async stopAllAgents() {
      await ready; let paused = 0, cancelled = 0;
      S.agents.forEach(a => { if (!a.killed && !a.paused) { a.paused = true; a.pausedBy = 'panic'; paused++; } });
      S.approvals.forEach(x => { if (x.status === 'pending') { x.status = 'cancelled'; cancelled++; emit('approval', { id: x.id, status: 'cancelled' }); } });
      const rejected = S.connects.length; S.connects.forEach(x => emit('connect', { id: x.id, status: 'rejected' })); S.connects = [];
      // strategies and orders: pending approvals cancelled, running ones paused (turn back on one by one)
      const tr = endTrading(() => true, 'panic');
      await save('agents', 'approvals', 'connects', 'plans', 'orders');
      await restoreLease(); await sessionCheck('stop_all');                   // Stop all also ends the trading session: keys erased
      emit('agent', { event: 'panic' });
      await pushActivity({ kind: 'agent', title: 'All agents stopped', detail: paused + ' paused · ' + cancelled + ' request(s) cancelled' + (tr.plans || tr.orders ? ' · ' + tr.plans + ' plan(s) and ' + tr.orders + ' order(s) stopped' : '') + ' · turn agents on again one by one', usd: 0, status: 'done' });
      return { ok: true, paused, cancelled, rejected, plans: tr.plans, orders: tr.orders };
    },
    // report: spend by day (UTC) for 7 days, top 3 recipients, refusals by rail
    async agentReport(id) {
      const l = await needUnlocked(); if (l) return l;
      const a = agent(id); if (!a) return err('BAD_ARG', 'Unknown agent.'); rollDay(a);
      const t0 = now(), days = [];
      for (let i = 6; i >= 0; i--) days.push({ day: day(t0 - i * 86400000), usd: 0, n: 0 });
      const top = new Map(), lab = x => (a.allowlist.find(y => y.address.toLowerCase() === x) || {}).label || '';
      S.receipts.filter(r => r.agentId === id && r.status !== 'failed').forEach(r => {
        const d = days.find(x => x.day === day(r.ts)); if (d) { d.usd = Math.round((d.usd + r.usd) * 1e6) / 1e6; d.n++; }
        if (r.kind === 'swap' || !r.to) return;
        const k = r.to.toLowerCase(), e = top.get(k) || { to: r.to, label: lab(k), usd: 0, n: 0 }; e.usd = Math.round((e.usd + r.usd) * 1e6) / 1e6; e.n++; top.set(k, e);
      });
      const refusals = { ...(a.refused || {}) };
      return { ok: true, days, total7: Math.round(days.reduce((s, d) => s + d.usd, 0) * 100) / 100, top: [...top.values()].sort((x, y) => y.usd - x.usd || y.n - x.n).slice(0, 3),
        refusals, refusedTotal: Object.values(refusals).reduce((s, n) => s + n, 0), spentWeek: a.spentWeek || 0, spentMonth: a.spentMonth || 0 };
    },
    async resetDay() { await ready; S.agents.forEach(a => { a.spentToday = 0; a.day = day(now()); }); await save('agents'); emit('agent', { event: 'day-reset' }); return { ok: true }; },
    startAgents: () => err('NOT_AVAILABLE', 'Agents connect from their own apps; there is no scripted traffic in the real wallet.'),
    stopAgents: () => ({ ok: true }),

    async agentPropose(act) {
      const l = await needUnlocked(); if (l) return l;
      act = act || {}; const a = agent(act.agentId); if (!a) return err('BAD_ARG', 'Unknown agent.');
      return proposeFor(a, act, null);
    },
    async agentSwap(act) {                                                // from the panel: "Try a swap" in the agent card
      const l = await needUnlocked(); if (l) return l;
      act = act || {}; const a = agent(act.agentId); if (!a) return err('BAD_ARG', 'Unknown agent.');
      return swapFor(a, act, null);
    },
    async listApprovals() { const l = await needUnlocked(); if (l) return l; await tick(); return JSON.parse(JSON.stringify(S.approvals)); },
    async approve(id, opts) {
      const l = await needUnlocked(); if (l) return l; await tick();
      const ap = S.approvals.find(x => x.id === id); if (!ap) return err('BAD_ARG', 'Unknown request.');
      if (ap.status !== 'pending') return err('NOT_PENDING', ap.status === 'expired' ? 'Time-lock ran out. Not sent.' : ap.status === 'unknown' ? (ap.note || UNKNOWN_NOTE) : 'This request is already ' + ap.status + '.');
      const a = agent(ap.agentId); if (a) rollDay(a);
      if (a) expireCheck(a);
      if (!a || a.killed || a.paused) { ap.status = 'cancelled'; await save('approvals'); emit('approval', { id, status: 'cancelled' }); return err(a && a.pausedBy === 'expired' ? 'EXPIRED' : 'PAUSED', a && a.pausedBy === 'expired' ? 'Temporary access ended while you waited. Not sent.' : 'Agent is paused or shut down. Not sent.'); }
      // all lines (day, week, month) are rechecked: other payments may have gone through while the owner was deciding
      const lineNow = () => { const b = budgetRail(a, ap.action.usd, 'sent', false) || (ap.action.type === 'swap' ? tradeVolRail(a, ap.action.usd, 'sent') : null); return b && { code: b.code, message: (b.code === 'LINE_REACHED' ? 'The line' : b.code === 'WEEK_LINE_REACHED' ? 'The week line' : b.code === 'TRADE_VOLUME_REACHED' ? 'The daily trade volume' : 'The month line') + ' was reached while you waited. Not sent.' }; };
      let b0 = lineNow(); if (b0) { ap.status = 'cancelled'; await save('approvals'); emit('approval', { id, status: 'cancelled' }); return err(b0.code, b0.message); }
      return guard(async () => {                                          // BUSY does not touch the request: it stays pending
        if (ap.status !== 'pending') return err('NOT_PENDING', 'This request is already ' + ap.status + '.');
        rollDay(a);                                                       // lines are checked again under the lock: a payment may have gone through while waiting in the queue
        const b1 = lineNow(); if (b1) { ap.status = 'cancelled'; await save('approvals'); emit('approval', { id, status: 'cancelled' }); return err(b1.code, b1.message); }
        if (a.paused || a.killed) { ap.status = 'cancelled'; await save('approvals'); emit('approval', { id, status: 'cancelled' }); return err('PAUSED', 'Agent is paused or shut down. Not sent.'); }
        ap.status = 'sending'; ap.sendingAt = now(); inflight.add(ap.id); await save('approvals');
        emit('txstep', { approvalId: ap.id, agentId: a.id, chain: ap.action.chain, step: 'approved' });
        let r;
        if (ap.action.type === 'x402' && opts && opts.allowApi === true && ap.action.api && !(a.x402Apis || []).includes(ap.action.api)) { const was = railSnap(a); a.x402Apis = [...(a.x402Apis || []), ap.action.api].slice(-30); await save('agents'); await logRailChange(a, was); }
        try { r = ap.action.type === 'swap' ? await agentSwapSend(a, ap.action, ap.id, null) : ap.action.type === 'x402' ? await x402Sign(a, ap.action, ap.id) : await pay(a, ap.action, ap.id); } catch (e) { const k = classifyRpcError(e, 'sent'); r = err(k.code, k.message); }
        inflight.delete(ap.id);
        // UNCERTAIN: request "unknown" (not "cancelled": money may have left); PENDING_UNKNOWN: nothing signed, the request keeps waiting
        ap.status = r.ok ? 'approved' : r.code === 'UNCERTAIN' ? 'unknown' : r.code === 'PENDING_UNKNOWN' ? 'pending' : 'cancelled';
        if (r.code === 'UNCERTAIN') ap.note = r.message;
        await save('approvals'); emit('approval', { id, status: ap.status });
        return r.ok ? { ok: true, receiptId: r.receipt.id } : outErr(r);
      });
    },
    async cancel(id) {
      const l = await needUnlocked(); if (l) return l; await tick();
      const ap = S.approvals.find(x => x.id === id); if (!ap) return err('BAD_ARG', 'Unknown request.');
      if (ap.status !== 'pending') return err('NOT_PENDING', 'This request is already ' + ap.status + '.');
      ap.status = 'cancelled'; await save('approvals'); emit('approval', { id, status: 'cancelled' }); return { ok: true };
    },
    async listReceipts(agentId) { const l = await needUnlocked(); if (l) return l; return S.receipts.filter(x => !agentId || x.agentId === agentId).map(x => ({ ...x })); },
    // ---------- agent sites (window.tide provider) ----------
    // origin comes only from the service worker (sender.origin from Chrome); the page does not set it.
    // One origin = one agent. A site sees only its own agent and its own requests.
    async siteConnect(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      if (!S.vault) return err('NO_WALLET', 'Tide Wallet is not set up yet.');
      const a = agentByOrigin(o); if (a) { rollDay(a); return { ok: true, status: 'connected', agent: publicView(a) }; }
      if (!S.sites.includes(o)) return err('SITE_NOT_ALLOWED', 'The owner has not allowed this site. In Tide Wallet: Menu → Connected sites → Connect this site.');
      pruneConnects();
      let rq = S.connects.find(x => x.origin === o);
      if (!rq) {
        if (S.connects.length >= 20) return err('BUSY', 'Too many connection requests are waiting.');
        rq = { id: uid('cn'), origin: o, name: clean(p && p.name, 24) || new URL(o).hostname.slice(0, 24), reason: clean(p && p.reason, 140), createdAt: now(), expiresAt: now() + 5 * 60000 };
        S.connects.push(rq); await save('connects'); emit('connect', { id: rq.id, origin: o, status: 'pending', kind: 'connect' });
      }
      return { ok: true, status: 'pending', requestId: rq.id, expiresAt: rq.expiresAt };
    },
    async siteInfo(origin) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      const locked = !(await restore()), a = agentByOrigin(o);
      if (!a) { pruneConnects(); return { ok: true, connected: false, pending: S.connects.some(x => x.origin === o), allowed: S.sites.includes(o), locked }; }
      rollDay(a); return { ok: true, connected: true, locked, agent: publicView(a) };
    },
    async sitePropose(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      const a = agentByOrigin(o); if (!a) return err('NOT_CONNECTED', 'This site is not connected to Tide Wallet. Call tide_connect first.');
      const l = await needUnlockedQuiet(); if (l) return l;               // agent requests do not extend auto-lock
      p = p || {};
      return proposeFor(a, { chain: p.chain, asset: p.asset || 'USDC', amount: p.amount, to: p.to, source: p.source, what: p.what }, o);
    },
    async siteSwap(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      const a = agentByOrigin(o); if (!a) return err('NOT_CONNECTED', 'This site is not connected to Tide Wallet. Call tide_connect first.');
      const l = await needUnlockedQuiet(); if (l) return l;
      p = p || {};
      return swapFor(a, { chain: p.chain, from: p.from, to: p.to, amount: p.amount, source: p.source, what: p.what, slippageBps: p.slippageBps }, o);   // slippageBps: the site may ask up to the agent's limit (<sounding> SLIPPAGE_LIMIT above it)
    },
    // tide_check: dry run for the site's own agent. The same rails on a copy, writes nothing (no refusal counters, no journal, no approvals),
    // does not check funds. The site gets only the verdict, rail, code and text; no quotes and no internal fields.
    async siteCheck(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      const a = agentByOrigin(o); if (!a) return err('NOT_CONNECTED', 'This site is not connected to Tide Wallet. Call tide_connect first.');
      const l = await needUnlockedQuiet(); if (l) return l;
      p = p || {}; const swap = p.type === 'swap' || (p.from != null && p.type !== 'pay');
      const act = swap ? { type: 'swap', chain: p.chain, from: p.from, to: p.to, amount: p.amount, source: clean(p.source, 60) || null }
        : { type: 'pay', chain: p.chain, asset: p.asset || 'USDC', amount: p.amount, to: p.to, source: clean(p.source, 60) || null };
      const r = await dryRunOf(a, act);
      if (!r.ok) return { ok: false, code: r.code, message: r.message };
      const v = { ok: true, check: true, verdict: r.verdict, message: r.verdict === 'allowed' ? 'Passes the rails now. Funds are checked only when the agent really pays.' : r.message };
      if (r.verdict !== 'allowed') { v.rail = r.rail; v.code = r.code; }
      return v;
    },
    async siteStatus(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      const a = agentByOrigin(o); if (!a) return err('NOT_CONNECTED', 'This site is not connected to Tide Wallet.');
      await tick();
      const ap = S.approvals.find(x => x.id === (p && p.approvalId) && x.agentId === a.id); if (!ap) return err('BAD_ARG', 'Unknown request.');
      const rc = S.receipts.find(r => r.approvalId === ap.id);
      return { ok: true, status: ap.status, expiresAt: ap.expiresAt, receipt: rc ? { ...rc } : null, ...(ap.status === 'unknown' ? { message: ap.note || UNKNOWN_NOTE } : {}) };
    },
    // tide_x402: the site's agent got 402 Payment Required from an API. It passes the PAYMENT-REQUIRED header (v2) or the 402 body (v1)
    // and the URL. The wallet runs the rails; when they allow (or the owner approves), it signs an EIP-3009 authorization for exactly that
    // amount to that payee, valid at most 5 minutes, and returns the header to retry with. Nothing is broadcast by the wallet.
    async siteX402(origin, p) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!rate(o)) return err('RATE_LIMIT', 'Too many requests. Wait a minute.');
      const a = agentByOrigin(o); if (!a) return err('NOT_CONNECTED', 'This site is not connected to Tide Wallet. Call tide_connect first.');
      const l = await needUnlockedQuiet(); if (l) return l;
      return x402For(a, p || {}, o);
    },
    async siteDisconnect(origin) {
      await ready; const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      S.agents.forEach(a => { a.origins = (a.origins || []).filter(x => x !== o); }); S.connects = S.connects.filter(x => x.origin !== o);
      await save('agents', 'connects'); await dropSite(o); emit('agent', { event: 'disconnected' }); return { ok: true };
    },
    // --- from the panel: sites the owner allowed window.tide on (bg.js registers the script only for them) ---
    async allowSite(origin) {
      const l = await needUnlocked(); if (l) return l;
      const o = okOrigin(origin); if (!o) return err('BAD_ORIGIN', 'Only https sites and localhost can connect.');
      if (!S.sites.includes(o)) { if (S.sites.length >= SITES_MAX) return err('LIMIT', 'Up to ' + SITES_MAX + ' sites. Remove one first.'); S.sites.push(o); await save('sites'); emit('sites', { origins: S.sites.slice(), added: o }); }
      return { ok: true, origin: o };
    },
    async listSites() { await ready; pruneConnects(); return S.sites.map(o => { const a = agentByOrigin(o); return { origin: o, agentId: a ? a.id : null, agent: a ? a.name : null, pending: S.connects.some(x => x.origin === o) }; }); },
    async removeSite(origin) {
      await ready; const o = okOrigin(origin); if (!o || !S.sites.includes(o)) return err('BAD_ARG', 'Unknown site.');
      S.agents.forEach(a => { a.origins = (a.origins || []).filter(x => x !== o); }); S.connects = S.connects.filter(x => x.origin !== o);
      await save('agents', 'connects'); await dropSite(o); emit('agent', { event: 'disconnected' }); return { ok: true };
    },
    // --- from the panel: the user's decision ---
    async listConnects() { await ready; pruneConnects(); return S.connects.map(x => ({ ...x })); },
    async approveConnect(id, choice) {
      const l = await needUnlocked(); if (l) return l; pruneConnects();
      const rq = S.connects.find(x => x.id === id); if (!rq) return err('NOT_PENDING', 'This request has expired.');
      choice = choice || {}; let a;
      if (choice.agentId) { a = agent(choice.agentId); if (!a || a.killed) return err('BAD_ARG', 'Unknown agent.'); }
      else {
        // agent account: the owner's choice at connection (choice.walletId or create.walletId), current by default
        const wid = choice.walletId != null ? choice.walletId : choice.create && choice.create.walletId;
        if (wid != null && !wallet(wid)) return err('BAD_ARG', 'Unknown account.');
        // v0.2.2: the connect sheet may put a new agent on a mainnet, but only with the owner's explicit "real USDC" confirmation (realFunds)
        const { realFunds, ...cr } = choice.create || {};
        if ((cr.chains || []).some(id => { const c = chainById(id); return c && !c.testnet; }) && realFunds !== true) return err('BAD_ARG', 'A mainnet agent spends real USDC: confirm it in the connect sheet, or pick a test network.');
        const r = await API.createAgent({ ...cr, name: cr.name || rq.name, walletId: wid || S.active }); if (!r.ok) return r; a = agent(r.id);
      }
      S.agents.forEach(x => { x.origins = (x.origins || []).filter(o => o !== rq.origin); });
      a.origins.push(rq.origin); S.connects = S.connects.filter(x => x.id !== id);
      await save('agents', 'connects'); emit('agent', { id: a.id, event: 'connected' }); emit('connect', { id, status: 'approved' });
      await pushActivity({ kind: 'agent', title: rq.origin + ' connected', detail: 'as agent ' + a.name, usd: 0, status: 'done', agentId: a.id });
      return { ok: true, agentId: a.id };
    },
    async rejectConnect(id) {
      await ready; const rq = S.connects.find(x => x.id === id); if (!rq) return err('NOT_PENDING', 'This request has expired.');
      S.connects = S.connects.filter(x => x.id !== id);
      await save('connects'); emit('connect', { id, status: 'rejected' });
      if (!agentByOrigin(rq.origin)) await dropSite(rq.origin);           // refusal = the script is removed from the site
      return { ok: true };
    },
    async disconnectSite(agentId, origin) {
      await ready; const a = agent(agentId); if (!a) return err('BAD_ARG', 'Unknown agent.');
      a.origins = (a.origins || []).filter(o => o !== origin); await save('agents');
      if (!agentByOrigin(origin)) await dropSite(origin);
      emit('agent', { id: agentId, event: 'disconnected' }); return { ok: true };
    },
    async pendingCount() { await ready; pruneConnects(); await tick(); return S.connects.length + S.approvals.filter(x => x.status === 'pending').length + S.plans.filter(x => x.status === 'pending').length + S.orders.filter(x => x.status === 'pending').length; },
    // for bg.js notifications (not for the panel and not for sites): a request without extending auto-lock
    async peekRequest(kind, id) { await ready; const x = kind === 'connect' ? S.connects.find(c => c.id === id) : kind === 'plan' ? S.plans.find(c => c.id === id) : kind === 'order' ? S.orders.find(c => c.id === id) : S.approvals.find(c => c.id === id);
      if (x && (kind === 'plan' || kind === 'order')) return JSON.parse(JSON.stringify({ ...x, text: kind === 'plan' ? planText(x) : orderText(x) })); return x ? JSON.parse(JSON.stringify({ ...x, timelockSec: kind === 'connect' ? null : Math.round((x.expiresAt - x.createdAt) / 1000) })) : null; },
    // ---------- strategies and orders: owner (panel) ----------
    async listPlans(agentId) { const l = await needUnlocked(); if (l) return l; expireTrading(); return S.plans.filter(x => !agentId || x.agentId === agentId).map(x => planView(x)); },
    async listOrders(agentId) { const l = await needUnlocked(); if (l) return l; expireTrading(); return S.orders.filter(x => !agentId || x.agentId === agentId).map(x => orderView(x)); },
    async approvePlan(id) {
      const l = await needUnlocked(); if (l) return l; expireTrading();
      const p = planOf(id); if (!p) return err('BAD_ARG', 'Unknown plan.');
      if (p.status !== 'pending') return err('NOT_PENDING', 'This plan is already ' + p.status + '.');
      const a = agent(p.agentId); if (!a || a.killed) { p.status = 'cancelled'; p.endReason = 'agent shut down'; await save('plans'); emit('plan', { id, status: 'cancelled' }); return err('PAUSED', 'The agent is shut down. Nothing will run.'); }
      p.status = 'active'; p.approvedAt = now(); p.nextAt = now(); await save('plans');   // first step at the next check
      await pushActivity({ kind: 'agent', trade: true, title: a.name + ': plan approved', detail: planText(p) + ' · budget ' + p.budget + ' USD · each step goes through the rails', usd: 0, status: 'done', agentId: a.id, planId: p.id });
      emit('plan', { id, status: 'active' }); return { ok: true, status: 'active', nextAt: p.nextAt };
    },
    async rejectPlan(id) {
      await ready; const p = planOf(id); if (!p) return err('BAD_ARG', 'Unknown plan.'); if (p.status !== 'pending') return err('NOT_PENDING', 'This plan is already ' + p.status + '.');
      p.status = 'rejected'; p.endedAt = now(); await save('plans'); emit('plan', { id, status: 'rejected' });
      await pushActivity({ kind: 'agent', trade: true, title: p.agent + ': plan rejected', detail: planText(p) + ' · nothing runs', usd: 0, status: 'done', agentId: p.agentId, planId: p.id }); return { ok: true };
    },
    async pausePlan(id) { await ready; const p = planOf(id); if (!p) return err('BAD_ARG', 'Unknown plan.'); if (p.status !== 'active') return err('NOT_PENDING', 'Only a running plan can be paused.'); p.status = 'paused'; p.pausedBy = 'owner'; await save('plans'); emit('plan', { id, status: 'paused' }); return { ok: true }; },
    async resumePlan(id) {
      const l = await needUnlocked(); if (l) return l;
      const p = planOf(id); if (!p) return err('BAD_ARG', 'Unknown plan.'); if (p.status !== 'paused') return err('NOT_PENDING', 'Only a paused plan can be resumed.');
      const a = agent(p.agentId); if (!a || a.killed) return err('PAUSED', 'The agent is shut down.');
      p.status = 'active'; p.pausedBy = null; p.fails = 0; if (p.nextAt == null || p.nextAt < now()) p.nextAt = now(); await save('plans'); emit('plan', { id, status: 'active' }); return { ok: true, nextAt: p.nextAt };
    },
    async cancelPlan(id) {
      await ready; const p = planOf(id); if (!p) return err('BAD_ARG', 'Unknown plan.'); if (!OPEN.has(p.status)) return err('NOT_PENDING', 'This plan is already ' + p.status + '.');
      p.status = 'cancelled'; p.endReason = 'cancelled by you'; p.endedAt = now(); await save('plans'); emit('plan', { id, status: 'cancelled' });
      await pushActivity({ kind: 'agent', trade: true, title: p.agent + ': plan cancelled', detail: planText(p) + ' · spent ' + tr2(p.spent) + ' of ' + p.budget + ' USD', usd: 0, status: 'done', agentId: p.agentId, planId: p.id }); return { ok: true };
    },
    async approveOrder(id) {
      const l = await needUnlocked(); if (l) return l; expireTrading();
      const o = orderOf(id); if (!o) return err('BAD_ARG', 'Unknown order.'); if (o.status !== 'pending') return err('NOT_PENDING', 'This order is already ' + o.status + '.');
      const a = agent(o.agentId); if (!a || a.killed) { o.status = 'cancelled'; o.endReason = 'agent shut down'; await save('orders'); emit('order', { id, status: 'cancelled' }); return err('PAUSED', 'The agent is shut down. Nothing will run.'); }
      o.status = 'active'; o.approvedAt = now(); await save('orders');
      await pushActivity({ kind: 'agent', trade: true, title: a.name + ': order approved', detail: orderText(o) + ' · the wallet watches the price while the browser is open', usd: 0, status: 'done', agentId: a.id, orderId: o.id });
      emit('order', { id, status: 'active' }); return { ok: true, status: 'active' };
    },
    async rejectOrder(id) {
      await ready; const o = orderOf(id); if (!o) return err('BAD_ARG', 'Unknown order.'); if (o.status !== 'pending') return err('NOT_PENDING', 'This order is already ' + o.status + '.');
      o.status = 'rejected'; o.endedAt = now(); await save('orders'); emit('order', { id, status: 'rejected' });
      await pushActivity({ kind: 'agent', trade: true, title: o.agent + ': order rejected', detail: orderText(o) + ' · nothing runs', usd: 0, status: 'done', agentId: o.agentId, orderId: o.id }); return { ok: true };
    },
    async pauseOrder(id) { await ready; const o = orderOf(id); if (!o) return err('BAD_ARG', 'Unknown order.'); if (o.status !== 'active') return err('NOT_PENDING', 'Only an active order can be paused.'); o.status = 'paused'; o.pausedBy = 'owner'; await save('orders'); emit('order', { id, status: 'paused' }); return { ok: true }; },
    async resumeOrder(id) {
      const l = await needUnlocked(); if (l) return l; expireTrading();
      const o = orderOf(id); if (!o) return err('BAD_ARG', 'Unknown order.'); if (o.status !== 'paused') return err('NOT_PENDING', 'Only a paused order can be resumed.');
      const a = agent(o.agentId); if (!a || a.killed) return err('PAUSED', 'The agent is shut down.');
      o.status = 'active'; o.pausedBy = null; await save('orders'); emit('order', { id, status: 'active' }); return { ok: true };
    },
    async cancelOrder(id) {
      await ready; const o = orderOf(id); if (!o) return err('BAD_ARG', 'Unknown order.'); if (!OPEN.has(o.status)) return err('NOT_PENDING', 'This order is already ' + o.status + '.');
      o.status = 'cancelled'; o.endReason = 'cancelled by you'; o.endedAt = now(); await save('orders'); emit('order', { id, status: 'cancelled' });
      await pushActivity({ kind: 'agent', trade: true, title: o.agent + ': order cancelled', detail: orderText(o), usd: 0, status: 'done', agentId: o.agentId, orderId: o.id }); return { ok: true };
    },
    // P&L report: { days: 7 | 30 }
    async agentPnl(id, o) { const l = await needUnlocked(); if (l) return l; const a = agent(id); if (!a) return err('BAD_ARG', 'Unknown agent.'); return pnlOf(a, o); },
    // ---------- strategies and orders: agent site (own only) ----------
    async sitePlan(origin, p) { const g = await siteGate(origin); if (g.err) return g.err; return planFor(g.a, p || {}, g.o); },
    async sitePlans(origin) { const g = await siteGate(origin); if (g.err) return g.err; expireTrading(); return { ok: true, plans: S.plans.filter(x => x.agentId === g.a.id).map(x => planView(x, true)) }; },
    async sitePlanCancel(origin, p) {
      const g = await siteGate(origin); if (g.err) return g.err;
      const pl = S.plans.find(x => x.id === (p && p.planId) && x.agentId === g.a.id); if (!pl) return err('BAD_ARG', 'Unknown plan.');
      if (!OPEN.has(pl.status)) return err('NOT_PENDING', 'This plan is already ' + pl.status + '.');
      pl.status = 'cancelled'; pl.endReason = 'cancelled by the agent'; pl.endedAt = now(); await save('plans'); emit('plan', { id: pl.id, status: 'cancelled' });
      await pushActivity({ kind: 'agent', trade: true, title: g.a.name + ' cancelled its plan', detail: planText(pl), usd: 0, status: 'done', agentId: g.a.id, planId: pl.id }); return { ok: true, status: 'cancelled' };
    },
    async siteOrder(origin, p) { const g = await siteGate(origin); if (g.err) return g.err; return orderFor(g.a, p || {}, g.o); },
    async siteOrders(origin) { const g = await siteGate(origin); if (g.err) return g.err; expireTrading(); return { ok: true, orders: S.orders.filter(x => x.agentId === g.a.id).map(x => orderView(x, true)) }; },
    async siteOrderCancel(origin, p) {
      const g = await siteGate(origin); if (g.err) return g.err;
      const o = S.orders.find(x => x.id === (p && p.orderId) && x.agentId === g.a.id); if (!o) return err('BAD_ARG', 'Unknown order.');
      if (!OPEN.has(o.status)) return err('NOT_PENDING', 'This order is already ' + o.status + '.');
      o.status = 'cancelled'; o.endReason = 'cancelled by the agent'; o.endedAt = now(); await save('orders'); emit('order', { id: o.id, status: 'cancelled' });
      await pushActivity({ kind: 'agent', trade: true, title: g.a.name + ' cancelled its order', detail: orderText(o), usd: 0, status: 'done', agentId: g.a.id, orderId: o.id }); return { ok: true, status: 'cancelled' };
    },
    async siteReport(origin, p) { const g = await siteGate(origin); if (g.err) return g.err; const r = await pnlOf(g.a, p || {}); delete r.agentId; return r; },
    _tradeTick: () => tradeTick(),
    _dropPriceCache: () => { priceCache = null; priceAt = 0; llamaMem = null; chartMem.clear(); },
    _tick: () => tick()
  };

  // DEMO ONLY (demo/shim.js, opts.demoHooks): "Play trading story" shows a session without the viewer typing a password:
  // start from the phrase of the already unlocked demo wallet and an "auto-lock" with return. In the extension (bg.js) there are no demoHooks, so no such methods.
  if (opts.demoHooks && (typeof __DEMO__ === 'undefined' || __DEMO__)) {   // in the extension package __DEMO__ = false: the branch is stripped with --release
    let held = null;
    API._demoStartSession = async o => { await ready; if (!(await restore())) return err('LOCKED', 'Unlock the demo wallet first.'); return startSession(secret.m, { hours: 1, ...(o || {}) }); };
    // demo: show a Tide Pass tier without a token on chain (opts.passToken must be set by the shim)
    API._demoPass = async tier => { await ready; const t = passTokenOf(); if (!t) return err('SOON', 'No demo token.'); const T = TIERS.find(x => x.id === tier) || null;
      const pct = T ? (tier === 'tide' ? 0.8 : tier === 'current' ? 0.23 : 0.04) : 0, top = (S.accounts[0] || {}).address || null;
      S.pass = { token: t, at: now() + 1e12, tier: T ? T.id : null, pct, balance: String(pct * 1e7), supply: '1000000000', top }; emit('pass', { tier: S.pass.tier }); return { ok: true, tier: S.pass.tier }; };
    API._demoLock = async () => { await ready; if (await restore()) held = secret.m; await lockNow(); return { ok: true }; };
    API._demoUnlock = async () => { await ready; if (!held) return err('LOCKED', 'Nothing to unlock.'); secret = { m: held, until: 0 }; held = null; derived.clear(); await touch(); await ensureNx(); emit('state', snapshot()); return { ok: true }; };
  }
  async function siteGate(origin) {                                       // shared entry for site methods: origin, limit, agent, lock (without extending auto-lock)
    await ready; const o = okOrigin(origin); if (!o) return { err: err('BAD_ORIGIN', 'Only https sites and localhost can connect.') };
    if (!rate(o)) return { err: err('RATE_LIMIT', 'Too many requests. Wait a minute.') };
    const a = agentByOrigin(o); if (!a) return { err: err('NOT_CONNECTED', 'This site is not connected to Tide Wallet. Call tide_connect first.') };
    const l = await needUnlockedQuiet(); if (l) return { err: l };
    return { o, a };
  }
  function okOrigin(o) {
    try { const u = new URL(String(o)); if (u.origin !== String(o)) return null;
      if (u.protocol === 'https:') return u.origin;
      if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return u.origin;
    } catch (e) { /* not an address */ }
    return null;
  }
  function clean(x, n) { return x == null ? '' : String(x).replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, '').trim().slice(0, n); }
  function agentByOrigin(o) { return S.agents.find(a => !a.killed && (a.origins || []).includes(o)) || null; }
  function pruneConnects() { const t = now(), n = S.connects.length; S.connects = S.connects.filter(x => x.expiresAt > t); if (S.connects.length !== n) save('connects'); }
  function publicView(a) {
    return { name: a.name, dailyLine: a.dailyLine, spentToday: a.spentToday, remaining: Math.max(0, Math.round((a.dailyLine - a.spentToday) * 1e6) / 1e6), approveAbove: a.approveAbove,
      chains: a.chains.slice(), requireSource: a.requireSource, paused: a.paused, asset: 'USDC', allowlist: a.allowlist.map(x => ({ chain: x.chain, address: x.address, label: x.label })),
      canX402: !!a.canX402, x402Apis: (a.x402Apis || []).slice(), canSwap: !!a.canSwap, swapTokens: Object.fromEntries(a.chains.map(id => [id, swapSet(a, chainById(id)).filter(sym => tokenOf(id, sym))])), swapSlippageBps: Math.min(AGENT_SLIP_BPS, a.maxSlippageBps || AGENT_SLIP_BPS),
      trading: { maxSlippageBps: a.maxSlippageBps, positionLimitPct: a.positionLimitPct, tradeDailyUsd: a.tradeDailyUsd, tradedToday: a.tradeToday || 0, cooldownSec: a.cooldownSec, lastTradeAt: a.lastTradeAt || null,
        pairs: (a.pairs || []).slice(), drawdownPct: a.drawdownPct, deviationPct: a.deviationPct, noRefPrice: a.noRefPrice, orderAutoUsd: a.orderAutoUsd, drawdownStopped: a.paused && a.pausedBy === 'drawdown' },
      perTxLimit: a.perTxLimit, weekLine: a.weekLine, spentWeek: a.spentWeek || 0, monthLine: a.monthLine, spentMonth: a.spentMonth || 0,
      hours: a.hours ? { ...a.hours } : null, accessUntil: a.accessUntil, timelockSec: lockSecOf(a) };
  }
  const hits = new Map();
  function rate(o) { const t = now(), w = (hits.get(o) || []).filter(x => t - x < 60000); if (w.length >= 30) { hits.set(o, w); return false; } w.push(t); hits.set(o, w); return true; }
  // shared dry run (panel: dryRun, agent site: tide_check). Works on a copy of the agent, writes and signs nothing.
  async function dryRunOf(a0, act) {
    act = act || {}; const a = JSON.parse(JSON.stringify(a0)); rollDay(a);
    const dis = disabledChain(act.chain); if (dis) return dis;
    const c = chainById(act.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
    const out = v => ({ ok: true, dryRun: true, ...v });
    if (act.type === 'swap') {
      const d = DEX[c.id]; if (!d) return err('NO_DEX', NO_DEX_MSG);
      const F = tokenOf(c.id, cleanText(act.from, 12)), T = tokenOf(c.id, cleanText(act.to, 12)); if (!F || !T) return err('BAD_ARG', 'Token is not on this network.');
      if (F.symbol === T.symbol) return err('BAD_ARG', 'Pick two different tokens.');
      const s = amountStr(act.amount, F.decimals); if (!s) return err('BAD_ARG', 'Amount must be above zero.');
      if (badSlip(act.slippageBps)) return err('BAD_ARG', 'slippageBps: a whole number of basis points, 1 to 10000 (50 = 0.5 %).');
      const norm = swapNorm(a, c, F, T, s, { source: act.source ? 'dry run' : null, slippageBps: act.slippageBps });
      const v0 = swapRail(a, norm, c); if (v0) return out({ verdict: 'refused', ...v0 });
      let R; try { R = await swapRails(a, norm, c, F, T, { dry: true }); } catch (e) { return err('RPC', 'The network did not answer, so the quote could not be checked. Nothing was sent.'); }
      if (R.refuse) { const { drawdown, deviationPct: dv, ...rv } = R.refuse; return out({ verdict: 'refused', ...(R.q ? { usd: R.q.usd } : {}), ...rv, message: rv.code === 'NO_QUOTE' ? 'No quote for this pair and amount. Nothing would be swapped.' : rv.message }); }
      const q = R.q;
      if (q.usd > a.approveAbove + 1e-9) return out({ verdict: 'needs_approval', usd: q.usd, rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: 'Above ' + a.approveAbove + ' USD: would wait for your approval.' });
      return out({ verdict: 'allowed', usd: q.usd, message: 'Passes all five rails.' });
    }
    const asset = act.asset || 'USDC'; if (asset !== 'USDC') return err('BAD_ARG', 'Agents pay in USDC in this version.');
    const t = agentUsdc(c) || { decimals: 6 }, s = amountStr(act.amount, t.decimals); if (!s) return err('BAD_ARG', 'Amount must be above zero.');
    const v = railCheck(a, { type: 'pay', chain: c.id, asset, amount: Number(s), usd: Number(s), to: act.to, source: act.source ? 'dry run' : null });
    const { v: verdict, ...rest } = v;
    return out({ verdict, usd: Number(s), ...rest, message: rest.message || 'Passes all five rails.' });
  }
  // sample agent run for the chat ("Watch a test agent"): see simulateAgent above. Pure: works only on the objects built here.
  function simulateAgentOf(config, payments) {
    const c0 = config && typeof config === 'object' ? config : {}, D = SIM_AGENT;
    const lim = (v, d, off) => { if (v === undefined || v === '') return d; if (v === null && off) return null; const n = Number(v); return Number.isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : undefined; };
    const dailyLine = lim(c0.dailyLine, D.dailyLine), perTxLimit = lim(c0.perTxLimit, D.perTxLimit, true), approveAbove = lim(c0.approveAbove, D.approveAbove);
    if (dailyLine === undefined || perTxLimit === undefined || approveAbove === undefined) return err('BAD_ARG', 'Daily line, per-payment limit and ask-above: numbers above 0, up to 100000.');
    const c = chainById(c0.chain || D.chain) || chainById(D.chain) || CHAINS.find(x => !x.testnet) || CHAINS[0];
    const name = clean(c0.name, 24) || D.name, label = clean(c0.allowLabel, 24) || D.allowLabel;
    const list = (Array.isArray(payments) && payments.length ? payments : SIM_PAYMENTS).slice(0, 12);
    if (list.some(p => !p || !(Number(p.amount) > 0) || Number(p.amount) > 1e6)) return err('BAD_ARG', 'Each sample payment needs an amount above 0.');
    const a = { id: 'sim', name, killed: false, paused: false, pausedBy: null, accessUntil: null, hours: null, chains: [c.id], allowlist: [{ chain: c.id, address: SIM_ALLOWED, label }],
      requireSource: true, dailyLine, perTxLimit, weekLine: null, monthLine: null, approveAbove, spentToday: 0, spentWeek: 0, spentMonth: 0 };
    rollDay(a);
    const states = (v, rail) => { if (v === 'allowed') return RAIL_ORDER.map(() => 'pass'); if (v === 'needs_approval') return ['pass', 'pass', 'pass', 'pass', 'wait']; const k = RAIL_ORDER.indexOf(rail); return RAIL_ORDER.map((r, j) => (j < k ? 'pass' : j === k ? 'fail' : 'skip')); };
    const steps = list.map((p, i) => {
      const amount = Math.round(Number(p.amount) * 1e6) / 1e6, known = p.to !== 'unknown', before = a.spentToday;
      const v = railCheck(a, { type: 'pay', chain: c.id, asset: 'USDC', amount, usd: amount, to: known ? SIM_ALLOWED : SIM_UNKNOWN, source: 'simulation' });
      const s = { n: i + 1, what: clean(p.what, 40) || (known ? 'Payment to ' + label : 'Payment to an unknown address'), amount, to: known ? 'allowed' : 'unknown', toLabel: known ? label + ' (on the allowed list)' : 'an unknown address',
        verdict: v.v, rail: v.rail || null, code: v.code || null, message: (v.message || 'Passes all five rails.').replace(/ Nothing was paid\./, ''), states: states(v.v, v.rail), spentBefore: before };
      if (v.v === 'allowed') addSpend(a, amount);
      else if (v.v === 'needs_approval') {
        if (p.approve === false) { s.approved = false; s.result = 'cancelled'; }
        else { const again = budgetRail(a, amount, 'paid', false); if (again) { s.approved = false; s.result = 'refused on approval'; s.code = again.code; s.message = again.message.replace(/ Nothing was paid\./, ''); } else { s.approved = true; s.result = 'approved in simulation'; addSpend(a, amount); } }
      }
      s.spentAfter = a.spentToday;
      return s;
    });
    return { ok: true, simulation: true, sent: false, agent: { name, chain: c.id, chainName: c.name, dailyLine, perTxLimit, approveAbove, allowLabel: label }, steps,
      payments: list.map(p => ({ amount: Number(p.amount), to: p.to === 'unknown' ? 'unknown' : 'allowed', what: clean(p.what, 40) || null, approve: p.approve !== false })) };
  }
  // error for the agent: unknown outcome comes with hash and receipt (the limit is already counted), anything else is code and text
  const outErr = r => (r.code === 'UNCERTAIN' || r.code === 'PENDING_UNKNOWN' ? { ok: false, code: r.code, message: r.message, hash: r.hash || null, ...(r.receiptId ? { receiptId: r.receiptId, receipt: r.receipt } : {}) } : { ok: false, code: r.code, message: r.message });
  async function needUnlockedQuiet() { if (!S.vault) return err('NO_WALLET', 'Tide Wallet is not set up yet.'); if (!(await restore())) return err('LOCKED', 'Tide Wallet is locked. Ask the owner to unlock it.'); return null; }

  async function proposeFor(a, act, origin) {                          // shared path: panel (origin = null) and agent sites
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    const dis = disabledChain(act.chain); if (dis) return dis;
    const c = chainById(act.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
    const asset = act.asset || 'USDC'; if (asset !== 'USDC') return err('BAD_ARG', 'Agents pay in USDC in this version.');
    const t = agentUsdc(c) || { decimals: 6 }; const s = amountStr(act.amount, t.decimals); if (!s) return err('BAD_ARG', 'Amount must be above zero.');
    const norm = { type: 'pay', chain: c.id, asset, amount: Number(s), usd: Number(s), to: act.to, source: clean(act.source, 60) || null, what: clean(act.what, 60) || null };
    const v = railCheck(a, norm);
    if (v.v === 'refused') {
      countRefusal(a, v.rail); await save('agents');
      await pushActivity({ kind: 'agent', title: a.name + ' was stopped', detail: (norm.what || 'payment') + ' · ' + v.rail + ' · ' + v.message + (origin ? ' · from ' + origin : ''), usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code, amount: norm.amount, sym: 'USDC', net: norm.chain });
      emit('agent', { id: a.id, event: 'refused' }); return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: v.message };
    }
    if (v.v === 'needs_approval') {
      const ap = { id: uid('ap'), agentId: a.id, agent: a.name, origin: origin || null, action: norm, createdAt: now(), expiresAt: now() + lockSecOf(a) * 1000, status: 'pending' };
      S.approvals.unshift(ap); if (S.approvals.length > 100) S.approvals.length = 100; await save('approvals');
      await pushActivity({ kind: 'agent', title: a.name + ' asks for approval', detail: norm.amount + ' USDC · lighthouse', usd: 0, status: 'pending', agentId: a.id, rail: 'lighthouse', code: 'NEEDS_APPROVAL', amount: norm.amount, sym: 'USDC', net: norm.chain, approvalId: ap.id });
      emit('approval', { id: ap.id, status: 'pending', kind: 'approval' });
      return { ok: true, verdict: 'needs_approval', rail: 'lighthouse', approvalId: ap.id, expiresAt: ap.expiresAt, message: v.message };
    }
    // refused/funds only when money is really short; BUSY and network failure are not rail refusals, the agent should retry
    return guard(async () => { let r; try { r = await pay(a, norm, null); } catch (e) { const k = classifyRpcError(e, 'paid'); r = err(k.code, k.message); } return r.ok ? { ok: true, verdict: 'allowed', receiptId: r.receipt.id, receipt: r.receipt } : r.code === 'FUNDS' ? { ok: false, verdict: 'refused', rail: 'funds', code: r.code, message: r.message } : outErr(r); });
  }
  // ---------- prices (getPrices): 60 s cache, one fetch at a time; network errors mean no price, not an error for the whole answer ----------
  const refPrices = opts.refPrices && typeof opts.refPrices === 'object' ? opts.refPrices : null;
  let priceCache = null, priceAt = 0, pricePending = null;
  // DefiLlama: only if the host provided a fetch function (bg.js: fetch; demo: local samples). Without it mainnets work as before (peg / pool).
  const priceFetch = typeof opts.priceFetch === 'function' ? opts.priceFetch : null;
  let llamaMem = null;                                                     // { at, coins, stale }
  async function llamaJson(url) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), LLAMA_TIMEOUT);
    try {
      // no cookies and no Referer: the request holds only the registry coin list
      const r = await priceFetch(url, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: ctl.signal });
      if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status));
      const txt = await r.text(); if (txt.length > 2e6) throw new Error('too large');
      return JSON.parse(txt);
    } finally { clearTimeout(tm); }
  }
  async function llamaData() {
    if (!priceFetch) return null;
    const t = now();
    if (llamaMem && !llamaMem.stale && t - llamaMem.at < LLAMA_TTL) return llamaMem;
    try {
      const coins = {};
      for (const u of llamaUrls(llamaCoins())) {
        const [pj, cj] = await Promise.all([llamaJson(u.prices), llamaJson(u.pct).catch(() => null)]);   // without 24h the price is still there
        Object.assign(coins, parseLlama(pj, cj, t));
      }
      if (!Object.keys(coins).length) throw new Error('empty');
      llamaMem = { at: t, coins, stale: false };
      S.llamaLast = { at: t, coins }; await save('llama');
    } catch (e) {
      llamaMem = S.llamaLast ? { at: S.llamaLast.at, coins: S.llamaLast.coins, stale: true } : null;   // last known or nothing ("—")
    }
    return llamaMem;
  }
  // ---- price chart: DefiLlama /chart, one request per coin + range, cached; failure = last good chart (stale) or ok:false ----
  const chartMem = new Map(), chartPending = new Map();
  async function priceChart(i) {
    const c = LIVE_CHAINS.find(x => x.id === i.chain) || null; if (!c) return err('BAD_ARG', 'Unknown network.');
    const t = (TOKENS[c.id] || []).find(x => x.symbol === i.symbol); if (!t) return err('BAD_ARG', 'Unknown token on ' + c.name + '.');
    const range = String(i.range || '1D'); if (!Object.hasOwn(CHART_RANGES, range)) return err('BAD_ARG', 'Range: 1D, 1W, 1M, 3M, 1Y or All.');
    if (c.testnet) return err('TESTNET', 'No chart on test networks.');
    const coin = llamaCoin(c, t); if (!coin || !priceFetch) return err('NO_CHART', 'No price chart for ' + t.symbol + ' on ' + c.name + '.');
    const key = coin.toLowerCase() + '|' + range, tn = now(), m = chartMem.get(key), plan = chartPlan(range, tn);
    const view = (x, stale) => ({ ok: true, chain: c.id, symbol: t.symbol, range, points: x.points.map(p => [p[0], p[1]]), from: x.points[0][0], to: x.points[x.points.length - 1][0], source: 'DefiLlama', at: x.at, ...(stale ? { stale: true } : {}) });
    if (m && tn - m.at < plan.ttl) return view(m, false);
    if (!chartPending.has(key)) chartPending.set(key, (async () => {
      try {
        const pts = parseChart(await llamaJson(chartUrl(coin, plan)), coin); if (!pts) throw new Error('empty');
        const x = { at: tn, points: pts }; chartMem.delete(key); chartMem.set(key, x);
        while (chartMem.size > CHART_MEM_MAX) chartMem.delete(chartMem.keys().next().value);
        return view(x, false);
      } catch (e) {
        const old = chartMem.get(key); if (old) return view(old, true);
        return err('RPC', 'Chart unavailable: DefiLlama did not answer.');
      } finally { chartPending.delete(key); }
    })());
    return chartPending.get(key);
  }
  async function poolPrice(c, t) {
    const d = DEX[c.id], U = tokenOf(c.id, 'USDC'); if (!d || !U) return { usd: null, why: 'no_pool' };
    const pc = rpcFor(c), tin = t.native ? d.weth : t.address, big = 10n ** BigInt(t.decimals) / 100n, small = big / 10n;
    if (small <= 0n) return { usd: null, why: 'no_pool' };
    const [a, b] = await Promise.all([bestQuote(pc, d, tin, U.address, big), bestQuote(pc, d, tin, U.address, small)]);
    if (!a || !b) return { usd: null, why: 'no_pool' };
    return priceSane(t.symbol, fmt(a.out, U.decimals) / 0.01, fmt(b.out, U.decimals) / 0.001);
  }
  async function fetchPrices() {
    const t = now(), out = {}; let histChanged = false;
    const LD = CHAINS.some(c => !c.testnet) ? await llamaData() : null;   // one batch for all mainnets; testnets do not touch it
    await Promise.all(LIVE_CHAINS.map(async c => {
      const m = out[c.id] = {};
      await Promise.all((TOKENS[c.id] || []).map(async tk => {
        const ref = refPrices && refPrices[tk.symbol];
        const lc = LD ? llamaCoin(c, tk) : null, L = lc ? LD.coins[lc.toLowerCase()] : null, lv = L ? llamaSane(tk.symbol, L.usd, L.conf) : null;
        const llama = () => ({ usd: lv.usd, ch24: L.ch24, src: 'llama', at: L.ts, stale: !!LD.stale });
        if (tk.usd) {                                                        // official stablecoin: 1 USD until DefiLlama sees a depeg > 2 %
          if (lv && lv.usd != null && Math.abs(lv.usd / tk.usd - 1) > DEPEG) { m[tk.symbol] = { ...llama(), depeg: true }; return; }
          m[tk.symbol] = { usd: tk.usd, ch24: lv && lv.usd != null ? L.ch24 : null, src: 'peg' }; return;
        }
        if (lv && lv.usd != null) { m[tk.symbol] = llama(); return; }
        if (ref && Number.isFinite(ref.usd) && ref.usd > 0) { m[tk.symbol] = { usd: ref.usd, ch24: Number.isFinite(ref.ch24) ? ref.ch24 : null, src: 'ref' }; return; }
        if (tk.official && typeof opts.tidePrice === 'function') {            // 0.3.0: the official TIDE, priced by our server from Pons (no 24h change: launch-day prices jump)
          let tp = null; try { tp = await opts.tidePrice(); } catch (e) { /* no price */ }
          if (tp && String(tp.token).toLowerCase() === String(tk.address).toLowerCase() && Number.isFinite(tp.usd) && tp.usd > 0) { m[tk.symbol] = { usd: tp.usd, ch24: null, src: 'pons', at: tp.at, stale: !!tp.stale }; return; }
        }
        if (!c.testnet && !tk.native) { m[tk.symbol] = { usd: null, ch24: null, src: null, why: lv ? lv.why : 'no_price' }; return; }   // mainnet: the pool is queried only for the native coin
        let r; try { r = await poolPrice(c, tk); } catch (e) { m[tk.symbol] = { usd: null, ch24: null, src: null, why: 'rpc' }; return; }
        if (r.usd == null) { m[tk.symbol] = { usd: null, ch24: null, src: null, why: r.why }; return; }
        const key = c.id + ':' + tk.symbol, h = (S.priceHist[key] || []).filter(x => t - x[0] <= HIST_KEEP);
        if (!h.length || t - h[h.length - 1][0] >= HIST_STEP) { h.push([t, r.usd]); histChanged = true; }
        S.priceHist[key] = h.slice(-40);
        m[tk.symbol] = { usd: r.usd, ch24: change24(h, r.usd, t), src: 'pool' };
      }));
    }));
    if (histChanged) await save('prices');
    return { ok: true, at: t, prices: out };
  }
  // ---------- swap (Uniswap v3 directly; aggregator on main networks) ----------
  // null = no pool or it gives nothing (NO_QUOTE). If no fee tier answered because of the network, throw: that is RPC, not a rail refusal.
  async function bestQuote(pc, d, tin, tout, raw) {
    let netErr = null;
    const tries = await Promise.all(d.fees.map(fee => pc.simulateContract({ address: d.quoter, abi: QUOTER_ABI, functionName: 'quoteExactInputSingle', args: [{ tokenIn: tin, tokenOut: tout, amountIn: raw, fee, sqrtPriceLimitX96: 0n }] })
      .then(r => ({ fee, out: r.result[0] }), e => { if (classifyRpcError(e).network) netErr = e; return null; })));
    const ok = tries.filter(x => x && x.out > 0n).sort((a, b) => (b.out > a.out ? 1 : b.out < a.out ? -1 : 0));
    if (!ok.length && netErr && tries.every(x => !x)) throw netErr;
    return ok[0] || null;
  }
  function swapCall(d, tin, tout, fee, user, raw, minOut, toNative, deadline) {
    const exact = encodeFunctionData({ abi: ROUTER_ABI, functionName: 'exactInputSingle', args: [{ tokenIn: tin, tokenOut: tout, fee, recipient: toNative ? ADDRESS_THIS : user, amountIn: raw, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }] });
    const calls = toNative ? [exact, encodeFunctionData({ abi: ROUTER_ABI, functionName: 'unwrapWETH9', args: [minOut, user] })] : [exact];
    return encodeFunctionData({ abi: ROUTER_ABI, functionName: 'multicall', args: [BigInt(deadline), calls] });
  }
  // from/to not given: take the last swap on this network, else the native coin and the next token in the list (ETH -> USDC on testnets)
  function swapPair(chain, from, to) {
    const has = x => x != null && x !== '';
    let F = has(from) ? findToken(chain, from) : null, T = has(to) ? findToken(chain, to) : null;
    if ((has(from) && !F) || (has(to) && !T)) return [null, null];            // an explicitly named token that does not exist: an error, not a silent substitution
    const list = TOKENS[chain] || [], last = lastSwapFor(chain), other = ex => list.find(t => t.symbol !== ex.symbol);
    if (!F && !T) { if (last) { F = tokenOf(chain, last.from); T = tokenOf(chain, last.to); } else { F = list[0]; T = list[1]; } }
    else if (!T) T = (last && last.to !== F.symbol && tokenOf(chain, last.to)) || other(F);
    else if (!F) F = (last && last.from !== T.symbol && tokenOf(chain, last.from)) || other(T);
    return [F || null, T || null];
  }
  async function swapQuote(i) {
    const l = await needUnlocked(); if (l) return l;
    i = i || {}; const w = wallet(i.walletId || S.active); if (!w) return err('BAD_ARG', 'Unknown account.'); if (srcOf(w).t === 'watch') return watchErr(w);
    const nc = nonEvmById(i.chain); if (nc) return err('NO_DEX', 'Swaps on ' + nc.name + ' — soon. Sending and receiving ' + nc.name + ' work now.', { reason: 'nonevm' });
    const dis = disabledChain(i.chain); if (dis) return dis;
    const c = chainById(i.chain), d = c && DEX[c.id]; if (!c) return err('BAD_ARG', 'Unknown network.'); if (!d) return err('NO_DEX', NO_DEX_MSG, { reason: 'no_dex' });
    const pair = swapPair(c.id, i.from, i.to), F = pair[0], T = pair[1]; if (!F || !T) return err('BAD_ARG', 'Token is not on this network.');
    if (F.symbol === T.symbol) return err('BAD_ARG', 'Pick two different tokens.');
    const s = amountStr(i.amount, F.decimals); if (!s) return err('BAD_ARG', 'Enter an amount above zero.');
    const slip = i.slippageBps == null ? 50 : Number(i.slippageBps); if (!(slip >= 1 && slip <= 1000)) return err('BAD_ARG', 'Slippage 1 to 1000 bps.');
    const raw = parseUnits(s, F.decimals), tin = F.native ? d.weth : F.address, tout = T.native ? d.weth : T.address, pc = rpcFor(c);
    let best, spot, fees, bal, nat, allow = 0n;
    try {
      [best, fees, bal, nat] = await Promise.all([bestQuote(pc, d, tin, tout, raw), feesOf(pc, c), balanceOf(pc, c, F, w.address), pc.getBalance({ address: w.address })]);
      if (!best) {                                                       // no pool at all, or a shallow pool: try a tiny amount to name the reason honestly
        const tiny = raw / 10000n > 0n ? raw / 10000n : 1n, probe = await bestQuote(pc, d, tin, tout, tiny);
        return probe ? err('NO_ROUTE', 'The ' + F.symbol + '/' + T.symbol + ' pool on ' + c.name + ' has too little liquidity for this amount. Try a smaller one.', { reason: 'liquidity' })
          : err('NO_ROUTE', 'No ' + d.name + ' pool for ' + F.symbol + ' → ' + T.symbol + ' on ' + c.name + '. This pair cannot be swapped directly.', { reason: 'no_pool' });
      }
      const small = raw / 1000n; spot = small > 0n ? await bestQuote(pc, d, tin, tout, small) : null;
      if (!F.native) allow = await pc.readContract({ address: F.address, abi: erc20Abi, functionName: 'allowance', args: [w.address, d.router] });
    } catch (e) { return err('RPC', (e.shortMessage || 'The network did not answer.') + ' Nothing was swapped.'); }
    const minOut = best.out * BigInt(10000 - slip) / 10000n, needsApproval = !F.native && allow < raw;
    let gas = (needsApproval ? APPROVE_GAS : 0n) + SWAP_GAS;
    if (!needsApproval && raw <= bal) {
      try { gas = await pc.estimateGas({ account: w.address, to: d.router, value: F.native ? raw : 0n, data: swapCall(d, tin, tout, best.fee, w.address, raw, minOut, !!T.native, Math.floor(now() / 1000) + 600) }); } catch (e) { /* estimate with typical gas; there will be a simulation before signing */ }
    }
    const l1 = await l1FeeOf(pc, c, swapCall(d, tin, tout, best.fee, w.address, raw, minOut, !!T.native, 0)) * (needsApproval ? 2n : 1n);
    const feeWei = gas * fees.maxFeePerGas + l1, receive = fmt(best.out, T.decimals);
    let impact = 0; if (spot && spot.out > 0n) { const r1 = Number(best.out) / Number(raw), r0 = Number(spot.out) / Number(raw / 1000n); impact = Math.max(0, (1 - r1 / r0) * 100); }
    const out = { id: uid('q'), kind: 'swap', at: now(), ttlSec: 30, walletId: w.id, chain: c.id, from: F.symbol, to: T.symbol, amount: Number(s),
      rate: receive / Number(s), receive, receiveMin: fmt(minOut, T.decimals), receiveUsd: T.usd ? receive * T.usd : 0, valueUsd: F.usd ? Number(s) * F.usd : 0, slippageBps: slip,
      priceImpactPct: Math.round(impact * 10000) / 10000, fee: { protocolUsd: 0, gasUsd: 0, totalUsd: 0, gasNative: fmt(feeWei, 18), symbol: c.symbol, poolPct: best.fee / 10000 },
      route: [{ name: d.name + ' · ' + (best.fee / 10000) + '% pool', share: 100 }], needsApproval, mainnet: !c.testnet, warnings: c.testnet ? ['Test pool: its price is not a market price.'] : [], errors: [] };
    if (raw > bal) out.errors.push('Not enough ' + F.symbol + '.');
    else if ((F.native ? raw + feeWei : feeWei) > nat) out.errors.push('Not enough ' + coinWord(c) + ' on ' + c.name + ' for the network fee.');
    if (impact > 1) out.warnings.unshift('Large price impact.');
    quotes[out.id] = { ...out, raw, minOut, feeTier: best.fee, tin, tout, toNative: !!T.native, fromNative: !!F.native, token: F };
    return out;
  }
  async function swapExecute(quoteId) {
    const l = await needUnlocked(); if (l) return l;
    return guard(async () => {
      const Q = quotes[quoteId]; if (!Q || Q.kind !== 'swap') return err('BAD_ARG', 'Unknown quote. Ask for a new one.');
      if (Q.errors.length) return err('BAD_ARG', Q.errors[0]);
      if (now() - Q.at > Q.ttlSec * 1000) { delete quotes[quoteId]; return err('QUOTE_EXPIRED', 'Quote expired. Ask for a new one.'); }
      delete quotes[quoteId];
      const c = chainById(Q.chain), w = wallet(Q.walletId); let acc; try { acc = await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);
      const r = await doSwap(c, acc, Q, 'swap'); if (!r.ok) return r;
      const hash = r.hash;
      const a = await pushActivity({ kind: 'swap', from: Q.from, to: Q.to, title: (r.unknown ? 'Swap ' : 'Swapped ') + Q.from + ' to ' + Q.to + (r.unknown ? ': status unknown' : ''), detail: Q.amount + ' ' + Q.from + ' to about ' + Q.receive + ' ' + Q.to + ' (at least ' + Q.receiveMin + ') on ' + c.name, usd: Q.valueUsd || Q.receiveUsd, status: r.unknown ? 'unknown' : 'pending', hash, chain: c.id, walletId: w.id, amount: Number(Q.amount),
        received: Number(Q.receive), receiveMin: Number(Q.receiveMin), fromAddr: w.address, feeEst: Q.fee && Q.fee.gasNative != null ? Number(Q.fee.gasNative) : null, feeSymbol: c.symbol });
      if (r.unknown) await noteInflight(hash, { actId: a.id });
      watch(c, hash, a.id);
      if (r.unknown) return err('UNCERTAIN', UNCERTAIN_MSG, { hash });
      try { await recordSwap(Q.chain, Q.from, Q.to); } catch (e) { /* the pair was not saved: the swap is not cancelled by this */ }
      return { ok: true, hash, sent: Q.amount, received: Q.receive, fee: Q.fee };
    });
  }
  // shared swap send (owner and agent): router approval for exactly the amount, simulation, signing.
  // Q: { token, raw, tin, tout, feeTier, minOut, toNative, fromNative, from, amount }
  async function doSwap(c, acc, Q, kind, agentId, ctx) {
      const d = DEX[c.id], pc = await checkedClient(c);
      const fees = await feesOf(pc, c), feeOf = gas => ({ gas, gasPrice: fees.gasPrice, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas });
      if (!Q.fromNative) {                                                // router approval for exactly this amount, not unlimited
        const allow = await pc.readContract({ address: Q.token.address, abi: erc20Abi, functionName: 'allowance', args: [acc.address, d.router] });
        if (allow < Q.raw) {
          const data = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [d.router, Q.raw] });
          const gas = await pc.estimateGas({ account: acc.address, to: Q.token.address, data });
          const as = await send(c, acc, { tx: { to: Q.token.address, value: 0n, data }, ...feeOf(gas) }, null, { kind: 'approve', agentId: agentId || null }), ah = as.hash;
          const who = agentId ? { agentId, swap: true } : { walletId: (S.accounts.find(w => w.address === acc.address) || {}).id || S.active };
          if (as.unknown) {                                               // router approval: outcome unknown, so the swap itself is not signed
            const aa = await pushActivity({ kind, title: 'Allow ' + Q.from + ' for the swap: status unknown', detail: Q.amount + ' ' + Q.from + ' · ' + d.name + ' router on ' + c.name + ' · the swap itself was not sent', usd: 0, status: 'unknown', hash: ah, chain: c.id, ...who });
            await noteInflight(ah, { actId: aa.id }); watch(c, ah, aa.id);
            return err('UNCERTAIN', 'The network did not confirm whether the approval for the swap was sent. The swap itself was not sent. Check the activity before trying again.', { hash: ah });
          }
          const ar = await pc.waitForTransactionReceipt({ hash: ah, timeout: 120000 });
          await pushActivity({ kind, title: 'Allowed ' + Q.from + ' for the swap', detail: Q.amount + ' ' + Q.from + ' · ' + d.name + ' router on ' + c.name, usd: 0, status: ar.status === 'success' ? 'done' : 'failed', hash: ah, chain: c.id, ...who });
          if (ar.status !== 'success') return err('FAILED', 'The approval failed on the network. Nothing was swapped.');
        }
      }
      const data = swapCall(d, Q.tin, Q.tout, Q.feeTier, acc.address, Q.raw, Q.minOut, Q.toNative, Math.floor(now() / 1000) + 600) + (kind === 'agent' ? ERC8021_SUFFIX : '');
      const value = Q.fromNative ? Q.raw : 0n;
      let gas;                                                            // simulation before signing: the price moved beyond tolerance -> nothing is signed
      try { gas = await pc.estimateGas({ account: acc.address, to: d.router, value, data }); }
      catch (e) {                                                         // insufficient funds and network failure are not slippage
        const k = classifyRpcError(e, 'swapped'); if (k.code === 'FUNDS' || k.code === 'NONCE' || k.network) return err(k.code, k.message);
        return err('SLIPPAGE', 'Price moved past the slippage limit. Nothing was swapped.');
      }
      const r = await send(c, acc, { tx: { to: d.router, value, data }, ...feeOf(gas + gas / 5n) }, null, { kind: kind === 'agent' ? 'agent_swap' : 'swap', ...(ctx || {}) });
      return { ok: true, hash: r.hash, unknown: r.unknown };
  }

  // ---------- agent swap: rails + send, all under guard() ----------
  // Swap rail order (for tide_swap, a plan step and an order alike: one pipeline):
  //   <switch> KILLED / EXPIRED / DRAWDOWN_STOP (flag and drawdown check) / PAUSED / OUTSIDE_HOURS / COOLDOWN
  //   -> <chart> NOT_ALLOWED / TOKEN_NOT_ALLOWED / PAIR_NOT_ALLOWED
  //   -> <sounding> NO_SOURCE / SLIPPAGE_LIMIT / NO_QUOTE / PRICE_DEVIATION / NO_REF_PRICE
  //   -> <buoy> PER_TX_LIMIT / LINE_REACHED / WEEK_LINE_REACHED / MONTH_LINE_REACHED / TRADE_VOLUME_REACHED / POSITION_LIMIT
  //   -> <lighthouse> NEEDS_APPROVAL (plan step and order: the owner's approval was already given once for the whole plan / order)
  // quote and USD value of the input: USDC = 1:1; otherwise the input is quoted in USDC by the same quoter
  async function agentQuote(c, F, T, raw, slip) {
    const d = DEX[c.id], pc = rpcFor(c), tin = F.native ? d.weth : F.address, tout = T.native ? d.weth : T.address;
    const best = await bestQuote(pc, d, tin, tout, raw); if (!best) return null;
    let usd;
    if (F.symbol === 'USDC') usd = fmt(raw, F.decimals);
    else if (T.symbol === 'USDC') usd = fmt(best.out, T.decimals);
    else { const U = tokenOf(c.id, 'USDC'), u = U && await bestQuote(pc, d, tin, U.address, raw); if (!u) return null; usd = fmt(u.out, U.decimals); }
    const bps = slip || AGENT_SLIP_BPS, minOut = best.out * BigInt(10000 - bps) / 10000n;
    return { best, tin, tout, usd: Math.round(usd * 1e6) / 1e6, minOut, receive: fmt(best.out, T.decimals), receiveMin: fmt(minOut, T.decimals), slippageBps: bps };
  }
  function swapRail(a, act, c) {                                          // rails before the quote: switch, chart, sounding (source, slippage)
    const sw = switchRail(a, 'swapped', true); if (sw) return sw;
    if (a.chains.indexOf(c.id) < 0) return { rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + c.id + '). Nothing was swapped.' };
    if (!a.canSwap) return { rail: 'chart', code: 'NOT_ALLOWED', message: 'Swaps are off for this agent (Can swap in its card). Nothing was swapped.' };
    const set = swapSet(a, c), out = [act.from, act.to].filter(x => set.indexOf(x) < 0);
    if (out.length) return { rail: 'chart', code: 'TOKEN_NOT_ALLOWED', message: out.join(' and ') + (out.length > 1 ? ' are' : ' is') + ' not on the swap list of this agent (' + set.join(', ') + '). Nothing was swapped.' };
    if (!pairAllowed(a.pairs, act.from, act.to)) return { rail: 'chart', code: 'PAIR_NOT_ALLOWED', message: act.from + '/' + act.to + ' is not an allowed pair for this agent (' + a.pairs.join(', ') + '). Nothing was swapped.' };
    if (!act.source) return { rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given. Nothing was swapped.' };
    if (act.slippageBps > (a.maxSlippageBps || AGENT_SLIP_BPS)) return { rail: 'sounding', code: 'SLIPPAGE_LIMIT', message: 'Asked for ' + (act.slippageBps / 100) + ' % slippage; this agent may use up to ' + ((a.maxSlippageBps || AGENT_SLIP_BPS) / 100) + ' %. Nothing was swapped.' };
    return null;
  }
  // ---- prices for trading rails: reference (peg / DefiLlama / host snapshot in the demo) and working (reference, else pool) ----
  // getPrices is not called here: it writes pool history to storage, while tide_check and dryRun write nothing.
  const STALE_REF_MS = 15 * 60000;
  async function refPriceOf(c, t) {
    if (!t) return null;
    let LD = null; if (!c.testnet) LD = await llamaData();
    const lc = LD ? llamaCoin(c, t) : null, L = lc ? LD.coins[lc.toLowerCase()] : null, lv = L ? llamaSane(t.symbol, L.usd, L.conf) : null;
    const fresh = L && !(LD.stale && now() - L.ts > STALE_REF_MS);
    if (t.usd) return lv && lv.usd != null && fresh && Math.abs(lv.usd / t.usd - 1) > DEPEG ? { usd: lv.usd, ch24: L.ch24, src: 'llama' } : { usd: t.usd, ch24: lv && lv.usd != null ? L.ch24 : 0, src: 'peg' };
    if (lv && lv.usd != null && fresh) return { usd: lv.usd, ch24: L.ch24, src: 'llama' };
    if (c.testnet && refPrices && refPrices[t.symbol] && Number.isFinite(refPrices[t.symbol].usd) && refPrices[t.symbol].usd > 0) return { usd: refPrices[t.symbol].usd, ch24: Number.isFinite(refPrices[t.symbol].ch24) ? refPrices[t.symbol].ch24 : null, src: 'ref' };
    return null;
  }
  async function markPriceOf(c, t, memo) {                                // for portfolio valuation and order triggers: reference, else pool
    const k = c.id + ':' + (t && t.symbol); if (memo && memo.has(k)) return memo.get(k);
    let v = await refPriceOf(c, t);
    if (!v && t && DEX[c.id]) { try { const r = await poolPrice(c, t); if (r.usd != null) { const h = S.priceHist[c.id + ':' + t.symbol]; v = { usd: r.usd, ch24: change24(h, r.usd, now()), src: 'pool' }; } } catch (e) { /* no price */ } }
    if (memo) memo.set(k, v); return v;
  }
  // agent portfolio: coins of its swap list on its networks, at working prices
  async function holdingsOf(a, memo, onlyChain) {
    const w = wallet(a.walletId) || wallet(S.active), out = [];
    for (const id of a.chains) {
      const c = chainById(id); if (!c || (onlyChain && id !== onlyChain)) continue;
      const toks = swapSet(a, c).map(sym => tokenOf(c.id, sym)).filter(Boolean); if (!toks.length) continue;
      const vals = await balancesOf(rpcFor(c), c, toks, w.address);
      for (let i = 0; i < toks.length; i++) {
        const t = toks[i], bal = fmt(vals[i], t.decimals), p = await markPriceOf(c, t, memo);
        out.push({ chain: c.id, sym: t.symbol, bal, price: p ? p.usd : null, ch24: p ? p.ch24 : null, usd: p ? bal * p.usd : 0, stable: !!t.usd });
      }
    }
    return out;
  }
  // drawdown stop (<switch>): the agent portfolio now vs its value at prices 24 h ago. dry = answer only, no pause
  async function drawdownRail(a, memo, dry) {
    if (a.drawdownPct == null || a.killed) return null;
    const dd = drawdownOf(await holdingsOf(a, memo));
    if (!(dd.before > 0) || dd.dropPct < a.drawdownPct) return null;
    const v = { rail: 'switch', code: 'DRAWDOWN_STOP', message: 'Drawdown stop: the agent portfolio fell ' + dd.dropPct + ' % in 24 h (' + dd.before + ' → ' + dd.now + ' USD; stop at ' + a.drawdownPct + ' %). The agent is paused until you turn it on. Nothing was swapped.', drawdown: dd };
    if (!dry) await tripDrawdown(a, dd);
    return v;
  }
  async function tripDrawdown(a, dd) {
    if (a.paused && a.pausedBy === 'drawdown') return;
    a.paused = true; a.pausedBy = 'drawdown'; a.drawdownHit = dd.dropPct; a.drawdownBase = { now: dd.now, before: dd.before, at: now() };
    S.approvals.forEach(x => { if (x.agentId === a.id && x.status === 'pending') { x.status = 'cancelled'; emit('approval', { id: x.id, status: 'cancelled' }); } });
    await save('agents', 'approvals');
    await pushActivity({ kind: 'agent', trade: true, title: a.name + ': drawdown stop', detail: 'The coins this agent trades fell ' + dd.dropPct + ' % in 24 h (' + dd.before + ' → ' + dd.now + ' USD, stop at ' + a.drawdownPct + ' %). The agent paused itself; plans and orders wait until you turn it on.', usd: 0, status: 'refused', agentId: a.id, rail: 'switch', code: 'DRAWDOWN_STOP' });
    emit('agent', { id: a.id, event: 'drawdown', dropPct: dd.dropPct });
  }
  // skewed pool protection (<sounding>): quote rate vs reference price
  async function deviationRail(a, c, F, T, q, amount) {
    const [pF, pT] = await Promise.all([refPriceOf(c, F), refPriceOf(c, T)]);
    if (!pF || !pT) {
      if (!refuseWithoutRef(a.noRefPrice, c.testnet)) return null;
      return { rail: 'sounding', code: 'NO_REF_PRICE', message: 'No DefiLlama price for ' + (!pF ? F.symbol : T.symbol) + ' on ' + c.name + ', so the pool price cannot be checked. Nothing was swapped.' };
    }
    const d = deviationPct(q.receive / amount, pF.usd, pT.usd);
    if (d == null || d <= a.deviationPct + 1e-9) return null;
    return { rail: 'sounding', code: 'PRICE_DEVIATION', message: 'The pool quote is ' + (Math.round(d * 100) / 100) + ' % away from the DefiLlama price (guard ' + a.deviationPct + ' %). Nothing was swapped.', deviationPct: Math.round(d * 100) / 100 };
  }
  // position limit (<buoy>): share of coin T in the agent portfolio after the trade
  async function positionRail(a, c, T, q, memo) {
    if (a.positionLimitPct == null || T.usd) return null;                   // stablecoins (USDC) are not limited: exiting to money is always allowed
    const H = await holdingsOf(a, memo), pT = (H.find(h => h.chain === c.id && h.sym === T.symbol) || {}).price || (q.receive > 0 ? q.usd / q.receive : 0);
    const total = H.reduce((s, h) => s + (h.usd || 0), 0), pos = H.filter(h => h.sym === T.symbol).reduce((s, h) => s + h.bal * (h.price || pT), 0) + q.usd;
    const pct = Math.round(pos / Math.max(total, pos) * 10000) / 100;
    if (pct <= a.positionLimitPct + 1e-9) return null;
    return { rail: 'buoy', code: 'POSITION_LIMIT', message: 'After this swap ' + T.symbol + ' would be ' + pct + ' % of the agent portfolio (limit ' + a.positionLimitPct + ' %). Nothing was swapped.' };
  }
  // all swap rails before the lighthouse. -> { refuse } or { q }. dry: on a copy of the agent, writes nothing
  async function swapRails(a, norm, c, F, T, o = {}) {
    const v0 = swapRail(a, norm, c); if (v0) return { refuse: v0 };
    const memo = new Map();
    const dd = await drawdownRail(a, memo, o.dry); if (dd) return { refuse: dd };
    const d = DEX[c.id]; if (!d) return { refuse: { rail: 'sounding', code: 'NO_QUOTE', message: NO_DEX_MSG + ' Nothing was swapped.' } };
    const raw = parseUnits(amountStr(norm.amount, F.decimals), F.decimals);
    const q = await agentQuote(c, F, T, raw, norm.slippageBps);
    if (!q) return { refuse: { rail: 'sounding', code: 'NO_QUOTE', message: 'No quote from the ' + d.name + ' quoter on ' + c.name + ' for this pair and amount. Nothing was swapped.' } };
    const dv = await deviationRail(a, c, F, T, q, norm.amount); if (dv) return { refuse: dv, q };
    const vb = budgetRail(a, q.usd, 'swapped') || tradeVolRail(a, q.usd, 'swapped'); if (vb) return { refuse: vb, q };
    const vp = await positionRail(a, c, T, q, memo); if (vp) return { refuse: vp, q };
    return { q };
  }
  function swapNorm(a, c, F, T, s, act) {
    const slip = act.slippageBps == null || act.slippageBps === '' ? Math.min(AGENT_SLIP_BPS, a.maxSlippageBps || AGENT_SLIP_BPS) : Number(act.slippageBps);
    return { type: 'swap', chain: c.id, from: F.symbol, to: T.symbol, asset: F.symbol, amount: Number(s), usd: 0, source: clean(act.source, 60) || null, what: clean(act.what, 60) || null, slippageBps: slip };
  }
  const badSlip = v => v != null && v !== '' && !(Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 10000);
  async function refuseSwap(a, norm, v, origin, extra) {
    countRefusal(a, v.rail); await save('agents');
    await pushActivity({ kind: 'agent', swap: true, trade: true, title: a.name + ' was stopped', detail: (norm.what || 'swap') + ' ' + norm.amount + ' ' + norm.from + ' → ' + norm.to + ' · ' + v.rail + ' · ' + v.message + (origin ? ' · from ' + origin : ''), usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code, amount: norm.amount, sym: norm.from, net: norm.chain, ...(extra || {}) });
    emit('agent', { id: a.id, event: 'refused', rail: v.rail, code: v.code }); return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: v.message };
  }
  async function swapFor(a, act, origin) {
    const dis = disabledChain(act.chain); if (dis) return dis;
    const c = chainById(act.chain); if (!c) return err('BAD_ARG', 'Unknown network.');
    const has = x => x != null && String(x).trim() !== '';
    if (!has(act.from) || !has(act.to)) return err('BAD_ARG', 'Give both tokens: from and to.');
    const F = tokenOf(c.id, cleanText(act.from, 12)), T = tokenOf(c.id, cleanText(act.to, 12)); if (!F || !T) return err('BAD_ARG', 'Token is not on this network.');
    if (F.symbol === T.symbol) return err('BAD_ARG', 'Pick two different tokens.');
    const s = amountStr(act.amount, F.decimals); if (!s) return err('BAD_ARG', 'Amount must be above zero.');
    if (badSlip(act.slippageBps)) return err('BAD_ARG', 'slippageBps: a whole number of basis points, 1 to 10000 (50 = 0.5 %).');
    return guard(async () => {
      rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
      const norm = swapNorm(a, c, F, T, s, act);
      const R = await swapRails(a, norm, c, F, T);
      if (R.refuse) return refuseSwap(a, norm, R.refuse, origin);
      const q = R.q; norm.usd = q.usd; norm.receive = q.receive; norm.minOut = q.receiveMin;
      const r2 = x => Math.round(x * 100) / 100;
      if (norm.usd > a.approveAbove + 1e-9) {
        const ap = { id: uid('ap'), agentId: a.id, agent: a.name, origin: origin || null, action: norm, createdAt: now(), expiresAt: now() + lockSecOf(a) * 1000, status: 'pending' };
        S.approvals.unshift(ap); if (S.approvals.length > 100) S.approvals.length = 100; await save('approvals');
        await pushActivity({ kind: 'agent', swap: true, title: a.name + ' asks for approval', detail: 'swap ' + norm.amount + ' ' + norm.from + ' → ' + norm.to + ' (about ' + r2(norm.usd) + ' USD) · lighthouse', usd: 0, status: 'pending', agentId: a.id, rail: 'lighthouse', code: 'NEEDS_APPROVAL', amount: norm.amount, sym: norm.from, net: norm.chain, approvalId: ap.id });
        emit('approval', { id: ap.id, status: 'pending', kind: 'approval' });
        return { ok: true, verdict: 'needs_approval', rail: 'lighthouse', approvalId: ap.id, expiresAt: ap.expiresAt, message: 'Above ' + a.approveAbove + ' USD: waits for your approval.' };
      }
      let r; try { r = await agentSwapSend(a, norm, null, q); } catch (e) { const k = classifyRpcError(e, 'swapped'); r = err(k.code, k.message); }
      return r.ok ? { ok: true, verdict: 'allowed', receiptId: r.receipt.id, receipt: r.receipt } : r.code === 'FUNDS' ? { ok: false, verdict: 'refused', rail: 'funds', code: r.code, message: r.message } : outErr(r);
    });
  }
  // a real agent swap from its wallet. q: quote from the rail check; after waiting for the owner (approvalId) we quote again
  // and check the rate against the reference price once more (PRICE_DEVIATION). x: { planId, orderId, stepKey, stepId }, a plan step or order
  async function agentSwapSend(a, act, approvalId, q, x) {
    x = x || {};
    const c = chainById(act.chain), F = tokenOf(c.id, act.from), T = tokenOf(c.id, act.to), w = wallet(a.walletId) || wallet(S.active);
    let acc; try { acc = x.acc || await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);   // x.acc: account from the trading session lease
    if (!F || !T) return err('BAD_ARG', 'Token is not on this network. Nothing was swapped.');
    const bl = await inflightBlock(c, acc.address); if (bl) return bl;    // the previous signature from this account is not settled yet
    const raw = parseUnits(amountStr(act.amount, F.decimals), F.decimals), pc = rpcFor(c);
    if (!q) {
      q = await agentQuote(c, F, T, raw, act.slippageBps); if (!q) return err('NO_QUOTE', 'No quote for this pair and amount now. Nothing was swapped.');
      const dv = await deviationRail(a, c, F, T, q, act.amount); if (dv) return err(dv.code, dv.message);
    }
    // funds before sending: input + gas (router approval if needed, and the swap itself) with a 20 % margin on maxFeePerGas
    let bal, nat, fees, allow = 0n;
    try { [bal, nat, fees, allow] = await Promise.all([balanceOf(pc, c, F, acc.address), pc.getBalance({ address: acc.address }), feesOf(pc, c), F.native ? 0n : pc.readContract({ address: F.address, abi: erc20Abi, functionName: 'allowance', args: [acc.address, DEX[c.id].router] })]); }
    catch (e) { return err('RPC', 'The network did not answer. Nothing was swapped.'); }
    if (raw > bal) return err('FUNDS', 'Not enough ' + F.symbol + '. Nothing was swapped.');
    const feeWei = ((!F.native && allow < raw ? APPROVE_GAS : 0n) + SWAP_GAS) * fees.maxFeePerGas * 12n / 10n;
    if ((F.native ? raw : 0n) + feeWei + await l1FeeOf(pc, c, '0x' + '00'.repeat(500)) > nat) return err('FUNDS', 'Not enough ' + coinWord(c) + ' for the network fee. Nothing was swapped.');
    const usd = approvalId ? act.usd : q.usd;
    const r = await doSwap(c, acc, { token: F, raw, tin: q.tin, tout: q.tout, feeTier: q.best.fee, minOut: q.minOut, toNative: !!T.native, fromNative: !!F.native, from: F.symbol, amount: act.amount }, 'agent', a.id,
      { agentId: a.id, approvalId: approvalId || null, planId: x.planId || null, orderId: x.orderId || null, usd, trade: true });
    if (!r.ok) return r;
    const hash = r.hash, unknown = !!r.unknown;
    // outcome unknown: limits are counted right away (the safe side); settling gives them back if the transaction certainly did not go out
    addSpend(a, usd); a.tradeToday = Math.round(((a.tradeToday || 0) + usd) * 1e6) / 1e6; a.lastTradeAt = now(); await save('agents');
    const rc = { id: uid('rc'), ts: now(), agentId: a.id, agent: a.name, kind: 'swap', chain: c.id, asset: F.symbol, amount: act.amount, from: F.symbol, to: T.symbol, receive: q.receive, minOut: q.receiveMin, slippageBps: q.slippageBps || AGENT_SLIP_BPS, usd, source: act.source, approvalId: approvalId || null, hash,
      ...(unknown ? { status: 'unknown' } : {}), ...(x.planId ? { planId: x.planId } : {}), ...(x.orderId ? { orderId: x.orderId } : {}) };
    S.receipts.unshift(rc); if (S.receipts.length > 500) S.receipts.length = 500; await save('receipts');
    const ac = await pushActivity({ kind: 'agent', swap: true, trade: true, from: F.symbol, to: T.symbol, title: a.name + (unknown ? ' swap ' : ' swapped ') + act.amount + ' ' + F.symbol + ' → ' + T.symbol + (unknown ? ': status unknown' : ''), detail: 'at least ' + Number(q.receiveMin.toPrecision(6)) + ' ' + T.symbol + ' · ' + (act.what || 'swap') + ' on ' + c.name + (unknown ? ' · counted on the lines until the wallet finds out' : ''), usd, status: unknown ? 'unknown' : 'pending', agentId: a.id, receiptId: rc.id, hash, chain: c.id, amount: Number(act.amount), received: Number(q.receive), receiveMin: Number(q.receiveMin), fromAddr: acc.address, feeSymbol: c.symbol, ...(x.planId ? { planId: x.planId } : {}), ...(x.orderId ? { orderId: x.orderId } : {}) });
    if (unknown) await noteInflight(hash, { actId: ac.id, receiptId: rc.id, counted: true, day: a.day, week: a.week, month: a.month });
    const st = approvalId ? stepper(approvalId, a, c) : x.stepKey ? stepper(x.stepId, a, c, x.stepKey) : null; if (st) { st('signed'); st(unknown ? 'unknown' : 'broadcast', { hash }); }
    watch(c, hash, ac.id, st); emit('agent', { id: a.id, event: 'spent' });
    return unknown ? err('UNCERTAIN', UNCERTAIN_MSG, { hash, receiptId: rc.id, receipt: rc }) : { ok: true, receipt: rc };
  }

  // ---------- strategies (plans) and orders: one owner approval, each step goes through all rails ----------
  // Executed by tradeTick (bg.js: chrome.alarms once a minute). Works only while the browser is open and the wallet is unlocked
  // (keys only in session memory). Missed runs (browser closed, wallet locked) are caught up ONCE, the rest are skipped.
  const planOf = id => S.plans.find(x => x.id === id) || null, orderOf = id => S.orders.find(x => x.id === id) || null;
  const OPEN = new Set(['pending', 'active', 'paused']);
  // end of trading for an agent or for all: kill -> cancelled; panic -> pending approvals cancelled, running ones paused
  function endTrading(pred, how, why) {
    let plans = 0, orders = 0;
    for (const list of [S.plans, S.orders]) for (const x of list) {
      if (!pred(x) || !OPEN.has(x.status)) continue;
      const was = x.status;
      if (how === 'panic') { if (was === 'paused') continue; x.status = was === 'pending' ? 'cancelled' : 'paused'; x.pausedBy = 'panic'; }
      else { x.status = 'cancelled'; x.endReason = why || 'cancelled'; }
      x.endedAt = now(); if (list === S.plans) plans++; else orders++;
      emit(list === S.plans ? 'plan' : 'order', { id: x.id, status: x.status });
    }
    return { plans, orders };
  }
  function histPush(x, e) {                                               // execution history: identical refusals in a row collapse into one line with a counter
    const h = x.history || (x.history = []), last = h[0];
    if (last && e.status === 'skipped' && last.status === 'skipped' && last.code === e.code) { last.n = (last.n || 1) + 1; last.ts = now(); return false; }
    h.unshift({ ts: now(), ...e }); if (h.length > HISTORY_MAX) h.length = HISTORY_MAX; return true;
  }
  const planView = (p, site) => {
    const v = { id: p.id, agentId: p.agentId, agent: p.agent, type: p.type, chain: p.chain, params: JSON.parse(JSON.stringify(p.params)), everySec: p.everySec, every: everyText(p.everySec), budget: p.budget, spent: p.spent, left: tr2(Math.max(0, p.budget - p.spent)),
      until: p.until, maxRuns: p.maxRuns, runs: p.runs, missed: p.missed || 0, status: p.status, createdAt: p.createdAt, expiresAt: p.status === 'pending' ? p.expiresAt : null, approvedAt: p.approvedAt || null, nextAt: p.status === 'active' ? p.nextAt : null,
      stepUsd: p.stepUsd, text: planText(p), what: p.what || null, source: p.source || null, endReason: p.endReason || null, history: (p.history || []).slice(0, site ? 10 : HISTORY_MAX).map(h => ({ ...h })) };
    if (!site) { v.origin = p.origin || null; v.pausedBy = p.pausedBy || null; v.inSession = leaseOn() && lease.planIds.includes(p.id) && p.status === 'active'; }
    return v;
  };
  const orderView = (o, site) => {
    const v = { id: o.id, agentId: o.agentId, agent: o.agent, type: o.type, chain: o.chain, pair: o.pair, base: o.base, quote: o.quote, amount: o.amount, from: o.from, to: o.to, triggerPrice: o.triggerPrice, expiresAt: o.expiresAt,
      status: o.status, notionalUsd: o.notionalUsd, auto: !!o.auto, createdAt: o.createdAt, approveBy: o.status === 'pending' ? o.approveBy : null, lastPrice: o.lastPrice || null, lastCheckAt: o.lastCheckAt || null,
      fill: o.fill ? { ...o.fill } : null, text: orderText(o), what: o.what || null, source: o.source || null, endReason: o.endReason || null, slippageBps: o.slippageBps, history: (o.history || []).slice(0, site ? 10 : HISTORY_MAX).map(h => ({ ...h })) };
    if (!site) { v.origin = o.origin || null; v.pausedBy = o.pausedBy || null; v.inSession = leaseOn() && lease.orderIds.includes(o.id) && o.status === 'active'; }
    return v;
  };
  // rails when placing a plan / order (what can be checked in advance): switch, chart, sounding, buoy by step size
  function stepBuoy(a, usd, verb, trade) {
    const r = x => Math.round(x * 100) / 100;
    if (a.perTxLimit != null && usd > a.perTxLimit + 1e-9) return { rail: 'buoy', code: 'PER_TX_LIMIT', message: 'One step of ' + r(usd) + ' USD is above the per-payment limit of ' + a.perTxLimit + '. Nothing was ' + verb + '.' };
    if (usd > a.dailyLine + 1e-9) return { rail: 'buoy', code: 'LINE_REACHED', message: 'One step of ' + r(usd) + ' USD is above the daily line of ' + a.dailyLine + '. Nothing was ' + verb + '.' };
    if (trade && a.tradeDailyUsd != null && usd > a.tradeDailyUsd + 1e-9) return { rail: 'buoy', code: 'TRADE_VOLUME_REACHED', message: 'One step of ' + r(usd) + ' USD is above the daily trade volume of ' + a.tradeDailyUsd + '. Nothing was ' + verb + '.' };
    return null;
  }
  async function planRails(a, pl, c) {
    const verb = pl.type === 'recurring_payment' ? 'paid' : 'swapped';
    const sw = switchRail(a, verb); if (sw) return { refuse: sw };
    if (a.chains.indexOf(c.id) < 0) return { refuse: { rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + c.id + '). Nothing was ' + verb + '.' } };
    if (pl.type === 'recurring_payment') {
      const ok = a.allowlist.some(x => x.chain === c.id && x.address.toLowerCase() === String(pl.params.to).toLowerCase());
      if (!ok) return { refuse: { rail: 'chart', code: 'UNKNOWN_ADDRESS', message: 'Unknown address: recurring payments go only to the agent allow-list. Nothing was paid.' } };
      if (!agentUsdc(c)) return { error: err('BAD_ARG', 'No official USDC on ' + c.name + '.') };
      if (a.requireSource && !pl.source) return { refuse: { rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given. Nothing was paid.' } };
      const vb = stepBuoy(a, pl.params.amount, 'paid'); if (vb) return { refuse: vb };
      return { stepUsd: pl.params.amount };
    }
    const syms = pl.type === 'dca' ? [pl.params.from, pl.params.to] : Object.keys(pl.params.targets);
    const toks = syms.map(sym => tokenOf(c.id, cleanText(sym, 12))); if (toks.some(t => !t)) return { error: err('BAD_ARG', 'Token is not on this network.') };
    if (!a.canSwap) return { refuse: { rail: 'chart', code: 'NOT_ALLOWED', message: 'Swaps are off for this agent (Can swap in its card). Nothing was swapped.' } };
    const set = swapSet(a, c), out = syms.filter(x => set.indexOf(x) < 0);
    if (out.length) return { refuse: { rail: 'chart', code: 'TOKEN_NOT_ALLOWED', message: out.join(' and ') + (out.length > 1 ? ' are' : ' is') + ' not on the swap list of this agent (' + set.join(', ') + '). Nothing was swapped.' } };
    for (let i = 0; i < syms.length; i++) for (let j = i + 1; j < syms.length; j++) if (!pairAllowed(a.pairs, syms[i], syms[j])) return { refuse: { rail: 'chart', code: 'PAIR_NOT_ALLOWED', message: syms[i] + '/' + syms[j] + ' is not an allowed pair for this agent (' + a.pairs.join(', ') + '). Nothing was swapped.' } };
    if (!pl.source) return { refuse: { rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given. Nothing was swapped.' } };
    if (!DEX[c.id]) return { refuse: { rail: 'sounding', code: 'NO_QUOTE', message: NO_DEX_MSG + ' Nothing was swapped.' } };
    let stepUsd;
    if (pl.type === 'dca') { const F = toks[0]; if (F.usd) stepUsd = pl.params.amount; else { const p = await markPriceOf(c, F); if (!p) return { refuse: { rail: 'sounding', code: 'NO_REF_PRICE', message: 'No price for ' + F.symbol + ', so the step size in USD is unknown. Nothing was swapped.' } }; stepUsd = pl.params.amount * p.usd; } }
    else stepUsd = pl.params.maxStepUsd;
    stepUsd = Math.round(stepUsd * 1e6) / 1e6;
    const vb = stepBuoy(a, stepUsd, 'swapped', true); if (vb) return { refuse: vb };
    return { stepUsd };
  }
  async function refuseTrade(a, what, v, origin, extra) {
    countRefusal(a, v.rail); await save('agents');
    await pushActivity({ kind: 'agent', trade: true, title: a.name + ' was stopped', detail: what + ' · ' + v.rail + ' · ' + v.message + (origin ? ' · from ' + origin : ''), usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code, ...(extra || {}) });
    emit('agent', { id: a.id, event: 'refused', rail: v.rail, code: v.code }); return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: v.message };
  }
  async function planFor(a, p, origin) {
    const cp = cleanPlan(p, now()); if (cp.error) return err('BAD_ARG', cp.error);
    const pl = cp.plan, dis = disabledChain(pl.chain); if (dis) return dis;
    const c = chainById(pl.chain); if (!c) return err('BAD_ARG', 'Unknown network: give params.chain (for example base-sepolia).');
    pl.source = clean(p.source, 60) || null; pl.what = clean(p.what, 60) || null;
    if (pl.type === 'dca') { const F = tokenOf(c.id, cleanText(pl.params.from, 12)), T = tokenOf(c.id, cleanText(pl.params.to, 12)); if (!F || !T) return err('BAD_ARG', 'Token is not on this network.'); if (!amountStr(pl.params.amount, F.decimals)) return err('BAD_ARG', 'Amount must be above zero.'); }
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    const openMax = perks().openPerAgent;
    if (S.plans.filter(x => x.agentId === a.id && OPEN.has(x.status)).length >= openMax) return err('LIMIT', 'Up to ' + openMax + ' open plans per agent. Cancel one first.');
    const R = await planRails(a, pl, c); if (R.error) return R.error;
    const label = planText(pl);
    if (R.refuse) return refuseTrade(a, 'plan: ' + label, R.refuse, origin);
    if (R.stepUsd > pl.budget + 1e-9) return err('BAD_ARG', 'The budget (' + pl.budget + ' USD) does not cover even one step (about ' + tr2(R.stepUsd) + ' USD).');
    const plan = { id: uid('pl'), agentId: a.id, agent: a.name, origin: origin || null, ...pl, stepUsd: R.stepUsd, status: 'pending', createdAt: now(), expiresAt: now() + APPROVE_TTL, spent: 0, runs: 0, missed: 0, fails: 0, nextAt: null, history: [] };
    S.plans.unshift(plan); if (S.plans.length > PLANS_MAX) S.plans = S.plans.filter((x, i) => i < PLANS_MAX || OPEN.has(x.status)); await save('plans');
    await pushActivity({ kind: 'agent', trade: true, title: a.name + ' asks to approve a plan', detail: label + ' · budget ' + plan.budget + ' USD' + (plan.until ? ' · until ' + new Date(plan.until).toISOString().slice(0, 10) : '') + (plan.maxRuns ? ' · ' + plan.maxRuns + ' runs max' : ''), usd: 0, status: 'pending', agentId: a.id, rail: 'lighthouse', code: 'NEEDS_APPROVAL', planId: plan.id });
    emit('plan', { id: plan.id, status: 'pending', kind: 'plan' });
    return { ok: true, verdict: 'needs_approval', rail: 'lighthouse', planId: plan.id, expiresAt: plan.expiresAt, message: 'The owner approves the plan once. Each step still goes through all rails.' };
  }
  async function orderRails(a, o, c, F, T) {
    const sw = switchRail(a, 'swapped'); if (sw) return { refuse: sw };
    if (a.chains.indexOf(c.id) < 0) return { refuse: { rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + c.id + '). Nothing was swapped.' } };
    const v = swapRail({ ...a, cooldownSec: null }, { from: F.symbol, to: T.symbol, source: o.source, slippageBps: o.slippageBps }, c); if (v) return { refuse: v };
    if (!DEX[c.id]) return { refuse: { rail: 'sounding', code: 'NO_QUOTE', message: NO_DEX_MSG + ' Nothing was swapped.' } };
    const Q = tokenOf(c.id, o.quote), pq = Q && Q.usd ? { usd: Q.usd } : await markPriceOf(c, Q);
    if (!pq) return { refuse: { rail: 'sounding', code: 'NO_REF_PRICE', message: 'No price for ' + o.quote + ', so the order size in USD is unknown. Nothing was swapped.' } };
    const usd = Math.round((o.type === 'limit_buy' ? o.amount : o.amount * o.triggerPrice) * pq.usd * 1e6) / 1e6;
    const vb = stepBuoy(a, usd, 'swapped', true); if (vb) return { refuse: vb };
    return { usd };
  }
  async function orderFor(a, p, origin) {
    const co = cleanOrder(p, now()); if (co.error) return err('BAD_ARG', co.error);
    const o = co.order, dis = disabledChain(o.chain); if (dis) return dis;
    const c = chainById(o.chain); if (!c) return err('BAD_ARG', 'Unknown network: give chain (for example base-sepolia).');
    const F = tokenOf(c.id, cleanText(o.from, 12)), T = tokenOf(c.id, cleanText(o.to, 12)); if (!F || !T) return err('BAD_ARG', 'Token is not on this network.');
    if (!amountStr(o.amount, F.decimals)) return err('BAD_ARG', 'Amount must be above zero.');
    if (badSlip(p.slippageBps)) return err('BAD_ARG', 'slippageBps: a whole number of basis points, 1 to 10000 (50 = 0.5 %).');
    o.slippageBps = p.slippageBps == null || p.slippageBps === '' ? Math.min(AGENT_SLIP_BPS, a.maxSlippageBps || AGENT_SLIP_BPS) : Number(p.slippageBps);
    o.source = clean(p.source, 60) || null; o.what = clean(p.what, 60) || null;
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    const openMax = perks().openPerAgent;
    if (S.orders.filter(x => x.agentId === a.id && OPEN.has(x.status)).length >= openMax) return err('LIMIT', 'Up to ' + openMax + ' open orders per agent. Cancel one first.');
    const R = await orderRails(a, o, c, F, T);
    if (R.refuse) return refuseTrade(a, 'order: ' + orderText(o), R.refuse, origin, { amount: o.amount, sym: o.from, net: o.chain });
    // without approval only if the owner allowed it (orderAutoUsd) and the order is not above that amount or the lighthouse threshold
    const auto = a.orderAutoUsd != null && R.usd <= Math.min(a.orderAutoUsd, a.approveAbove) + 1e-9;
    const ord = { id: uid('od'), agentId: a.id, agent: a.name, origin: origin || null, ...o, notionalUsd: R.usd, auto, status: auto ? 'active' : 'pending', createdAt: now(), approveBy: auto ? null : Math.min(o.expiresAt, now() + APPROVE_TTL), history: [] };
    S.orders.unshift(ord); if (S.orders.length > ORDERS_MAX) S.orders = S.orders.filter((x, i) => i < ORDERS_MAX || OPEN.has(x.status)); await save('orders');
    await pushActivity({ kind: 'agent', trade: true, title: auto ? a.name + ' placed an order' : a.name + ' asks to approve an order', detail: orderText(ord) + ' · about ' + tr2(R.usd) + ' USD · expires ' + new Date(ord.expiresAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' + (auto ? ' · within “orders without approval”' : ''), usd: 0, status: auto ? 'done' : 'pending', agentId: a.id, rail: auto ? null : 'lighthouse', code: auto ? null : 'NEEDS_APPROVAL', orderId: ord.id });
    emit('order', { id: ord.id, status: ord.status, kind: 'order' });
    return auto ? { ok: true, verdict: 'allowed', orderId: ord.id, status: 'active', expiresAt: ord.expiresAt, message: 'Order placed within the rails. The wallet watches the price while the browser is open.' }
      : { ok: true, verdict: 'needs_approval', rail: 'lighthouse', orderId: ord.id, expiresAt: ord.approveBy, message: 'The owner approves the order once. At the trigger it still goes through all rails.' };
  }
  // ---- plan steps ----
  async function planStep(a, pl, c, acc) {                                // acc: account from the lease (wallet locked) or undefined (phrase in memory)
    const P = pl.params, left = pl.budget - pl.spent;
    if (pl.type === 'recurring_payment') {
      if (P.amount > left + 1e-9) return { end: 'budget' };
      const norm = { type: 'pay', chain: c.id, asset: 'USDC', amount: P.amount, usd: P.amount, to: P.to, source: pl.source, what: pl.what || 'subscription' };
      const v = railCheck(a, norm); if (v.v === 'refused') return { skip: v };   // NEEDS_APPROVAL: the step is covered by the plan approval
      const r = await pay(a, norm, null, { planId: pl.id, stepKey: 'planId', stepId: pl.id, acc });
      return r.ok ? { done: { usd: P.amount, receiptId: r.receipt.id, hash: r.receipt.hash } } : r.code === 'UNCERTAIN' ? { unknown: { usd: P.amount, receiptId: r.receiptId, hash: r.hash } } : r.code === 'FUNDS' ? { skip: { rail: 'funds', code: 'FUNDS', message: r.message } } : { fail: r };
    }
    let F, T, amount;
    if (pl.type === 'dca') { F = tokenOf(c.id, P.from); T = tokenOf(c.id, P.to); amount = P.amount; }
    else {
      const memo = new Map(), H = (await holdingsOf(a, memo, c.id)).filter(h => Object.hasOwn(P.targets, h.sym));
      const total = H.reduce((s, h) => s + h.usd, 0);
      if (!(total > 0)) return { idle: 'Nothing to rebalance: no priced coins of the plan on this account.' };
      const share = sym => { const h = H.find(x => x.sym === sym); return h ? h.usd / total * 100 : 0; };
      const syms = Object.keys(P.targets), diffs = syms.map(sym => ({ sym, d: share(sym) - P.targets[sym] })).sort((x, y) => y.d - x.d);
      const over = diffs[0], under = diffs[diffs.length - 1];
      if (over.d <= P.tolerancePct + 1e-9 && -under.d <= P.tolerancePct + 1e-9) return { idle: 'In balance: ' + syms.map(sym => sym + ' ' + (Math.round(share(sym) * 10) / 10) + ' %').join(' / ') + ' (±' + P.tolerancePct + ' %).' };
      const move = Math.min(over.d, -under.d) / 100 * total, usd = Math.min(move, P.maxStepUsd, left);
      if (!(usd >= 0.01)) return left < 0.01 ? { end: 'budget' } : { idle: 'The swap needed is below 0.01 USD.' };
      F = tokenOf(c.id, over.sym); T = tokenOf(c.id, under.sym);
      const pF = (H.find(h => h.sym === F.symbol) || {}).price; if (!(pF > 0)) return { skip: { rail: 'sounding', code: 'NO_REF_PRICE', message: 'No price for ' + F.symbol + '.' } };
      amount = Number((usd / pF).toPrecision(8));
    }
    if (!F || !T) return { fail: err('BAD_ARG', 'Token is no longer on this network.') };
    const s = amountStr(amount, F.decimals); if (!s) return { idle: 'The step amount rounds to zero.' };
    const norm = swapNorm(a, c, F, T, s, { source: pl.source, what: pl.what || (pl.type === 'dca' ? 'DCA plan' : 'rebalance plan') });
    const R = await swapRails(a, norm, c, F, T); if (R.refuse) return { skip: R.refuse };
    if (R.q.usd > left + 1e-9) return { end: 'budget' };                    // the plan's total budget is a hard ceiling
    norm.usd = R.q.usd;
    const r = await agentSwapSend(a, norm, null, R.q, { planId: pl.id, stepKey: 'planId', stepId: pl.id, acc });
    return r.ok ? { done: { usd: R.q.usd, receiptId: r.receipt.id, hash: r.receipt.hash, amount: norm.amount, from: F.symbol, to: T.symbol } } : r.code === 'UNCERTAIN' && r.receiptId ? { unknown: { usd: R.q.usd, receiptId: r.receiptId, hash: r.hash, amount: norm.amount, from: F.symbol, to: T.symbol } } : r.code === 'FUNDS' ? { skip: { rail: 'funds', code: 'FUNDS', message: r.message } } : { fail: r };
  }
  async function finishPlan(pl, why, a) {
    pl.status = 'completed'; pl.endReason = why; pl.endedAt = now(); pl.nextAt = null; await save('plans');
    const t = { budget: 'budget used up', until: 'end date reached', runs: 'all runs done' }[why] || why;
    await pushActivity({ kind: 'agent', trade: true, title: (a ? a.name : pl.agent) + ': plan finished', detail: planText(pl) + ' · ' + t + ' · spent ' + tr2(pl.spent) + ' of ' + pl.budget + ' USD in ' + pl.runs + ' run(s)', usd: 0, status: 'done', agentId: pl.agentId, planId: pl.id });
    emit('plan', { id: pl.id, status: 'completed' });
  }
  async function runPlan(pl, acc) {                                       // under guard(); one step (caught up once); acc: see planStep
    const a = agent(pl.agentId);
    if (!a || a.killed) { pl.status = 'cancelled'; pl.endReason = 'agent shut down'; await save('plans'); emit('plan', { id: pl.id, status: 'cancelled' }); return { ok: true }; }
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    if (pl.until && now() >= pl.until) { await finishPlan(pl, 'until', a); return { ok: true }; }
    if (pl.maxRuns && pl.runs >= pl.maxRuns) { await finishPlan(pl, 'runs', a); return { ok: true }; }
    const c = chainById(pl.chain); if (!c) { pl.status = 'cancelled'; pl.endReason = 'network unavailable'; await save('plans'); return { ok: true }; }
    const nx = nextAfter(pl.nextAt, pl.everySec, now());
    if (nx.missed) { pl.missed = (pl.missed || 0) + nx.missed; histPush(pl, { status: 'missed', n: nx.missed, message: nx.missed + ' run(s) missed (browser closed or wallet locked); caught up once' }); }
    emit('txstep', { planId: pl.id, agentId: a.id, chain: c.id, step: 'run' });
    let r; try { r = await planStep(a, pl, c, acc); } catch (e) { const k = classifyRpcError(e, 'sent'); r = { fail: err(k.code, k.message) }; }
    if (r.fail && ['BUSY', 'RPC', 'NONCE', 'PENDING_UNKNOWN', 'UNCERTAIN'].includes(r.fail.code)) { histPush(pl, { status: 'skipped', code: r.fail.code, message: r.fail.message }); await save('plans'); return { ok: true, retry: true }; }   // network: retry at the next check, the step is not spent
    pl.nextAt = nx.next; pl.lastRunAt = now();
    if (r.end) { await finishPlan(pl, r.end, a); return { ok: true }; }
    if (r.unknown) {                                                      // step outcome unknown: the plan budget is counted (the safe side), settling gives it back
      pl.spent = Math.round((pl.spent + r.unknown.usd) * 1e6) / 1e6; pl.runs++;
      histPush(pl, { status: 'unknown', usd: tr2(r.unknown.usd), receiptId: r.unknown.receiptId, hash: r.unknown.hash, message: UNCERTAIN_MSG, ...(r.unknown.from ? { amount: r.unknown.amount, from: r.unknown.from, to: r.unknown.to } : {}) });
      await save('plans'); emit('plan', { id: pl.id, status: pl.status, event: 'unknown' });
      if (pl.maxRuns && pl.runs >= pl.maxRuns) await finishPlan(pl, 'runs', a);
      else if (pl.budget - pl.spent < Math.min(pl.stepUsd, 0.01) + 1e-9) await finishPlan(pl, 'budget', a);
      return { ok: true };
    }
    if (r.done) {
      pl.spent = Math.round((pl.spent + r.done.usd) * 1e6) / 1e6; pl.runs++; pl.fails = 0;
      histPush(pl, { status: 'done', usd: tr2(r.done.usd), receiptId: r.done.receiptId, hash: r.done.hash, ...(r.done.from ? { amount: r.done.amount, from: r.done.from, to: r.done.to } : {}) });
      await save('plans'); emit('plan', { id: pl.id, status: 'active', event: 'run' });
      if (pl.maxRuns && pl.runs >= pl.maxRuns) await finishPlan(pl, 'runs', a);
      else if (pl.budget - pl.spent < Math.min(pl.stepUsd, 0.01) + 1e-9) await finishPlan(pl, 'budget', a);
      return { ok: true };
    }
    if (r.idle) { histPush(pl, { status: 'idle', message: r.idle }); await save('plans'); emit('plan', { id: pl.id, status: 'active', event: 'idle' }); return { ok: true }; }
    const v = r.skip || { rail: r.fail.rail || 'wallet', code: r.fail.code, message: r.fail.message };
    const first = histPush(pl, { status: 'skipped', rail: v.rail, code: v.code, message: v.message });
    if (v.rail !== 'switch') pl.fails = (pl.fails || 0) + 1;
    if (first) {
      if (v.rail && v.rail !== 'wallet' && v.rail !== 'funds') countRefusal(a, v.rail);
      await save('agents');
      await pushActivity({ kind: 'agent', trade: true, title: a.name + ': plan step skipped', detail: planText(pl) + ' · ' + v.rail + ' · ' + v.message, usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code, planId: pl.id });
      emit('agent', { id: a.id, event: 'refused', rail: v.rail, code: v.code });
    }
    if (pl.fails >= FAILS_TO_PAUSE) {                                     // three rail refusals in a row: the plan pauses itself, the owner decides
      pl.status = 'paused'; pl.pausedBy = 'refusals';
      await pushActivity({ kind: 'agent', trade: true, title: a.name + ': plan paused itself', detail: FAILS_TO_PAUSE + ' steps in a row were refused by the rails (' + v.code + '). Resume it in Agents → Plans.', usd: 0, status: 'refused', agentId: a.id, planId: pl.id, rail: v.rail, code: v.code });
    }
    await save('plans'); emit('plan', { id: pl.id, status: pl.status, event: 'skipped', code: v.code });
    return { ok: true };
  }
  // ---- orders: price (reference, else pool) -> trigger -> swap through all rails ----
  async function pairPrice(c, o, memo) {
    const B = tokenOf(c.id, o.base), Q = tokenOf(c.id, o.quote); if (!B || !Q) return null;
    const [pb, pq] = await Promise.all([markPriceOf(c, B, memo), Q.usd ? Promise.resolve({ usd: Q.usd, src: 'peg' }) : markPriceOf(c, Q, memo)]);
    return pb && pq && pq.usd > 0 ? { price: pb.usd / pq.usd, src: pb.src } : null;
  }
  async function runOrder(o, mark, acc) {                                 // under guard(); the price is already at the trigger; acc: see planStep
    const a = agent(o.agentId);
    if (!a || a.killed) { o.status = 'cancelled'; o.endReason = 'agent shut down'; await save('orders'); emit('order', { id: o.id, status: 'cancelled' }); return { ok: true }; }
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    const c = chainById(o.chain), F = tokenOf(c.id, o.from), T = tokenOf(c.id, o.to);
    emit('txstep', { orderId: o.id, agentId: a.id, chain: c.id, step: 'run', price: mark.price });
    const norm = swapNorm(a, c, F, T, amountStr(o.amount, F.decimals), { source: o.source, what: o.what || o.type.replace('_', ' '), slippageBps: o.slippageBps });
    let res;
    try {
      const R = await swapRails(a, norm, c, F, T);
      if (R.refuse) res = { refuse: R.refuse };
      else { norm.usd = R.q.usd; const r = await agentSwapSend(a, norm, null, R.q, { orderId: o.id, stepKey: 'orderId', stepId: o.id, acc }); res = r.ok ? { done: r.receipt } : r.code === 'UNCERTAIN' && r.receipt ? { unknown: r.receipt } : { refuse: { rail: r.code === 'FUNDS' ? 'funds' : 'wallet', code: r.code, message: r.message } }; }
    } catch (e) { const k = classifyRpcError(e, 'swapped'); res = { refuse: { rail: 'wallet', code: k.code, message: k.message } }; }
    if (res.done) {
      const rc = res.done, px = o.type === 'limit_buy' ? (rc.receive > 0 ? o.amount / rc.receive : null) : rc.receive / o.amount;
      o.status = 'filled'; o.endedAt = now(); o.fill = { ts: now(), price: px == null ? null : Number(px.toPrecision(8)), markPrice: Number(mark.price.toPrecision(8)), receive: rc.receive, usd: rc.usd, receiptId: rc.id, hash: rc.hash };
      histPush(o, { status: 'done', usd: tr2(rc.usd), receiptId: rc.id, hash: rc.hash, price: o.fill.price });
      await save('orders');
      await pushActivity({ kind: 'agent', trade: true, title: a.name + ': order filled', detail: orderText(o) + ' · price ' + o.fill.markPrice + ' · ' + o.amount + ' ' + o.from + ' → about ' + Number(rc.receive.toPrecision(6)) + ' ' + o.to, usd: rc.usd, status: 'done', agentId: a.id, orderId: o.id });   // the receipt belongs to the swap row itself
      emit('order', { id: o.id, status: 'filled' }); return { ok: true };
    }
    if (res.unknown) {                                                    // swap outcome unknown: the order is not executed again until settling says so
      const rc = res.unknown; o.status = 'unknown';
      histPush(o, { status: 'unknown', usd: tr2(rc.usd), receiptId: rc.id, hash: rc.hash, receive: rc.receive, message: UNCERTAIN_MSG, price: Number(mark.price.toPrecision(8)) });
      await save('orders'); emit('order', { id: o.id, status: 'unknown' }); return { ok: true };
    }
    const v = res.refuse, retry = ORDER_RETRY.has(v.code) || v.code === 'PENDING_UNKNOWN' || v.code === 'UNCERTAIN', first = histPush(o, { status: 'skipped', rail: v.rail, code: v.code, message: v.message, price: Number(mark.price.toPrecision(8)) });
    if (first && v.rail !== 'wallet') { if (v.rail !== 'funds') countRefusal(a, v.rail); await save('agents'); }
    if (first) await pushActivity({ kind: 'agent', trade: true, title: a.name + (retry ? ': order waits' : ': order not filled'), detail: orderText(o) + ' · ' + v.rail + ' · ' + v.message + (retry ? ' · the wallet tries again at the next price check' : ''), usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code, orderId: o.id });
    if (!retry) { o.status = 'failed'; o.endReason = v.code; o.endedAt = now(); }
    await save('orders'); emit('order', { id: o.id, status: o.status, event: 'skipped', code: v.code });
    if (first) emit('agent', { id: a.id, event: 'refused', rail: v.rail, code: v.code });
    return { ok: true };
  }
  function expireTrading() {                                              // no answer from the owner, expiry: nothing is executed
    const t = now(), hit = [];
    for (const p of S.plans) {
      if (p.status === 'pending' && t >= p.expiresAt) { p.status = 'expired'; p.endReason = 'no answer'; hit.push(['plan', p]); }
    }
    for (const o of S.orders) {
      if (o.status === 'pending' && t >= o.approveBy) { o.status = 'expired'; o.endReason = 'no answer'; hit.push(['order', o]); }
      else if (OPEN.has(o.status) && t >= o.expiresAt) { o.status = 'expired'; o.endReason = 'expired'; o.endedAt = t; hit.push(['order', o]); }
    }
    return hit;
  }
  // result of a covered plan / order step in the session -> 'session' event (bg.js: system notification). Every step is a notification;
  // a refusal is a notification when its code is new for this plan / order in this session (the same refusal every minute is counted, not spammed).
  const hTop = x => { const e = (x.history || [])[0]; return { e, n: e ? e.n || 1 : 0 }; };
  async function sessionOutcome(kind, x, top, locked) {
    const e = (x.history || [])[0]; if (!lease || !e || (e === top.e && (e.n || 1) === top.n) || (e.status !== 'done' && e.status !== 'skipped')) return;
    const done = e.status === 'done', seen = lease.seen || (lease.seen = {});
    if (done) { lease.steps = (lease.steps || 0) + 1; delete seen[x.id]; } else lease.refusals = (lease.refusals || 0) + 1;
    const fresh = done || seen[x.id] !== e.code; if (!done) seen[x.id] = e.code;
    await saveLease(); if (!fresh) return;
    const text = kind === 'plan' ? planText(x) : orderText(x);
    emit('session', { event: done ? 'step' : 'refused', kind, id: x.id, agent: x.agent, locked, until: lease.until,
      title: x.agent + (done ? (kind === 'plan' ? ': plan step done' : ': order filled') : (kind === 'plan' ? ': plan step skipped' : ': order waits')),
      message: text + (done ? (e.usd != null ? ' · ' + e.usd + ' USD' : '') : ' · <' + (e.rail || 'rail') + '> ' + (e.code || '') + (e.message ? ' · ' + e.message : '')) });
  }
  let trading = false;
  // tradeTick: bg.js calls it once a minute (chrome.alarms). Wallet locked = nothing is executed (no keys), steps wait.
  async function tradeTick() {
    await ready; if (trading) return { ok: true, busy: true };
    trading = true;
    try {
      await tick();
      const hit = expireTrading();
      if (hit.length) {
        await save('plans', 'orders');
        for (const [kind, x] of hit) {
          await pushActivity({ kind: 'agent', trade: true, title: x.agent + (kind === 'plan' ? ': plan' : ': order') + (x.endReason === 'no answer' ? ' not approved in time' : ' expired'), detail: (kind === 'plan' ? planText(x) : orderText(x)) + (x.endReason === 'no answer' ? ' · no answer = nothing runs' : ' · nothing was swapped'), usd: 0, status: 'refused', agentId: x.agentId, code: x.endReason === 'no answer' ? 'TIMED_OUT' : 'ORDER_EXPIRED', [kind + 'Id']: x.id });
          emit(kind, { id: x.id, status: 'expired' });
        }
      }
      for (const p of S.plans) if (p.status === 'active' && p.until && now() >= p.until) await finishPlan(p, 'until', agent(p.agentId));
      // wallet locked: without a lease nothing is executed (no keys, steps wait, caught up once after unlocking);
      // with a lease, only plans and orders in the lease, signed with their account's key from the lease. Same rails and budgets.
      const open = !!(S.vault && await restore()), L = S.vault ? await restoreLease() : null;
      if (!open && !L) return { ok: true, locked: true };
      const inL = (kind, x) => !!L && (kind === 'plan' ? L.planIds : L.orderIds).includes(x.id);
      const ran = { plans: 0, orders: 0, checked: 0, ...(open ? {} : { session: true, waiting: 0 }) };
      for (const p of S.plans.slice()) {
        if (p.status !== 'active' || p.nextAt == null || now() < p.nextAt) continue;
        let acc;
        if (!open) { acc = inL('plan', p) ? leaseSigner(L, p.agentId) : null; if (!acc) { ran.waiting++; continue; } }   // not in the lease: waits for the owner
        const top = hTop(p);
        const r = await guard(() => runPlan(p, acc)); if (r && r.code === 'BUSY') continue; ran.plans++;
        if (inL('plan', p)) await sessionOutcome('plan', p, top, !open);
      }
      const memo = new Map();
      for (const o of S.orders.slice()) {
        if (o.status !== 'active') continue;
        let acc;
        if (!open) { acc = inL('order', o) ? leaseSigner(L, o.agentId) : null; if (!acc) { ran.waiting++; continue; } }
        const c = chainById(o.chain); if (!c) continue;
        let m = null; try { m = await pairPrice(c, o, memo); } catch (e) { /* no price: check next time */ }
        o.lastCheckAt = now(); ran.checked++;
        if (!m) continue;
        o.lastPrice = Number(m.price.toPrecision(8));
        if (!orderHit(o, m.price)) continue;
        const top = hTop(o);
        const r = await guard(() => runOrder(o, m, acc)); if (r && r.code === 'BUSY') continue; ran.orders++;
        if (inL('order', o)) await sessionOutcome('order', o, top, !open);
      }
      if (ran.checked) await save('orders');
      // drawdown stop even without trades: agents with running plans or orders (in a session with the wallet locked, only covered ones)
      for (const a of S.agents) {
        if (a.killed || a.paused || a.drawdownPct == null) continue;
        const mine = (kind, x) => x.agentId === a.id && x.status === 'active' && (open || inL(kind, x));
        if (!S.plans.some(p => mine('plan', p)) && !S.orders.some(o => mine('order', o))) continue;
        try { await drawdownRail(a, new Map(), false); } catch (e) { /* network: check next time */ }
      }
      if (L) await sessionCheck();
      return { ok: true, ...ran };
    } finally { trading = false; }
  }
  // ---- agent report: payments, swaps, FIFO P&L in USD at prices at the time of the trade ----
  async function pnlOf(a, o) {
    const days = o && Number(o.days) === 30 ? 30 : 7, t0 = now(), from = Date.UTC(new Date(t0).getUTCFullYear(), new Date(t0).getUTCMonth(), new Date(t0).getUTCDate()) - (days - 1) * 86400000;
    const rcs = S.receipts.filter(r => r.agentId === a.id && r.status !== 'failed');
    const isStable = (ch, sym) => { const t = tokenOf(ch, sym); return !!(t && t.usd); };
    const need = new Map(); for (const r of rcs) if (r.kind === 'swap' && !isStable(r.chain, r.to)) need.set(r.chain + ':' + r.to, null);
    const memo = new Map();
    for (const k of need.keys()) { const [ch, sym] = k.split(':'), c = chainById(ch), t = c && tokenOf(ch, sym); try { const p = c && t ? await markPriceOf(c, t, memo) : null; need.set(k, p ? p.usd : null); } catch (e) { /* no price */ } }
    const R = fifoPnl(rcs, isStable, (ch, sym) => need.get(ch + ':' + sym));
    const inWin = x => x.ts >= from, series = [];
    for (let i = 0; i < days; i++) series.push({ day: day(from + i * 86400000), paid: 0, swaps: 0, realized: 0, cum: 0 });
    const at = ts => series.find(d => d.day === day(ts));
    for (const r of rcs) if (inWin(r) && r.kind !== 'swap') { const d = at(r.ts); if (d) d.paid = tr2(d.paid + (Number(r.usd) || 0)); }
    for (const x of R.trades) if (inWin(x)) { const d = at(x.ts); if (d) { d.swaps = tr2(d.swaps + x.usd); d.realized = tr2(d.realized + x.pnl); } }
    let cum = 0; series.forEach(d => { cum = tr2(cum + d.realized); d.cum = cum; });
    const win = R.trades.filter(inWin), byRail = {}, byCode = {};
    for (const x of S.activity) if (x.agentId === a.id && x.status === 'refused' && x.ts >= from && x.rail) { byRail[x.rail] = (byRail[x.rail] || 0) + 1; if (x.code) byCode[x.code] = (byCode[x.code] || 0) + 1; }
    const sold = win.filter(x => x.pnl !== 0);
    return { ok: true, agentId: a.id, agent: a.name, days, from, method: 'FIFO', basis: 'USD at trade time (pool quote); network fees not included',
      paidUsd: tr2(rcs.filter(r => inWin(r) && r.kind !== 'swap').reduce((s, r) => s + (Number(r.usd) || 0), 0)), swapVolumeUsd: tr2(win.reduce((s, x) => s + x.usd, 0)), trades: win.length,
      realizedUsd: tr2(win.reduce((s, x) => s + x.pnl, 0)), unrealizedUsd: R.unrealizedUsd, realizedAllTimeUsd: R.realizedUsd, positions: R.positions,
      best: sold.filter(x => x.pnl > 0).sort((x, y) => y.pnl - x.pnl).slice(0, 3), worst: sold.filter(x => x.pnl < 0).sort((x, y) => x.pnl - y.pnl).slice(0, 3),
      recent: win.slice().reverse().slice(0, 20), unmatched: win.some(x => x.unmatched > 0),
      refusals: { byRail, byCode, total: Object.values(byRail).reduce((s, n) => s + n, 0) }, series,
      plans: S.plans.filter(p => p.agentId === a.id && OPEN.has(p.status)).length, orders: S.orders.filter(x => x.agentId === a.id && OPEN.has(x.status)).length };
  }

  async function updateAgentFields(a, id, p) {                           // rail fields: both the agent screen and the chat card come here
    if (p.template != null) { const bt = applyRailFields(a, { template: p.template }); if (bt) return bt; }   // the template is the base, explicit fields go on top
    if (p.dailyLine != null) { const n = Number(p.dailyLine); if (!(n > 0) || n > 100000) return err('BAD_ARG', 'Daily line must be above zero.'); a.dailyLine = n; }
    if (p.approveAbove != null) { const m = Number(p.approveAbove); if (!(m > 0)) return err('BAD_ARG', 'Approval threshold must be above zero.'); a.approveAbove = m; }
    if (p.requireSource != null) a.requireSource = !!p.requireSource;
    if (p.chains) { const ch = p.chains.filter(c => agentChainOk(chainById(c))); if (!ch.length) return err('BAD_ARG', 'Pick at least one network.'); a.chains = ch; }
    if (p.swapTokens != null) { const l = cleanSwapTokens(p.swapTokens); if (!l) return err('BAD_ARG', 'Swap tokens: up to ' + SWAP_TOKENS_MAX + ' symbols from the test networks.'); a.swapTokens = l; }
    if (p.canSwap != null) a.canSwap = !!p.canSwap;
    if (p.canX402 != null) a.canX402 = !!p.canX402;
    if (p.x402Apis != null) { const l = cleanApis(p.x402Apis); if (!l) return err('BAD_ARG', 'Allowed APIs: up to 30 host names, e.g. api.example.com.'); a.x402Apis = l; }
    const bad = applyRailFields(a, { ...p, template: undefined }); if (bad) { await save('agents'); return bad; }
    await save('agents'); emit('agent', { id, event: 'updated' }); return { ok: true, template: templateOf(a), accessUntil: a.accessUntil };
  }
  // agent rail snapshot and a history record of the change: "Courier: rails changed" · per-payment limit 5 → 10 USDC
  const RAIL_LABELS = { dailyLine: 'daily line', approveAbove: 'asks you above', perTxLimit: 'per-payment limit', weekLine: 'week line', monthLine: 'month line', hours: 'working hours', timelockSec: 'time to answer',
    canSwap: 'swaps', swapTokens: 'swap coins', canX402: 'API payments (x402)', x402Apis: 'allowed APIs', requireSource: 'price source', chains: 'networks', accessFor: 'access',
    maxSlippageBps: 'max slippage', positionLimitPct: 'position limit', tradeDailyUsd: 'daily trade volume', cooldownSec: 'cooldown', pairs: 'pairs', drawdownPct: 'drawdown stop', deviationPct: 'price deviation guard', noRefPrice: 'no reference price', orderAutoUsd: 'orders without approval' };
  function railSnap(a) { const o = {}; for (const k of Object.keys(RAIL_LABELS)) o[k] = JSON.stringify(a[k] === undefined ? null : a[k]); return o; }
  function railVal(k, v) {
    if (v == null) return k === 'hours' ? 'any time' : k === 'timelockSec' ? 'default' : k === 'orderAutoUsd' ? 'every order asks' : 'off';
    if (k === 'maxSlippageBps') return (v / 100) + ' %';
    if (k === 'positionLimitPct' || k === 'drawdownPct' || k === 'deviationPct') return v + ' %';
    if (k === 'cooldownSec') return secs(v * 1000);
    if (k === 'tradeDailyUsd' || k === 'orderAutoUsd') return v + ' USD';
    if (k === 'pairs') return v.length ? v.join(', ') : 'any pair on the swap list';
    if (k === 'hours') return v.from + '–' + v.to;
    if (k === 'timelockSec') return v + ' s';
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    if (Array.isArray(v)) return v.length ? v.join(', ') : (k === 'swapTokens' ? 'USDC and the native coin' : 'none');
    if (typeof v === 'number') return k === 'timelockSec' ? v + ' s' : v + ' USDC';
    return String(v);
  }
  async function logRailChange(a, was) {
    const now2 = railSnap(a), diff = Object.keys(RAIL_LABELS).filter(k => was[k] !== now2[k]);
    if (!diff.length) return;
    await pushActivity({ kind: 'agent', title: a.name + ': rails changed', detail: diff.map(k => RAIL_LABELS[k] + ' ' + railVal(k, JSON.parse(was[k])) + ' → ' + railVal(k, JSON.parse(now2[k]))).join('; ').slice(0, 300), usd: 0, status: 'done', agentId: a.id });
  }
  // ---------- x402 (API payments) ----------
  const usdcByChainId = a => id => { const c = CHAINS.find(x => x.chainId === id && !x.nonEvm); if (!c || a.chains.indexOf(c.id) < 0) return null; const t = agentUsdc(c); return t && t.address ? { address: t.address, decimals: t.decimals, chain: c.id } : null; };
  // rails for an API payment: switch -> chart (network, x402 on) -> buoy (per payment, lines) -> lighthouse (a new API, or above the threshold)
  function x402Check(a, act) {
    const sw = switchRail(a, 'paid'); if (sw) return { v: 'refused', ...sw };
    if (a.chains.indexOf(act.chain) < 0) return { v: 'refused', rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + act.chain + '). Nothing was paid.' };
    if (!a.canX402) return { v: 'refused', rail: 'chart', code: 'X402_OFF', message: 'API payments (x402) are off for this agent. Turn them on in its card. Nothing was paid.' };
    const vb = budgetRail(a, act.usd, 'paid'); if (vb) return { v: 'refused', ...vb };
    if (!(a.x402Apis || []).includes(act.api)) return { v: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: 'A new API (' + act.api + '): waits for your approval.' };
    if (act.usd > a.approveAbove + 1e-9) return { v: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: 'Above ' + a.approveAbove + ' USD: waits for your approval.' };
    return { v: 'allowed' };
  }
  async function x402For(a, p, origin) {
    rollDay(a); if (expireCheck(a)) { await save('agents', 'approvals'); emit('agent', { id: a.id, event: 'expired' }); }
    const parsed = parseRequired({ header: p.header, body: p.body }); if (parsed.error) return err('BAD_ARG', parsed.error);
    const url = String(p.url || parsed.resource.url || ''), api = hostOf(url); if (!api) return err('BAD_ARG', 'Give the https URL of the API that asked for payment.');
    if (parsed.resource.url && hostOf(parsed.resource.url) !== api) return err('BAD_ARG', 'The payment request is for another site (' + hostOf(parsed.resource.url) + ').');
    const offers = payable(parsed, usdcByChainId(a));
    if (!offers.length) return { ok: false, verdict: 'refused', rail: 'chart', code: 'NO_OFFER', message: 'No payment option this agent can use: x402 "exact" in official USDC on one of its networks. Nothing was paid.' };
    const o = offers[0];
    const act = { type: 'x402', chain: o.usdc.chain, asset: 'USDC', amount: o.usd, usd: o.usd, to: getAddress(o.payTo), api, url: url.slice(0, 300), what: clean(p.what || parsed.resource.description, 60) || 'API call', source: api,
      offer: { version: parsed.version, raw: o.raw, network: o.network, chainId: o.chainId, amount: o.amount, asset: o.asset, payTo: o.payTo, maxTimeoutSeconds: o.maxTimeoutSeconds, extra: { name: o.extra.name, version: o.extra.version } },
      required: { resource: parsed.raw.resource || null, extensions: parsed.raw.extensions || null } };
    const v = x402Check(a, act);
    if (v.v === 'refused') {
      countRefusal(a, v.rail); await save('agents');
      await pushActivity({ kind: 'agent', title: a.name + ' was stopped', detail: 'API payment · ' + api + ' · ' + v.rail + ' · ' + v.message + (origin ? ' · from ' + origin : ''), usd: 0, status: 'refused', agentId: a.id, rail: v.rail, code: v.code });
      emit('agent', { id: a.id, event: 'refused' }); return { ok: false, verdict: 'refused', rail: v.rail, code: v.code, message: v.message };
    }
    if (v.v === 'needs_approval') {
      const ap = { id: uid('ap'), agentId: a.id, agent: a.name, origin: origin || null, action: act, createdAt: now(), expiresAt: now() + lockSecOf(a) * 1000, status: 'pending' };
      S.approvals.unshift(ap); if (S.approvals.length > 100) S.approvals.length = 100; await save('approvals');
      await pushActivity({ kind: 'agent', title: a.name + ' asks to pay an API', detail: act.amount + ' USDC · ' + api + ' · lighthouse', usd: 0, status: 'pending', agentId: a.id, rail: 'lighthouse', code: 'NEEDS_APPROVAL', amount: act.amount, sym: 'USDC' });
      emit('approval', { id: ap.id, status: 'pending', kind: 'approval' });
      return { ok: true, verdict: 'needs_approval', rail: 'lighthouse', approvalId: ap.id, expiresAt: ap.expiresAt, message: v.message };
    }
    return guard(async () => { const r = await x402Sign(a, act, null); return r.ok ? { ok: true, verdict: 'allowed', receiptId: r.receipt.id, receipt: r.receipt, payment: r.receipt.payment } : r; });
  }
  // sign the EIP-3009 authorization with the agent's account; counts on the lines right away (the facilitator settles it within minutes)
  async function x402Sign(a, act, approvalId) {
    const c = chainById(act.chain), w = wallet(a.walletId) || wallet(S.active), o = act.offer;
    let acc; try { acc = await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);
    try { const bal = await rpcFor(c).readContract({ address: o.asset, abi: erc20Abi, functionName: 'balanceOf', args: [acc.address] }); if (BigInt(bal) < BigInt(o.amount)) return err('FUNDS', 'Not enough USDC. Nothing was paid.'); }
    catch (e) { return err('RPC', 'The network did not answer. Nothing was paid.'); }
    const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const { typed, validBefore } = authorizationFor({ ...o, extra: o.extra }, acc.address, Math.floor(now() / 1000), nonce);
    const sig = await acc.signTypedData(typed);
    const hd = paymentHeader(o.version, o, act.required, sig, typed);
    addSpend(a, act.usd); await save('agents');
    const rc = { id: uid('rc'), ts: now(), agentId: a.id, agent: a.name, kind: 'x402', chain: c.id, asset: 'USDC', amount: act.amount, usd: act.usd, to: act.to, api: act.api, url: act.url, source: act.api, approvalId: approvalId || null,
      nonce, validBefore: validBefore * 1000, payment: { header: hd.name, value: hd.value, x402Version: o.version } };
    S.receipts.unshift(rc); if (S.receipts.length > 500) S.receipts.length = 500; await save('receipts');
    await pushActivity({ kind: 'agent', asset: 'USDC', title: a.name + ' paid an API ' + act.amount + ' USDC', detail: act.api + ' · signed, settles when the API takes it · ' + c.name, usd: -act.usd, status: 'done', agentId: a.id, amount: act.amount, sym: 'USDC' });
    emit('agent', { id: a.id, event: 'spent' });
    return { ok: true, receipt: rc };
  }
  function railCheck(a, act) {
    const sw = switchRail(a, 'paid'); if (sw) return { v: 'refused', ...sw };
    if (a.chains.indexOf(act.chain) < 0) return { v: 'refused', rail: 'chart', code: 'NOT_ALLOWED', message: 'Network not on the chart (' + act.chain + '). Nothing was paid.' };
    const ok = ADDR_RE.test(String(act.to || '')) && a.allowlist.some(x => x.chain === act.chain && x.address.toLowerCase() === String(act.to).toLowerCase());
    if (!ok) return { v: 'refused', rail: 'chart', code: 'UNKNOWN_ADDRESS', message: 'Unknown address. Nothing was paid.' };
    if (a.requireSource && !act.source) return { v: 'refused', rail: 'sounding', code: 'NO_SOURCE', message: 'No price source given. Nothing was paid.' };
    const vb = budgetRail(a, act.usd, 'paid'); if (vb) return { v: 'refused', ...vb };
    if (act.usd > a.approveAbove + 1e-9) return { v: 'needs_approval', rail: 'lighthouse', code: 'NEEDS_APPROVAL', message: 'Above ' + a.approveAbove + ' USD: waits for your approval.' };
    return { v: 'allowed' };
  }
  async function pay(a, act, approvalId, x) {                             // a real agent payment: USDC from its wallet; x is a plan step { planId, stepKey, stepId }
    x = x || {};
    const c = chainById(act.chain), t = agentUsdc(c), w = wallet(a.walletId) || wallet(S.active);
    let acc; try { acc = x.acc || await signerOf(w); } catch (e) { return err('BAD_VAULT', e.message); } if (!acc) return watchErr(w);   // x.acc: account from the trading session lease
    if (!t) return err('BAD_ARG', 'No official USDC on ' + c.name + '. Nothing was paid.');
    const bl = await inflightBlock(c, acc.address); if (bl) return bl;    // the previous signature from this account is not settled yet
    const raw = parseUnits(amountStr(act.amount, t.decimals), t.decimals), to = getAddress(act.to);
    let q; try { q = await quoteTx(c, t, acc.address, to, raw, ERC8021_SUFFIX); } catch (e) { return err('RPC', 'The network did not answer. Nothing was paid.'); }
    if (raw > q.bal) return err('FUNDS', 'Not enough USDC. Nothing was paid.');
    if ((t.native ? raw + q.feeWei : q.feeWei) > q.nat) return err('FUNDS', 'Not enough ' + coinWord(c) + ' for the network fee. Nothing was paid.');
    const st = approvalId ? stepper(approvalId, a, c) : x.stepKey ? stepper(x.stepId, a, c, x.stepKey) : null;
    const { hash, unknown } = await send(c, acc, q, st, { kind: 'pay', agentId: a.id, approvalId: approvalId || null, planId: x.planId || null, usd: act.usd });
    if (st) st(unknown ? 'unknown' : 'broadcast', { hash });
    // outcome unknown: the line is counted right away (the safe side); settling gives it back if the nonce was taken by another transaction
    addSpend(a, act.usd); await save('agents');
    const rc = { id: uid('rc'), ts: now(), agentId: a.id, agent: a.name, chain: c.id, asset: 'USDC', amount: act.amount, usd: act.usd, to, source: act.source, approvalId: approvalId || null, hash, ...(unknown ? { status: 'unknown' } : {}), ...(x.planId ? { planId: x.planId } : {}) };
    S.receipts.unshift(rc); if (S.receipts.length > 500) S.receipts.length = 500; await save('receipts');
    const ac = await pushActivity({ kind: 'agent', asset: 'USDC', title: a.name + (unknown ? ' payment ' + act.amount + ' USDC: status unknown' : ' paid ' + act.amount + ' USDC'), detail: (act.what || 'payment') + ' on ' + c.name + (unknown ? ' · counted on the line until the wallet finds out' : ''), usd: act.usd, status: unknown ? 'unknown' : 'pending', agentId: a.id, receiptId: rc.id, hash, chain: c.id, amount: Number(act.amount), toAddr: to, fromAddr: acc.address, feeEst: fmt(q.feeWei, 18), feeSymbol: c.symbol, ...(x.planId ? { planId: x.planId } : {}) });
    if (unknown) await noteInflight(hash, { actId: ac.id, receiptId: rc.id, counted: true, day: a.day, week: a.week, month: a.month });
    watch(c, hash, ac.id, st); emit('agent', { id: a.id, event: 'spent' });
    return unknown ? err('UNCERTAIN', UNCERTAIN_MSG, { hash, receiptId: rc.id, receipt: rc }) : { ok: true, receipt: rc };
  }
  async function tick() {
    await ready; let ch = false;
    await expireAll();                                                    // temporary access ended: the agent pauses even without the panel
    for (const x of S.approvals) if (x.status === 'pending' && now() >= x.expiresAt) {
      x.status = 'expired'; ch = true;
      await pushActivity({ kind: 'agent', title: x.agent + ' request timed out', detail: 'Time-lock ran out with no answer. Default is safe: not sent.', usd: 0, status: 'refused', agentId: x.agentId, rail: 'lighthouse', code: 'TIMED_OUT', amount: x.action && x.action.amount, sym: x.action && (x.action.type === 'swap' ? x.action.from : x.action.asset || 'USDC'), net: x.action && x.action.chain, approvalId: x.id });
      emit('approval', { id: x.id, status: 'expired' });
    }
    // the request got stuck in 'sending' (the service worker died mid-send): the payment may or may not have left. Money is declared neither gone nor intact.
    for (const x of S.approvals) if (x.status === 'sending' && !inflight.has(x.id) && now() - (x.sendingAt || x.createdAt) >= sendingTimeoutSec * 1000) {
      const rc = S.receipts.find(r => r.approvalId === x.id);
      if (rc) { x.status = 'approved'; ch = true; emit('approval', { id: x.id, status: 'approved' }); continue; }   // receipt written: the payment was sent
      x.status = 'unknown'; x.note = UNKNOWN_NOTE; ch = true;
      await pushActivity({ kind: 'agent', title: x.agent + ': payment status unknown', detail: UNKNOWN_NOTE, usd: 0, status: 'unknown', agentId: x.agentId });
      emit('approval', { id: x.id, status: 'unknown' });
    }
    if (ch) await save('approvals');
  }
  return API;
}
