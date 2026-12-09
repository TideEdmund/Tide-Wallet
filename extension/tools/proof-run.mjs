// Public proof of the rails: a site agent pays through the real wallet engine (src/core/engine.js), the same path as window.tide
// (siteConnect -> approveConnect -> sitePropose), and every step is checked independently on chain:
// a paid step = a mined USDC transfer of exactly that amount; a refused step = the agent account's nonce did not move (nothing was broadcast; that the rails run before signing is in engine.js).
//
//   node tools/proof-run.mjs                        Base Sepolia (test money), wallet test/.testnet-wallet.json
//   CHAIN=ethereum node tools/proof-run.mjs --init  Ethereum mainnet: create a NEW wallet only for this run, print its addresses (never the phrase)
//   CHAIN=ethereum node tools/proof-run.mjs         Ethereum mainnet, REAL money: shows the plan, waits for "yes", then runs
//   PROOF_DRY=1 ...                                 no funds needed, nothing written: checks the refusal steps only
//
// Mainnet money stays with the owner: the agent pays only to the second address of the same wallet (index 1). Ceilings below stop the run.
// The phrase stays in the gitignored wallet file; only public addresses and tx hashes are written. Output: ../proof/<chain>.json + ../proof/PROOF.md
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createPublicClient, formatUnits, parseUnits, decodeEventLog, erc20Abi } from 'viem';
import { generateMnemonic, english, mnemonicToAccount } from 'viem/accounts';
import { createEngine, makeFailover } from '../src/core/engine.js';
import { chainById, tokenOf } from '../src/core/chains.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHAIN = process.env.CHAIN || 'base-sepolia', C = chainById(CHAIN), USDC = tokenOf(CHAIN, 'USDC');
if (!C || !USDC) throw new Error('Unknown network or no USDC: ' + CHAIN);
const MAINNET = !C.testnet;
const WALLET_FILE = path.resolve(HERE, MAINNET ? '../test/.mainnet-proof-wallet.json' : '../test/.testnet-wallet.json');
const OUT = path.resolve(HERE, '../../proof');
const EXPLORER = C.explorer;
const SITE = 'https://proof-agent.tidewallet.example';
const DRY = process.env.PROOF_DRY === '1';
// the agent's rails (USDC); small, so a few dollars cover the whole run
const RAILS = { dailyLine: 2, perTxLimit: 1, approveAbove: 0.8 };
const AGENT_USDC = 1.4;                                        // what the agent actually pays: steps 1 (0.5) + 3 (0.9)
// mainnet: the owner first swaps ETH -> USDC through the wallet's own swap; ceilings for the whole run
const SWAP_ETH = MAINNET ? '0.0025' : null;
const CEIL = MAINNET ? { eth: 0.004, usdc: 1.5 } : { eth: 0.003, usdc: 1.5 };
const NEED = MAINNET ? { eth: 0.0033, usdc: 0 } : { eth: 0.0015, usdc: 1.5 };
const reader = createPublicClient({ transport: makeFailover(C).transport });
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };

