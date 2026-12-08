// Wallet chat: offline mode (no server) and shared proposal validation.
// Parses simple requests (RU + EN) into the same cards the server sends: swap, pause/resume an agent, send to a contact by name;
// answers about the balance and agent spend from context, and frequent questions from the FAQ (src/chat/faq.js is built from the server knowledge base).
// Signs nothing and changes nothing: a swap/send card only opens the screen, an agent card is a button the owner presses.
import { CHAINS, ALL_CHAINS, TOKENS, DEX, cleanText } from '../core/chains.js';
import { FAQ } from './faq.js';

const SYM_RE = /^[\w.$+\-]{1,12}$/;
const ADDRISH = /0x[0-9a-fA-F]{6,}/;
export const isRu = t => /[а-яё]/i.test(String(t || ''));
const chainOk = id => CHAINS.some(c => c.id === id);
const chainName = id => (CHAINS.find(c => c.id === id) || {}).name || id;
// symbol from the network registry (case-insensitive) -> exact spelling, else null
export function regSymbol(chain, sym) {
  const s = String(sym || '').trim(); if (!s) return null;
  const t = (TOKENS[chain] || []).find(x => x.symbol === s) || (TOKENS[chain] || []).find(x => x.symbol.toLowerCase() === s.toLowerCase());
  return t ? t.symbol : null;
}
const fmtAmt = n => { const x = Number(n); return Number.isFinite(x) ? Number(x.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 12, useGrouping: false }) : String(n); };
const money = n => { const x = Math.round(Number(n || 0) * 100) / 100; return String(x); };
// agent or contact name (owner's label): up to 24 characters, no control characters, does not look like an address
export function cleanName(x) { const n = cleanText(x, 40).replace(/[<>]/g, '').replace(/^@/, '').slice(0, 24).trim(); return n && !ADDRISH.test(n) ? n : null; }
const low = s => String(s || '').toLowerCase();

// swap proposal (from the server or offline parsing) -> clean { type, chain, from, to, amount } + error (readable text) or null
export function checkProposal(p, holdings) {
  if (!p || typeof p !== 'object' || p.type !== 'swap') return null;
  const chain = String(p.chain || ''); if (!chainOk(chain)) return null;
  const rawFrom = cleanText(p.from, 12).replace(/^@/, ''), rawTo = cleanText(p.to, 12).replace(/^@/, '');
  if (!SYM_RE.test(rawFrom) || !SYM_RE.test(rawTo)) return null;
  const amount = Number(String(p.amount == null ? '' : p.amount).replace(',', '.'));
  if (!(amount > 0) || !Number.isFinite(amount) || amount > 1e15) return null;
  const from = regSymbol(chain, rawFrom), to = regSymbol(chain, rawTo);
  const out = { type: 'swap', chain, from: from || rawFrom.toUpperCase(), to: to || rawTo.toUpperCase(), amount: fmtAmt(amount) };
  const net = chainName(chain);
  if (!from) out.error = out.from + ' is not in the Tide Wallet token list for ' + net + '.';
  else if (!to) out.error = out.to + ' is not in the Tide Wallet token list for ' + net + '.';
  else if (from === to) out.error = 'Pick two different coins.';
  else {
    const h = (holdings || []).find(x => x.symbol === from), have = h ? Number(h.amount) : 0;
    if (!(have > 0)) out.error = 'You have no ' + from + ' on ' + net + '.';
    else if (amount > have * 1.0001) out.error = 'You have about ' + fmtAmt(have) + ' ' + from + ' on ' + net + ', less than ' + out.amount + '.';
  }
  return out;
}
const findAgent = (agents, name) => { const n = low(name); return (agents || []).find(a => low(a.name) === n) || null; };
// agent card: { type:'agent', agent, action:'pause'|'resume' } + error; the name is normalized to the spelling in the agent list
export function checkAgentAction(p, agents) {
  if (!p || typeof p !== 'object' || p.type !== 'agent') return null;
  const name = cleanName(p.agent); if (!name || (p.action !== 'pause' && p.action !== 'resume')) return null;
  const a = findAgent(agents, name), out = { type: 'agent', agent: a ? a.name : name, action: p.action };
  if (!a) out.error = 'There is no agent named ' + name + ' in this wallet.';
  else if (a.killed) out.error = a.name + ' was shut down. It cannot be paused or turned on again.';
  else if (p.action === 'pause' && a.paused) out.error = a.name + ' is already paused.';
  else if (p.action === 'resume' && !a.paused) out.error = a.name + ' is already on.';
  return out;
}
// send card: { type:'send', chain, asset, amount, to: contact name } + error. No address here: the Send screen fills it from contacts.
export function checkSend(p, ctx) {
  ctx = ctx || {};
  if (!p || typeof p !== 'object' || p.type !== 'send') return null;
  const chain = String(p.chain || ''); if (!chainOk(chain)) return null;
  const rawAsset = cleanText(p.asset, 12).replace(/^@/, ''); if (!SYM_RE.test(rawAsset)) return null;
  const name = cleanName(p.to != null ? p.to : p.to_contact); if (!name) return null;
  const amount = Number(String(p.amount == null ? '' : p.amount).replace(',', '.'));
  if (!(amount > 0) || !Number.isFinite(amount) || amount > 1e15) return null;
  const asset = regSymbol(chain, rawAsset), net = chainName(chain);
  const same = (ctx.contacts || []).filter(c => low(c.name) === low(name)), here = same.find(c => !c.chain || c.chain === chain);
  const out = { type: 'send', chain, asset: asset || rawAsset.toUpperCase(), amount: fmtAmt(amount), to: here ? here.name : same[0] ? same[0].name : name };
  if (!asset) out.error = out.asset + ' is not in the Tide Wallet token list for ' + net + '.';
  else if (!same.length) out.error = 'There is no contact named ' + name + '. Add it in Menu → Contacts first.';
  else if (!here) out.error = out.to + ' is saved for ' + same.map(c => chainName(c.chain)).join(' and ') + ', not for ' + net + '.';
  else if (chain === ctx.chain && Array.isArray(ctx.holdings)) {
    const h = ctx.holdings.find(x => x.symbol === asset), have = h ? Number(h.amount) : 0;
    if (!(have > 0)) out.error = 'You have no ' + asset + ' on ' + net + '.';
    else if (amount > have * 1.0001) out.error = 'You have about ' + fmtAmt(have) + ' ' + asset + ' on ' + net + ', less than ' + out.amount + '.';
  }
  return out;
}
// any card (from the server): by type
export function checkAny(p, ctx) {
  ctx = ctx || {};
  if (!p || typeof p !== 'object') return null;
  if (p.type === 'swap') return checkProposal(p, ctx.holdings);
  if (p.type === 'agent') return checkAgentAction(p, ctx.agents);
  if (p.type === 'send') return checkSend(p, ctx);
  if (p.type === 'rail') return checkRailChange(p, ctx.agents);
  if (p.type === 'stop_all') return checkStopAll(ctx.agents);
  return null;
}

// ---------- swap phrase parsing (v8) ----------
// Coins by symbol, name, RU/EN alias or typo ("ssol", "солану", "эфира"), amounts in coins or in dollars ("$5", "1 доллар", "на 5 баксов"),
// cross-network asks (ETH -> SOL: an honest "not yet" + what works) and a draft: what the user already said is kept, only the missing piece is asked.
const SWAP_EN = /\b(swap|exchange|convert|trade|sell|buy)\b/i, SWAP_RU = /(свап|своп|обмен|помен|конверт|продай|продать|купи|купить)/i;
const BUY = /\b(buy)\b|куп/i;
function chainFromText(t, fallback) {                                       // sends: "on Base Sepolia" / "on sepolia"
  if (/base[\s-]*sepolia|\bbase\b|базе|base\s*сеп/i.test(t)) return 'base-sepolia';
  if (/\bsepolia\b|сепол/i.test(t)) return 'sepolia';
  return fallback;
}
const NONEVM_COIN = { SOL: 'solana', BTC: 'bitcoin', TRX: 'tron', XLM: 'stellar' };
const NONEVM_NAME = { solana: 'Solana', bitcoin: 'Bitcoin', tron: 'Tron', stellar: 'Stellar' };
const netLabel = id => NONEVM_NAME[id] || chainName(id);
// coin words (lower case) -> symbol; Cyrillic words also by stem (any case ending: эфира, солану, биткоины)
const COIN_WORDS = { eth: 'ETH', ether: 'ETH', ethereum: 'ETH', etherium: 'ETH', етх: 'ETH', этх: 'ETH', sol: 'SOL', solana: 'SOL', сол: 'SOL', btc: 'BTC', bitcoin: 'BTC', xbt: 'BTC', бтц: 'BTC', бтк: 'BTC',
  trx: 'TRX', tron: 'TRX', xlm: 'XLM', stellar: 'XLM', lumens: 'XLM', usdc: 'USDC', usdt: 'USDT', tether: 'USDT', dai: 'DAI', bnb: 'BNB', matic: 'POL', pol: 'POL', avax: 'AVAX', weth: 'WETH', wbtc: 'WBTC', pepe: 'PEPE', shib: 'SHIB' };
const COIN_STEMS = [['эфир', 'ETH'], ['этери', 'ETH'], ['ефир', 'ETH'], ['солан', 'SOL'], ['биткоин', 'BTC'], ['биткойн', 'BTC'], ['биток', 'BTC'], ['битк', 'BTC'], ['тетер', 'USDT'], ['тезер', 'USDT'], ['юсдт', 'USDT'],
  ['юсдс', 'USDC'], ['юсдц', 'USDC'], ['трон', 'TRX'], ['стеллар', 'XLM'], ['люмен', 'XLM'], ['матик', 'POL'], ['авакс', 'AVAX'], ['бнб', 'BNB']];
// typo targets (edit distance <= 2 for words of 4+ letters; <= 1 against 3-letter names)
const FUZZY_WORDS = [['ethereum', 'ETH'], ['ether', 'ETH'], ['eth', 'ETH'], ['solana', 'SOL'], ['sol', 'SOL'], ['bitcoin', 'BTC'], ['btc', 'BTC'], ['usdc', 'USDC'], ['usdt', 'USDT'], ['tether', 'USDT'], ['tron', 'TRX'],
  ['stellar', 'XLM'], ['эфир', 'ETH'], ['эфириум', 'ETH'], ['солана', 'SOL'], ['биткоин', 'BTC'], ['тетер', 'USDT']];
const USD_WORD = /^(?:usd|dollars?|bucks?|долл\S*|долар\S*|бакс\S*)$/iu, MAX_WORD = /^(?:all|max|everything|всё|все|весь|максимум)$/iu;
const CONN_TO = new Set(['to', 'into', 'for', 'на', 'в', 'во']), CONN_FROM = new Set(['with', 'using', 'from', 'за', 'из']);
// never a coin, never fuzzy-matched (verbs and filler around a swap)
const NOT_COIN = new Set(['with', 'what', 'that', 'this', 'from', 'into', 'swap', 'sell', 'send', 'please', 'want', 'need', 'have', 'much', 'many', 'some', 'more', 'less', 'just', 'also', 'then', 'only', 'would', 'like',
  'change', 'trade', 'exchange', 'convert', 'coin', 'coins', 'token', 'tokens', 'worth', 'half', 'хочу', 'надо', 'нужно', 'пожалуйста', 'мне', 'меня', 'сколько', 'можно', 'могу', 'монету', 'монеты', 'монет', 'токен', 'токены']);
// common words that are also a token symbol somewhere (ANY, ONE…): not a coin when typed in lower case
const COMMON = new Set(['any', 'all', 'max', 'for', 'the', 'one', 'can', 'are', 'not', 'new', 'now', 'get', 'pay', 'buy', 'win', 'to', 'on', 'in', 'me', 'my', 'it', 'is', 'and', 'or', 'of', 'at', 'by', 'up', 'so', 'do',
  'go', 'no', 'yes', 'ok', 'hi', 'how', 'why', 'who', 'you', 'see', 'top', 'key', 'pls', 'fun', 'cat', 'dog', 'link', 'uni', 'op', 'mon', 'hype', 'sei', 'arc']);
function editDist(a, b, max) {                                               // Damerau (optimal string alignment); > max -> max + 1
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
let ANY_SYM = null;                                                          // symbols of every EVM network (built once)
const anySymbol = s => { if (!ANY_SYM) { ANY_SYM = new Map(); for (const c of CHAINS) for (const t of TOKENS[c.id] || []) if (!ANY_SYM.has(t.symbol.toLowerCase())) ANY_SYM.set(t.symbol.toLowerCase(), t.symbol); } return ANY_SYM.get(String(s).toLowerCase()) || null; };
// one word -> { sym, net? (non-EVM home network), off? (not on this network), strong (surely meant as a coin) } | null. fuzzy: typo tolerance (only where a coin is expected)
export function resolveCoin(word, chain, fuzzy) {
  const w = String(word || '').replace(/^@/, ''), l = w.toLowerCase(); if (!w || NOT_COIN.has(l)) return null;
  const reg = COMMON.has(l) && w !== w.toUpperCase() ? null : regSymbol(chain, w);
  let c = null, strong = false;
  if (reg) { c = reg; strong = l.length > 1 && (w === w.toUpperCase() || !!COIN_WORDS[l]); }
  if (!c && COIN_WORDS[l]) { c = COIN_WORDS[l]; strong = true; }
  if (!c) { const s = COIN_STEMS.find(x => l.startsWith(x[0])); if (s) { c = s[1]; strong = true; } }
  if (!c) { const k = l.replace(/(.)\1+/gu, '$1'); if (k !== l && (COIN_WORDS[k] || regSymbol(chain, k))) { c = COIN_WORDS[k] || regSymbol(chain, k); strong = true; } }   // "ssol", "ethh"
  if (!c && fuzzy && l.length >= 4 && /^\p{L}+$/u.test(l)) {
    const k = l.replace(/(.)\1+/gu, '$1'); let best = null, bd = 9;
    for (const [name, sym] of FUZZY_WORDS) {
      if (name[0] !== k[0]) continue; const lim = name.length <= 3 ? (k.length >= 4 ? 1 : 0) : 2, dd = editDist(k, name, lim);
      if (dd <= lim && dd < bd) { bd = dd; best = sym; }
    }
    if (best) { c = best; strong = true; }
  }
  if (!c && w.length >= 3 && w === w.toUpperCase() && /^[A-Z][A-Z0-9.]+$/.test(w) && anySymbol(w)) { c = anySymbol(w); strong = true; }   // WBTC typed on a network without it
  if (!c) return null;
  const here = chainOk(chain) ? regSymbol(chain, c) : null;
  if (here) return { sym: here, strong };
  if (NONEVM_COIN[c]) return { sym: c, net: NONEVM_COIN[c], strong };
  return { sym: c, off: true, strong };
}
// network phrases -> marks: "on Base Sepolia", "в сети Ethereum", "Solana network", "на солане" (bare only for names that are not coins)
const NET_NAMES = [
  ['base[\\s-]*sepolia|базе?[\\s-]*сеполи\\S*', 'base-sepolia', 0], ['sepolia|сеполи\\S*', 'sepolia', 0], ['ethereum|етериум\\S*|эфириум\\S*', 'ethereum', 'эфириуме|етериуме|эфире'],
  ['arbitrum(?:\\s+one)?|арбитрум\\S*', 'arbitrum', 0], ['optimism|оптимизм\\S*', 'optimism', 0], ['polygon|полигон\\S*', 'polygon', 0], ['linea|линеа', 'linea', 0], ['zksync(?:\\s+era)?', 'zksync', 0],
  ['bnb\\s+chain|bsc|binance\\s+smart\\s+chain', 'bnb', 0], ['avalanche', 'avalanche', 0], ['monad|монад\\S*', 'monad', 0], ['hyperevm', 'hyperevm', 0], ['megaeth', 'megaeth', 0], ['robinhood(?:\\s+chain)?', 'robinhood', 0],
  ['base|баз[еау]', 'base', 0], ['solana|солан\\S*', 'solana', 'солане'], ['bitcoin|биткоин\\S*|биткойн\\S*', 'bitcoin', 'биткоине|биткойне'], ['tron|трон\\S*', 'tron', 'троне'], ['stellar|стеллар\\S*', 'stellar', 'стелларе']];
const B0 = '(^|[^\\p{L}\\p{N}_@])', B1 = '(?=$|[^\\p{L}\\p{N}_])', PRE = '(?:(?:on|in|via|over)\\s+(?:the\\s+)?|(?:в|на|во)\\s+сет[иь]\\s+|сеть\\s+)', SUF = '(?:\\s+(?:network|chain|mainnet|сеть|сети))';
const NET_RES = NET_NAMES.map(([src, id, loc]) => [id, [new RegExp(B0 + PRE + '(?:' + src + ')' + SUF + '?' + B1, 'giu'), new RegExp(B0 + '(?:' + src + ')' + SUF + B1, 'giu'),
  ...(loc ? [new RegExp(B0 + '(?:в|на)\\s+(?:' + loc + ')' + B1, 'giu')] : [new RegExp(B0 + '(?:' + src + ')' + B1, 'giu')])]]);
function markNets(t, testnet) {
  const nets = []; let s = String(t);
  for (const [id0, res] of NET_RES) {
    const id = id0 === 'base' && testnet ? 'base-sepolia' : id0;
    for (const re of res) s = s.replace(re, (all, pre) => { nets.push(id); return pre + ' ⟦n' + (nets.length - 1) + '⟧ '; });
  }
  return { s, nets };
}
const priceNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e9 ? n : null; };
// USD price of a coin known to the router: holdings[].priceUsd, then ctx.prices[SYM]. Unknown -> null (we ask for the coin amount, never guess)
export function priceOf(sym, ctx) {
  ctx = ctx || {}; const h = (ctx.holdings || []).find(x => x && x.symbol === sym);
  return (h && priceNum(h.priceUsd)) || (ctx.prices && typeof ctx.prices === 'object' && Object.hasOwn(ctx.prices, sym) ? priceNum(ctx.prices[sym]) : null) || null;
}
const heldOf = (sym, ctx) => { const h = ((ctx && ctx.holdings) || []).find(x => x && x.symbol === sym); return h && Number(h.amount) > 0 ? Number(h.amount) : 0; };
const usdTxt = n => '$' + (Math.round(Number(n) * 100) / 100).toFixed(2);
const priceTxt = p => '$' + (p >= 100 ? Math.round(p).toLocaleString('en-US') : String(Number(p.toPrecision(4))));
const nativeOf = chain => ((TOKENS[chain] || []).find(t => t.native) || {}).symbol || null;
const STABLE = ['USDC', 'USDT', 'DAI', 'USDC.e', 'USDT0', 'PYUSD', 'USDS'];

