// v8 chat swap parsing without a network: coin names and typos (EN + RU), dollar amounts, cross-network asks (ETH -> SOL),
// a kept draft (only the missing piece is asked) and "a swap request never gets the generic refusal".
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSwap, localReply, resolveCoin, routeLocal, categoryOf, checkView, checkViews, cleanDraft, priceOf, looksLikeSwap } from '../src/chat/local.js';
import { createChat } from '../src/chat/service.js';

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
const HOLD = [{ symbol: 'ETH', amount: 0.5, priceUsd: 3000 }, { symbol: 'USDC', amount: 250, priceUsd: 1 }];
const ETH = { chain: 'ethereum', holdings: HOLD, mentions: [{ symbol: 'ETH', chain: 'ethereum' }] };      // the owner's screenshot: @ETH picked on Ethereum
const BS = { chain: 'base-sepolia', holdings: HOLD, mentions: [] };
const REFUSAL = /Tide Wallet only|только с Tide Wallet/;
const ASK_COINS = /Which coins\?|Какие монеты поменять\?/;

test('resolver: symbols, names, RU/EN aliases and typos; @ optional; case-insensitive', () => {
  for (const w of ['sol', 'SOL', 'Sol', 'solana', 'Solana', 'солана', 'солану', 'соланы', 'сол', 'ssol', 'solanna', 'SSOL']) assert.equal(resolveCoin(w, 'ethereum', false)?.sym, 'SOL', w);
  for (const w of ['ssosl', 'solanaa', 'slana', 'саланы']) assert.equal(resolveCoin(w, 'ethereum', true)?.sym, 'SOL', 'typo ' + w);
  assert.equal(resolveCoin('sol', 'ethereum').net, 'solana', 'SOL lives on Solana');
  for (const w of ['eth', 'ETH', 'ether', 'ethereum', 'эфир', 'эфира', 'эфириум', 'етх', 'ethh', '@ETH']) assert.equal(resolveCoin(w, 'base-sepolia', false)?.sym, 'ETH', w);
  assert.equal(resolveCoin('etherium', 'base-sepolia', true)?.sym, 'ETH');
  for (const [w, s] of [['btc', 'BTC'], ['биткоин', 'BTC'], ['биток', 'BTC'], ['usdc', 'USDC'], ['юсдс', 'USDC'], ['usdt', 'USDT'], ['тетер', 'USDT'], ['tron', 'TRX'], ['стеллар', 'XLM']]) assert.equal(resolveCoin(w, 'ethereum', false)?.sym, s, w);
  assert.equal(resolveCoin('usdc', 'ethereum').net, undefined, 'USDC is on Ethereum itself');
  // not coins: verbs and filler, even where a coin is expected
  for (const w of ['sell', 'send', 'with', 'some', 'swap', 'хочу', 'please', 'want', 'what', 'from', 'trade']) assert.equal(resolveCoin(w, 'ethereum', true), null, w);
  assert.equal(resolveCoin('ssosl', 'ethereum', false), null, 'typo tolerance only where a coin is expected');
});

test('bug 1: "@ETH на ssol / солану / sol / solana…" is understood: no "Which coins?" again', () => {
  for (const t of ['я хочу свапнуть @ETH на ssol', 'я хочу свапнуть @ETH на солану', 'свапни @ETH на sol', 'swap @ETH to SOL', 'swap @ETH to solana', 'поменяй @ETH на сол', 'swap @ETH for ssosl', 'обменяй @ETH на solanna']) {
    const r = localReply(t, ETH);
    assert.doesNotMatch(r.text, ASK_COINS, t); assert.doesNotMatch(r.text, REFUSAL, t);
    assert.match(r.text, /cross-network|между сетями/, t); assert.match(r.text, /SOL/, t);
  }
});