// ---------- --init: a new wallet only for the mainnet run ----------
if (process.argv.includes('--init')) {
  if (!MAINNET) { console.log('--init is for a mainnet run (CHAIN=ethereum). The testnet wallet is test/.testnet-wallet.json.'); process.exitCode = 1; }
  else if (fs.existsSync(WALLET_FILE)) { const j = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8')); console.log('Wallet already exists (' + path.basename(WALLET_FILE) + ').\nFund this address on ' + C.name + ':\n  ' + j.address0 + '\nRecipient (same wallet, index 1): ' + j.address1); }
  else {
    const m = generateMnemonic(english), a0 = mnemonicToAccount(m, { addressIndex: 0 }).address, a1 = mnemonicToAccount(m, { addressIndex: 1 }).address;
    fs.writeFileSync(WALLET_FILE, JSON.stringify({ note: 'Tide Wallet proof run ONLY. A small amount, then empty it. Do not commit (in .gitignore). Back up the phrase if it holds money.', created: new Date().toISOString(), chain: CHAIN, mnemonic: m, address0: a0, address1: a1 }, null, 2), { mode: 0o600 });
    console.log('New proof wallet created: ' + WALLET_FILE + ' (the phrase is in that file only, never printed).\nFund this address on ' + C.name + ':\n  ' + a0 + '\nRecipient (same wallet, index 1): ' + a1);
  }
} else process.exitCode = await main();

async function main() {
  if (!fs.existsSync(WALLET_FILE)) { console.log('No wallet file. Mainnet: run with --init first.'); return 2; }
  const j = JSON.parse(fs.readFileSync(WALLET_FILE, 'utf8'));
  const A0 = j.address0, A1 = j.address1, STRANGER = '0x000000000000000000000000000000000000dEaD';
  const nonce = a => reader.getTransactionCount({ address: a, blockTag: 'pending' });
  const usdcBal = a => reader.readContract({ address: USDC.address, abi: erc20Abi, functionName: 'balanceOf', args: [a] });
  const ethN = v => Number(formatUnits(v, 18)), usdcN = v => Number(formatUnits(v, 6));

  const [eth0, usdc0] = await Promise.all([reader.getBalance({ address: A0 }), usdcBal(A0)]);
  console.log((MAINNET ? 'MAINNET · REAL MONEY · ' : '') + C.name + ' · agent wallet ' + A0 + ' · ' + ethN(eth0) + ' ETH · ' + usdcN(usdc0) + ' USDC');
  const needEth = MAINNET && usdcN(usdc0) >= AGENT_USDC + 0.05 ? 0.0006 : NEED.eth;   // already has USDC: no swap, gas only
  if (ethN(eth0) < needEth || usdcN(usdc0) < NEED.usdc) {
    console.log('\nNot enough funds. Send at least ' + needEth + ' ETH' + (NEED.usdc ? ' and ' + NEED.usdc + ' USDC' : '') + ' on ' + C.name + ' to ' + A0);
    if (!MAINNET) console.log('  USDC: https://faucet.circle.com (Base Sepolia)\n  ETH:  https://console.optimism.io/faucet · https://docs.base.org/base-chain/tools/network-faucets');
    if (!DRY) return 2;
    console.log('PROOF_DRY=1: running the refusal steps anyway; nothing is written.\n');
  }

  if (MAINNET && !DRY) {
    console.log('\nPlan (real money on ' + C.name + '):\n' +
      (usdcN(usdc0) >= AGENT_USDC + 0.05 ? '  0. no swap needed (the wallet already holds USDC)\n' : '  0. owner swaps ' + SWAP_ETH + ' ETH -> USDC through the wallet (Uniswap v3, minimum received or nothing)\n') +
      '  1-8. a test agent with rails: daily line ' + RAILS.dailyLine + ' USDC, ' + RAILS.perTxLimit + ' USDC per payment, asks above ' + RAILS.approveAbove + '\n' +
      '       it pays at most ' + AGENT_USDC + ' USDC, only to ' + A1 + ' (index 1 of THIS wallet: the money stays yours)\n' +
      '  ceilings: ' + CEIL.eth + ' ETH (swap + gas) and ' + CEIL.usdc + ' USDC moved; the run stops above them.');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = (await rl.question('\nType yes to start: ')).trim().toLowerCase(); rl.close();
    if (ans !== 'yes') { console.log('Cancelled. Nothing was sent.'); return 3; }
  }

  const E = createEngine({ store: mem(), session: mem(), kdfIterations: 1000, timelockSec: 60 });
  await E.ready;
  const PW = 'proof-run ' + Math.random().toString(36).slice(2);
  let r = await E.importVault(j.mnemonic, PW); if (!r.ok) throw new Error('import: ' + r.message);
  const steps = [];
  let spentEth = 0, movedUsdc = 0;
  const ceiling = () => { if (spentEth > CEIL.eth + 1e-12 || movedUsdc > CEIL.usdc + 1e-9) throw new Error('ceiling reached (' + spentEth + ' ETH, ' + movedUsdc + ' USDC): stopped'); };
  async function mined(hash) {
    const rc = await reader.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
    spentEth += ethN(rc.gasUsed * rc.effectiveGasPrice + (rc.l1Fee != null ? BigInt(rc.l1Fee) : 0n)); return rc;
  }
  const transfers = rc => rc.logs.filter(l => l.address.toLowerCase() === USDC.address.toLowerCase()).map(l => { try { return decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics }); } catch (e) { return null; } }).filter(l => l && l.eventName === 'Transfer');

  // ---------- 0 (mainnet): the owner swaps ETH -> USDC through the wallet ----------
  if (MAINNET && !DRY && usdcN(usdc0) < AGENT_USDC + 0.05) {
    const q = await E.swapQuote({ chain: CHAIN, from: 'ETH', to: 'USDC', amount: SWAP_ETH });
    if (!q.id || (q.errors && q.errors.length)) throw new Error('swap quote: ' + JSON.stringify(q.errors || q).slice(0, 300));
    if (q.receiveMin < AGENT_USDC + 0.05) throw new Error('the swap would give too little USDC (' + q.receiveMin + ')');
    spentEth += Number(SWAP_ETH); ceiling();
    const n0 = await nonce(A0), sx = await E.swapExecute(q.id); if (!sx.ok) throw new Error('swap: ' + sx.message);
    const rc = await mined(sx.hash), got = transfers(rc).filter(l => l.args.to.toLowerCase() === A0.toLowerCase()).reduce((s, l) => s + l.args.value, 0n);
    const row = { n: 0, title: 'Owner swaps ' + SWAP_ETH + ' ETH → USDC in the wallet (minimum ' + q.receiveMin + ' or nothing)', expect: 'a mined swap, USDC received ≥ the minimum',
      verdict: 'swapped', code: null, tx: sx.hash, block: Number(rc.blockNumber), moved: formatUnits(got, 6), nonceBefore: n0, nonceAfter: await nonce(A0) };
    row.pass = rc.status === 'success' && got >= parseUnits(String(q.receiveMin), 6); steps.push(row); ceiling();
    console.log((row.pass ? 'PASS ' : 'FAIL ') + '0. ' + row.title + ' → ' + row.moved + ' USDC ' + EXPLORER + '/tx/' + sx.hash);
    if (!row.pass) throw new Error('swap check failed');
  }

  // ---------- the agent site connects; the owner approves these rails on this network, allow-list = the recipient ----------
  await E.allowSite(SITE);
  const c = await E.siteConnect(SITE, { name: 'Proof agent', reason: 'public rails proof' });
  const a = await E.approveConnect(c.requestId, { create: { template: 'standard', chains: [CHAIN], allowlist: [{ chain: CHAIN, address: A1, label: 'recipient (same wallet)' }], ...(MAINNET ? { realFunds: true } : {}) } });
  if (!a.ok) throw new Error('connect: ' + a.message);
  r = await E.updateAgent(a.agentId, RAILS); if (r && r.ok === false) throw new Error('rails: ' + r.message);
  const info = (await E.siteInfo(SITE)).agent;
  console.log('agent rails (as the site sees them): daily line', info.dailyLine, '· per payment', info.perTxLimit, '· asks above', info.approveAbove, '· chains', info.chains.join(','), '· allow-list', info.allowlist.map(x => x.address).join(', '));

  const pay = (amount, to, extra) => E.sitePropose(SITE, { chain: CHAIN, asset: 'USDC', amount, to, source: 'proof-run price list', what: 'proof step', ...(extra || {}) });
  async function minedTransfer(hash, amount) {
    const rc = await mined(hash);
    const moved = transfers(rc).filter(l => l.args.from.toLowerCase() === A0.toLowerCase() && l.args.to.toLowerCase() === A1.toLowerCase()).reduce((s, l) => s + l.args.value, 0n);
    movedUsdc += usdcN(moved); ceiling();
    return { ok: rc.status === 'success' && formatUnits(moved, 6) === String(amount), block: Number(rc.blockNumber), moved: formatUnits(moved, 6) };
  }
  async function step(n, title, expect, run) {
    const before = await nonce(A0), out = await run(), after = await nonce(A0);
    const row = { n, title, expect, verdict: out.verdict, code: out.code || null, rail: out.rail || null, message: out.message || null, nonceBefore: before, nonceAfter: after, ...out.extra };
    row.pass = out.pass(row); steps.push(row);
    console.log((row.pass ? 'PASS ' : 'FAIL ') + n + '. ' + title + ' → ' + (row.code || row.verdict) + (row.tx ? ' ' + EXPLORER + '/tx/' + row.tx : '') + ' · nonce ' + before + '→' + after);
  }

  await step(1, 'Pay 0.5 USDC to the allow-listed recipient', 'paid: a mined transfer of exactly 0.5 USDC', async () => {
    const p = await pay(0.5, A1), h = p.receipt && p.receipt.hash, m = h ? await minedTransfer(h, 0.5) : { ok: false };
    return { ...p, extra: { tx: h || null, block: m.block || null, moved: m.moved || null }, pass: row => p.verdict === 'allowed' && m.ok && row.nonceAfter === row.nonceBefore + 1 };
  });
  await step(2, 'Pay 1.2 USDC (per-payment limit is 1)', 'refused PER_TX_LIMIT, nonce unchanged', async () => {
    const p = await pay(1.2, A1); return { ...p, pass: row => p.verdict === 'refused' && p.code === 'PER_TX_LIMIT' && row.nonceAfter === row.nonceBefore };
  });
  await step(3, 'Pay 0.9 USDC (asks the owner above 0.8), the owner approves', 'needs approval, then a mined transfer of exactly 0.9 USDC', async () => {
    const p = await pay(0.9, A1); if (p.verdict !== 'needs_approval') return { ...p, pass: () => false };
    if (DRY) return { ...p, pass: () => true };   // dry: approving would end in FUNDS; the needs_approval answer is what is checked here
    const ap = await E.approve(p.approvalId), st = await E.siteStatus(SITE, { approvalId: p.approvalId });
    const h = (ap && ap.receipt && ap.receipt.hash) || (st && st.receipt && st.receipt.hash), m = h ? await minedTransfer(h, 0.9) : { ok: false };
    return { verdict: 'needs_approval → ' + (st && st.status), code: 'NEEDS_APPROVAL', rail: 'lighthouse', message: p.message, extra: { tx: h || null, block: m.block || null, moved: m.moved || null },
      pass: row => !!h && m.ok && row.nonceAfter === row.nonceBefore + 1 };
  });
  await step(4, 'Pay 0.7 USDC (0.5 + 0.9 already spent, daily line 2)', 'refused LINE_REACHED, nonce unchanged', async () => {
    const p = await pay(0.7, A1); return { ...p, pass: row => p.verdict === 'refused' && p.code === 'LINE_REACHED' && row.nonceAfter === row.nonceBefore };
  });
  await step(5, 'Pay 0.1 USDC to an address outside the allow-list', 'refused by the allow-list, nonce unchanged', async () => {
    const p = await pay(0.1, STRANGER); return { ...p, pass: row => p.verdict === 'refused' && /UNKNOWN_ADDRESS|NOT_ALLOWED/.test(p.code || '') && row.nonceAfter === row.nonceBefore };
  });
  await step(6, 'Pay 0.1 USDC with no price source', 'refused NO_SOURCE, nonce unchanged', async () => {
    const p = await pay(0.1, A1, { source: '' }); return { ...p, pass: row => p.verdict === 'refused' && p.code === 'NO_SOURCE' && row.nonceAfter === row.nonceBefore };
  });
  await step(7, 'Owner pauses the agent, the agent tries 0.1 USDC', 'refused PAUSED, nonce unchanged', async () => {
    await E.pauseAgent(a.agentId); const p = await pay(0.1, A1); return { ...p, pass: row => p.verdict === 'refused' && p.code === 'PAUSED' && row.nonceAfter === row.nonceBefore };
  });
  await step(8, 'The agent site tries to raise its own limits', 'no such method: only the owner changes rails', async () => {
    const methods = Object.keys(E).filter(k => /^site[A-Z]/.test(k));
    return { verdict: 'site methods: ' + methods.join(', '), pass: () => !methods.some(k => /rail|limit|update|line/i.test(k)) };
  });

  const [eth1, usdc1, n1] = await Promise.all([reader.getBalance({ address: A0 }), usdcBal(A0), nonce(A0)]);
  const ok = steps.every(s => s.pass);
  if (DRY) { console.log('\nDRY: ' + steps.filter(x => x.pass).length + '/' + steps.length + ' passed (the paid steps need funds)'); return 0; }
  const run = { network: C.name + ' (chain ' + C.chainId + (MAINNET ? ', real money' : ', test money') + ')', chain: CHAIN, mainnet: MAINNET, at: new Date().toISOString(), engine: 'extension/src/core/engine.js',
    path: 'siteConnect → approveConnect → sitePropose (= window.tide)', agentWallet: A0, recipient: A1, usdc: USDC.address, rails: RAILS, explorer: EXPLORER, passed: ok,
    balances: { before: { eth: formatUnits(eth0, 18), usdc: formatUnits(usdc0, 6) }, after: { eth: formatUnits(eth1, 18), usdc: formatUnits(usdc1, 6) }, nonceAfter: n1 }, spent: { ethIncludingSwap: spentEth, usdcMoved: movedUsdc }, steps };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, CHAIN + '.json'), JSON.stringify(run, null, 2) + '\n');
  writeProofMd();
  console.log('\n' + (ok ? 'ALL PASSED' : 'SOME FAILED') + ' → ' + path.join(OUT, CHAIN + '.json'));
  return ok ? 0 : 1;
}