// text -> parts of a swap request: { verb, buy, from, to, num:{v,raw}|null, usd, max, fromNet, toNet, globalNet, swapish, words, coins }
function swapParts(text, ctx) {
  const ctxChain = chainOk(ctx.chain) ? ctx.chain : CHAINS[0].id, mk = markNets(String(text || ''), /sepolia/.test(ctxChain));
  const toks = [], re = /⟦n(\d+)⟧|@([\w.$+\-]{1,12})|(\d+(?:[.,]\d+)?)|(\$)|(->|→|=>)|([\p{L}\d][\p{L}\p{N}.]*)/gu; let m;
  while ((m = re.exec(mk.s))) {
    if (m[1] != null) toks.push({ k: 'net', chain: mk.nets[+m[1]] });
    else if (m[2]) toks.push({ k: 'at', w: m[2] });
    else if (m[3]) toks.push({ k: 'num', v: Number(m[3].replace(',', '.')), raw: m[3].replace(',', '.') });
    else if (m[4]) toks.push({ k: 'usd' });
    else if (m[5]) toks.push({ k: 'to', w: '->' });
    else {
      const w = m[6].replace(/\.+$/, ''), l = w.toLowerCase(); if (!w) continue;
      if (CONN_TO.has(l)) toks.push({ k: 'to', w: l }); else if (CONN_FROM.has(l)) toks.push({ k: 'from', w: l });
      else if (USD_WORD.test(l)) toks.push({ k: 'usd' }); else if (MAX_WORD.test(l)) toks.push({ k: 'max' });
      else if (SWAP_EN.test(l) || SWAP_RU.test(l)) toks.push({ k: 'verb', buy: BUY.test(l) });
      else toks.push({ k: 'word', w });
    }
  }
  const verb = toks.some(x => x.k === 'verb'), buy = toks.some(x => x.k === 'verb' && x.buy);
  const mentionOf = w => (ctx.mentions || []).find(x => x && low(x.symbol) === low(w) && chainOk(x.chain)) || null;
  const nets = toks.filter(x => x.k === 'net').map(x => x.chain), oneNet = nets.length && nets.every(n => n === nets[0]) ? nets[0] : null;
  const firstAt = toks.find(x => x.k === 'at' && mentionOf(x.w)), chain0 = oneNet && chainOk(oneNet) ? oneNet : firstAt ? mentionOf(firstAt.w).chain : ctxChain;
  const coins = [], netMarks = []; let hint = null, num = null, usd = false, max = false, conn = false, words = 0, plain = 0;
  toks.forEach((x, i) => {
    const prev = toks[i - 1], next = toks[i + 1];
    if (x.k === 'to' || x.k === 'from') { conn = true; hint = x.k === 'to' && buy && x.w === 'for' ? 'from' : x.k; }
    else if (x.k === 'num') { hint = null; if (!num) { num = x; usd = !!((prev && prev.k === 'usd') || (next && next.k === 'usd')); } }
    else if (x.k === 'max') max = true;
    else if (x.k === 'net') netMarks.push({ chain: x.chain, after: coins.length });
    else if (x.k === 'at' || x.k === 'word') {
      words++;
      const slot = !!prev && ['verb', 'to', 'from', 'num', 'usd', 'max'].includes(prev.k) || (!!next && (next.k === 'to' || next.k === 'from'));
      let c = null;
      if (x.k === 'at') {                                                  // @ETH (a coin mention carries its network); @Bob (a contact) is not a coin
        const mm = mentionOf(x.w), contact = (ctx.contacts || []).some(cn => cn && low(cn.name) === low(x.w));
        c = mm ? { sym: regSymbol(mm.chain, mm.symbol) || mm.symbol, chain: mm.chain } : contact ? null : (resolveCoin(x.w, chain0, true) || (verb ? { sym: x.w.toUpperCase(), off: true } : null));
        if (c) { c.at = true; c.strong = true; }
      }
      else { c = resolveCoin(x.w, chain0, slot); if (!c) plain++; }
      if (c) { if (!coins.length || coins[coins.length - 1].sym !== c.sym) coins.push({ ...c, hint }); hint = null; }
    }
  });
  let from = coins.find(c => c.hint === 'from') || null, to = coins.find(c => c.hint === 'to' && c !== from) || null;
  const free = coins.filter(c => !c.hint);
  if (buy) { if (!to) to = free.find(c => c !== from) || null; if (!from) from = free.find(c => c !== to) || null; }
  else { if (!from) from = free.find(c => c !== to) || null; if (!to) to = free.find(c => c !== from) || null; }
  let fromNet = null, toNet = null;
  if (netMarks.length >= 2 && !oneNet) { fromNet = netMarks[0].chain; toNet = netMarks[netMarks.length - 1].chain; }
  const at = coins.some(c => c.at);
  // swap-like without a verb: "@ETH 1 доллар на sol", "ETH на солану", "eth -> usdc"
  const swapish = verb || (at && (!!num || coins.length >= 2)) || (!!from && !!to && conn && from.strong && to.strong);
  return { verb, buy, from, to, num, usd, max, fromNet, toNet, globalNet: oneNet, ctxChain, swapish, words, plain, coins };
}
export function looksLikeSwap(text, ctx) { return swapParts(text, ctx || {}).swapish; }
// quick replies under an ask (the wallet may draw them as chips; the text is also in the answer)
const replies = list => { const out = []; for (const r of list) { if (r && !out.some(x => x.text === r.text)) out.push(r); } return out.slice(0, 4); };
function coinChoices(chain, ctx, exclude) {
  const hs = chain === ctx.chain ? (ctx.holdings || []).filter(h => h && h.amount > 0).map(h => h.symbol) : [];
  return [...new Set([...hs, regSymbol(chain, 'USDC'), nativeOf(chain)].filter(s => s && regSymbol(chain, s) && !exclude.includes(s)))].slice(0, 4);
}
function amountReplies(sym, ctx, ru) {
  const p = priceOf(sym, ctx), have = heldOf(sym, ctx), out = [];
  if (p) { for (const u of [1, 5, 10]) if (!have || u / p <= have) out.push({ label: '$' + u, text: '$' + u }); }
  else if (have) { for (const f of [0.1, 0.5]) { const x = fmtAmt(Number((have * f).toPrecision(3))); out.push({ label: x + ' ' + sym, text: x }); } }
  if (have) out.push({ label: ru ? 'Всё (' + fmtAmt(have) + ')' : 'All (' + fmtAmt(have) + ')', text: ru ? 'всё' : 'all' });
  return replies(out);
}
// amount in units of `sym`: coins, dollars (converted with the known price) or "all"
function amountFor(sym, P, ctx, ru) {
  if (P.max) { const h = heldOf(sym, ctx); return h ? { amount: String(h) } : {}; }
  if (P.usdAmount) {
    const p = priceOf(sym, ctx); if (!p) return { noPrice: true };
    const a = Number((P.usdAmount / p).toPrecision(4));
    return { amount: fmtAmt(a), note: '≈ ' + usdTxt(P.usdAmount) + ' = ' + fmtAmt(a) + ' ' + sym + ' (1 ' + sym + (ru ? ' ≈ ' : ' ≈ ') + priceTxt(p) + ').' };
  }
  return P.amount ? { amount: P.amount } : {};
}
const draftOf = (chain, from, to, P) => { const d = { kind: 'swap', chain }; if (from) d.from = from; if (to) d.to = to; if (P.amount) d.amount = P.amount; if (P.usdAmount) d.usd = P.usdAmount; if (P.max) d.max = true; return d; };
// a draft kept from the previous answer (service.js passes it as ctx.draft) -> clean or null
export function cleanDraft(d) {
  if (!d || typeof d !== 'object' || d.kind !== 'swap' || !chainOk(d.chain)) return null;
  const out = { kind: 'swap', chain: d.chain };
  for (const k of ['from', 'to']) if (d[k] != null) { const s = cleanText(d[k], 12); if (!SYM_RE.test(s)) return null; out[k] = s; }
  if (d.amount != null) { const a = Number(d.amount); if (!(a > 0) || a > 1e15) return null; out.amount = fmtAmt(a); }
  if (d.usd != null) { const u = Number(d.usd); if (!(u > 0) || u > 1e9) return null; out.usd = Math.round(u * 100) / 100; }
  if (d.max === true) out.max = true;
  if (d.lang === 'ru' || d.lang === 'en') out.lang = d.lang;
  return out;
}
// ETH -> SOL, ETH on Base -> USDC on Arbitrum: no cross-network swaps yet; offer what works (swap inside the network, Receive on the other one)
function crossReply(P, ctx, ru) {
  const { from, fromChain, to, toChain } = P, A = netLabel(fromChain), B = netLabel(toChain), nonevmTo = !chainOk(toChain);
  const canSwap = !!from && chainOk(fromChain) && !!DEX[fromChain];
  const usdc = regSymbol(fromChain, 'USDC'), nat = nativeOf(fromChain);
  const alt = !canSwap ? null : STABLE.includes(from) ? (nat !== from ? nat : null) : (usdc && usdc !== from ? usdc : nat !== from ? nat : null);
  let proposal = null, note = '', draft = null;
  if (alt) {
    const a = amountFor(from, P, ctx, ru);
    if (a.amount) { proposal = checkProposal({ type: 'swap', chain: fromChain, from, to: alt, amount: a.amount }, ctx.holdings); note = a.note || ''; }
    else draft = draftOf(fromChain, from, alt, P.usdAmount && a.noPrice ? {} : P);
  }
  const head = from ? (ru ? 'Обмена между сетями в Tide Wallet пока нет: обмен идёт внутри одной сети, поэтому ' + from + ' в сети ' + A + ' здесь не превратить в ' + to + ' в сети ' + B + '.'
    : 'Tide Wallet has no cross-network swaps yet: a swap happens inside one network, so ' + from + ' on ' + A + ' cannot turn into ' + to + ' on ' + B + ' here.')
    : (ru ? 'Обмена между сетями в Tide Wallet пока нет, а ' + to + ' живёт в сети ' + B + '.' : 'Tide Wallet has no cross-network swaps yet, and ' + to + ' lives on ' + B + '.');
  const why = nonevmTo ? (ru ? ' Bitcoin, Solana, Tron и Stellar в этой версии — только отправка и получение.' : ' Bitcoin, Solana, Tron and Stellar are send and receive only in this version.')
    : (ru ? ' Для перевода между сетями нужен мост, его в кошельке пока нет.' : ' Moving coins between networks needs a bridge, which the wallet does not have yet.');
  const amt = proposal ? proposal.amount + ' ' : '';
  const items = [alt ? (proposal ? (ru ? 'карточка ниже меняет ' + amt + from + ' → ' + alt + ' в сети ' + A : 'the card below swaps ' + amt + from + ' → ' + alt + ' on ' + A)
      : (ru ? 'обмен ' + from + ' → ' + alt + ' в сети ' + A + ' (напишите сумму' + (priceOf(from, ctx) ? ', можно в долларах' : '') + ')' : 'swap ' + from + ' → ' + alt + ' on ' + A + ' (tell me how much' + (priceOf(from, ctx) ? ', dollars are fine' : '') + ')')) : null,
    ru ? 'получить ' + to + ' на ваш адрес ' + B + ': Receive → ' + B : 'receive ' + to + ' to your ' + B + ' address: Receive → ' + B].filter(Boolean);
  let text = head + why + (ru ? ' Что работает сейчас: ' : ' What works now: ') + items.join('; ') + '.';
  if (note) text += ' ' + note;
  if (proposal && proposal.error) text += (ru ? ' На карточке: ' : ' On the card: ') + proposal.error;
  if (P.usdAmount && alt && !proposal) text += ru ? ' Цены ' + from + ' у меня сейчас нет, поэтому сумму напишите в ' + from + '.' : ' I have no price for ' + from + ' right now, so give the amount in ' + from + '.';
  // the swap stays on the source network, Receive opens the target network: two button rows, each with its own network
  const views = [...(!proposal && alt ? [{ type: 'show_actions', actions: ['swap'], chain: fromChain }] : []), { type: 'show_actions', actions: ['receive'], chain: toChain }];
  if (draft) views.push({ type: 'show_replies', replies: amountReplies(from, ctx, ru) });
  return { text, proposal, views: checkViews(views), draft };
}
// text: as it would go to the server (mentions as @SYMBOL). ctx.draft: what the previous answer asked about.
// Answer: null (not a swap) | { proposal, note? } | { ask, views?, draft? } | { text, proposal?, views } (cross-network)
export function parseSwap(text, ctx) {
  ctx = ctx || {}; const t = String(text || ''), P0 = swapParts(t, ctx), dr = cleanDraft(ctx.draft);
  let fill = false;
  if (!P0.swapish) {
    // a short follow-up to the previous ask: "sol", "0.1", "$5", "всё"
    if (!dr || P0.plain > 1 || (!P0.coins.length && !P0.num && !P0.max) || P0.coins.length > 2) return null;
    fill = true;
  }
  const ru = isRu(t) || (fill && dr.lang === 'ru'), r = swapAnswer(P0, dr, fill, ctx, ru);   // "usdc" after a Russian question: answer in Russian
  if (r) { r.ru = ru; if (r.draft) r.draft.lang = ru ? 'ru' : 'en'; }
  return r;
}
function swapAnswer(P0, dr, fill, ctx, ru) {
  let { from, to } = P0;
  const P = { amount: P0.num && !P0.usd ? P0.num.raw : null, usdAmount: P0.num && P0.usd ? P0.num.v : null, max: P0.max };
  let chainHint = null;
  if (dr && (fill || !P0.coins.length)) {                                    // keep what was already said, fill only the missing piece
    chainHint = dr.chain; const given = P0.coins;
    if (dr.from && !dr.to) { from = { sym: dr.from }; to = given.find(c => c.sym !== dr.from) || null; }
    else if (!dr.from && dr.to) { to = { sym: dr.to }; from = given.find(c => c.sym !== dr.to) || null; }
    else if (dr.from && dr.to) { from = { sym: dr.from }; to = given.find(c => c.sym !== dr.from) || { sym: dr.to }; }
    if (!P.amount && !P.usdAmount && !P.max) { if (dr.amount) P.amount = dr.amount; else if (dr.usd) P.usdAmount = dr.usd; else if (dr.max) P.max = true; }
  }
  const ctxChain = P0.ctxChain, g = P0.globalNet;
  // one named network applies to the coin we give, unless it is Solana & co. named for the coin we get ("ETH to SOL on Solana")
  const gFrom = g && (chainOk(g) || !to || (from && from.net)) ? g : null;
  const fromChain = P0.fromNet || gFrom || (from && from.chain) || (from && from.net) || chainHint || ctxChain;
  let toChain = null;
  if (to) toChain = P0.toNet || to.chain || (chainOk(fromChain) && regSymbol(fromChain, to.sym) ? fromChain : to.net || (g && g !== fromChain ? g : fromChain));
  if (from && chainOk(fromChain)) { const s = regSymbol(fromChain, from.sym); if (s) from = { ...from, sym: s }; }
  if (to && toChain === fromChain && chainOk(fromChain)) { const s = regSymbol(fromChain, to.sym); if (s) to = { ...to, sym: s }; }
  // 1) the coin we give lives on Bitcoin / Solana / Tron / Stellar: no swaps there
  if (!chainOk(fromChain)) {
    const N = netLabel(fromChain);
    return { text: ru ? 'Обменов в сети ' + N + ' в Tide Wallet пока нет: Bitcoin, Solana, Tron и Stellar в этой версии — только отправка и получение. Обмен работает в EVM-сетях (Ethereum, Base, Arbitrum и других), внутри одной сети.'
      : 'Swaps on ' + N + ' are not available in Tide Wallet yet: Bitcoin, Solana, Tron and Stellar are send and receive only in this version. Swaps work on EVM networks (Ethereum, Base, Arbitrum and others), inside one network.',
      proposal: null, views: checkViews([{ type: 'show_actions', actions: ['send', 'receive'], chain: fromChain }]) };
  }
  // 2) the coin we get lives on another network
  if (to && toChain && toChain !== fromChain) return crossReply({ ...P, from: from && from.sym, fromChain, to: to.sym, toChain }, ctx, ru);
  const chain = fromChain, net = chainName(chain), F = from && from.sym, T = to && to.sym;
  if (!F && !T) {
    const cs = coinChoices(chain, ctx, []);
    return { ask: ru ? 'Какие монеты поменять? Наберите @, чтобы выбрать монету с баланса, например: свапни 0.1 @ETH в @USDC.' : 'Which coins? Type @ to pick a coin you hold, for example: swap 0.1 @ETH to @USDC.',
      views: checkViews([{ type: 'show_replies', replies: cs.map(s => ({ label: s, text: s })) }]), draft: draftOf(chain, null, null, P) };
  }
  if (!F) {
    const cs = coinChoices(chain, ctx, [T]);
    return { ask: ru ? 'Какую монету поменять на ' + T + '?' + (cs.length ? ' Например: ' + cs.join(', ') + '.' : '') : 'Which coin do you want to swap to ' + T + '?' + (cs.length ? ' For example: ' + cs.join(', ') + '.' : ''),
      views: checkViews([{ type: 'show_replies', replies: cs.map(s => ({ label: s, text: s })) }]), draft: draftOf(chain, null, T, P) };
  }
  if (!T) {
    const cs = coinChoices(chain, ctx, [F]), a = amountFor(F, P, ctx, ru), part = a.amount ? (P.usdAmount ? usdTxt(P.usdAmount) + ' (' + a.amount + ' ' + F + ')' : a.amount + ' ' + F) : P.usdAmount ? usdTxt(P.usdAmount) + (ru ? ' в ' : ' of ') + F : F;
    return { ask: ru ? 'На какую монету поменять ' + part + '?' + (cs.length ? ' В сети ' + net + ' есть: ' + cs.join(', ') + '.' : '') : 'Swap ' + part + ' to which coin?' + (cs.length ? ' On ' + net + ' you can pick: ' + cs.join(', ') + '.' : ''),
      views: checkViews([{ type: 'show_replies', replies: cs.map(s => ({ label: s, text: s })) }]), draft: draftOf(chain, F, null, P) };
  }
  const a = amountFor(F, P, ctx, ru);
  if (a.noPrice) {
    return { ask: ru ? 'Сейчас у меня нет цены ' + F + ', поэтому ' + usdTxt(P.usdAmount) + ' в ' + F + ' не пересчитать. Сколько ' + F + ' поменять на ' + T + '?' : 'I have no price for ' + F + ' right now, so I cannot turn ' + usdTxt(P.usdAmount) + ' into ' + F + '. How much ' + F + ' to swap to ' + T + '?',
      views: checkViews([{ type: 'show_replies', replies: amountReplies(F, ctx, ru) }]), draft: draftOf(chain, F, T, {}) };
  }
  if (!a.amount) {
    const have = heldOf(F, ctx), priced = !!priceOf(F, ctx);
    return { ask: ru ? 'Сколько ' + F + ' поменять на ' + T + '?' + (have ? ' У вас ' + fmtAmt(have) + ' ' + F + '.' : '') + ' Напишите сумму в ' + F + (priced ? ' или в долларах, например 0.01 или $5.' : ', например 0.01.')
      : 'How much ' + F + ' to swap to ' + T + '?' + (have ? ' You have ' + fmtAmt(have) + ' ' + F + '.' : '') + ' Type an amount in ' + F + (priced ? ' or in dollars, for example 0.01 or $5.' : ', for example 0.01.'),
      views: checkViews([{ type: 'show_replies', replies: amountReplies(F, ctx, ru) }]), draft: draftOf(chain, F, T, {}) };
  }
  const proposal = checkProposal({ type: 'swap', chain, from: F, to: T, amount: a.amount }, ctx.holdings);
  if (!proposal) return { ask: ru ? 'Не понял сумму. Например: свапни 0.1 @ETH в @USDC.' : 'I could not read the amount. For example: swap 0.1 @ETH to @USDC.', draft: draftOf(chain, F, T, {}) };
  return a.note ? { proposal, note: a.note } : { proposal };
}

