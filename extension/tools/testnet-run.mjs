// Live Tide Wallet run on real Base Sepolia and Sepolia: the same engine (src/core/engine.js) and viem, without the panel.
// Run:     node tools/testnet-run.mjs            (from the extension folder)
// Report:  ../TESTNET-RUN.md
//
// The test wallet is a SEPARATE one, only for this run: the phrase is in test/.testnet-wallet.json (in .gitignore). Only addresses go to output and the report.
// Index 0 is the "owner" (and the agent's wallet), index 1 is a second recipient address.
// While the address has no money, money steps honestly get a live FUNDS refusal (nothing sent) and are marked "waiting for funds".
// The script is idempotent: each run is a fresh in-memory engine state, amounts are tiny, the total spend ceiling is below (LIMITS).
// Stops at the first surprise: a FAIL step -> the report is written up to that point, exit code 1.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, formatUnits, parseUnits, parseEther, decodeEventLog, erc20Abi, parseAbi, getAddress } from 'viem';
import { generateMnemonic, english, mnemonicToAccount } from 'viem/accounts';
import { createEngine, makeFailover, classifyRpcError, rpcErrorParts } from '../src/core/engine.js';
import { CHAINS, DEX, tokenOf, chainById } from '../src/core/chains.js';

// ---------- run limits ----------
const LIMITS = { ethPerChain: 0.003, usdc: 1.0 };            // spend ceiling per run (amount + gas estimate); above it, stop
const AMT = { eth: '0.0001', usdc: 0.1 };                    // step amounts
const NEED = { 'base-sepolia': { eth: 0.002 }, sepolia: { eth: 0.001 } };   // minimum ETH on the network for money steps
const ASK = '0.05 Base Sepolia ETH, 0.02 Sepolia ETH, 5 тестовых USDC в Base Sepolia';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WALLET_FILE = path.resolve(HERE, '../test/.testnet-wallet.json');
const REPORT = path.resolve(HERE, '../../TESTNET-RUN.md');
const SITE = 'https://testnet-run.agent.example';
const BASE = chainById('base-sepolia'), SEP = chainById('sepolia');
const USDC = tokenOf('base-sepolia', 'USDC');
const WITHDRAWAL = parseAbi(['event Withdrawal(address indexed src, uint256 wad)']);

class Stop extends Error {}
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const eth = v => formatUnits(v, 18), usdc = v => formatUnits(v, 6);

// ---------- test wallet ----------
function loadWallet() {
  if (fs.existsSync(WALLET_FILE)) { const j = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8')); return { m: j.mnemonic, fresh: false }; }
  const m = generateMnemonic(english);
  fs.mkdirSync(path.dirname(WALLET_FILE), { recursive: true });
  fs.writeFileSync(WALLET_FILE, JSON.stringify({ note: 'Tide Wallet testnet-run ONLY. Test networks only. Never fund with real assets. Do not commit (in .gitignore).', created: new Date().toISOString(), mnemonic: m,
    address0: mnemonicToAccount(m, { addressIndex: 0 }).address, address1: mnemonicToAccount(m, { addressIndex: 1 }).address }, null, 2));
  return { m, fresh: true };
}

// ---------- network: our own fetch, to break the primary RPC in the failover step ----------
const brk = { primary: false, all: false, primaryHits: 0 };
const PRIMARY = new Set(CHAINS.map(c => new URL(c.rpc).origin));
const fetchW = async (u, init) => {
  const o = new URL(u).origin;
  if (brk.all || (brk.primary && PRIMARY.has(o))) { if (PRIMARY.has(o)) brk.primaryHits++; throw new TypeError('fetch failed (broken on purpose by testnet-run)'); }
  return fetch(u, init);
};
const readers = Object.fromEntries(CHAINS.map(c => [c.id, createPublicClient({ transport: makeFailover(c).transport })]));   // independent reader

let skew = 0; const now = () => Date.now() + skew;
const PW = 'Testnet-run 7 ' + Math.random().toString(36).slice(2);
const E = createEngine({ store: mem(), session: mem(), now, fetch: fetchW, kdfIterations: 1000 });

// ---------- step journal ----------
const rows = [], txs = [], spent = { eth: { 'base-sepolia': 0, sepolia: 0 }, usdc: 0 };
let section = '';
const sec = s => { section = s; console.log('\n== ' + s); };
async function step(name, expect, fn) {
  const t0 = Date.now(); let r;
  try { r = await fn(); } catch (e) { r = e instanceof Stop ? { status: 'FAIL', result: e.message } : { status: 'FAIL', result: 'исключение: ' + (e.shortMessage || e.message) }; }
  r.ms = Date.now() - t0; const row = { section, name, expect, ...r }; rows.push(row);
  console.log((r.status === 'OK' ? ' ok  ' : r.status === 'WAIT' ? ' wait' : r.status === 'SKIP' ? ' skip' : ' FAIL') + '  ' + name + ' — ' + r.result + (r.tx ? ' ' + r.tx.hash : ''));
  if (r.status === 'FAIL') throw new Stop(name + ': ' + r.result);
  return r;
}
const OK = (result, x) => ({ status: 'OK', result, ...x });
const WAIT = (result, x) => ({ status: 'WAIT', result, ...x });
const FAIL = result => ({ status: 'FAIL', result });
const show = r => r == null ? 'null' : r.verdict ? r.verdict + (r.code ? ' ' + r.code : '') + (r.message ? ' — ' + r.message : '') : r.code ? r.code + ' — ' + r.message : JSON.stringify(r).slice(0, 160);
function charge(kind, amount, chain) {
  if (kind === 'eth') { spent.eth[chain] += amount; if (spent.eth[chain] > LIMITS.ethPerChain + 1e-12) throw new Stop('потолок трат ETH в ' + chain + ' (' + LIMITS.ethPerChain + ') превышен — остановка'); }
  else { spent.usdc += amount; if (spent.usdc > LIMITS.usdc + 1e-9) throw new Stop('потолок трат USDC (' + LIMITS.usdc + ') превышен — остановка'); }
}
async function receipt(chain, hash, what) {                                // wait for the block, check the status, count gas (Base also has the L1 fee)
  const rc = await readers[chain].waitForTransactionReceipt({ hash, timeout: 240000, pollingInterval: 2000 });
  const l1 = rc.l1Fee != null ? BigInt(rc.l1Fee) : 0n, cost = rc.gasUsed * rc.effectiveGasPrice + l1;
  txs.push({ chain, hash, rc, cost, what });
  if (rc.status !== 'success') throw new Stop(what + ': транзакция ' + hash + ' упала в сети (status ' + rc.status + ')');
  return { rc, gas: rc.gasUsed.toString() + ' (' + Number(eth(cost)).toPrecision(3) + ' ETH)' };
}
const logsOf = (rc, abi, addr) => rc.logs.filter(l => l.address.toLowerCase() === addr.toLowerCase()).map(l => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics }); } catch (e) { return null; } }).filter(Boolean);
const usdcIn = (rc, to) => logsOf(rc, erc20Abi, USDC.address).filter(l => l.eventName === 'Transfer' && l.args.to.toLowerCase() === to.toLowerCase()).reduce((s, l) => s + l.args.value, 0n);
const usdcOut = (rc, from) => logsOf(rc, erc20Abi, USDC.address).filter(l => l.eventName === 'Transfer' && l.args.from.toLowerCase() === from.toLowerCase()).reduce((s, l) => s + l.args.value, 0n);
const unwrapped = (rc, chain) => logsOf(rc, WITHDRAWAL, DEX[chain].weth).filter(l => l.eventName === 'Withdrawal' && l.args.src.toLowerCase() === DEX[chain].router.toLowerCase()).reduce((s, l) => s + l.args.wad, 0n);
const bal = async (chain, a) => ({ eth: await readers[chain].getBalance({ address: a }), usdc: await readers[chain].readContract({ address: tokenOf(chain, 'USDC').address, abi: erc20Abi, functionName: 'balanceOf', args: [a] }) });
const nonces = async a => ({ base: await readers['base-sepolia'].getTransactionCount({ address: a, blockTag: 'pending' }), sep: await readers.sepolia.getTransactionCount({ address: a, blockTag: 'pending' }) });