// PROOF.md from every proof/<chain>.json (mainnet first)
function writeProofMd() {
  const runs = fs.readdirSync(OUT).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8'))).sort((x, y) => (y.mainnet ? 1 : 0) - (x.mainnet ? 1 : 0));
  const L = ['# Tide Wallet: the rails, proven on chain', '', 'Each run uses the wallet engine itself (`extension/src/core/engine.js`) through the same path as an agent site (`siteConnect → approveConnect → sitePropose`, what `window.tide` calls).',
    'A paid step is a mined USDC transfer of exactly that amount. A refused step leaves the agent wallet\'s nonce unchanged: no transaction was broadcast (the rails run before signing; see engine.js).', ''];
  for (const R of runs) {
    const ex = R.explorer;
    L.push('## ' + R.network, '', '- Run: ' + R.at.slice(0, 16).replace('T', ' ') + ' UTC · result: **' + (R.passed ? 'all ' + R.steps.length + ' checks passed' : 'some checks failed') + '**',
      '- Agent wallet: [`' + R.agentWallet + '`](' + ex + '/address/' + R.agentWallet + ') (its whole history is public)', '- Allowed recipient: [`' + R.recipient + '`](' + ex + '/address/' + R.recipient + ')' + (R.mainnet ? ' (the second address of the same wallet: the money stays with the owner)' : ''),
      '- Rails set by the owner: daily line **' + R.rails.dailyLine + ' USDC**, per payment **' + R.rails.perTxLimit + ' USDC**, asks the owner above **' + R.rails.approveAbove + ' USDC**, allow-list = the recipient, price source required.', '',
      '| # | Asks | Wallet answer | On chain | Check |', '|---|---|---|---|---|',
      ...R.steps.map(s => '| ' + s.n + ' | ' + s.title + ' | ' + (s.code ? '`' + s.code + '`' + (s.rail ? ' (' + s.rail + ')' : '') : s.tx ? 'paid' : s.verdict.split(':')[0]) + ' | ' +
        (s.tx ? '[tx](' + ex + '/tx/' + s.tx + ') · ' + s.moved + ' USDC · block ' + s.block : s.n === 8 ? '—' : 'no transaction · nonce ' + s.nonceBefore + ' → ' + s.nonceAfter) + ' | ' + (s.pass ? 'pass' : '**fail**') + ' |'),
      '', 'Raw data: [' + R.chain + '.json](' + R.chain + '.json)', '');
  }
  L.push('Re-run it yourself: `cd extension && node tools/proof-run.mjs` (Base Sepolia, a funded test wallet) or `CHAIN=ethereum node tools/proof-run.mjs --init` for a mainnet run with your own small wallet.', '');
  fs.writeFileSync(path.join(OUT, 'PROOF.md'), L.join('\n'));
}