// ---------- names in text: agents and contacts (longest match; @Name or the name as a word) ----------
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function nameIn(text, names) {
  const t = String(text || ''), list = [...new Set((names || []).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const n of list) { if (new RegExp('(^|[^\\p{L}\\p{N}_])@?' + esc(n) + '(?=$|[^\\p{L}\\p{N}_])', 'iu').test(t)) return n; }
  return null;
}
const without = (t, n) => n ? String(t).replace(new RegExp('@?' + esc(n), 'giu'), ' ') : String(t);

// ---------- agents: pause / resume and spend ----------
const RESUME_RU = /(сним\S*.*пауз|снять.*пауз|возобнов|включи|запусти|продолж|разморозь)/i, PAUSE_RU = /(пауз|останови|приостанов|выключи|отключи|стоп|заморозь)/i;
const RESUME_EN = /\b(resume|unpause|restart|turn\s+(it\s+)?on|switch\s+(it\s+)?on|start|enable|continue|wake)\b/i, PAUSE_EN = /\b(pause|stop|halt|suspend|freeze|turn\s+(it\s+)?off|switch\s+(it\s+)?off|disable)\b/i;
const ALL_RE = /\b(all|every|everyone)\b.*\bagents?\b|\bstop\s+all\b|все[хм]?\s+агент|всех/i;
const SPEND_RE = /\b(spent|spend|spends|spending|spend)\b|потрат|трат|израсход|сколько.*(ушло|вывел)/i;
function agentPick(text, agents) {
  const live = (agents || []).filter(a => a && a.name);
  const n = nameIn(text, live.map(a => a.name)); if (n) return findAgent(live, n);
  const on = live.filter(a => !a.killed); if (on.length === 1 && /\bagents?\b|агент|бот|\bbot\b/i.test(text)) return on[0];
  return null;
}
export function parseAgent(text, ctx) {
  const t = String(text || ''), ru = isRu(t), agents = (ctx && ctx.agents) || [];
  const isResume = ru ? RESUME_RU.test(t) : RESUME_EN.test(t), isPause = !isResume && (ru ? PAUSE_RU.test(t) : PAUSE_EN.test(t));
  if (!isPause && !isResume) return null;
  if ((isPause && ALL_RE.test(t)) || STOPALL_RE.test(t)) return { proposal: checkStopAll(agents) };   // red card; only the owner's press stops anything
  const a = agentPick(t, agents);
  if (!a) {
    if (!/\bagents?\b|агент|бот|\bbot\b/i.test(t)) return null;            // "stop" / "start" without an agent is not about agents
    if (!agents.length) return { ask: ru ? 'В кошельке пока нет агентов.' : 'There are no agents in this wallet yet.' };
    return { ask: ru ? 'Какого агента? Например: поставь ' + agents[0].name + ' на паузу.' : 'Which agent? For example: pause ' + agents[0].name + '.' };
  }
  return { proposal: checkAgentAction({ type: 'agent', agent: a.name, action: isResume ? 'resume' : 'pause' }, agents) };
}
export function agentSpendReply(text, ctx) {
  const t = String(text || ''), ru = isRu(t), agents = (ctx && ctx.agents) || [];
  if (!SPEND_RE.test(t)) return null;
  const a = agentPick(t, agents);
  if (!a && !/\bagents?\b|агент|бот|\bbot\b/i.test(t)) return null;
  const per = /week|недел/i.test(t) ? 'week' : /month|месяц/i.test(t) ? 'month' : 'today';
  const one = x => {
    const spent = per === 'week' ? x.spentWeek : per === 'month' ? x.spentMonth : x.spentToday, line = per === 'week' ? x.weekLine : per === 'month' ? x.monthLine : x.dailyLine;
    const st = x.killed ? (ru ? 'остановлен' : 'shut down') : x.paused ? (ru ? 'на паузе' : 'paused') : (ru ? 'работает' : 'on');
    return x.name + ': ' + money(spent) + (line != null ? (ru ? ' из ' : ' of ') + money(line) : '') + ' USDC (' + st + ')';
  };
  const when = ru ? { today: 'сегодня (с 00:00 UTC)', week: 'за эту неделю (с понедельника, UTC)', month: 'за этот месяц (с 1-го числа, UTC)' }[per] : { today: 'today (since 00:00 UTC)', week: 'this week (since Monday, UTC)', month: 'this month (since the 1st, UTC)' }[per];
  if (!agents.length) return { text: ru ? 'В кошельке пока нет агентов. Подключите сайт агента: Menu → Connected sites → Connect this site.' : 'There are no agents in this wallet yet. Connect an agent site: Menu → Connected sites → Connect this site.' };
  const list = a ? [a] : agents.filter(x => !x.killed).slice(0, 6);
  return { text: (ru ? 'Траты ' + when + ': ' : 'Spent ' + when + ': ') + list.map(one).join('; ') + '.' };
}

// ---------- balance ----------
const BAL_RE = /\b(balance|balances|holdings|what do i (have|hold|own)|how much (do i have|money)|my (coins|funds|tokens))\b|баланс|сколько у меня|что у меня (есть|на счету|на кошельке)|мои монеты|мои деньги/i;
export function balanceReply(text, ctx) {
  const t = String(text || ''), ru = isRu(t); if (!BAL_RE.test(t)) return null;
  const net = chainName(ctx && ctx.chain), hs = ((ctx && ctx.holdings) || []).filter(h => h.amount > 0);
  if (!hs.length) return { text: ru ? 'На ' + net + ' монет пока нет. Получить тестовый ETH: кнопка «Get test ETH» (откроет страницу крана и скопирует адрес) или Receive.' : 'You hold no coins on ' + net + ' yet. Get test ETH (it opens a faucet page and copies your address) or use Receive.' };
  return { text: (ru ? 'На ' + net + ' у вас: ' : 'On ' + net + ' you hold: ') + hs.map(h => fmtAmt(h.amount) + ' ' + h.symbol).join(', ') + (ru ? '. Другая сеть — переключите её над чатом.' : '. For the other network, switch it above the chat.') };
}

// ---------- send to a contact ----------
const SEND_EN = /\b(send|transfer|pay)\b/i, SEND_RU = /(отправ|переведи|перевед|перекин|скинь|скинуть|заплати|оплати)/i;
export function parseSend(text, ctx) {
  const t = String(text || ''), ru = isRu(t); ctx = ctx || {};
  if (!SEND_EN.test(t) && !SEND_RU.test(t)) return null;
  const contacts = ctx.contacts || [], name = nameIn(t, contacts.map(c => c.name));
  const rest = without(t, name);
  const num = rest.replace(/@[\w.$+\-]{1,12}/g, ' ').replace(/\b[A-Za-z]+\d*\b/g, ' ').match(/(\d+(?:[.,]\d+)?)/);
  if (!name) {
    if (/\[address\]|0x[0-9a-f]{6,}/i.test(t)) return { ask: ru ? 'На новый адрес отправка делается на экране Send: вставьте адрес там и проверьте его. Я готовлю карточки только для сохранённых контактов (Menu → Contacts).' : 'Sends to a new address are made on the Send screen: paste and check the address there. I prepare cards only for saved contacts (Menu → Contacts).' };
    if (!num) return null;                                                // "how do agents pay?" is not a send
    return { ask: contacts.length ? (ru ? 'Кому? Наберите @ и выберите контакт, например: отправь 5 USDC @' + contacts[0].name + '.' : 'To whom? Type @ and pick a contact, for example: send 5 USDC @' + contacts[0].name + '.')
      : (ru ? 'Сохранённых контактов пока нет. Добавьте адрес в Menu → Contacts, тогда скажите: отправь 5 USDC @Имя.' : 'No saved contacts yet. Add the address in Menu → Contacts, then say: send 5 USDC @Name.') };
  }
  const cs = contacts.filter(c => low(c.name) === low(name));
  let chain = chainFromText(rest.replace(/@\S+/g, ' '), null);
  if (!chain) chain = cs.some(c => c.chain === ctx.chain) ? ctx.chain : cs.length === 1 && chainOk(cs[0].chain) ? cs[0].chain : ctx.chain;
  if (!chainOk(chain)) chain = CHAINS[0].id;
  const seen = new Set((TOKENS[chain] || []).map(x => x.symbol.toLowerCase()));
  let asset = null; const re = /@([\w.$+\-]{1,12})|(^|[^\w@$.])([A-Za-z][\w.$+\-]{0,11})(?=$|[^\w])/g; let m;
  while ((m = re.exec(rest))) { const s = m[1] || m[3]; if (s && (m[1] || seen.has(s.toLowerCase()))) { const sym = regSymbol(chain, s); if (sym) { asset = sym; break; } } }
  if (!asset) return { ask: ru ? 'Какую монету отправить ' + cs[0].name + '? Например: отправь 5 @USDC @' + cs[0].name + '.' : 'Which coin for ' + cs[0].name + '? For example: send 5 @USDC @' + cs[0].name + '.' };
  if (!num) return { ask: ru ? 'Сколько ' + asset + ' отправить ' + cs[0].name + '?' : 'How much ' + asset + ' to ' + cs[0].name + '?' };
  return { proposal: checkSend({ type: 'send', chain, asset, amount: num[1].replace(',', '.'), to: cs[0].name }, ctx) };
}

export function proposalText(p, ru) {
  if (p.type === 'stop_all') {
    if (p.error) return ru ? 'Карточку собрал, но так не получится: ' + p.error : 'I made the card, but this cannot go ahead: ' + p.error;
    return ru ? 'Вот красная карточка. Все агенты встанут на паузу, а ожидающие запросы отменятся, только когда вы нажмёте «Stop all agents» и подтвердите.' : 'Here is a red card. Every agent pauses and waiting requests are cancelled only when you press Stop all agents and confirm.';
  }
  if (p.type === 'rail') {
    if (p.error) return ru ? 'Карточку собрал, но так не получится: ' + p.error : 'I made the card, but this cannot go ahead: ' + p.error;
    return (ru ? 'Вот карточка «было → стало» для ' + p.agent + '. Рельсы изменятся, только когда вы нажмёте «Apply».' : 'Here is a before → after card for ' + p.agent + '. The rails change only when you press Apply.') + (p.weakens ? (ru ? ' Внимание: это ослабляет ограничения агента.' : ' Note: this loosens the limits of this agent.') : '');
  }
  if (p.type === 'agent') {
    if (p.error) return ru ? 'Карточку собрал, но так не получится: ' + p.error : 'I made the card, but this cannot go ahead: ' + p.error;
    return ru ? 'Вот карточка. Агент ' + p.agent + (p.action === 'pause' ? ' встанет на паузу' : ' включится') + ', только когда вы нажмёте кнопку на ней.' : 'Here is a card. ' + p.agent + (p.action === 'pause' ? ' pauses' : ' turns on') + ' only when you press its button.';
  }
  if (p.type === 'send') {
    if (p.error) return ru ? 'Карточку собрал, но отправка так не получится: ' + p.error : 'I made the card, but this send cannot go ahead: ' + p.error;
    return ru ? 'Вот карточка отправки. «Open send» заполнит экран Send адресом из ваших контактов; ничего не уйдёт, пока вы сами не подтвердите.' : 'Here is a send card. Open send fills in the Send screen with the address from your contacts; nothing is sent until you confirm it there.';
  }
  if (p.error) return ru ? 'Карточку собрал, но обмен так не получится: ' + p.error : 'I made the card, but this swap cannot go ahead: ' + p.error;
  return ru ? 'Вот карточка обмена. «Open swap» заполнит экран обмена; ничего не отправится, пока вы сами не подтвердите.'
    : 'Here is a swap card. Open swap fills in the swap screen; nothing is sent until you confirm it there.';
}

// ---------- answer without the server ----------
export function faqAnswer(text) {
  const t = String(text || '').toLowerCase(); let best = null, score = 0;
  for (const f of FAQ) { const s = f.keys.reduce((n, k) => n + (t.includes(k) ? (k.length > 5 ? 2 : 1) : 0), 0); if (s > score) { score = s; best = f; } }
  return best;
}

// ================= v7: help guide, local guide answers with buttons, "Watch a test agent" =================
// All of it is answered on the device (also online and in "offline only"): the text comes from the FAQ built from the server
// knowledge base (EN + RU), the buttons only open wallet screens, the test agent is a simulation that sends nothing.
export const GUIDE_TOPICS = ['start', 'agents', 'rails', 'swaps', 'trading', 'safety', 'builders'];
export const ACTION_IDS = ['receive', 'send', 'swap', 'home', 'activity', 'agents', 'new_agent', 'connect_site', 'sites', 'inbox', 'plans', 'settings', 'backup', 'networks', 'contacts', 'faucet', 'docs', 'watch_demo', 'chat_settings', 'hub'];
const HELP_TO_GUIDE = { start: 'start', chat: 'start', rails: 'rails', agents: 'agents', connect_site: 'agents', approvals: 'agents', swap: 'swaps', send: 'swaps', networks: 'swaps', backup: 'safety', accounts: 'safety', safety: 'safety' };
// "help", "what can you do", "how does this work", "/help" and the RU equivalents: the whole guide, Start here
export const HELP_INTRO_RE = /^\s*(?:\/help|\/start|help(?: me)?|what can you do(?: for me)?|what can i do(?: here)?|what do you do|how does (?:this|it|tide wallet|the wallet|this wallet) work|how do i (?:start|begin|get started)|how to (?:start|begin|get started)|getting started|get started|where do i start|start here|guide|помощь|помоги|справка|гид|что ты умеешь|что ты можешь|что умеешь|что можешь|как начать|с чего начать|как это работает|как работает кошел[её]к|как пользоваться(?: кошельком)?)\s*[?.!]*\s*$/iu;
export const DEMO_RE = /\b(?:watch|show|see|run|play|try|start)\b.{0,24}\b(?:test|sample|demo|example)\s+agents?\b|\b(?:test|sample|demo)\s+agent\b|\bshow (?:me )?how (?:an |the |a )?agents? works?\b|\bhow (?:does|do) (?:an |a |the )?agents? work\b|\bsimulat\w*\s+(?:an?\s+|the\s+)?agent\b|\bagent simulation\b|тестов\S*\s+агент|пример\S*\s+агент|демо[- ]?агент|как работает агент|симуляци\S*\s+агент/iu;
// question -> FAQ id. Only clear questions; anything with a number, a card request or a named code goes the usual way.
const GUIDE_RULES = [
  ['start_agent', /\bhow (?:do|can|should|to) (?:i |we )?(?:start|launch|run|connect|set ?up|add|create|use) (?:an |a |my |the |first |new )*(?:ai )?agents?\b|\bwhere (?:do|should) i start with agents\b|\bhow do agents connect\b|\bhow (?:do|can) i connect (?:a |an |the |this )?(?:agent )?(?:site|page)\b|\bconnect (?:my |a |an )?(?:first )?agent\b|как (?:мне )?(?:правильно )?(?:запустить|подключить|начать|настроить|добавить|создать)\s+(?:\S+\s+)?агент|с чего начать с агент|как подключить сайт|как подключ\S* агент/iu],
  ['rails', /\bwhat (?:are|is) (?:the |a )?(?:five |5 )?rails?\b|\bhow do (?:the )?rails work\b|\bwhat does (?:each|a|every) rail do\b|что такое рельс|как работают рельс|что делает (?:каждая )?рельс|пять рельс/iu],
  ['refused', /\bwhy (?:was|is|are|were|did|do) (?:a |my |the |an |agent )?(?:payments?|requests?|transfers?) (?:get |getting |being )?(?:refused|rejected|blocked|declined)\b|почему (?:мой |мои )?(?:платёж|платеж|платежи|запрос\S*) (?:был\S* )?(?:отклон|отказ|заблок)/iu],
  ['approvals', /\bhow do (?:the )?approvals? work\b|\bwhat is (?:the )?time to answer\b|\bhow (?:do|can) i approve\b|\bhow long (?:do i have|to answer)\b|как работа\S* одобрени|как одобр|время на ответ|сколько времени (?:на ответ|чтобы ответить)/iu],
  ['run_without_me', /\brun without me\b|\btrading session\b|без меня/iu],
  ['plans', /\bwhat (?:are|is) (?:a |the )?(?:plans?|orders?)(?: and (?:orders?|plans?))?\b|\bplans? (?:and|&) orders?\b|\bhow do (?:plans|orders) work\b|что такое (?:план|ордер)|планы и ордера|как работают (?:планы|ордера)/iu],
  ['agent_trade', /\bcan (?:an |my |the )?agents? (?:swap|trade)\b|\bwhat are trading rails\b|может ли агент (?:торговать|обмен|свап)|торговые рельсы/iu],
  ['swap', /\bwhat is (?:the )?(?:minimum received|slippage|price impact)\b|\bhow does (?:a |the )?swap work\b|\bhow do swaps work\b|что такое (?:слиппедж|проскальзывание|минимум)|как работает обмен|как работают обмены/iu],
  ['no_swaps', /\bno swaps\b|\bquote unavailable\b|\bwhy (?:can'?t|cannot|can not) i swap\b|\bswap (?:is )?(?:not available|unavailable)\b|нет обменов|почему нельзя (?:обменять|свапнуть|сделать обмен)|обмен недоступ/iu],
  ['fees', /\bwhat fees?\b|\bhow much (?:is|are|do i pay (?:for|in)) (?:the )?(?:fees?|gas)\b|\bnetwork fees?\b|\bwhat does it cost\b|какие комисси|сколько (?:стоит|комисси)|какая комисси/iu],
  ['nonevm', /\b(?:can i|do you|does (?:it|the wallet|tide wallet)) (?:use|support|hold|store)\b.{0,20}\b(?:bitcoin|btc|solana|tron|stellar)\b|\b(?:bitcoin|solana|tron|stellar) (?:support|supported)\b|поддерж\S*.{0,12}(?:bitcoin|биткоин|solana|солан|tron|трон|stellar)/iu],
  ['token', /\btoken page\b|\bcoin page\b|\bprice chart\b|\bwhere is the chart\b|график (?:цены|монеты|токена)|страниц\S* (?:токена|монеты)/iu],
  ['refresh', /\brefresh (?:my )?balances?\b|\bbalance (?:didn'?t|did not|does not|doesn'?t|is not|isn'?t) (?:update|change|show)\w*\b|\bcoins? (?:didn'?t|did not|haven'?t|have not) (?:arrive|show up|come)\b|обнов\S* баланс|не (?:пришл|пришёл|пришел|вижу (?:монет|перевод|баланс))/iu],
  ['txbar', /\bstatus bar\b|\btransaction details\b|\bwhere is my (?:transaction|tx)\b|детали транзакц|статус транзакц|где (?:моя )?транзакц/iu],
  ['hide', /\bhide (?:my )?(?:balance|amounts?)\b|скрыть (?:баланс|суммы)|спрятать баланс/iu],
  ['backup', /\bback ?up\b|\brecovery phrase\b|\bseed phrase\b|\bforgot (?:my )?password\b|бэкап|резервн\S* копи|фраз\S* восстановлен|сид-?фраз|забыл\S* пароль/iu],
  ['autolock', /\bauto-?lock\b|\block (?:timer|time)\b|автоблок|автоматическ\S* блокир/iu],
  ['chat_privacy', /\bwhat does the chat send\b|\bwhat (?:do you|does it) send\b|\bwhat goes to the server\b|\boffline only\b|\boffline mode\b|что (?:чат )?(?:отправля|уходит)\S*(?: на сервер)?|только офлайн|режим офлайн/iu],
  ['templates', /\bwhat (?:is|are) (?:the |a )?(?:careful |standard |open )?templates?\b|\bwhat is (?:the )?(?:careful|standard|open) template\b|\btemporary access\b|что такое шаблон|какие шаблоны|временный доступ/iu],
  ['faucet', /\btest eth\b|\bfaucets?\b|\btest coins\b|тестов\S* (?:eth|монет)|кран/iu],
  ['prices', /\bwhere do (?:the )?prices come from\b|\bprice source\b|откуда (?:цены|курс)/iu],
  ['networks', /\bwhich networks\b|\bwhat networks\b|\bsupported networks\b|какие сети/iu],
  ['what', /^\s*what is tide(?: wallet)?\s*\??\s*$|^\s*что такое tide(?: wallet)?\s*\??\s*$/iu]
];
export function guideId(text) {
  const t = String(text || ''); if (/\d/.test(t.replace(/@\S+/g, '')) || ADDRISH.test(t)) return null;
  const hit = GUIDE_RULES.find(r => r[1].test(t)); return hit ? hit[0] : null;
}
const faqById = id => FAQ.find(f => f.id === id) || null;
// guide answer: FAQ text in the user's language + a view: the guide card on that topic, or buttons to the right screens
export function guideReply(id, ru) {
  const f = faqById(id); if (!f) return null;
  const views = id === 'start_agent' ? [{ type: 'show_guide', topic: 'agents' }] : id === 'rails' ? [{ type: 'show_guide', topic: 'rails' }] : id === 'plans' || id === 'run_without_me' || id === 'agent_trade' ? [{ type: 'show_guide', topic: 'trading' }]
    : f.actions.length ? [{ type: 'show_actions', actions: f.actions }] : [];
  return { id, text: ru ? f.ru : f.a, views: checkViews(views) };
}
export function guideIntro(topic, ru) {
  const T = { start: ['Here is a quick guide to the wallet. Pick a topic: the buttons open the right screen, and the example questions are answered right here.', 'Вот короткий гид по кошельку. Выберите тему: кнопки откроют нужный экран, а примеры вопросов отвечаются прямо здесь.'],
    agents: ['How agents work and how to launch one the right way.', 'Как работают агенты и как правильно запустить агента.'], rails: ['The five rails every agent payment passes.', 'Пять рельс, через которые проходит каждый платёж агента.'],
    swaps: ['Swaps and sends, step by step.', 'Обмены и отправка по шагам.'], trading: ['Agent trading: plans, orders and the report.', 'Торговля агентов: планы, ордера и отчёт.'],
    safety: ['Keeping the wallet safe.', 'Как держать кошелёк в безопасности.'], builders: ['For builders: how an agent site talks to the wallet.', 'Для разработчиков: как сайт агента говорит с кошельком.'] }[topic] || [];
  return ru ? T[1] : T[0];
}
// "watch a test agent" (+ optional own numbers: "daily 50, per payment 20, ask above 10") -> show_agent_demo
const numAfter = (t, re) => { const m = re.exec(t); if (!m) return undefined; const n = Number(String(m[1]).replace(',', '.')); return n > 0 && n <= 100000 ? n : undefined; };
export function parseDemo(text) {
  const t = String(text || ''); if (!DEMO_RE.test(t)) return null; const ru = isRu(t);
  const v = { type: 'show_agent_demo' };
  const d = numAfter(t, /(?:daily(?: line)?|per day|a day|line|дневн\S*(?: линия)?|в день|линия)\D{0,12}?(\d+(?:[.,]\d+)?)/iu), p = numAfter(t, /(?:per[\s-]?(?:payment|tx)|each payment|cap|на (?:один |каждый )?плат[её]ж|за плат[её]ж)\D{0,12}?(\d+(?:[.,]\d+)?)/iu),
    a = numAfter(t, /(?:ask(?:s)?(?: me| you)?(?: above)?|approv\w* above|threshold|порог|спрашива\S*(?: выше)?)\D{0,12}?(\d+(?:[.,]\d+)?)/iu);
  if (d !== undefined) v.dailyLine = d; if (p !== undefined) v.perTxLimit = p; if (a !== undefined) v.approveAbove = a;
  const own = d !== undefined || p !== undefined || a !== undefined;
  return { text: ru ? 'Симуляция: пример агента проходит через настоящие рельсы кошелька. Ничего не отправляется, ваши агенты и баланс не меняются.' + (own ? ' С вашими числами.' : '')
    : 'A simulation: a sample agent goes through the wallet\'s real rails. Nothing is sent, and your agents and balance do not change.' + (own ? ' With your numbers.' : ''), views: checkViews([v]) };
}
function helpGuide(text, ctx, ru) {
  const hit = HELP_INTRO_RE.test(text) ? null : HELP_TOPIC.find(x => x[1].test(text)), topic = hit ? HELP_TO_GUIDE[hit[0]] || 'start' : 'start';
  return { text: guideIntro(topic, ru), proposal: null, views: checkViews([{ type: 'show_guide', topic }]) };
}
function localMatch(text, ctx) {
  ctx = ctx || {}; const ru = isRu(text);
  const card = r => {
    if (!r) return null; let o = null; const lang = typeof r.ru === 'boolean' ? r.ru : ru;
    if (r.text != null) o = { text: r.text, proposal: r.proposal || null };                    // cross-network answer
    else if (r.proposal) o = { text: (r.note ? r.note + ' ' : '') + proposalText(r.proposal, lang), proposal: r.proposal };
    else if (r.ask) o = { text: r.ask, proposal: null };
    if (!o) return null; if (r.views && r.views.length) o.views = r.views; if (r.draft) o.draft = r.draft; return o;
  };
  if (ctx.draft) { const d = parseSwap(text, ctx); if (d) return card(d); }   // v8: a short answer to the previous swap question ("sol", "$5", "всё")
  const demo = parseDemo(text); if (demo) return { text: demo.text, proposal: null, views: demo.views };
  if (HELP_INTRO_RE.test(text)) return helpGuide(text, ctx, ru);
  const gid = STOPALL_RE.test(text) ? null : guideId(text), g = gid ? guideReply(gid, ru) : null; if (g) return { text: g.text, proposal: null, views: g.views };
  const sim = parseSimulation(text, ctx); if (sim) return { text: sim.text, proposal: null, views: sim.views };
  const rc = card(parseRailChange(text, ctx)); if (rc) return rc;
  const bal = balanceReply(text, ctx), pv = bal ? null : parseViews(text, ctx);
  const out = card(parseSend(text, ctx)) || (agentSpendReply(text, ctx) ? { text: agentSpendReply(text, ctx).text, proposal: null } : null) || card(parseAgent(text, ctx))
    || (bal ? { text: bal.text, proposal: null, views: [{ type: 'show_balances', chain: ctx.chain }] } : null) || (pv ? { text: pv.text, proposal: null, views: checkViews(pv.views) } : null) || card(parseSwap(text, ctx));
  if (out) return out;
  const f = faqAnswer(text);
  if (f) { const r = { text: ru ? f.ru : f.a, proposal: null }; if (f.actions.length) r.views = checkViews([{ type: 'show_actions', actions: f.actions }]); return r; }
  return null;
}
// v6: same without the fallback answer: null = nothing to answer on the device (needs the model)
export function localAnswer(text, ctx) { return localMatch(text, ctx); }
export function localReply(text, ctx) {
  ctx = ctx || {}; const ru = isRu(text), hit = localMatch(text, ctx);
  if (hit) return hit;
  const atCoin = (String(text || '').match(/@[\w.$+\-]{1,12}/g) || []).some(w => resolveCoin(w, chainOk(ctx.chain) ? ctx.chain : CHAINS[0].id, false));
  if ((ctx.mentions || []).length || atCoin || looksLikeSwap(text, ctx)) {             // v8: a swap-like request never gets the "only Tide Wallet" refusal
    const cs = coinChoices(chainOk(ctx.chain) ? ctx.chain : CHAINS[0].id, ctx, []);
    return { text: ru ? 'Похоже на обмен. Напишите, что на что поменять и сколько, например: свапни 0.1 @ETH в @USDC или $5 @ETH в USDC.' : 'This looks like a swap. Tell me which coin to which and how much, for example: swap 0.1 @ETH to @USDC, or $5 of @ETH to USDC.',
      proposal: null, views: checkViews([{ type: 'show_replies', replies: cs.map(s => ({ label: s, text: s })) }]) };
  }
  return { text: ru ? 'Я помогаю только с Tide Wallet: рельсы, агенты, обмены, отправка контактам и безопасность. Без сервера я собираю карточки (например: свапни 0.1 @ETH в @USDC, отправь 5 USDC @Имя, поставь агента на паузу), показываю баланс и траты агентов, гид («помощь») и тестового агента и отвечаю на частые вопросы.'
    : 'I help with Tide Wallet only: its rails, agents, swaps, sends to contacts and safety. Without the server I prepare cards (try: swap 0.1 @ETH to @USDC, send 5 USDC @Name, pause an agent), show your balance and agent spending, the guide ("help") and a test agent, and answer common questions.', proposal: null, views: checkViews([{ type: 'show_actions', actions: ['watch_demo'] }]) };
}

// ---------- v4: views (tables, cards, mini charts) ----------
// View = { type: 'show_*' | 'advise_approval', …args }. The model (or the offline parsing below) chooses WHAT to show;
// the wallet draws the view from its local data at display time. Here: argument validation (same as on the server) and offline parsing RU + EN.
export const HELP_TOPICS = ['start', 'rails', 'agents', 'connect_site', 'approvals', 'swap', 'send', 'backup', 'accounts', 'networks', 'chat', 'safety'];
export const VIEW_TYPES = ['show_activity', 'show_agent_status', 'show_agents_overview', 'show_agent_report', 'show_approvals', 'show_balances', 'show_help', 'advise_approval', 'show_rail_simulation', 'show_refusal_explain', 'show_agent_pnl', 'show_guide', 'show_agent_demo', 'show_actions', 'show_replies'];
const APP_ID = /^[A-Za-z0-9_-]{1,48}$/;
const oneOf = (v, list, def) => v === undefined || v === null || v === '' ? def : list.includes(v) ? v : undefined;
const nameOk = v => typeof v === 'string' && !ADDRISH.test(v) ? cleanName(v) : null;
// advice reason: a short string without addresses, links or markup
export function cleanReason(x) {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, ' ').replace(/0x[0-9a-fA-F]{6,}/g, '[address]').replace(/https?:\/\/\S+/gi, '[link]').replace(/[<>*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140).trim();
  return t.length >= 3 ? t : null;
}
// one view -> a clean view or null (unknown type, bad arguments). Extra fields are dropped.
export function checkView(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || !VIEW_TYPES.includes(v.type)) return null;
  switch (v.type) {
    case 'show_activity': {
      const scope = oneOf(v.scope, ['all', 'agent', 'account'], 'all'), kind = oneOf(v.kind, ['all', 'payments', 'swaps', 'sends', 'refusals'], 'all'), period = oneOf(v.period, ['today', 'week', 'month', 'all'], 'all');
      if (!scope || !kind || !period) return null;
      const limit = v.limit == null ? 20 : Number(v.limit); if (!Number.isInteger(limit) || limit < 1 || limit > 50) return null;
      const out = { type: v.type, scope, kind, period, limit };
      if (v.agent != null) { const n = nameOk(v.agent); if (!n) return null; out.agent = n; }
      if (scope === 'agent' && !out.agent) return null;
      return out;
    }
    case 'show_agent_status': { const n = nameOk(v.agent); return n ? { type: v.type, agent: n } : null; }
    case 'show_agent_report': case 'show_agent_pnl': { const n = nameOk(v.agent), period = oneOf(v.period, ['week', 'month'], 'week'); return n && period ? { type: v.type, agent: n, period } : null; }
    case 'show_agents_overview': case 'show_approvals': return { type: v.type };
    case 'show_balances': { if (v.chain == null) return { type: v.type }; return chainOk(v.chain) ? { type: v.type, chain: v.chain } : null; }
    case 'show_help': return HELP_TOPICS.includes(v.topic) ? { type: v.type, topic: v.topic } : null;
    case 'show_guide': { const topic = v.topic == null ? 'start' : v.topic; return GUIDE_TOPICS.includes(topic) ? { type: v.type, topic } : null; }
    case 'show_agent_demo': {                                             // own numbers for the sample agent (optional); the wallet runs the simulation itself
      const out = { type: v.type };
      for (const k of ['dailyLine', 'perTxLimit', 'approveAbove']) { if (v[k] == null) continue; const n = usdLim(v[k]); if (n === undefined) return null; out[k] = n; }
      return out;
    }
    case 'show_actions': {
      if (!Array.isArray(v.actions)) return null; const a = [...new Set(v.actions.filter(x => ACTION_IDS.includes(x)))].slice(0, 4);
      if (!a.length) return null; const out = { type: v.type, actions: a };
      if (v.chain != null) { if (!ALL_CHAINS.some(c => c.id === v.chain)) return null; out.chain = v.chain; }   // v8: network for Receive / Send / Swap (e.g. Receive on Solana)
      return out;
    }
    case 'show_replies': {                                                // v8: quick replies under a question; pressing one sends its text as the user's message
      if (!Array.isArray(v.replies)) return null; const out = [];
      for (const r of v.replies) {
        if (!r || typeof r !== 'object') continue; const label = cleanText(r.label, 24).trim(), text = cleanText(r.text, 60).trim();
        if (!label || !text || ADDRISH.test(label + ' ' + text) || /[<>]/.test(label + text) || out.some(x => x.text === text)) continue;
        out.push({ label, text }); if (out.length >= 4) break;
      }
      return out.length ? { type: v.type, replies: out } : null;
    }
    case 'advise_approval': {
      if (typeof v.approvalId !== 'string' || !APP_ID.test(v.approvalId) || !['approve', 'review', 'cancel'].includes(v.recommendation) || !Array.isArray(v.reasons)) return null;
      const reasons = v.reasons.slice(0, 4).map(cleanReason).filter(Boolean); if (!reasons.length) return null;
      return { type: v.type, approvalId: v.approvalId, recommendation: v.recommendation, reasons };
    }
    case 'show_rail_simulation': {
      const n = nameOk(v.agent), kind = oneOf(v.kind, ['pay', 'swap'], 'pay'), amount = Number(v.amount); if (!n || !kind || !(amount > 0) || amount > 1e9 || !Number.isFinite(amount)) return null;
      const out = { type: v.type, agent: n, kind, amount: Number(amount.toPrecision(8)), hasSource: v.hasSource !== false };
      if (v.chain != null) { if (!chainOk(v.chain)) return null; out.chain = v.chain; }
      if (kind === 'pay') {
        const rc = oneOf(v.recipient, ['unknown', 'allow_list', 'contact'], 'unknown'); if (!rc) return null; out.recipient = rc;
        if (rc === 'contact') { const c = nameOk(v.contact); if (!c) return null; out.contact = c; }
      } else {
        const f = v.from == null ? 'USDC' : symOk(v.from), t2 = v.to == null ? null : symOk(v.to); if (!f || (v.to != null && !t2)) return null;
        out.from = f.toUpperCase(); if (t2) out.to = t2.toUpperCase(); if (out.to && out.to === out.from) return null;
      }
      return out;
    }
    case 'show_refusal_explain': {
      if (!REFUSAL_CODES.includes(v.code)) return null; const out = { type: v.type, code: v.code };
      if (v.agent != null) { const n = nameOk(v.agent); if (!n) return null; out.agent = n; }
      if (v.amount != null) { const a = posNum(v.amount); if (a == null) return null; out.amount = a; }
      if (v.actId != null) { if (typeof v.actId !== 'string' || !/^act-[A-Za-z0-9_-]{1,40}$/.test(v.actId)) return null; out.actId = v.actId; }
      return out;
    }
  }
  return null;
}
export function checkViews(list) {
  const out = []; for (const v of Array.isArray(list) ? list : []) { const c = checkView(v); if (c && !out.some(x => JSON.stringify(x) === JSON.stringify(c))) out.push(c); if (out.length >= 4) break; }
  return out;
}
// a short view label for the history sent to the server (what the model has already shown)
export function viewTag(v) {
  const n = { show_activity: 'activity table', show_agent_status: 'agent status', show_agents_overview: 'agents overview', show_agent_report: 'agent report', show_agent_pnl: 'agent P&L', show_approvals: 'waiting approvals', show_balances: 'balances', show_help: 'help', advise_approval: 'advice', show_rail_simulation: 'dry run', show_refusal_explain: 'refusal explained', show_guide: 'help guide', show_agent_demo: 'test agent simulation (nothing sent)', show_actions: 'buttons', show_replies: 'quick replies' }[v.type] || 'view';
  return '[shown: ' + n + (v.agent ? ' for ' + v.agent : '') + (v.topic ? ' on ' + v.topic : '') + (v.recommendation ? ' (' + v.recommendation + ')' : '') + (v.code ? ' ' + v.code : '') + (v.type === 'show_rail_simulation' ? ' ' + v.kind + ' ' + v.amount : '') + ']';
}

// ---------- context summary (server and offline): pending approvals, recent events, accounts. No addresses. ----------
const posNum = v => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e15 ? Number(n.toPrecision(6)) : null; };
const pctN = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(1000, Math.round(n)) : null; };
const usdOk = v => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : null; };
const symOk = v => v != null && SYM_RE.test(String(v)) ? String(v) : null;
const ACT_TYPES = ['payment', 'swap', 'send', 'receive', 'refusal', 'approval', 'agent', 'other'];
const VERDICTS = ['allowed', 'refused', 'waits', 'sent', 'pending', 'failed', 'expired', 'cancelled', 'done', 'unknown'];
export function recipientWord(v) {
  const s = String(v == null ? '' : v);
  if (s === 'on allow-list' || s === 'unknown address') return s;
  const m = /^contact (.+)$/.exec(s); if (m) { const n = cleanName(m[1]); if (n) return 'contact ' + n; }
  return 'unknown address';
}
export function cleanSummary(p) {
  p = p || {};
  const approvals = []; for (const x of Array.isArray(p.approvals) ? p.approvals : []) {
    if (!x || typeof x !== 'object' || !APP_ID.test(String(x.id || ''))) continue; const agent = cleanName(x.agent); if (!agent) continue;
    const type = x.type === 'swap' ? 'swap' : 'pay';
    approvals.push({ id: String(x.id), agent, type, amount: posNum(x.amount), asset: symOk(x.asset), from: symOk(x.from), to: symOk(x.to), usd: usdOk(x.usd), chain: chainOk(x.chain) ? x.chain : null,
      lineSpentPct: pctN(x.lineSpentPct), sharePct: pctN(x.sharePct), avgUsd: usdOk(x.avgUsd), crossesLine: !!x.crossesLine, recipient: type === 'swap' ? null : recipientWord(x.recipient), kind: TX_KINDS.includes(x.kind) ? x.kind : type === 'swap' ? 'swap' : 'transfer', firstTime: !!x.firstTime,
      expiresInSec: Number.isFinite(Number(x.expiresInSec)) ? Math.max(0, Math.min(3600, Math.round(Number(x.expiresInSec)))) : null });
    if (approvals.length >= 10) break;
  }
  const activity = []; for (const x of Array.isArray(p.activity) ? p.activity : []) {
    if (!x || typeof x !== 'object' || !ACT_TYPES.includes(x.type)) continue;
    activity.push({ type: x.type, agent: x.agent ? cleanName(x.agent) : null, amount: posNum(x.amount), asset: symOk(x.asset), verdict: VERDICTS.includes(x.verdict) ? x.verdict : null,
      code: /^[A-Z_]{2,24}$/.test(String(x.code || '')) ? String(x.code) : null, agoMin: Number.isFinite(Number(x.agoMin)) && Number(x.agoMin) >= 0 ? Math.min(525600, Math.round(Number(x.agoMin))) : null });
    if (activity.length >= 15) break;
  }
  const accounts = []; for (const x of Array.isArray(p.accounts) ? p.accounts : []) { const name = cleanName(x && typeof x === 'object' ? x.name : x); if (!name) continue; accounts.push({ name, active: !!(x && x.active) }); if (accounts.length >= 10) break; }
  return { approvals, activity, accounts };
}

// ---------- offline advice on a pending approval: wallet rules only ----------
// unknown recipient or more than half of the daily line -> review; the line would be crossed -> cancel; known and a small share -> approve
export function adviseLocal(x, ru) {
  const R = [], share = x.sharePct, known = x.type === 'swap' || (x.recipient && x.recipient !== 'unknown address');
  let rec = 'approve';
  if (x.crossesLine) { rec = 'cancel'; R.push(ru ? 'Платёж пересечёт дневную линию: при одобрении кошелёк всё равно его отклонит.' : 'It would cross the daily line: the wallet would refuse it on approval anyway.'); }
  if (x.type !== 'swap') {
    if (x.recipient === 'unknown address') { if (rec !== 'cancel') rec = 'review'; R.push(ru ? 'Получатель — неизвестный адрес: его нет ни в контактах, ни в списке агента.' : 'The recipient is an unknown address: not in your contacts or on the agent\'s allow-list.'); }
    else if (x.recipient) R.push(ru ? 'Получатель известен: ' + x.recipient.replace('contact ', 'контакт ').replace('on allow-list', 'в списке разрешённых агента') + '.' : 'The recipient is known: ' + x.recipient + '.');
  } else R.push(ru ? 'Это обмен внутри кошелька: монеты остаются у вас.' : 'It is a swap inside your wallet: the coins stay with you.');
  if (share != null) {
    if (share > 50) { if (rec === 'approve') rec = 'review'; R.push(ru ? 'Забирает ' + share + '% дневной линии — больше половины.' : 'It takes ' + share + '% of the daily line, more than half.'); }
    else R.push(ru ? 'Это ' + share + '% дневной линии' + (x.lineSpentPct != null ? ', уже потрачено ' + x.lineSpentPct + '%.' : '.') : 'It is ' + share + '% of the daily line' + (x.lineSpentPct != null ? '; ' + x.lineSpentPct + '% is already spent.' : '.'));
  }
  if (x.kind === 'approve_unlimited') { rec = 'cancel'; R.unshift(ru ? 'Это разрешение на НЕОГРАНИЧЕННОЕ списание токена: контракт сможет забрать всё.' : 'It is an UNLIMITED token allowance: the contract could take everything.'); }
  else if (x.kind === 'contract_call') { if (rec === 'approve') rec = 'review'; R.unshift(ru ? 'Это вызов незнакомого контракта: кошелёк не может разобрать, что он сделает.' : 'It calls an unknown contract: the wallet cannot tell what it will do.'); }
  if (x.firstTime && x.type !== 'swap') { if (rec === 'approve') rec = 'review'; R.push(ru ? 'Этому адресу агент платит впервые (по локальной истории).' : 'The agent has never paid this address before (local history).'); }
  if (x.avgUsd != null && x.usd != null && x.avgUsd > 0 && x.usd > x.avgUsd * 3) { if (rec === 'approve') rec = 'review'; R.push(ru ? 'Примерно в ' + Math.round(x.usd / x.avgUsd) + ' раз больше обычного платежа этого агента.' : 'About ' + Math.round(x.usd / x.avgUsd) + '× this agent\'s usual payment.'); }
  if (!known && share == null) rec = 'review';
  return { type: 'advise_approval', approvalId: x.id, recommendation: rec, reasons: R.slice(0, 4).map(cleanReason).filter(Boolean) };
}

// ---------- offline parsing of "show …" requests ----------
const ADVISE_RE = /\b(should i (approve|accept|cancel|reject|allow)|approve (it|this|that|or not)|(is it )?safe to approve|do i approve|approve or (cancel|reject|not))\b|апрув|одобрять ли|стоит ли (его |это |её )?(одобр|подтверд|апрув)|одобрить или|подтверждать ли|одобрить\?/i;
const PENDING_RE = /\b(pending|waiting|waits|inbox|approvals?|to approve)\b|ожида|ждут|ждёт|ждет|на одобрени|одобрени|входящ/i;
const STATUS_RE = /\b(status|stage|doing|up to|state|right now)\b|на каком (этапе|шаге)|что (сейчас )?с агент|что (сейчас )?с \S+|статус|чем занят|что (он |она )?делает|сейчас делает/i;
const OVERVIEW_RE = /\b(my agents|all agents|agents overview|overview|list (of )?agents|show (me )?(the |my )?agents)\b|мои агенты|моих агентов|все агенты|всех агентов|список агентов|покажи агентов|обзор агентов/i;
const REPORT_RE = /\b(report|chart|graph|stats|statistics|summary)\b|отч[её]т|график|статистик|сводк/i;
// agent trading report (P&L): "how did the agent trade this week" (RU), "P&L of Courier", "agent profit" (RU)
const PNL_RE = /\bp\s*&\s*l\b|\bpnl\b|\bprofits?\b|\blosses\b|how (did|does|is|has) .{0,40}trad|\btrading (report|results?|performance)\b|как (он |она |агент \S* ?|\S+ )?торговал|как торгу|прибыл|убыт|доходност|итог\S* торгов/i;
const ACT_RE = /\b(activity|history|log|journal|transactions?|events?|what did)\b|активност|истори|журнал|транзакц|событи|операци|что делал/i;
const REFUS_RE = /\brefus\w*|\brejected\b|\bblocked\b|отказ|отклон|заблокир/i;
const SHOW_RE = /\b(show|list|display|see|table|give me)\b|покажи|показать|выведи|вывести|список|таблиц/i;
const HELP_RE = /\b(help|how (do|to|can|does)|guide|instructions?|steps?|tutorial|where (do|can) i)\b|помощь|помоги|подскажи|как (мне )?(подключ|начат|работа|сдела|созда|отправ|обмен|сохран|добав|переключ|получ|одобр|пользова|настро)|инструкц|шаги/i;
const HELP_TOPIC = [
  ['connect_site', /connect (a |the |this )?(site|page|agent)|window\.tide|подключ\S* (сайт|страниц|агент)/i],
  ['approvals', /approv|lighthouse|inbox|одобр|маяк|входящ/i],
  ['rails', /rail|рельс|refusal code|код\S* отказ/i],
  ['backup', /backup|back up|recovery phrase|seed|secret words|бэкап|резервн|фраз|слова восстановлен/i],
  ['accounts', /account|аккаунт|учётн|учетн/i],
  ['networks', /network|testnet|sepolia|сеть|сети|тестнет/i],
  ['swap', /swap|exchange|обмен|свап|своп/i],
  ['send', /\bsend|transfer|contact|отправ|перевод|перевест|контакт/i],
  ['chat', /\bchat|assistant|чат|ассистент/i],
  ['safety', /safe|secur|scam|phish|безопас|мошен/i],
  ['agents', /agent|агент/i],
  ['start', /start|begin|first|test eth|faucet|начат|начн|перв|кран/i]
];
function periodOf(t) { return /\btoday\b|сегодн/i.test(t) ? 'today' : /\bweek|недел/i.test(t) ? 'week' : /\bmonth|месяц/i.test(t) ? 'month' : 'all'; }
function oneAgent(t, agents, allowSingle) {
  const live = (agents || []).filter(a => a && a.name);
  const n = nameIn(t, live.map(a => a.name)); if (n) return findAgent(live, n);
  if (allowSingle) { const on = live.filter(a => !a.killed); if (on.length === 1) return on[0]; }
  return null;
}
const PERIOD_TXT = { today: [' today', ' за сегодня'], week: [' for this week', ' за неделю'], month: [' for this month', ' за месяц'], all: ['', ''] };
// answer { text, views } or null (not a request to show)
export function parseViews(text, ctx) {
  const t = String(text || ''), ru = isRu(t), agents = (ctx && ctx.agents) || [], aps = (ctx && ctx.approvals) || [], L = (en, r) => ru ? r : en;
  if (ADVISE_RE.test(t)) {
    if (!aps.length) return { text: L('Nothing waits for your approval right now.', 'Сейчас ничего не ждёт вашего одобрения.'), views: [{ type: 'show_approvals' }] };
    const a = oneAgent(t, agents, false), list = (a ? aps.filter(x => x.agent === a.name) : aps).slice(0, 2);
    const views = (list.length ? list : aps.slice(0, 1)).map(x => adviseLocal(x, ru));
    return { text: L('Here is what the wallet rules say. You decide: the wallet acts only on your click.', 'Вот что говорят правила кошелька. Решаете вы: кошелёк действует только по вашему нажатию.'), views };
  }
  const hasNum = /\d/.test(t.replace(/@\S+/g, ''));
  if (PNL_RE.test(t) && !HELP_RE.test(t)) {
    const a = oneAgent(t, agents, true);
    if (a) { const period = /\bmonth|месяц|30/i.test(t) ? 'month' : 'week', d = period === 'month' ? '30' : '7'; return { text: L('How ' + a.name + ' traded in the last ' + d + ' days, from the wallet\'s own receipts.', 'Как торговал ' + a.name + ' за ' + d + ' дней — по квитанциям кошелька.'), views: [{ type: 'show_agent_pnl', agent: a.name, period }] }; }
    if (/agent|агент/i.test(t) || agents.length) return { text: L('Which agent? Here are all of them.', 'По какому агенту? Вот все.'), views: [{ type: 'show_agents_overview' }] };
  }
  if (REPORT_RE.test(t) && !HELP_RE.test(t)) {
    const a = oneAgent(t, agents, true);
    if (a) { const period = /\bmonth|месяц/i.test(t) ? 'month' : 'week'; return { text: L('Report for ' + a.name + (period === 'month' ? ', last 30 days.' : ', last 7 days.'), 'Отчёт по ' + a.name + (period === 'month' ? ' за 30 дней.' : ' за 7 дней.')), views: [{ type: 'show_agent_report', agent: a.name, period }] }; }
    if (/agent|агент/i.test(t) || agents.length) return { text: L('Which agent? Here are all of them.', 'По какому агенту? Вот все.'), views: [{ type: 'show_agents_overview' }] };
  }
  if (ACT_RE.test(t) || (REFUS_RE.test(t) && (SHOW_RE.test(t) || periodOf(t) !== 'all' || nameIn(t, agents.map(a => a.name))))) {
    if (!/what (does|do|is)|что (значит|такое|означа)|mean|значат/i.test(t) || ACT_RE.test(t)) {
      const a = oneAgent(t, agents, false), period = periodOf(t);
      const kind = REFUS_RE.test(t) ? 'refusals' : /\bswaps?\b|обмен|свап/i.test(t) ? 'swaps' : /\bsends?\b|\bsent\b|отправ|перевод/i.test(t) ? 'sends' : /\bpay|payment|платеж|платёж|оплат/i.test(t) ? 'payments' : 'all';
      const own = !a && /\b(my own|own actions|my sends|my swaps)\b|мои (операции|отправки|обмены)/i.test(t);
      const v = { type: 'show_activity', scope: a ? 'agent' : own ? 'account' : 'all', kind, period, limit: 20 }; if (a) v.agent = a.name;
      const what = kind === 'refusals' ? ['Refusals', 'Отказы'] : kind === 'swaps' ? ['Swaps', 'Обмены'] : kind === 'sends' ? ['Sends', 'Отправки'] : kind === 'payments' ? ['Payments', 'Платежи'] : ['Activity', 'Активность'];
      return { text: L(what[0] + (a ? ' of ' + a.name : '') + PERIOD_TXT[period][0] + ', from the wallet\'s own records.', what[1] + (a ? ' ' + a.name : '') + PERIOD_TXT[period][1] + ' из записей кошелька.'), views: [v] };
    }
  }
  if (PENDING_RE.test(t) && !HELP_RE.test(t)) {
    return { text: aps.length ? L(aps.length + (aps.length === 1 ? ' request waits' : ' requests wait') + ' for you. Nothing is paid until you approve.', 'Ждут вашего решения: ' + aps.length + '. Ничего не уйдёт, пока вы не одобрите.') : L('Nothing waits for your approval right now.', 'Сейчас ничего не ждёт вашего одобрения.'), views: [{ type: 'show_approvals' }] };
  }
  if (OVERVIEW_RE.test(t)) return { text: agents.length ? L('Here are your agents.', 'Вот ваши агенты.') : L('There are no agents in this wallet yet.', 'В кошельке пока нет агентов.'), views: [agents.length ? { type: 'show_agents_overview' } : { type: 'show_help', topic: 'connect_site' }] };
  if (STATUS_RE.test(t)) {
    const a = oneAgent(t, agents, /agent|агент|бот|\bbot\b/i.test(t));
    if (a) return { text: L('Here is where ' + a.name + ' stands right now.', 'Вот что сейчас с ' + a.name + '.'), views: [{ type: 'show_agent_status', agent: a.name }] };
    if (/agent|агент/i.test(t) && agents.length) return { text: L('Here are your agents. Ask about one by name for its rails.', 'Вот ваши агенты. Спросите про одного по имени, чтобы увидеть его рельсы.'), views: [{ type: 'show_agents_overview' }] };
  }
  if (HELP_RE.test(t) && !hasNum) {
    const hit = HELP_TOPIC.find(x => x[1].test(t)), topic = hit ? hit[0] : 'start';
    const f = faqAnswer(t);
    return { text: f && hit ? (ru ? f.ru : f.a) : L('Here are the steps.', 'Вот шаги.'), views: [{ type: 'show_help', topic }] };
  }
  return null;
}

// ================= v5: rails from chat (card + owner press only), dry run, Stop all, refusal breakdown, local-first =================

// ---------- Stop all: a red card; it is stopped by the same stopAllAgents function as the button, only on a press and confirmation ----------
export const STOPALL_RE = /\b(stop|pause|halt|freeze|kill)\s+(all|every(thing|one)?|all\s+(the\s+|my\s+)?agents|them\s+all)\b|\bemergency\s+stop\b|\bpanic(\s+button)?\b|\bstop\s+all\s+agents\b|стоп\s+вс[её]|останови\S*\s+вс[её]х?\b|останови\S*\s+всех|(поставь|ставь)\s+всех|всех\s+(агентов\s+)?на\s+паузу|паник|экстренн\S*\s+(стоп|останов)/i;
export function checkStopAll(agents) {
  const out = { type: 'stop_all' };
  if (Array.isArray(agents) && agents.length && !agents.some(a => a && !a.killed)) out.error = 'Every agent is already shut down.';
  return out;
}

// ---------- rail change: { type:'rail', agent, rule, value } -> + from (current), weakens (does it loosen), error ----------
export const RAIL_RULES = ['perTxLimit', 'dailyLine', 'weekLine', 'monthLine', 'approveAbove', 'hours', 'swapTokens', 'paused', 'template'];
export const RAIL_TEMPLATES = { careful: { dailyLine: 10, approveAbove: 5, perTxLimit: 5 }, standard: { dailyLine: 50, approveAbove: 20, perTxLimit: 20 }, open: { dailyLine: 200, approveAbove: 100, perTxLimit: 100 } };   // = engine TEMPLATES (a test checks this)
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const usdLim = v => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 100) / 100 : undefined; };
// rule value -> a clean value or undefined (invalid)
export function railValue(rule, v) {
  switch (rule) {
    case 'perTxLimit': case 'weekLine': case 'monthLine': return v === null ? null : usdLim(v);
    case 'dailyLine': case 'approveAbove': return usdLim(v);
    case 'hours': {
      if (v === null) return null; if (!v || typeof v !== 'object') return undefined;
      const f = String(v.from || ''), t = String(v.to || ''); return HHMM.test(f) && HHMM.test(t) && f !== t ? { from: f, to: t } : undefined;
    }
    case 'swapTokens': {
      if (!Array.isArray(v) || v.length > 20) return undefined; const out = [];
      for (const x of v) { const s = String(x == null ? '' : x).trim().replace(/^@/, '').toUpperCase(); if (!SYM_RE.test(s)) return undefined; if (!out.includes(s)) out.push(s); }
      return out;
    }
    case 'paused': return typeof v === 'boolean' ? v : undefined;
    case 'template': return Object.hasOwn(RAIL_TEMPLATES, v) ? v : undefined;
  }
  return undefined;
}
const winLen = h => { if (!h) return 1440; const m = s => +s.slice(0, 2) * 60 + +s.slice(3); const f = m(h.from), t = m(h.to); return f < t ? t - f : 1440 - f + t; };
// does the change loosen the agent's limits (raise a limit, turn a line off, open hours, add coins, remove a pause, a wider template)
export function railWeakens(rule, from, to, agent) {
  switch (rule) {
    case 'perTxLimit': case 'weekLine': case 'monthLine': return to === null ? from !== null : from != null && to > from;
    case 'dailyLine': case 'approveAbove': return from != null && to > from;
    case 'hours': return to === null ? from != null : from != null && winLen(to) > winLen(from);
    case 'swapTokens': { const f = Array.isArray(from) ? from : []; return to.some(s => !f.includes(s) && s !== 'USDC'); }
    case 'paused': return from === true && to === false;
    case 'template': {
      if (to === 'open') return true; const T = RAIL_TEMPLATES[to]; if (!agent) return false;
      return (agent.dailyLine != null && T.dailyLine > agent.dailyLine) || (agent.approveAbove != null && T.approveAbove > agent.approveAbove) || (agent.perTxLimit != null && T.perTxLimit > agent.perTxLimit) || agent.perTxLimit === null;
    }
  }
  return false;
}
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
export function checkRailChange(p, agents) {
  if (!p || typeof p !== 'object' || p.type !== 'rail' || !RAIL_RULES.includes(p.rule)) return null;
  const name = cleanName(p.agent); if (!name) return null;
  const value = railValue(p.rule, p.value); if (value === undefined) return null;
  const a = findAgent(agents, name), out = { type: 'rail', agent: a ? a.name : name, rule: p.rule, value };
  if (a) {
    const from = p.rule === 'template' ? (a.template || null) : a[p.rule] === undefined ? null : a[p.rule];
    if (p.rule !== 'template' || from) out.from = from;
    out.weakens = railWeakens(p.rule, from, value, a);
    if (a.killed) out.error = a.name + ' was shut down. Its rails cannot be changed.';
    else if (p.rule !== 'template' && a[p.rule] !== undefined && same(from, value)) out.error = a.name + ': ' + railLabel(p.rule) + ' is already ' + railText(p.rule, value) + '.';
    else if (p.rule === 'template' && from === value) out.error = a.name + ' already uses the ' + value + ' template.';
  } else {
    out.weakens = railWeakens(p.rule, undefined, value, null);
    if (Array.isArray(agents)) out.error = 'There is no agent named ' + name + ' in this wallet.';
  }
  return out;
}
export function railLabel(rule) { return { perTxLimit: 'per-payment limit', dailyLine: 'daily line', weekLine: 'week line', monthLine: 'month line', approveAbove: 'asks you above', hours: 'working hours', swapTokens: 'swap coins', paused: 'pause', template: 'template' }[rule] || rule; }
export function railText(rule, v) {
  if (rule === 'paused') return v ? 'paused' : 'on';
  if (rule === 'template') return v ? String(v) : 'custom';
  if (rule === 'hours') return v ? v.from + '–' + v.to : 'any time';
  if (rule === 'swapTokens') return Array.isArray(v) && v.length ? v.join(', ') : 'USDC and the native coin';
  return v == null ? 'off' : money(v) + ' USDC';
}

