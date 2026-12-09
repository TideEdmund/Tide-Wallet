// Time rails that a live run cannot wait for: temporary access running out (EXPIRED) and the agent pausing itself.
// The wallet engine itself with a moved clock, on Ethereum mainnet settings, a throwaway EMPTY wallet: only dry-run checks (tide_check) and
// refusals, nothing is ever signed. Run: node tools/proof-time.mjs   Output: ../proof/time.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateMnemonic, english, mnemonicToAccount } from 'viem/accounts';
import { createEngine } from '../src/core/engine.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../proof');
const SITE = 'https://proof-time.tidewallet.example', CHAIN = 'ethereum';
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
let skew = 0; const now = () => Date.now() + skew;
const m = generateMnemonic(english), A1 = mnemonicToAccount(m, { addressIndex: 1 }).address;
const E = createEngine({ store: mem(), session: mem(), kdfIterations: 1000, now, timelockSec: 60 }); await E.ready;
const PW = 'proof time ' + Math.random().toString(36).slice(2);
await E.importVault(m, PW); await E.setAutolock(60);
await E.allowSite(SITE);
const c = await E.siteConnect(SITE, { name: 'Time agent' });
const a = await E.approveConnect(c.requestId, { create: { template: 'standard', chains: [CHAIN], allowlist: [{ chain: CHAIN, address: A1, label: 'recipient' }], realFunds: true } });
await E.updateAgent(a.agentId, { dailyLine: 2, perTxLimit: 1, approveAbove: 0.8, accessFor: '1h' });
const steps = []; const check = () => E.siteCheck(SITE, { type: 'pay', chain: CHAIN, amount: 0.3, to: A1, source: 'proof' });
const step = (title, r, pass) => { steps.push({ n: steps.length + 1, title, code: r.code || null, verdict: r.verdict || null, message: r.message || null, pass }); console.log((pass ? 'PASS ' : 'FAIL ') + title + ' → ' + (r.code || r.verdict)); };

let i = await E.siteInfo(SITE); step('Access for 1 hour: the site sees when it ends', { verdict: 'accessUntil ' + new Date(i.agent.accessUntil).toISOString() }, i.agent.accessUntil > now() && i.agent.accessUntil <= now() + 3600e3 + 5e3);
let r = await check(); step('Within the hour: a 0.3 USDC payment would pass (dry run, nothing sent)', r, r.verdict === 'allowed');
skew = 59 * 60e3; r = await check(); step('59 minutes later: still allowed', r, r.verdict === 'allowed');
skew = 61 * 60e3; await E.unlock(PW); r = await check(); step('61 minutes later: refused, access ran out', r, r.verdict === 'refused' && r.code === 'EXPIRED');
r = await E.sitePropose(SITE, { chain: CHAIN, asset: 'USDC', amount: 0.3, to: A1, source: 'proof', what: 'after expiry' }); step('A real payment after expiry: refused before anything is signed', r, r.verdict === 'refused' && r.code === 'EXPIRED');
const ag = (await E.listAgents()).find(x => x.id === a.agentId); step('The agent paused itself (pausedBy: expired); only the owner can turn it on again', { verdict: 'paused ' + ag.paused + ' · by ' + ag.pausedBy }, ag.paused === true && ag.pausedBy === 'expired');
await E.updateAgent(a.agentId, { accessFor: 'forever' }); await E.resumeAgent(a.agentId); r = await check(); step('The owner resumes it with access "until I stop": allowed again', r, r.verdict === 'allowed');

const ok = steps.every(s => s.pass);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'time.json'), JSON.stringify({ network: 'Ethereum settings, engine clock moved, empty throwaway wallet: nothing signed', at: new Date().toISOString(), passed: ok, steps }, null, 2) + '\n');
console.log('\n' + (ok ? 'ALL PASSED' : 'SOME FAILED') + ' → ' + path.join(OUT, 'time.json'));
process.exitCode = ok ? 0 : 1;