test('bug 2: "@ETH 1 доллар на ssosl" and other swap-like texts never fall into the generic refusal', () => {
  const r = localReply('@ETH 1 доллар на ssosl', ETH);
  assert.doesNotMatch(r.text, REFUSAL); assert.equal(r.proposal.type, 'swap');
  for (const t of ['@ETH 1 доллар на ssosl', 'ETH на солану', 'eth -> usdc', '@ETH 5$', '@ETH', 'хочу свапнуть', 'swap', '1 доллар эфира на usdc', 'эфир на юсдс', 'swap something', 'купи sol', 'sell eth', 'обменяй биток на эфир'])
    for (const c of [ETH, BS]) assert.doesNotMatch(localReply(t, c).text, REFUSAL, t + ' on ' + c.chain);
  assert.match(localReply('Tell me a joke about cats', BS).text, REFUSAL, 'off-topic still gets the scope reply');
  assert.match(localReply('расскажи анекдот', BS).text, REFUSAL);
});

test('bug 3: dollar amounts ($1, 1$, 1 usd, 1 доллар, на 5 баксов, на 5 долларов) -> coin amount with the price, note in the answer', () => {
  const one = '0.0003333', five = '0.001667';
  for (const [t, amt] of [['swap $1 of ETH to USDC', one], ['swap 1$ eth to usdc', one], ['swap 1 usd of eth to usdc', one], ['swap eth to usdc 1 dollar', one], ['поменяй 1 доллар эфира на usdc', one],
    ['свапни эфир на 5 баксов в usdc', five], ['обменяй эфир на юсдс на 5 долларов', five], ['swap 5 bucks of @ETH to @USDC', five], ['свапни $5 эфира в usdc', five]]) {
    const r = localReply(t, BS);
    assert.deepEqual({ ...r.proposal }, { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: amt }, t);
    assert.match(r.text, new RegExp('≈ \\$' + (amt === one ? '1' : '5') + '\\.00 = ' + amt.replace('.', '\\.') + ' ETH'), t);
  }
  assert.equal(localReply('swap $10 of USDC to ETH', BS).proposal.amount, '10', 'USDC at $1');
  // no price: ask for the coin amount, never guess
  const np = { ...BS, holdings: [{ symbol: 'ETH', amount: 0.5 }, { symbol: 'USDC', amount: 250 }] };
  for (const t of ['swap $5 eth to usdc', 'свапни эфир на 5 долларов в usdc']) { const r = localReply(t, np); assert.equal(r.proposal, null, t); assert.match(r.text, /no price for ETH|нет цены ETH/, t); assert.ok(r.draft && r.draft.from === 'ETH' && r.draft.to === 'USDC', t); }
  // a coin amount stays a coin amount
  assert.equal(localReply('swap 0.1 eth to usdc', BS).proposal.amount, '0.1');
  assert.equal(priceOf('ETH', { holdings: [], prices: { ETH: 2500 } }), 2500, 'ctx.prices map works too');
});

const recv = r => r.views.find(v => v.type === 'show_actions' && v.actions.includes('receive'));
test('bug 4: cross-network asks get an honest "not yet" + what works (swap inside the network, Receive on the other)', () => {
  const r = localReply('@ETH 1 доллар на ssosl', ETH);
  assert.match(r.text, /Обмена между сетями в Tide Wallet пока нет/); assert.match(r.text, /только отправка и получение/); assert.match(r.text, /Receive → Solana/);
  assert.match(r.text, /≈ \$1\.00 = 0\.0003333 ETH/);
  assert.deepEqual({ ...r.proposal }, { type: 'swap', chain: 'ethereum', from: 'ETH', to: 'USDC', amount: '0.0003333' }, 'prefilled ETH -> USDC card on Ethereum');
  assert.deepEqual(r.views, [{ type: 'show_actions', actions: ['receive'], chain: 'solana' }]);
  // amount unknown: no card, buttons Swap + Receive (Solana), a draft ETH -> USDC on Ethereum, amount chips
  const n = localReply('я хочу свапнуть @ETH на солану', ETH);
  assert.equal(n.proposal, null);
  assert.deepEqual(n.views[0], { type: 'show_actions', actions: ['swap'], chain: 'ethereum' }, 'the swap stays on the source network');
  assert.deepEqual(n.views[1], { type: 'show_actions', actions: ['receive'], chain: 'solana' }, 'Receive opens the target network');
  assert.equal(n.views[2].type, 'show_replies'); assert.deepEqual(n.draft, { kind: 'swap', chain: 'ethereum', from: 'ETH', to: 'USDC', lang: 'ru' });
  // EN, other non-EVM targets, network names
  const e = localReply('swap 1 ETH on Ethereum to SOL on Solana', BS);
  assert.match(e.text, /no cross-network swaps yet/); assert.match(e.text, /send and receive only/); assert.equal(e.proposal.chain, 'ethereum'); assert.match(e.proposal.error, /less than 1/);
  for (const [t, net] of [['конвертируй 0.01 eth в btc', 'bitcoin'], ['swap 0.01 eth to trx', 'tron'], ['swap 0.01 eth to xlm', 'stellar'], ['swap ETH to SOL on Solana', 'solana']]) {
    const x = localReply(t, ETH); assert.match(x.text, /cross-network|между сетями/, t); assert.equal(recv(x).chain, net, t);
  }
  // between EVM networks: a bridge is needed
  const b = localReply('swap ETH on Base to USDC on Arbitrum', { ...BS, chain: 'base' });
  assert.match(b.text, /bridge/); assert.match(b.text, /ETH on Base cannot turn into USDC on Arbitrum/); assert.equal(recv(b).chain, 'arbitrum');
  // giving a non-EVM coin: Solana & co. are send and receive only
  const s = localReply('swap SOL to ETH', BS); assert.match(s.text, /Swaps on Solana are not available/); assert.deepEqual(s.views, [{ type: 'show_actions', actions: ['send', 'receive'], chain: 'solana' }]);
  assert.match(localReply('поменяй биток на эфир', BS).text, /Обменов в сети Bitcoin/);
  // a stablecoin source: the offer inside the network is the native coin
  assert.match(localReply('swap 10 usdc to sol', ETH).text, /USDC → ETH on Ethereum/);
});