// ---------- parsing "set the limit …" phrases (offline; with the server the model decides) ----------
const RAILSET_RE = /\b(set|change|make|raise|increase|lower|reduce|decrease|lift|turn\s+off|remove|disable|limit|cap|switch|put|move|use)\b|постав|измени|подними|повысь|увелич|сниз|уменьш|опусти|сделай|установ|убери|сними|отключи|выключи|переключи/i;
const RAIL_PHRASES = [
  ['perTxLimit', /per[\s-]?(payment|tx|transaction)|each payment|one payment|single payment|на (одну |каждую )?(транзакц|платеж|платёж|оплат)|лимит (на )?(транзакц|платеж|платёж)|за (одну |один )?(транзакц|платеж|платёж|раз)/i],
  ['weekLine', /\bweek(ly)?\b|недел/i],
  ['monthLine', /\bmonth(ly)?\b|месяч|месяц/i],
  ['approveAbove', /approv\w* above|ask\w* (me )?above|threshold|порог|спрашива\S* (меня )?(выше|от|свыше)|одобрени\S* (выше|от|свыше)/i],
  ['dailyLine', /\bdaily\b|\bday\b|\bper day\b|дневн|в день|на день|суточн/i],
  ['hours', /\bhours?\b|working time|часы|время работы|рабочее время|круглосуточ/i],
  ['template', /template|шаблон/i]
];
const OFF_RE = /\b(off|remove|disable|no limit|unlimited|without)\b|убери|сними|отключи|выключи|без (лимита|линии|ограничен)/i;
const ANYTIME_RE = /any ?time|24\s*\/\s*7|all day|round the clock|круглосуточ|в любое время|без ограничени/i;
export function parseRailChange(text, ctx) {
  const t = String(text || ''), ru = isRu(t), agents = (ctx && ctx.agents) || [];
  if (!RAILSET_RE.test(t)) return null;
  const hit = RAIL_PHRASES.find(x => x[1].test(t)); if (!hit) return null;
  if (!/limit|line|cap|threshold|hours?|template|лимит|линия|линию|порог|часы|время|шаблон|ограничен/i.test(t)) return null;
  const a = agentPick(t, agents);
  if (!a) return { ask: agents.length ? (ru ? 'Для какого агента? Например: поставь ' + agents[0].name + ' лимит 10 USDC на платёж.' : 'For which agent? For example: set ' + agents[0].name + ' per-payment limit to 10 USDC.') : (ru ? 'В кошельке пока нет агентов.' : 'There are no agents in this wallet yet.') };
  const rule = hit[0], rest = without(t, a.name);
  let value;
  if (rule === 'template') { value = /open|открыт/i.test(rest) ? 'open' : /standard|стандарт|обычн/i.test(rest) ? 'standard' : /careful|осторож|строг/i.test(rest) ? 'careful' : undefined; }
  else if (rule === 'hours') { const m = rest.match(/(\d{1,2}):?(\d{2})?\s*(?:-|–|—|to|до|по)\s*(\d{1,2}):?(\d{2})?/i); if (ANYTIME_RE.test(rest) || OFF_RE.test(rest)) value = null; else if (m) { const p2 = (h, mm) => String(h).padStart(2, '0') + ':' + (mm || '00'); value = { from: p2(m[1], m[2]), to: p2(m[3], m[4]) }; } }
  else { const n = rest.replace(/@[\w.$+\-]{1,12}/g, ' ').match(/(\d+(?:[.,]\d+)?)/); if (n) value = Number(n[1].replace(',', '.')); else if (OFF_RE.test(rest) && rule !== 'dailyLine' && rule !== 'approveAbove') value = null; }
  if (value === undefined) return { ask: ru ? 'Какое новое значение? Например: поставь ' + a.name + ' лимит 10 USDC на платёж.' : 'What is the new value? For example: set ' + a.name + ' per-payment limit to 10 USDC.' };
  const p = checkRailChange({ type: 'rail', agent: a.name, rule, value }, agents);
  return p ? { proposal: p } : { ask: ru ? 'Такое значение не подходит.' : 'That value does not fit this rule.' };
}