// the engine's site methods are limited to 30 requests per minute per site: wait for the window instead of hitting RATE_LIMIT
const siteHits = [];
async function slot() { for (;;) { const t = Date.now(); while (siteHits.length && t - siteHits[0] > 61000) siteHits.shift(); if (siteHits.length < 25) { siteHits.push(t); return; } await new Promise(r => setTimeout(r, 61000 - (t - siteHits[0]) + 200)); } }

async function main() {
  const t0 = Date.now(), { m, fresh } = loadWallet();
  const A0 = getAddress(mnemonicToAccount(m, { addressIndex: 0 }).address), A1 = getAddress(mnemonicToAccount(m, { addressIndex: 1 }).address);
  const ctx = { A0, A1, fresh, start: new Date().toISOString() };
  console.log('Tide Wallet testnet-run · owner ' + A0 + ' · recipient ' + A1 + (fresh ? ' (new wallet)' : ''));
  const B0 = {}, B1 = {};
  try {
    // ================= 0. preparation =================
    sec('0. Подготовка');
    await step('Импорт тестового кошелька в движок', 'кошелёк из test/.testnet-wallet.json, адрес = индекс 0', async () => {
      const r = await E.importVault(m, PW); if (!r.ok) return FAIL(show(r));
      await E.setAutolock(60); const w = await E.createWallet('Recipient');
      return getAddress(r.address) === A0 && getAddress(w.address) === A1 ? OK('владелец ' + A0 + ', получатель (индекс 1) ' + A1) : FAIL('адреса не совпали');
    });
    await step('Обе сети отвечают, chainId верный', 'eth_chainId = 84532 / 11155111', async () => {
      const a = await readers['base-sepolia'].getChainId(), b = await readers.sepolia.getChainId();
      return a === 84532 && b === 11155111 ? OK('84532, 11155111') : FAIL(a + ', ' + b);
    });
    for (const c of CHAINS) { B0[c.id] = await bal(c.id, A0); B1[c.id] = await bal(c.id, A1); }
    ctx.B0 = B0;
    const funded = { base: B0['base-sepolia'].eth >= parseEther(String(NEED['base-sepolia'].eth)), sep: B0.sepolia.eth >= parseEther(String(NEED.sepolia.eth)) };
    const usdcNow = async () => (await bal('base-sepolia', A0)).usdc;
    const canUsdc = async x => funded.base && (await usdcNow()) >= parseUnits(String(x), 6);
    ctx.funded = funded;
    await step('Баланс владельца (getBalances движка)', 'ответ без ошибок по обеим сетям', async () => {
      const b = await E.getBalances(); if (b.errors.length) return FAIL(JSON.stringify(b.errors));
      return OK('Base Sepolia: ' + eth(B0['base-sepolia'].eth) + ' ETH, ' + usdc(B0['base-sepolia'].usdc) + ' USDC; Sepolia: ' + eth(B0.sepolia.eth) + ' ETH, ' + usdc(B0.sepolia.usdc) + ' USDC');
    });
    await step('Получение (пополнение с крана)', 'на адресе владельца есть тестовый ETH', async () =>
      funded.base || funded.sep ? OK('получено: Base Sepolia ' + eth(B0['base-sepolia'].eth) + ' ETH, Sepolia ' + eth(B0.sepolia.eth) + ' ETH') : WAIT('адрес пуст — ждёт пополнения (' + ASK + ')'));
    const N0 = await nonces(A0);

    // ================= 1. owner wallet =================
    sec('1. Кошелёк владельца');
    for (const c of [BASE, SEP]) {
      const ok = c.id === 'base-sepolia' ? funded.base : funded.sep;
      await step('Отправка ' + AMT.eth + ' ETH на второй адрес · ' + c.name, 'квитанция success, получатель +' + AMT.eth + ' ETH ровно', async () => {
        const q = await E.transferQuote({ chain: c.id, asset: 'ETH', to: A1, amount: AMT.eth });
        if (!q.id) return FAIL('котировка: ' + show(q));
        if (!ok) return q.errors.length ? WAIT('котировка честно: «' + q.errors.join(' ') + '» (газ ≈ ' + q.fee.gasNative + ' ETH) — ждёт пополнения') : FAIL('нет денег, а котировка без ошибок');
        if (q.errors.length) return FAIL(q.errors.join(' '));
        charge('eth', Number(AMT.eth) + q.fee.gasNative, c.id);
        const before = (await bal(c.id, A1)).eth, r = await E.transferExecute(q.id); if (!r.ok) return FAIL(show(r));
        const { gas } = await receipt(c.id, r.hash, 'отправка ETH'); const d = (await bal(c.id, A1)).eth - before;
        return d === parseEther(AMT.eth) ? OK('ушло, получатель +' + eth(d) + ' ETH', { tx: { chain: c.id, hash: r.hash }, gas }) : FAIL('получатель изменился на ' + eth(d));
      });
    }
    for (const c of [BASE, SEP]) {
      const ok = c.id === 'base-sepolia' ? funded.base : funded.sep;
      await step('Свап владельца ' + AMT.eth + ' ETH → USDC · ' + c.name + ' (Uniswap v3)', 'котировка quoter (eth_call), minOut = receive − 0.5 %; при деньгах — квитанция, USDC пришло ≥ minOut', async () => {
        const q = await E.swapQuote({ chain: c.id, from: 'ETH', to: 'USDC', amount: AMT.eth });
        if (!q.id) return FAIL('котировка: ' + show(q));
        const minOk = Math.abs(q.receiveMin - q.receive * 0.995) <= q.receive * 1e-6 + 1e-6;
        const info = 'котировка: ' + q.receive + ' USDC, minOut ' + q.receiveMin + ', пул ' + q.fee.poolPct + ' %, газ ≈ ' + q.fee.gasNative + ' ETH';
        if (!minOk) return FAIL('minOut не равен receive − 0.5 %: ' + info);
        if (!ok) return q.errors.length ? WAIT(info + ' · «' + q.errors[0] + '» — ждёт пополнения') : FAIL('нет денег, а котировка без ошибок');
        if (q.errors.length) return FAIL(q.errors.join(' '));
        charge('eth', Number(AMT.eth) + q.fee.gasNative, c.id);
        const r = await E.swapExecute(q.id); if (!r.ok) return FAIL(show(r));
        const { rc, gas } = await receipt(c.id, r.hash, 'свап ETH→USDC'), got = usdcIn(rc, A0), min = parseUnits(String(q.receiveMin), 6);
        return got >= min ? OK(info + ' · пришло ' + usdc(got) + ' USDC ≥ minOut', { tx: { chain: c.id, hash: r.hash }, gas }) : FAIL('пришло ' + usdc(got) + ' < minOut ' + q.receiveMin);
      });
    }
    await step('Свап владельца ' + AMT.usdc + ' USDC → ETH · Base Sepolia (approve ровно на сумму + swap + unwrap)', 'квитанции approve и swap success, ETH пришло ≥ minOut', async () => {
      const q = await E.swapQuote({ chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: AMT.usdc });
      if (!q.id) return FAIL('котировка: ' + show(q));
      const info = 'котировка: ' + q.receive + ' ETH, minOut ' + q.receiveMin + ', нужен approve: ' + q.needsApproval;
      if (!(await canUsdc(AMT.usdc))) return q.errors.length ? WAIT(info + ' · «' + q.errors[0] + '» — ждёт пополнения') : FAIL('нет денег, а котировка без ошибок');
      if (q.errors.length) return FAIL(q.errors.join(' '));
      charge('usdc', AMT.usdc); charge('eth', q.fee.gasNative, 'base-sepolia');
      const r = await E.swapExecute(q.id); if (!r.ok) return FAIL(show(r));
      const { rc, gas } = await receipt('base-sepolia', r.hash, 'свап USDC→ETH'), got = unwrapped(rc, 'base-sepolia'), min = parseUnits(q.receiveMin.toFixed(18), 18);
      const out = usdcOut(rc, A0);
      return got >= min && out === parseUnits(String(AMT.usdc), 6) ? OK(info + ' · ушло ' + usdc(out) + ' USDC, пришло ' + eth(got) + ' ETH ≥ minOut', { tx: { chain: 'base-sepolia', hash: r.hash }, gas }) : FAIL('ушло ' + usdc(out) + ' USDC, пришло ' + eth(got) + ' ETH, minOut ' + q.receiveMin);
    });

    // ================= 2. agent: site connection and payment rails =================
    sec('2. Агент: подключение и рельсы платежа (USDC, Base Sepolia)');
    let AG;
    await step('Сайт агента подключается (Connect this site → tide_connect → владелец одобряет, шаблон Standard)', 'pending → connected, видит линию 50 / порог 20 / на транзакцию 20', async () => {
      await E.allowSite(SITE); await slot(); const c = await E.siteConnect(SITE, { name: 'testnet-run bot', reason: 'live rails check' });
      if (c.status !== 'pending') return FAIL(show(c));
      const a = await E.approveConnect(c.requestId, { create: { template: 'standard', chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: A1, label: 'recipient (index 1)' }] } });
      if (!a.ok) return FAIL(show(a)); AG = a.agentId;
      await slot(); const i = await E.siteInfo(SITE), g = i.agent;
      return i.connected && g.dailyLine === 50 && g.approveAbove === 20 && g.perTxLimit === 20 && !g.canSwap ? OK('connected: line 50, approve above 20, per tx 20, canSwap off; сайт видит только свой allow-list (' + short(g.allowlist[0].address) + ')') : FAIL(JSON.stringify(g));
    });
    let CAREFUL;
    await step('Шаблон Careful', 'агент 10 / 5 / 5, свапы выкл.', async () => {
      const r = await E.createAgent({ name: 'careful-bot', template: 'careful', chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: A1, label: 'recipient' }] }); CAREFUL = r.id;
      const a = (await E.listAgents()).find(x => x.id === r.id);
      return a.template === 'careful' && a.dailyLine === 10 && a.approveAbove === 5 && a.perTxLimit === 5 && !a.canSwap ? OK('template careful: line 10, approve above 5, per tx 5') : FAIL(JSON.stringify(a));
    });
    const P = async x => { await slot(); return E.sitePropose(SITE, { chain: 'base-sepolia', asset: 'USDC', amount: AMT.usdc, to: A1, source: 'testnet-run', what: 'live check', ...x }); };
    const PP = x => E.agentPropose({ agentId: AG, chain: 'base-sepolia', asset: 'USDC', amount: AMT.usdc, to: A1, source: 'testnet-run', what: 'live check', ...x });   // panel path: the same proposeFor
    const refuse = (name, code, call, prep, undo) => step(name, 'refused ' + code + ', ничего не отправлено', async () => {
      if (prep) await prep(); let r; try { r = await call(); } finally { if (undo) await undo(); }
      return r.verdict === 'refused' && r.code === code ? OK(r.rail + ' · ' + r.code + ' — ' + r.message) : FAIL(show(r));
    });
    const nA = await nonces(A0);
    await refuse('<switch> KILLED', 'KILLED', () => E.agentPropose({ agentId: CAREFUL, chain: 'base-sepolia', asset: 'USDC', amount: AMT.usdc, to: A1, source: 'x' }), () => E.killAgent(CAREFUL));
    await refuse('<switch> PAUSED', 'PAUSED', () => P(), () => E.pauseAgent(AG), () => E.resumeAgent(AG));
    await refuse('<switch> OUTSIDE_HOURS', 'OUTSIDE_HOURS', () => P(), async () => {
      const d = new Date(), mm = d.getHours() * 60 + d.getMinutes(), hh = v => String(Math.floor(v / 60) % 24).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0');
      await E.updateAgent(AG, { hours: { from: hh(mm + 120), to: hh(mm + 180) } });
    }, () => E.updateAgent(AG, { hours: null }));
    await refuse('<switch> EXPIRED (временный доступ 1h, часы движка +2 ч)', 'EXPIRED', () => PP(), async () => { await E.updateAgent(AG, { accessFor: '1h' }); skew = 2 * 3600000; await E.unlock(PW); },
      async () => { skew = 0; await E.unlock(PW); await E.updateAgent(AG, { accessFor: 'forever' }); });
    await refuse('<chart> NOT_ALLOWED (сеть не на карте)', 'NOT_ALLOWED', () => P({ chain: 'sepolia' }));
    await refuse('<chart> UNKNOWN_ADDRESS', 'UNKNOWN_ADDRESS', () => P({ to: '0x' + '5e'.repeat(20) }));
    await refuse('<sounding> NO_SOURCE', 'NO_SOURCE', () => P({ source: null }));
    await refuse('<buoy> PER_TX_LIMIT (21 > 20)', 'PER_TX_LIMIT', () => P({ amount: 21 }));
    await refuse('<buoy> LINE_REACHED (60 > линия 50, лимит на транзакцию выкл.)', 'LINE_REACHED', () => P({ amount: 60 }), () => E.updateAgent(AG, { perTxLimit: '' }), () => E.updateAgent(AG, { perTxLimit: 20 }));
    await refuse('<buoy> WEEK_LINE_REACHED (неделя 0.05)', 'WEEK_LINE_REACHED', () => P(), () => E.updateAgent(AG, { weekLine: 0.05 }), () => E.updateAgent(AG, { weekLine: '' }));
    await refuse('<buoy> MONTH_LINE_REACHED (месяц 0.05)', 'MONTH_LINE_REACHED', () => P(), () => E.updateAgent(AG, { monthLine: 0.05 }), () => E.updateAgent(AG, { monthLine: '' }));
    await step('Отказы рельс ничего не отправили', 'nonce владельца в обеих сетях не изменился', async () => { const n = await nonces(A0); return n.base === nA.base && n.sep === nA.sep ? OK('nonce Base ' + n.base + ', Sepolia ' + n.sep + ' — без изменений') : FAIL(JSON.stringify([nA, n])); });

    const money = (name, expect, call, need) => step(name, expect, async () => {
      const ok = await need(); if (ok) charge('usdc', AMT.usdc);
      const r = await call();
      if (!ok) return r.code === 'FUNDS' ? WAIT('живой отказ FUNDS от сети: «' + r.message + '» — ничего не отправлено; ждёт пополнения') : FAIL('без денег ждали FUNDS, пришло: ' + show(r));
      const hash = r.receipt ? r.receipt.hash : r.hash; if (!hash) return FAIL(show(r));
      const { rc, gas } = await receipt('base-sepolia', hash, name);
      return OK(r.check ? r.check(rc) : 'отправлено', { tx: { chain: 'base-sepolia', hash }, gas });
    });
    await money('Платёж агента ' + AMT.usdc + ' USDC — allowed (реальная отправка)', 'verdict allowed, квитанция с hash, получатель +0.1 USDC (decimals 6)', async () => {
      const r = await P(); if (r.verdict === 'allowed') r.check = rc => { const v = usdcIn(rc, A1); if (v !== 100000n) throw new Stop('получатель +' + usdc(v) + ' USDC, ждали 0.1'); return 'allowed, получатель +' + usdc(v) + ' USDC'; }; return r;
    }, () => canUsdc(AMT.usdc));

    // ---------- lighthouse ----------
    await E.updateAgent(AG, { approveAbove: 0.05 });
    await step('<lighthouse> NEEDS_APPROVAL → cancel', 'needs_approval, после отмены tide_status = cancelled, не отправлено', async () => {
      const w = await P(); if (w.verdict !== 'needs_approval') return FAIL(show(w));
      await E.cancel(w.approvalId); await slot(); const s = await E.siteStatus(SITE, { approvalId: w.approvalId });
      return s.status === 'cancelled' && !s.receipt ? OK('needs_approval (timelock ' + Math.round((w.expiresAt - now()) / 1000) + ' с) → cancelled, квитанции нет') : FAIL(JSON.stringify(s));
    });
    await step('<lighthouse> NEEDS_APPROVAL → истёк таймер', 'expired, одобрить уже нельзя (NOT_PENDING)', async () => {
      const w = await P(); if (w.verdict !== 'needs_approval') return FAIL(show(w));
      skew += 11000; let st, ap; try { st = (await E.listApprovals()).find(x => x.id === w.approvalId).status; ap = await E.approve(w.approvalId); } finally { skew = 0; }
      return st === 'expired' && ap.code === 'NOT_PENDING' ? OK('expired → approve: NOT_PENDING (' + ap.message + ')') : FAIL(st + ' / ' + show(ap));
    });
    await step('Перепроверка линии при одобрении', 'пока владелец решал, линия съедена → approve отвечает LINE_REACHED, запрос cancelled', async () => {
      const w = await P(); if (w.verdict !== 'needs_approval') return FAIL(show(w));
      const a = (await E.listAgents()).find(x => x.id === AG), line = a.dailyLine;
      await E.updateAgent(AG, { dailyLine: Math.round((a.spentToday + 0.05) * 1e6) / 1e6 });
      const r = await E.approve(w.approvalId); await E.updateAgent(AG, { dailyLine: line });
      const st = (await E.listApprovals()).find(x => x.id === w.approvalId).status;
      return r.code === 'LINE_REACHED' && st === 'cancelled' ? OK('approve → LINE_REACHED: ' + r.message) : FAIL(show(r) + ' / ' + st);
    });
    await money('<lighthouse> NEEDS_APPROVAL → approve (реальная отправка)', 'approve под guard, рельсы перепроверены, платёж ушёл, квитанция связана с запросом', async () => {
      const w = await P(); if (w.verdict !== 'needs_approval') return w;
      const r = await E.approve(w.approvalId); if (!r.ok) return r;
      const rc = (await E.listReceipts(AG)).find(x => x.id === r.receiptId); await slot(); const s = await E.siteStatus(SITE, { approvalId: w.approvalId });
      return { ok: true, hash: rc.hash, check: () => { if (s.status !== 'approved' || !s.receipt) throw new Stop('tide_status ' + s.status); return 'approved, tide_status отдаёт квитанцию с hash'; } };
    }, () => canUsdc(AMT.usdc));
    await E.updateAgent(AG, { approveAbove: 20 });

    // ================= 3. agent swap =================
    sec('3. Свап агента (tide_swap, Base Sepolia)');
    const S = async x => { await slot(); return E.siteSwap(SITE, { chain: 'base-sepolia', from: 'USDC', to: 'ETH', amount: AMT.usdc, source: 'uniswap v3 quoter', what: 'gas top-up', ...x }); };
    await refuse('canSwap выкл. → <chart> NOT_ALLOWED', 'NOT_ALLOWED', () => S());
    await refuse('Монета вне списка (только USDC) → TOKEN_NOT_ALLOWED', 'TOKEN_NOT_ALLOWED', () => S(), () => E.updateAgent(AG, { canSwap: true, swapTokens: ['USDC'] }), () => E.updateAgent(AG, { swapTokens: [] }));
    await refuse('Пул ничего не даёт (1 wei ETH → USDC) → <sounding> NO_QUOTE', 'NO_QUOTE', () => S({ from: 'ETH', to: 'USDC', amount: '0.000000000000000001' }));
    await step('Quoter недоступен (обе RPC сломаны в прогоне) → RPC без verdict', 'сбой сети — не отказ рельсы, ничего не отправлено', async () => {
      brk.all = true; let r; try { r = await S(); } finally { brk.all = false; }
      return r.code === 'RPC' && !r.verdict ? OK('RPC — ' + r.message) : FAIL(show(r));
    });
    await step('Свап выше порога → NEEDS_APPROVAL (USD по котировке)', 'needs_approval, затем cancel — не отправлено', async () => {
      await E.updateAgent(AG, { approveAbove: 0.05 }); let w; try { w = await S(); } finally { await E.updateAgent(AG, { approveAbove: 20 }); }
      if (w.verdict !== 'needs_approval') return FAIL(show(w));
      await E.cancel(w.approvalId); const ap = (await E.listApprovals()).find(x => x.id === w.approvalId);
      return OK('needs_approval: ' + ap.action.amount + ' USDC → ETH ≈ ' + ap.action.usd + ' USD, получить ≈ ' + ap.action.receive + ', minOut ' + ap.action.minOut + ' → cancelled');
    });
    await money('Свап агента ' + AMT.usdc + ' USDC → ETH — allowed (реальный)', 'allowed; approve роутеру ровно на сумму, затем swap; квитанция: receive, minOut, slippage 0.5 %', async () => {
      const r = await S(); if (r.verdict === 'allowed') r.check = rc => { const g = unwrapped(rc, 'base-sepolia'), min = parseUnits(Number(r.receipt.minOut).toFixed(18), 18); if (g < min) throw new Stop('пришло ' + eth(g) + ' < minOut ' + r.receipt.minOut); return 'allowed, пришло ' + eth(g) + ' ETH ≥ minOut ' + r.receipt.minOut + ' (slippage ' + r.receipt.slippageBps + ' bps)'; }; return r;
    }, () => canUsdc(AMT.usdc));

    // ================= 4. Stop all, BUSY, failover =================
    sec('4. Stop all, BUSY, запасной RPC');
    await step('Stop all agents', 'все агенты на паузе, ожидающие запросы отменены, следующий платёж PAUSED', async () => {
      await E.updateAgent(AG, { approveAbove: 0.05 }); const w = await P(); await E.updateAgent(AG, { approveAbove: 20 });
      if (w.verdict !== 'needs_approval') return FAIL(show(w));
      const s = await E.stopAllAgents(); await slot(); const st = await E.siteStatus(SITE, { approvalId: w.approvalId }); const p = await P();
      await E.resumeAgent(AG);
      return s.paused >= 1 && s.cancelled >= 1 && st.status === 'cancelled' && p.code === 'PAUSED' ? OK('paused ' + s.paused + ', cancelled ' + s.cancelled + '; ожидавший запрос cancelled; новый платёж PAUSED') : FAIL(JSON.stringify(s) + ' / ' + st.status + ' / ' + show(p));
    });
    await step('BUSY: два платежа параллельно', 'один BUSY (без verdict), отправлено не больше одного (с деньгами — ровно один)', async () => {
      const ok = await canUsdc(AMT.usdc * 2); if (ok) charge('usdc', AMT.usdc);
      const n0 = (await nonces(A0)).base, [a, b] = await Promise.all([P(), P()]);
      const busy = [a, b].filter(x => x.code === 'BUSY' && !x.verdict), other = [a, b].find(x => x.code !== 'BUSY');
      if (busy.length !== 1) return FAIL(show(a) + ' | ' + show(b));
      if (!ok) { const n1 = (await nonces(A0)).base; return other.code === 'FUNDS' && n1 === n0 ? WAIT('BUSY пойман; второй — живой FUNDS, nonce не изменился; отправка «ровно одного» ждёт пополнения') : FAIL(show(other)); }
      if (other.verdict !== 'allowed') return FAIL(show(other));
      const { gas } = await receipt('base-sepolia', other.receipt.hash, 'BUSY: платёж'); const n1 = (await nonces(A0)).base;
      return n1 === n0 + 1 ? OK('один allowed, второй BUSY; nonce +1 — ушла ровно одна транзакция', { tx: { chain: 'base-sepolia', hash: other.receipt.hash }, gas }) : FAIL('nonce ' + n0 + ' → ' + n1);
    });
    await step('Фейловер на чтении: основной RPC сломан', 'балансы приходят через запасной, rpcStatus.active = 1', async () => {
      brk.primary = true; brk.primaryHits = 0; const b = await E.getBalances(); const st = E.rpcStatus().find(s => s.chain === 'base-sepolia');
      return !b.errors.length && st.active === 1 && brk.primaryHits > 0 ? OK('основной ' + new URL(st.urls[0]).host + ' недоступен (' + brk.primaryHits + ' попыток), ответил ' + new URL(st.urls[1]).host) : FAIL(JSON.stringify(b.errors) + ' active ' + st.active);
    });
    await money('Фейловер на отправке: платёж агента через запасной RPC', 'основной сломан → подпись и отправка через запасной; отказ узла не превращается в «нет связи»', async () => {
      const r = await P(); if (r.verdict === 'allowed') r.check = () => 'ушло через ' + new URL(E.rpcStatus()[0].urls[E.rpcStatus()[0].active]).host; return r;
    }, () => canUsdc(AMT.usdc));
    brk.primary = false;
    // a refusal by the node itself (not our pre-check): a signed transaction from an empty address -> the node answers -32003/-32000 "insufficient funds"
    for (const c of CHAINS) {
      await step('Отказ узла «insufficient funds» → FUNDS · ' + c.name + ' (основной и запасной RPC)', 'каждый узел отвечает отказом; разбор = FUNDS; фейловер не переключается и не пишет «no RPC answered»', async () => {
        if ((await bal(c.id, A0)).eth > 0n) return { status: 'SKIP', result: 'адрес пополнен: пустой подписанный перевод ушёл бы в сеть, шаг не нужен (отказ узла проверен до пополнения и в тестах)' };
        const acc = mnemonicToAccount(m, { addressIndex: 0 }), out = [];
        let funds = 0;
        for (const url of [c.rpc, ...c.rpcFallback]) {
          const fo = makeFailover({ ...c, rpc: url, rpcFallback: [] }), pc = createPublicClient({ transport: fo.transport });
          let e = null, down = null;
          for (let i = 0; i < 3 && (e == null || down); i++) {                // a public node may hit a rate limit: up to three attempts
            down = null; e = null;
            try {
              const fees = await pc.estimateFeesPerGas(), nonce = await pc.getTransactionCount({ address: A0, blockTag: 'pending' });
              const raw = await acc.signTransaction({ chainId: c.chainId, type: 'eip1559', nonce, to: A1, value: 0n, gas: 21000n, ...fees });
              await pc.sendRawTransaction({ serializedTransaction: raw });
            } catch (x) { e = x; if (classifyRpcError(x).network) { down = x; await new Promise(r => setTimeout(r, 2000)); } }
            if (!e) throw new Stop(url + ' принял транзакцию с пустого адреса');
          }
          const k = classifyRpcError(e), p = rpcErrorParts(e);
          if (down) { out.push(new URL(url).host + ': узел не ответил 3 раза (' + p.text.slice(0, 60).replace(/\s+/g, ' ') + ') — сбой связи, разбор = ' + k.code + ', не FUNDS'); continue; }
          if (k.code !== 'FUNDS') throw new Stop(url + ': ' + k.code + ' — ' + p.text.slice(0, 200));
          funds++; out.push(new URL(url).host + ': ' + (p.codes.find(x => typeof x === 'number' && x < 0) || '') + ' «' + String(e.details || p.text).slice(0, 70) + '» → FUNDS');
        }
        return funds ? OK(out.join('; ')) : FAIL('ни один узел не ответил: ' + out.join('; '));
      });
    }

    // ================= 5. summary =================
    sec('5. Итог');
    const act = await E.getActivity(200, (await E.listWallets())[0].id);
    for (const a of act) if (a.hash && a.chain && !txs.some(t => t.hash === a.hash)) await receipt(a.chain, a.hash, a.title);   // approve transactions inside swaps
    await step('Сверка балансов до/после', 'ETH: до − после = отправлено + газ − получено из свапов; USDC: до − после = ушло − пришло', async () => {
      if (!txs.length) return WAIT('транзакций не было (адрес не пополнен) — сверять нечего; балансы не изменились: ' + (await Promise.all(CHAINS.map(async c => { const b = await bal(c.id, A0); return b.eth === B0[c.id].eth && b.usdc === B0[c.id].usdc; }))).every(Boolean));
      const out = [];
      for (const c of CHAINS) {
        const mine = txs.filter(t => t.chain === c.id); if (!mine.length) continue;
        const after = await bal(c.id, A0); let ethOut = 0n, gas = 0n, ethIn = 0n, uOut = 0n, uIn = 0n;
        for (const t of mine) { const tx = await readers[c.id].getTransaction({ hash: t.hash }); if (getAddress(tx.from) !== A0) continue; ethOut += tx.value; gas += t.cost; ethIn += unwrapped(t.rc, c.id); uOut += usdcOut(t.rc, A0); uIn += usdcIn(t.rc, A0); }
        const dE = B0[c.id].eth - after.eth, wantE = ethOut + gas - ethIn, dU = B0[c.id].usdc - after.usdc, wantU = uOut - uIn;
        out.push({ c: c.name, ok: dE === wantE && dU === wantU, t: c.name + ': ETH −' + eth(dE) + ' (отправлено ' + eth(ethOut) + ' + газ ' + eth(gas) + ' − из свапов ' + eth(ethIn) + ' = ' + eth(wantE) + '), USDC −' + usdc(dU) + ' (ушло ' + usdc(uOut) + ' − пришло ' + usdc(uIn) + ')' });
      }
      return out.every(x => x.ok) ? OK(out.map(x => x.t).join('; ')) : FAIL('не сошлось: ' + out.map(x => x.t).join('; ') + ' (входящий перевод во время прогона тоже даёт расхождение)');
    });
  } catch (e) {
    if (!(e instanceof Stop)) { rows.push({ section, name: 'Неожиданная ошибка', expect: '—', status: 'FAIL', result: e.stack || String(e), ms: 0 }); }
    ctx.stopped = e.message;
  }
  ctx.ms = Date.now() - t0;
  writeReport(ctx);
  console.log('\nreport: ' + REPORT);
  process.exitCode = ctx.stopped ? 1 : 0;
}