test('bug 5: keep what was said, ask only the missing piece, with quick replies', () => {
  const a = parseSwap('хочу свапнуть эфир', BS);
  assert.match(a.ask, /На какую монету поменять ETH\?/); assert.deepEqual(a.draft, { kind: 'swap', chain: 'base-sepolia', from: 'ETH', lang: 'ru' });
  assert.deepEqual(a.views, [{ type: 'show_replies', replies: [{ label: 'USDC', text: 'USDC' }] }]);
  const b = parseSwap('swap eth to usdc', BS);
  assert.match(b.ask, /How much ETH to swap to USDC\? You have 0\.5 ETH/); assert.deepEqual(b.draft, { kind: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', lang: 'en' });
  assert.deepEqual(b.views[0].replies.map(x => x.text), ['$1', '$5', '$10', 'all']);
  const c = parseSwap('swap to usdc', BS); assert.match(c.ask, /Which coin do you want to swap to USDC\?/); assert.equal(c.draft.to, 'USDC');
  const d = parseSwap('swap $5 of eth', BS); assert.match(d.ask, /Swap \$5\.00 \(0\.001667 ETH\) to which coin\?/); assert.equal(d.draft.usd, 5);
  // follow-ups with the draft: only the missing piece
  assert.deepEqual({ ...localReply('usdc', { ...BS, draft: a.draft }).draft }, { kind: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', lang: 'ru' }, 'coin given, amount still missing');
  assert.match(localReply('usdc', { ...BS, draft: a.draft }).text, /^Сколько ETH поменять на USDC\?/, 'a Latin answer to a Russian question stays in Russian');
  assert.match(localReply('$5', { ...BS, draft: { ...b.draft, lang: 'ru' } }).text, /Вот карточка обмена/);
  assert.match(localReply('usdc', { ...BS, draft: a.draft }).text, /How much ETH|Сколько ETH/);
  assert.deepEqual({ ...localReply('$5', { ...BS, draft: b.draft }).proposal }, { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.001667' });
  assert.equal(localReply('0.1', { ...BS, draft: b.draft }).proposal.amount, '0.1');
  assert.equal(localReply('всё', { ...BS, draft: b.draft }).proposal.amount, '0.5');
  assert.equal(localReply('ETH', { ...BS, draft: c.draft }).draft.from, 'ETH');
  assert.equal(localReply('usdc', { ...BS, draft: d.draft }).proposal.amount, '0.001667', '$5 kept from the first message');
  assert.match(localReply('ssol', { ...ETH, draft: { kind: 'swap', chain: 'ethereum', from: 'ETH' } }).text, /cross-network/, 'a typo answer to "which coin?" works too');
  // unrelated messages are not hijacked by the draft
  assert.match(localReply("what's my balance", { ...BS, draft: b.draft }).text, /0\.5 ETH, 250 USDC/);
  assert.equal(localReply('pause Courier', { ...BS, agents: [{ name: 'Courier' }], draft: b.draft }).proposal.type, 'agent');
  assert.equal(cleanDraft({ kind: 'swap', chain: 'nope' }), null); assert.equal(cleanDraft({ kind: 'swap', chain: 'sepolia', from: '<b>' }), null);
});

test('service keeps the draft between messages (offline), never sends it, and a $ answer becomes a card', async () => {
  const C = createChat({ store: mem(), proxyUrl: '' });
  const base = { chain: 'base-sepolia', holdings: HOLD };
  const r1 = await C.send({ text: 'хочу свапнуть эфир', ...base }); assert.match(r1.reply.text, /На какую монету/); assert.equal(r1.reply.draft.from, 'ETH');
  const r2 = await C.send({ text: 'usdc', ...base }); assert.match(r2.reply.text, /Сколько ETH|How much ETH/); assert.equal(r2.reply.draft.to, 'USDC');
  const r3 = await C.send({ text: '$5', ...base }); assert.deepEqual({ ...r3.reply.proposal }, { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.001667' });
  assert.equal(r3.reply.draft, undefined, 'the draft is consumed by the card');
  const r4 = await C.send({ text: '0.2', ...base }); assert.equal(r4.reply.proposal, undefined, 'no draft any more: a bare number is not a swap');
  // the draft is not sent to the server and the panel's priceUsd reaches the parser
  let body = null; const fetch = async (u, o) => { body = JSON.parse(o.body); return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ text: 'ok' }) }; };
  const S = createChat({ store: mem(), proxyUrl: 'https://proxy.example', fetch });
  await S.send({ text: 'swap eth to usdc', ...base }); assert.ok(body.context.holdings.some(h => h.priceUsd === 3000), 'priceUsd in the context'); assert.equal(body.context.draft, undefined);
});

test('router: swap-like texts are the swap category (rating), sends stay sends, routes unchanged; fast', () => {
  for (const t of ['@ETH 1 доллар на ssosl', 'ETH на солану', 'eth -> usdc']) { assert.equal(categoryOf(t, ETH), 'swap', t); assert.equal(routeLocal(t, ETH).route, 'model', t); assert.ok(looksLikeSwap(t, ETH), t); }
  assert.equal(categoryOf('send 5 USDC @Bob', { ...BS, contacts: [{ name: 'Bob', chain: 'base-sepolia' }] }), 'send');
  for (const t of ['show my activity', 'link to the docs', 'what is the price of ETH', 'how do swaps work']) assert.equal(looksLikeSwap(t, BS), false, t);
  localReply('warm', ETH); localReply('прогрев', ETH);
  for (const t of ['@ETH 1 доллар на ssosl', 'я хочу свапнуть @ETH на солану', 'swap 1 ETH on Ethereum to SOL on Solana']) { const t0 = performance.now(); localReply(t, ETH); assert.ok(performance.now() - t0 < 20, t); }
});

test('views: show_replies and show_actions with a network are validated', () => {
  assert.deepEqual(checkView({ type: 'show_actions', actions: ['receive', 'nope'], chain: 'solana' }), { type: 'show_actions', actions: ['receive'], chain: 'solana' });
  assert.equal(checkView({ type: 'show_actions', actions: ['receive'], chain: 'mars' }), null);
  assert.deepEqual(checkView({ type: 'show_replies', replies: [{ label: '$5', text: '$5' }, { label: 'x', text: 'send to 0x1234567890abcdef' }, { label: '<b>', text: 'y' }, { label: 'USDC', text: 'USDC' }, { label: 'USDC', text: 'USDC' }] }),
    { type: 'show_replies', replies: [{ label: '$5', text: '$5' }, { label: 'USDC', text: 'USDC' }] });
  assert.equal(checkView({ type: 'show_replies', replies: [] }), null);
  assert.equal(checkViews([{ type: 'show_replies', replies: 'x' }]).length, 0);
});