// ---------- dry run: "what happens if X sends 30 USDC to an unknown address" -> show_rail_simulation view ----------
const WHATIF_RE = /\bwhat\s+(if|would\s+happen|happens)\b|\bwould\s+it\s+(pass|go\s+through|be\s+(refused|allowed|blocked))\b|\bdry[\s-]?run\b|\bsimulat|\btest\s+(the\s+)?rails\b|что\s+будет|что\s+если|пройд[её]т\s+ли|пропустит\s+ли|пробн\S*\s+прогон|прогон|симуляц|проверь\s+рельс/i;
export function parseSimulation(text, ctx) {
  const t = String(text || ''), ru = isRu(t), agents = (ctx && ctx.agents) || [];
  if (!WHATIF_RE.test(t)) return null;
  const a = agentPick(t, agents);
  if (!a) return { text: agents.length ? (ru ? 'Для какого агента прогнать? Например: что будет, если ' + agents[0].name + ' отправит 30 USDC неизвестному адресу?' : 'Which agent? For example: what if ' + agents[0].name + ' sends 30 USDC to an unknown address?') : (ru ? 'В кошельке пока нет агентов.' : 'There are no agents in this wallet yet.'), views: [] };
  const rest = without(t, a.name), chain = chainFromText(rest, ctx.chain && chainOk(ctx.chain) ? ctx.chain : CHAINS[0].id);
  const isSwap = /\bswap\w*|\bexchang\w*|\bconvert\w*/i.test(rest) || SWAP_RU.test(rest);
  const num = rest.replace(/@[\w.$+\-]{1,12}/g, ' ').replace(/\b[A-Za-z]+\d*\b/g, ' ').match(/(\d+(?:[.,]\d+)?)/);
  if (!num) return { text: ru ? 'Сколько? Например: что будет, если ' + a.name + ' отправит 30 USDC неизвестному адресу?' : 'How much? For example: what if ' + a.name + ' sends 30 USDC to an unknown address?', views: [] };
  const amount = Number(num[1].replace(',', '.'));
  const v = { type: 'show_rail_simulation', agent: a.name, kind: isSwap ? 'swap' : 'pay', amount, chain, hasSource: !/без источник|no (price )?source|without (a )?source/i.test(rest) };
  if (isSwap) {
    const syms = []; const re = /@?([A-Za-z][\w.$+\-]{0,11})/g; let m; while ((m = re.exec(rest))) { const s = regSymbol(chain, m[1]); if (s && !syms.includes(s)) syms.push(s); }
    v.from = syms[0] || 'USDC'; v.to = syms[1] || (v.from === 'USDC' ? (TOKENS[chain].find(x => x.native) || {}).symbol || 'ETH' : 'USDC');
  } else {
    const cname = nameIn(rest, ((ctx && ctx.contacts) || []).map(c => c.name));
    v.recipient = cname ? 'contact' : /allow|whitelist|white-list|разреш|списк|known|известн(?!ому)|depot/i.test(rest) && !/unknown|неизвестн|нов\S* адрес|new address|stranger|чуж/i.test(rest) ? 'allow_list' : 'unknown';
    if (cname) v.contact = cname;
  }
  const cv = checkView(v); if (!cv) return null;
  return { text: ru ? 'Пробный прогон по рельсам ' + a.name + ': ничего не отправляется, счётчики не меняются.' : 'A dry run through the rails of ' + a.name + ': nothing is sent and no counters change.', views: [cv] };
}