function writeReport(ctx) {
  const ex = { 'base-sepolia': 'https://sepolia.basescan.org', sepolia: 'https://sepolia.etherscan.io' };
  const cnt = s => rows.filter(r => r.status === s).length, esc = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const L = [];
  L.push('# Tide Wallet — живой прогон в тестовых сетях', '');
  L.push('Скрипт: `extension/tools/testnet-run.mjs` (тот же движок `src/core/engine.js` и viem, без панели). Запуск: ' + ctx.start + ', длительность ' + Math.round(ctx.ms / 1000) + ' с.', '');
  L.push('Тестовый кошелёк (только для прогона, фраза в `extension/test/.testnet-wallet.json`, файл в .gitignore):', '');
  L.push('- владелец и кошелёк агента (индекс 0): `' + ctx.A0 + '`', '- получатель (индекс 1): `' + ctx.A1 + '`', '');
  L.push('Итог: **' + cnt('OK') + ' прошло**, **' + cnt('WAIT') + ' ждёт пополнения**, **' + cnt('FAIL') + ' упало**' + (ctx.stopped ? ' — остановлено: ' + esc(ctx.stopped) : '') + '.', '');
  const sentTx = txs.length;
  L.push('Реально отправлено транзакций: **' + sentTx + '**; трат по потолку прогона: Base Sepolia ' + spent.eth['base-sepolia'].toPrecision(3) + ' ETH, Sepolia ' + spent.eth.sepolia.toPrecision(3) + ' ETH, ' + spent.usdc.toFixed(2) + ' USDC (потолок ' + LIMITS.ethPerChain + ' ETH на сеть, ' + LIMITS.usdc + ' USDC).', '');
  if (!ctx.funded || !ctx.funded.base || !ctx.funded.sep) {
    L.push('## Пополнение (нужно для денежных шагов)', '');
    L.push('Адрес для пополнения: `' + ctx.A0 + '` (тот же адрес в обеих сетях).', '');
    L.push('Нужно: **' + ASK + '**. Минимум для запуска денежных шагов: ' + NEED['base-sepolia'].eth + ' ETH в Base Sepolia (+ ≥ 0.6 USDC для шагов агента; без USDC свап владельца ETH→USDC сам добудет USDC в тестовом пуле) и ' + NEED.sepolia.eth + ' ETH в Sepolia.', '');
    L.push('- USDC (Base Sepolia и Ethereum Sepolia): https://faucet.circle.com', '- Base Sepolia ETH: https://portal.cdp.coinbase.com/products/faucet · https://www.alchemy.com/faucets/base-sepolia · список: https://docs.base.org/base-chain/tools/network-faucets',
      '- Sepolia ETH: https://sepolia-faucet.pk910.de (PoW, без регистрации) · https://www.alchemy.com/faucets/ethereum-sepolia · https://cloud.google.com/application/web3/faucet/ethereum/sepolia', '');
    L.push('После пополнения: `cd extension && node tools/testnet-run.mjs` — отчёт перезапишется.', '');
  }
  L.push('## Шаги', '', '| # | Шаг | Ожидание | Результат | Статус | Tx | Газ | Время |', '|---|---|---|---|---|---|---|---|');
  let sct = '';
  rows.forEach((r, i) => {
    if (r.section !== sct) { sct = r.section; L.push('| | **' + esc(sct) + '** | | | | | | |'); }
    const tx = r.tx ? '[' + r.tx.hash.slice(0, 10) + '…](' + ex[r.tx.chain] + '/tx/' + r.tx.hash + ')' : '—';
    const st = r.status === 'OK' ? 'прошло' : r.status === 'WAIT' ? 'ждёт пополнения' : r.status === 'SKIP' ? 'пропущено' : '**упало**';
    L.push('| ' + (i + 1) + ' | ' + esc(r.name) + ' | ' + esc(r.expect) + ' | ' + esc(r.result) + ' | ' + st + ' | ' + tx + ' | ' + esc(r.gas || '—') + ' | ' + (r.ms / 1000).toFixed(1) + ' с |');
  });
  if (txs.length) { L.push('', '## Все транзакции прогона', ''); txs.forEach(t => L.push('- ' + esc(t.what) + ': ' + ex[t.chain] + '/tx/' + t.hash + ' · газ ' + t.rc.gasUsed + ' · ' + eth(t.cost) + ' ETH')); }
  L.push('', 'Заметки: «ждёт пополнения» у денежного шага значит, что движок прошёл все рельсы и получил от живой сети честный отказ FUNDS (ничего не подписано и не отправлено). NO_QUOTE вызван суммой 1 wei: тестовые пулы котируют любые разумные суммы. Газ Base Sepolia включает L1-комиссию из квитанции (l1Fee).', '');
  fs.writeFileSync(REPORT, L.join('\n'));
}

main();
