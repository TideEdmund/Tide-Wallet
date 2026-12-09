// Builds ../proof/PROOF.md from the proof runs: ethereum-browser.json (the full run through the extension), ethereum.json (engine run),
// base-sepolia.json (if any) and time.json (clock-moved checks). Run: node tools/proof-md.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../proof');
const read = f => fs.existsSync(path.join(OUT, f)) ? JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')) : null;
const B = read('ethereum-browser.json'), E = read('ethereum.json'), S = read('base-sepolia.json'), T = read('time.json');
const RAIL = { info: '—', check: 'dry run', buoy: 'Spending limits', lighthouse: 'Asks you', chart: 'Allowed list', sounding: 'Price check', switch: 'On/off', swap: 'swap', plan: 'plan', order: 'order', rails: 'rails' };
const short = v => String(v || '').split(';')[0].replace(/^site methods:.*/, 'no such method').slice(0, 60);
const L = ['# Tide Wallet: the rails, proven on chain', '',
  'A paid step is a mined transaction from the agent wallet (links below). A refused step leaves the agent wallet\'s **nonce unchanged**: no transaction was broadcast. That the rails decide *before* anything is signed is shown by the code (`extension/src/core/engine.js`: the rails run first, signing comes after) and by the step logs; the chain alone cannot show that nothing was signed locally. Anyone can check every line on Etherscan.', ''];

function table(R, withRail) {
  const ex = R.explorer;
  return [(withRail ? '| # | Rail | Agent asks | Wallet answer | On chain | Check |\n|---|---|---|---|---|---|' : '| # | Agent asks | Wallet answer | On chain | Check |\n|---|---|---|---|---|'),
    ...R.steps.map(s => '| ' + s.n + ' | ' + (withRail ? (RAIL[s.rail] || s.rail) + ' | ' : '') + s.title + ' | ' +
      (s.txs && s.txs.length || s.tx ? (s.code ? '`' + s.code + '` → ' : '') + (s.n === 0 ? 'swapped' : /plan|swap/.test(s.rail || '') ? 'done' : 'paid') : s.code ? '`' + s.code + '`' : short(s.verdict)) + ' | ' +
      (s.tx ? (s.txs && s.txs.length > 1 ? s.txs : [s.tx]).map(h => '[tx](' + ex + '/tx/' + h + ')').join(' ') + (s.moved ? ' · ' + s.moved + ' USDC' : '') + (s.block ? ' · block ' + s.block : '') : 'no transaction · nonce ' + s.nonceBefore + ' → ' + s.nonceAfter) + ' | ' + (s.pass ? 'pass' : '**fail**') + ' |')].join('\n');
}
if (B) {
  L.push('## 1. Through the Chrome extension, Ethereum mainnet, real USDC', '',
    'The released wallet code running as the extension in Chrome. An agent page on `localhost` calls `window.tide`; every owner action (Connect with the "real funds" checkbox, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) is a click in the wallet panel.', '',
    '- Run: ' + B.at.slice(0, 16).replace('T', ' ') + ' UTC · **' + B.steps.filter(s => s.pass).length + ' of ' + B.steps.length + ' checks passed**',
    '- Agent wallet: [`' + B.agentWallet + '`](' + B.explorer + '/address/' + B.agentWallet + ') · allowed recipient: [`' + B.recipient + '`](' + B.explorer + '/address/' + B.recipient + ') (the second address of the same wallet)',
    '- Rails set by the owner: daily line **' + B.rails.dailyLine + ' USDC**, per payment **' + B.rails.perTxLimit + ' USDC**, asks the owner above **' + B.rails.approveAbove + ' USDC**; during the run the owner also sets week and month lines, working hours, "Can swap", a cooldown.', '',
    table(B, true), '', 'Raw data: [ethereum-browser.json](ethereum-browser.json). Script: `extension/tools/proof-browser.cjs`.', '');
}
for (const [R, n] of [[E, 2], [S, 3]]) if (R) {
  L.push('## ' + n + '. Wallet engine, ' + R.network, '', 'The same engine without the browser, through the path an agent site uses (`siteConnect → approveConnect → sitePropose`).', '',
    '- Run: ' + R.at.slice(0, 16).replace('T', ' ') + ' UTC · **' + R.steps.filter(s => s.pass).length + ' of ' + R.steps.length + ' checks passed** · agent wallet [`' + R.agentWallet + '`](' + R.explorer + '/address/' + R.agentWallet + ')', '',
    table(R, false), '', 'Raw data: [' + R.chain + '.json](' + R.chain + '.json). Script: `extension/tools/proof-run.mjs`.', '');
}
if (T) {
  L.push('## ' + (S ? 4 : 3) + '. Time rails (clock moved, nothing sent)', '', 'Temporary access cannot be waited for in a live run, so the wallet engine runs with its clock moved forward, on an empty throwaway wallet: only dry-run checks and refusals.', '',
    '| # | Check | Answer | Result |\n|---|---|---|---|', ...T.steps.map(s => '| ' + s.n + ' | ' + s.title + ' | ' + (s.code ? '`' + s.code + '`' : s.verdict) + ' | ' + (s.pass ? 'pass' : '**fail**') + ' |'), '',
    'Raw data: [time.json](time.json). Script: `extension/tools/proof-time.mjs`.', '');
}
L.push('## Re-run it yourself', '', '- `CHAIN=ethereum node tools/proof-run.mjs --init` creates a new small wallet only for the run; fund it, then `CHAIN=ethereum node tools/proof-run.mjs` (it asks "yes" before anything is sent).',
  '- `node tools/proof-browser.cjs` runs the full list through the extension in Chrome; `PROOF_DRY=1` runs it on an empty throwaway wallet where nothing can be sent.',
  '- Payments go only to the second address of the same wallet, so the money stays with whoever runs it; only gas is spent.', '');
fs.writeFileSync(path.join(OUT, 'PROOF.md'), L.join('\n'));
console.log('PROOF.md written · sections: ' + [B && 'browser', E && 'engine', S && 'base-sepolia', T && 'time'].filter(Boolean).join(', '));