// ---------- refusal breakdown: code -> explanation and (where relevant) a rail change card ----------
export const REFUSAL_CODES = ['KILLED', 'EXPIRED', 'PAUSED', 'OUTSIDE_HOURS', 'NOT_ALLOWED', 'UNKNOWN_ADDRESS', 'TOKEN_NOT_ALLOWED', 'NO_SOURCE', 'NO_QUOTE', 'PER_TX_LIMIT', 'LINE_REACHED', 'WEEK_LINE_REACHED', 'MONTH_LINE_REACHED', 'NEEDS_APPROVAL', 'TIMED_OUT', 'FUNDS',
  'COOLDOWN', 'DRAWDOWN_STOP', 'PAIR_NOT_ALLOWED', 'SLIPPAGE_LIMIT', 'PRICE_DEVIATION', 'NO_REF_PRICE', 'TRADE_VOLUME_REACHED', 'POSITION_LIMIT'];
const RAIL_OF = { COOLDOWN: 'switch', DRAWDOWN_STOP: 'switch', PAIR_NOT_ALLOWED: 'chart', SLIPPAGE_LIMIT: 'sounding', PRICE_DEVIATION: 'sounding', NO_REF_PRICE: 'sounding', TRADE_VOLUME_REACHED: 'buoy', POSITION_LIMIT: 'buoy', KILLED: 'switch', EXPIRED: 'switch', PAUSED: 'switch', OUTSIDE_HOURS: 'switch', NOT_ALLOWED: 'chart', UNKNOWN_ADDRESS: 'chart', TOKEN_NOT_ALLOWED: 'chart', NO_SOURCE: 'sounding', NO_QUOTE: 'sounding', PER_TX_LIMIT: 'buoy', LINE_REACHED: 'buoy', WEEK_LINE_REACHED: 'buoy', MONTH_LINE_REACHED: 'buoy', NEEDS_APPROVAL: 'lighthouse', TIMED_OUT: 'lighthouse', FUNDS: 'funds' };
export const railOfCode = c => RAIL_OF[c] || null;
const WHY_TXT = {
  KILLED: ['The agent was shut down. A killed agent never pays again.', 'Агент остановлен навсегда (kill): он больше никогда не платит.'],
  EXPIRED: ['Its temporary access ran out, so the agent paused itself.', 'Временный доступ кончился, и агент сам встал на паузу.'],
  PAUSED: ['The agent is paused. A paused agent pays nothing.', 'Агент на паузе, а на паузе он ничего не платит.'],
  OUTSIDE_HOURS: ['The request came outside the working hours you set.', 'Запрос пришёл вне часов работы, которые вы задали.'],
  NOT_ALLOWED: ['The network is not on its chart, or swaps are off for this agent.', 'Сети нет на его карте или у агента выключены обмены.'],
  UNKNOWN_ADDRESS: ['The recipient is not on the agent\'s allow-list.', 'Получателя нет в списке разрешённых адресов агента.'],
  TOKEN_NOT_ALLOWED: ['The coin is not on the swap list of this agent.', 'Монеты нет в списке обмена этого агента.'],
  NO_SOURCE: ['The agent gave no price source, and this agent must give one.', 'Агент не указал источник цены, а у него это обязательно.'],
  NO_QUOTE: ['The test pool gave no quote for this pair and amount.', 'Тестовый пул не дал котировку для этой пары и суммы.'],
  PER_TX_LIMIT: ['One payment was above the per-payment limit.', 'Один платёж оказался больше лимита на платёж.'],
  LINE_REACHED: ['The payment would cross the daily line, so it was refused whole.', 'Платёж пересёк бы дневную линию, поэтому отклонён целиком.'],
  WEEK_LINE_REACHED: ['The payment would cross the week line, so it was refused whole.', 'Платёж пересёк бы недельную линию, поэтому отклонён целиком.'],
  MONTH_LINE_REACHED: ['The payment would cross the month line, so it was refused whole.', 'Платёж пересёк бы месячную линию, поэтому отклонён целиком.'],
  NEEDS_APPROVAL: ['It is above the approval threshold and waits for you.', 'Он выше порога одобрения и ждёт вашего решения.'],
  TIMED_OUT: ['Nobody answered the approval in time, so it was not sent (the safe default).', 'На запрос никто не ответил вовремя, поэтому он не отправлен (безопасное поведение).'],
  FUNDS: ['All rails passed, but the wallet had not enough USDC or test ETH for the fee.', 'Все рельсы пройдены, но на кошельке не хватило USDC или тестового ETH на комиссию.'],
  COOLDOWN: ['Too soon after the agent\'s last trade: the cooldown between trades is still running.', 'Слишком скоро после прошлой сделки агента: пауза между сделками ещё идёт.'],
  DRAWDOWN_STOP: ['The coins this agent trades fell more than its drawdown stop in 24 h, so it paused itself.', 'Монеты, которыми торгует агент, подешевели за 24 ч больше его стопа по просадке, и он сам встал на паузу.'],
  PAIR_NOT_ALLOWED: ['This pair is not on the agent\'s list of allowed pairs.', 'Этой пары нет в списке разрешённых пар агента.'],
  SLIPPAGE_LIMIT: ['The agent asked for more slippage than its max slippage.', 'Агент попросил слиппедж больше своего максимума.'],
  PRICE_DEVIATION: ['The pool quote was too far from the DefiLlama price (pool price guard).', 'Котировка пула слишком далеко от цены DefiLlama (защита от кривого пула).'],
  NO_REF_PRICE: ['There was no DefiLlama price to check the pool against, and this agent refuses in that case.', 'Не было цены DefiLlama, чтобы сверить пул, а агент в таком случае отказывает.'],
  TRADE_VOLUME_REACHED: ['The swap would cross the agent\'s daily trade volume.', 'Свап пересёк бы дневной объём сделок агента.'],
  POSITION_LIMIT: ['After this swap one coin would be too large a share of the agent\'s portfolio.', 'После этого свапа одна монета заняла бы слишком большую долю портфеля агента.']
};
export function refusalWhy(code, ru) { const w = WHY_TXT[code]; return w ? w[ru ? 1 : 0] : (ru ? 'Кошелёк отклонил запрос.' : 'The wallet refused the request.'); }
// a relevant rail change card for a refusal (or null): only rules that really can be tuned
export function refusalSuggestion(r, agents) {
  const a = r && findAgent(agents, r.agent); if (!a || a.killed) return null;
  const amt = Number(r.amount), up = x => Math.ceil(x * 100) / 100;
  let p = null;
  if (r.code === 'PER_TX_LIMIT' && amt > 0) p = { rule: 'perTxLimit', value: up(amt) };
  else if (r.code === 'LINE_REACHED' && amt > 0) p = { rule: 'dailyLine', value: up((a.spentToday || 0) + amt) };
  else if (r.code === 'WEEK_LINE_REACHED' && amt > 0) p = { rule: 'weekLine', value: up((a.spentWeek || 0) + amt) };
  else if (r.code === 'MONTH_LINE_REACHED' && amt > 0) p = { rule: 'monthLine', value: up((a.spentMonth || 0) + amt) };
  else if (r.code === 'OUTSIDE_HOURS') p = { rule: 'hours', value: null };
  else if (r.code === 'PAUSED' || r.code === 'EXPIRED') p = { rule: 'paused', value: false };
  else if (r.code === 'TOKEN_NOT_ALLOWED' && r.token && SYM_RE.test(r.token)) p = { rule: 'swapTokens', value: [...new Set([...(a.swapTokens || []), String(r.token).toUpperCase()])] };
  if (!p) return null;
  const c = checkRailChange({ type: 'rail', agent: a.name, ...p }, agents);
  return c && !c.error ? c : null;
}
// click on a refusal in history: { agent, code, amount?, asset?, token?, actId? } (no addresses) -> a clean object or null
export function cleanRefusal(x) {
  if (!x || typeof x !== 'object' || !REFUSAL_CODES.includes(x.code)) return null;
  const out = { code: x.code }, n = x.agent != null ? cleanName(x.agent) : null; if (n) out.agent = n;
  const amt = posNum(x.amount); if (amt != null) out.amount = amt;
  if (x.asset != null && SYM_RE.test(String(x.asset))) out.asset = String(x.asset);
  if (x.token != null && SYM_RE.test(String(x.token))) out.token = String(x.token).toUpperCase();
  if (typeof x.actId === 'string' && /^act-[A-Za-z0-9_-]{1,40}$/.test(x.actId)) out.actId = x.actId;
  return out;
}
export function refusalQuestion(r, ru) {
  const what = (r.amount != null ? r.amount + ' ' + (r.asset || 'USDC') : ru ? 'запрос' : 'request');
  return ru ? 'Почему ' + (r.agent || 'агенту') + ' отказали (' + r.code + ', ' + what + ')?' : 'Why was ' + (r.agent || 'the agent') + ' refused (' + r.code + ', ' + what + ')?';
}
export function refusalReply(r, ctx, ru) {
  const v = { type: 'show_refusal_explain', code: r.code }; if (r.agent) v.agent = r.agent; if (r.amount != null) v.amount = r.amount; if (r.actId) v.actId = r.actId;
  const sug = refusalSuggestion(r, (ctx && ctx.agents) || []);
  const rail = railOfCode(r.code);
  const text = refusalWhy(r.code, ru) + (rail && rail !== 'funds' ? (ru ? ' Сработала рельса <' + rail + '>.' : ' The <' + rail + '> rail stopped it.') : '') +
    (sug ? (ru ? ' Если это был нужный платёж, ниже карточка изменения рельс: она ничего не меняет, пока вы не нажмёте Apply.' : ' If it was a payment you wanted, there is a rail change card below: nothing changes until you press Apply.') : '');
  return { text, proposal: sug, views: checkViews([v]) };
}

// ---------- transaction (approval) breakdown: category words for the server ----------
export const TX_KINDS = ['transfer', 'swap', 'approve', 'approve_unlimited', 'contract_call'];

// ---------- local-first: a simple, unambiguous request -> an answer on the device right away, no server ----------
// Confidence 0…1; we answer locally only at >= LOCAL_THRESHOLD. Typos, mixed and complex requests, advice go to the model.
export const LOCAL_THRESHOLD = 0.8;
export const LOCAL_CATEGORIES = ['balances', 'activity', 'agent_status', 'agents_overview', 'approvals', 'help', 'stop_all', 'guide', 'demo'];
const HELP_BARE_RE = /^\s*(help|помощь|помоги|справка|инструкция|guide)(\s+(me|мне|with|on|about|по|про|с|со))?(\s+[\p{L}-]+){0,2}\s*[?.!]*\s*$/iu;
const WHY_RE = /\b(why|should|explain|what\s+if|what\s+happens|advice|advise|recommend|better|worth|risk|risky|compare|difference|meaning|mean)\b|почему|зачем|стоит\s+ли|объясни|что\s+будет|что\s+если|посоветуй|совет|лучше|риск|сравни|разниц|что\s+значит|означа/i;
const KEYWORDS = ['balance', 'balances', 'holdings', 'activity', 'history', 'pending', 'approvals', 'agents', 'overview', 'status', 'refusals', 'баланс', 'история', 'историю', 'активность', 'одобрения', 'ожидает', 'агенты', 'агентов', 'статус', 'отказы', 'помощь'];
function lev1(a, b) {                                                       // Levenshtein distance <= 1 (with adjacent transposition)
  if (a === b) return true; const la = a.length, lb = b.length; if (Math.abs(la - lb) > 1) return false;
  let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
function fuzzyKeyword(t) {
  const words = String(t).toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length >= 5);
  return words.some(w => !KEYWORDS.includes(w) && KEYWORDS.some(k => lev1(w, k)));
}
// which intents the text contains (each one a separate category)
export function intents(text, ctx) {
  const t = String(text || ''), agents = (ctx && ctx.agents) || [], out = [];
  const stopAll = STOPALL_RE.test(t);
  if (DEMO_RE.test(t)) out.push('demo'); else if (!stopAll && guideId(t)) out.push('guide');   // v7: first, so the rating category names them
  if (stopAll) out.push('stop_all');
  if (BAL_RE.test(t)) out.push('balances');
  if (ACT_RE.test(t) || (REFUS_RE.test(t) && (SHOW_RE.test(t) || periodOf(t) !== 'all' || nameIn(t, agents.map(a => a.name))))) out.push('activity');
  if (OVERVIEW_RE.test(t)) out.push('agents_overview');
  else if (STATUS_RE.test(t)) out.push('agent_status');
  if (ADVISE_RE.test(t)) out.push('advise'); else if (PENDING_RE.test(t)) out.push('approvals');
  if (HELP_BARE_RE.test(t) || HELP_INTRO_RE.test(t)) out.push('help'); else if (HELP_RE.test(t)) out.push('how_to');
  if (REPORT_RE.test(t) || PNL_RE.test(t)) out.push('report');
  if (SPEND_RE.test(t)) out.push('spending');
  if (WHATIF_RE.test(t)) out.push('simulate');
  else {
    if (SWAP_EN.test(t) || SWAP_RU.test(t) || looksLikeSwap(t, ctx)) out.push('swap');   // v8: also "@ETH 1 доллар на sol", "ETH на солану"
    if (SEND_EN.test(t) || SEND_RU.test(t)) out.push('send');
  }
  if (RAILSET_RE.test(t) && RAIL_PHRASES.some(x => x[1].test(t)) && /limit|line|cap|threshold|hours?|template|лимит|линия|линию|порог|часы|время|шаблон|ограничен/i.test(t)) out.push('rail_change');
  if (!stopAll && (RESUME_EN.test(t) || PAUSE_EN.test(t) || RESUME_RU.test(t) || PAUSE_RU.test(t)) && !out.includes('rail_change')) out.push('agent_action');
  if (WHY_RE.test(t)) out.push('why');
  return out;
}
// { route:'local'|'model', confidence, category, reason, reply? }
export function routeLocal(text, ctx) {
  ctx = ctx || {}; const t = String(text || '').trim(), ru = isRu(t);
  const words = t.split(/\s+/).filter(Boolean).length;
  const model = (reason, confidence = 0, category = null) => ({ route: 'model', confidence, category, reason });
  if (!t) return model('empty');
  if (looksAddr(t)) return model('address in text');
  // v7: the test agent and clear how-to questions (FAQ ids) are answered here, even with other words around them ("how do I START an agent")
  if (t.length <= 160 && words <= 24 && !STOPALL_RE.test(t)) {
    const d = parseDemo(t); if (d) return { route: 'local', confidence: 0.95, category: 'demo', reason: 'test agent simulation', reply: { text: d.text, proposal: null, views: d.views } };
    if (!HELP_INTRO_RE.test(t)) { const gid = guideId(t), g = gid ? guideReply(gid, ru) : null; if (g) return { route: 'local', confidence: 0.9, category: 'guide', reason: 'guide ' + gid, reply: { text: g.text, proposal: null, views: g.views } }; }
  }
  let ins = intents(t, ctx);
  if (ins.includes('stop_all')) ins = ins.filter(x => x !== 'agent_action' && x !== 'how_to' && x !== 'agents_overview');   // "stop all agents" (RU)
  if (ins.includes('help')) ins = ins.filter(x => x !== 'swap' && x !== 'send' && x !== 'how_to' && x !== 'agent_action' && x !== 'guide');   // "how do I start" is help, not "start an agent"   // "help with swaps" (RU): a topic, not a request to swap
  const local = ins.filter(x => LOCAL_CATEGORIES.includes(x)), other = ins.filter(x => !LOCAL_CATEGORIES.includes(x));
  if (!ins.length) return fuzzyKeyword(t) ? model('looks like a typo', 0.5) : model('no simple intent');
  if (other.length) return model('needs the model: ' + other.join(', '), local.length ? 0.3 : 0.1, local[0] || null);
  if (local.length > 1) return model('mixed: ' + local.join(' + '), 0.3, local[0]);
  const category = local[0];
  let conf = 1;
  if (t.length > 80) conf -= 0.3;
  if (words > 12) conf -= 0.3;
  if (/\d/.test(t.replace(/@\S+/g, '')) && category !== 'help') conf -= 0.25;
  if (/\s(and|also|plus|then)\s|\s(и|а также|потом|затем|ещё)\s/i.test(t) && words > 4) conf -= 0.3;
  conf = Math.max(0, Math.round(conf * 100) / 100);
  if (conf < LOCAL_THRESHOLD) return model('not sure enough', conf, category);
  // answer with the same offline parsing; the view must match the category, otherwise go to the model
  let reply = null;
  if (category === 'stop_all') { const p = checkStopAll(ctx.agents); reply = { text: proposalText(p, ru), proposal: p, views: [] }; }
  else if (category === 'balances') { const b = balanceReply(t, ctx); if (b) reply = { text: b.text, proposal: null, views: [{ type: 'show_balances', chain: ctx.chain }] }; }
  else if (category === 'help') reply = helpGuide(t, ctx, ru);              // v7: the interactive guide card (topic from the words, else Start here)
  else { const pv = parseViews(t, ctx); if (pv) reply = { text: pv.text, proposal: null, views: pv.views }; }
  const want = { balances: 'show_balances', activity: 'show_activity', agent_status: 'show_agent_status', agents_overview: 'show_agents_overview', approvals: 'show_approvals', help: 'show_guide' }[category];
  if (!reply || (want && !(reply.views || []).some(v => v.type === want || (category === 'agent_status' && v.type === 'show_agents_overview')))) return model('local parser could not answer', conf, category);
  reply.views = checkViews(reply.views || []);
  return { route: 'local', confidence: conf, category, reason: 'simple ' + category, reply };
}
const looksAddr = t => /0x[0-9a-fA-F]{6,}|\[address\]/.test(t);


// ---------- v6: "offline only" mode, question category for ratings, digest on chat open ----------
// "Offline only" mode: nothing goes to the server. A question that needs the model gets this answer.
export function offlineOnlyText(ru) {
  return ru ? 'Включён режим «только офлайн», поэтому модель не спрашиваю: ничего не уходит с устройства. Здесь я могу показать баланс, агентов, одобрения и историю, помочь по шагам и собрать карточку обмена, отправки контакту или паузы. Попробуйте: «что ждёт одобрения», «покажи агентов», «помощь». Режим выключается в меню чата (⋯).'
    : 'Offline-only mode is on, so I do not ask the model: nothing leaves this device. Here I can show balances, agents, approvals and history, walk you through steps, and prepare a swap, send-to-contact or pause card. Try: “what\'s pending”, “show my agents”, “help”. Turn the mode off in the chat menu (⋯).';
}
// question category (a word from the list, no text, addresses or amounts) for local answer ratings
export const RATE_CATEGORIES = ['balances', 'activity', 'agent_status', 'agents_overview', 'approvals', 'advise', 'help', 'guide', 'demo', 'how_to', 'report', 'spending', 'simulate', 'swap', 'send', 'rail_change', 'agent_action', 'stop_all', 'why', 'refusal', 'other'];
export function categoryOf(text, ctx) { const l = intents(text, ctx || {}); return l.find(x => RATE_CATEGORIES.includes(x)) || 'other'; }

// Digest on chat open: only from the wallet's local data, no server. Empty = no card.
export const DIGEST_LINE_PCT = 75, DIGEST_GAS_MIN = 0.002, DIGEST_REFUSALS_MAX_AGE = 7 * 86400000;
const usd2 = v => '$' + (Math.round(Number(v) * 100) / 100).toFixed(2);
const pctOf = (s, l) => l > 0 ? Math.round(s / l * 100) : 0;
// d: { agents:[{name, paused, killed, pausedBy, spentToday, dailyLine, spentWeek, weekLine, spentMonth, monthLine, chains}], approvals:[{id, agent, expiresAt}],
//      refusals:[{actId, agent, code, ts, amount, asset, token}], gas:[{chain, symbol, amount}] }; o: { since (ms: refusals newer than this), now, ru }
export function buildDigest(d, o) {
  d = d || {}; o = o || {}; const now = o.now || Date.now(), ru = !!o.ru, since = Math.max(Number(o.since) || 0, now - DIGEST_REFUSALS_MAX_AGE), items = [];
  const agents = Array.isArray(d.agents) ? d.agents.filter(a => a && a.name) : [];
  // 1. lines >= 75 % (day / week / month: show the fullest one)
  const PER = [['day', 'spentToday', 'dailyLine', 'today', 'за сегодня'], ['week', 'spentWeek', 'weekLine', 'this week', 'за неделю'], ['month', 'spentMonth', 'monthLine', 'this month', 'за месяц']];
  for (const a of agents) {
    if (a.killed) continue; let best = null;
    for (const [per, sk, lk, en, rus] of PER) { const l = Number(a[lk]), sp = Number(a[sk]) || 0; if (!(l > 0)) continue; const pc = pctOf(sp, l); if (pc >= DIGEST_LINE_PCT && (!best || pc > best.pct)) best = { per, pct: pc, spent: sp, line: l, en, rus }; }
    if (best) items.push({ kind: 'line', key: 'line:' + a.name + ':' + best.per + ':' + (best.pct >= 100 ? 100 : best.pct >= 90 ? 90 : 75), agent: a.name, period: best.per, pct: best.pct,
      text: a.name + ': ' + usd2(best.spent) + (ru ? ' из ' : ' of ') + usd2(best.line) + ' ' + (ru ? best.rus : best.en) + ' (' + best.pct + '%)' + (best.pct >= 100 ? (ru ? ' — линия достигнута' : ' — line reached') : '') });
  }
  // 2. approvals expiring soon (the wallet draws the timer from expiresAt)
  const aps = (Array.isArray(d.approvals) ? d.approvals : []).filter(x => x && x.id && x.expiresAt > now).sort((a, b) => a.expiresAt - b.expiresAt).slice(0, 3);
  for (const x of aps) items.push({ kind: 'approval', key: 'ap:' + x.id, id: x.id, agent: x.agent || null, expiresAt: x.expiresAt, text: (x.agent || (ru ? 'Агент' : 'An agent')) + (ru ? ' ждёт вашего ответа' : ' waits for your answer') });
  // 3. refusals since the last opening, by code (click -> show_refusal_explain for the latest)
  const groups = {};
  for (const r of (Array.isArray(d.refusals) ? d.refusals : [])) {
    if (!r || !r.code || !(r.ts > since)) continue;
    const g = groups[r.code] || (groups[r.code] = { code: r.code, n: 0, agents: [], last: null }); g.n++;
    if (r.agent && !g.agents.includes(r.agent)) g.agents.push(r.agent); if (!g.last || r.ts > g.last.ts) g.last = r;
  }
  Object.values(groups).sort((a, b) => b.n - a.n || b.last.ts - a.last.ts).slice(0, 4).forEach(g => {
    const L = g.last;
    items.push({ kind: 'refusal', key: 'ref:' + g.code + ':' + (L.actId || L.ts) + ':' + g.n, code: g.code, count: g.n, agents: g.agents.slice(0, 3),
      refusal: { agent: L.agent || null, code: g.code, amount: L.amount == null ? null : Number(L.amount), asset: L.asset || null, token: L.token || null, actId: L.actId || null },
      text: g.n + ' × ' + g.code + (g.agents.length ? ' · ' + g.agents.slice(0, 3).join(', ') : '') });
  });
  // 4. pause: Stop all or manual
  const live = agents.filter(a => !a.killed), panic = live.filter(a => a.paused && a.pausedBy === 'panic'), paused = live.filter(a => a.paused && a.pausedBy !== 'panic');
  if (panic.length) items.push({ kind: 'stopall', key: 'panic:' + panic.map(a => a.name).sort().join(','), count: panic.length,
    text: ru ? 'Stop all включён: на паузе ' + panic.length + ' ' + (panic.length === 1 ? 'агент' : 'агентов') + '. Включайте по одному в карточке агента.' : 'Stop all is on: ' + panic.length + (panic.length === 1 ? ' agent is' : ' agents are') + ' paused. Turn them on one by one in each agent card.' });
  if (paused.length) items.push({ kind: 'paused', key: 'paused:' + paused.map(a => a.name).sort().join(','), agents: paused.map(a => a.name).slice(0, 4),
    text: (ru ? 'На паузе: ' : 'Paused: ') + paused.map(a => a.name).slice(0, 4).join(', ') + (paused.length > 4 ? ' +' + (paused.length - 4) : '') });
  // 5. low gas on a network where an agent works
  const used = new Set(); live.filter(a => !a.paused).forEach(a => (Array.isArray(a.chains) ? a.chains : []).forEach(c => used.add(c)));
  for (const g of (Array.isArray(d.gas) ? d.gas : [])) {
    if (!g || !used.has(g.chain) || !Number.isFinite(Number(g.amount)) || Number(g.amount) >= DIGEST_GAS_MIN) continue;
    const nm = (CHAINS.find(c => c.id === g.chain) || {}).name || g.chain;
    items.push({ kind: 'gas', key: 'gas:' + g.chain, chain: g.chain,
      text: (ru ? 'Мало газа в ' + nm + ': ' : 'Low gas on ' + nm + ': ') + (Number(g.amount) > 0 && Number(g.amount) < 0.0001 ? '<0.0001' : String(Number(Number(g.amount).toPrecision(2)))) + ' ' + (g.symbol || 'ETH') + (ru ? ' — платежи агентов могут не пройти (FUNDS)' : ' — agent payments may fail (FUNDS)') });
  }
  return items;
}

// ---------- v9 model-first (the extension with a chat server): the device answers only these exact questions ----------
// The quick chips under the chat input and the FAQ questions as written (the guide shows them). Anything else goes to the model.
const canonQ = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[?!.。…"«»]+/g, ' ').replace(/\s+/g, ' ').trim();
export const CANNED_QUESTIONS = ["What's pending?", 'Show my agents', 'Show my activity', 'Help', 'Watch a test agent', 'Что ждёт решения?', 'Покажи моих агентов', 'Покажи историю', 'Помощь'];
const CANNED = new Set([...CANNED_QUESTIONS, ...FAQ.map(f => f.q)].map(canonQ));
export function isCanned(text) { return CANNED.has(canonQ(text)); }
// -> the on-device route for a canned question, or null (= ask the model)
export function cannedLocal(text, ctx) {
  if (!isCanned(text)) return null;
  const r = routeLocal(text, ctx); if (r && r.route === 'local') return r;
  const g = guideId(text), ru = isRu(text), gr = g ? guideReply(g, ru) : null;          // an FAQ title the router did not take: its guide answer
  if (gr) return { route: 'local', confidence: 1, category: 'guide', reason: 'canned ' + g, reply: { text: gr.text, proposal: null, views: gr.views } };
  const f = FAQ.find(x => canonQ(x.q) === canonQ(text)); if (!f) return null;              // else the FAQ answer itself, with its buttons
  return { route: 'local', confidence: 1, category: 'faq', reason: 'canned faq ' + (f.id || ''), reply: { text: ru ? f.ru : f.a, proposal: null, views: f.actions && f.actions.length ? checkViews([{ type: 'show_actions', actions: f.actions }]) : [] } };
}
export function unreachableText(ru, why) {
  if (why === 'none') return ru ? 'Ассистент недоступен в этой сборке: у неё нет сервера. Готовые ответы — кнопки под полем ввода.' : 'The assistant is not available in this build: it has no server. The quick buttons below the input still answer.';
  return ru ? 'Не смог получить ответ от ассистента. Проверьте интернет и нажмите «Try again».' : 'The assistant did not answer. Check your connection and press Try again.';
}
