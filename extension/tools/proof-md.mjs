// Builds ../proof/PROOF.md from the proof runs: ethereum-browser.json (the full run through the extension), ethereum.json (engine run),
// base-sepolia.json (if any) and time.json (clock-moved checks). Run: node tools/proof-md.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../proof');
const read = f => fs.existsSync(path.join(OUT, f)) ? JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')) : null;
const B = read('ethereum-browser.json'), E = read('ethereum.json'), S = read('base-sepolia.json'), T = read('time.json'), DRYR = read('dry/ethereum-browser-dry.json');
// unit tests that check each refusal code on its own (titles as in extension/test/; run all with npm test)
const UNIT = {
  PER_TX_LIMIT: ['engine.test.js', '<buoy> PER_TX_LIMIT: one payment above the limit is refused whole, before the day line'],
  LINE_REACHED: ['engine.test.js', 'approve: the line is rechecked under the lock'],
  WEEK_LINE_REACHED: ['engine.test.js', '<buoy> WEEK_LINE_REACHED and MONTH_LINE_REACHED: reset on Monday 00:00 UTC and on the 1st'],
  MONTH_LINE_REACHED: ['engine.test.js', '<buoy> WEEK_LINE_REACHED and MONTH_LINE_REACHED'],
  UNKNOWN_ADDRESS: ['engine.test.js', 'rails: order and codes, nothing sent on refusal'],
  NOT_ALLOWED: ['engine.test.js', 'agent swap: Can swap is off by default -> <chart> NOT_ALLOWED, nothing signed'],
  NO_SOURCE: ['engine.test.js', 'agent swap: <sounding> needs a source and a quote'],
  OUTSIDE_HOURS: ['engine.test.js', '<switch> OUTSIDE_HOURS: owner local time, window edges, overnight window'],
  TOKEN_NOT_ALLOWED: ['engine.test.js', 'agent swap: token outside the swap list -> TOKEN_NOT_ALLOWED'],
  SLIPPAGE_LIMIT: ['trading.test.js', '<sounding> SLIPPAGE_LIMIT: the agent may ask up to its max slippage'],
  COOLDOWN: ['trading.test.js', '<chart> PAIR_NOT_ALLOWED and <switch> COOLDOWN'],
  PAUSED: ['engine.test.js', 'rails: order and codes, nothing sent on refusal'],
  NOT_CONNECTED: ['engine.test.js', 'rails: kill cancels waiting requests; new UTC day resets the line'],
  NEEDS_APPROVAL: ['engine.test.js', 'sites: lighthouse request is visible only to its site; status follows the owner'],
  BAD_METHOD: ['—', 'no unit test: the bridge accepts only the methods listed in src/content.js (METHODS); checked by the dry run'],
};
const codeOf = s => s.code || ((s.verdict || '').match(/^needs_approval/) ? 'NEEDS_APPROVAL' : (s.verdict || '').match(/BAD_METHOD/) ? 'BAD_METHOD' : null);
const RAIL = { info: '—', check: 'dry run', buoy: 'Spending limits', lighthouse: 'Asks you', chart: 'Allowed list', sounding: 'Price check', switch: 'On/off', swap: 'swap', plan: 'plan', order: 'order', rails: 'rails' };
const short = v => String(v || '').split(';')[0].replace(/^site methods:.*/, 'no such method').slice(0, 60);
const L = ['# Tide Wallet: the rails, proven on chain', '',
  '**Every proof on one page, with links that work without an account: [tidewallet.cc/proof](https://tidewallet.cc/proof/).**', '',
  'A paid step is a mined transaction from the agent wallet (links below). A refused step leaves the agent wallet\'s **nonce unchanged**: no transaction was broadcast. That the rails decide *before* anything is signed is shown by the code (`extension/src/core/engine.js`: the rails run first, signing comes after) and by the step logs; the chain alone cannot show that nothing was signed locally. Anyone can check every line on Etherscan.', ''];

function table(R, withRail) {
  const ex = R.explorer;
  return [(withRail ? '| # | Rail | Agent asks | Wallet answer | On chain | Check |\n|---|---|---|---|---|---|' : '| # | Agent asks | Wallet answer | On chain | Check |\n|---|---|---|---|---|'),
    ...R.steps.map(s => '| ' + s.n + ' | ' + (withRail ? (RAIL[s.rail] || s.rail) + ' | ' : '') + s.title + ' | ' +
      (s.txs && s.txs.length || s.tx ? (s.code ? '`' + s.code + '` → ' : '') + (s.n === 0 ? 'swapped' : /plan|swap/.test(s.rail || '') ? 'done' : 'paid') : s.code ? '`' + s.code + '`' : short(s.verdict)) + ' | ' +
      (s.tx ? (s.txs && s.txs.length > 1 ? s.txs : [s.tx]).map(h => '[tx](' + ex + '/tx/' + h + ')').join(' ') + (s.moved ? ' · ' + s.moved + ' USDC' : '') + (s.block ? ' · block ' + s.block : '') : 'no transaction · nonce ' + s.nonceBefore + ' → ' + s.nonceAfter) + ' | ' + (s.pass ? 'pass' : '**fail**') + ' |')].join('\n');
}
if (DRYR) {
  const D = DRYR, pm = B ? Object.fromEntries(B.steps.map(s => [s.n, s])) : {};
  L.push('## Check the refusals yourself, without money', '',
    'A refusal leaves nothing on chain: there is no transaction to look up, and an unchanged nonce only shows that nothing was sent. So for refused steps the mainnet table below is our own log. You do not have to trust it: the same 25 steps run on an **empty wallet** that the script creates for each run. Nothing can be sent, no money or gas is needed, and every refusal comes from the same rails code.', '',
    '**Run by GitHub, not by us.** The workflow [`.github/workflows/proof.yml`](../.github/workflows/proof.yml) runs these same steps on GitHub’s own machines on every release tag and every Monday: unit tests, the extension built from the tagged code, the 25 steps in Chromium with the owner’s clicks (Cancel, Approve, Pause, Stop all, Kill) made in the wallet panel. Each run publishes the step table in its summary and keeps the result JSON and two videos for 90 days. The JSON and the videos are signed with a build provenance attestation (Sigstore): `gh attestation verify ethereum-browser-dry.json -R TideEdmund/Tide-Wallet` shows that the file came from that workflow at that commit. Runs: [Actions → Proof (refusals, dry run)](https://github.com/TideEdmund/Tide-Wallet/actions/workflows/proof.yml). **The latest result, readable and checkable without a GitHub login:** [proof/github](github/README.md) (the signed file, its SHA-256, and public links to the signature and the run).', '',
    'To run it on your own machine instead:', '',
    '```bash',
    'git clone https://github.com/TideEdmund/Tide-Wallet && cd Tide-Wallet',
    'git diff --stat v0.2.7 -- extension/src wallet # empty: the wallet code is exactly release 0.2.7 (the latest release)',
    'cd extension && npm ci && node build.mjs          # dev build: see the note below',
    'npm i --no-save playwright@1.61.1 && npx playwright install chromium',
    'PROOF_DRY=1 RECORD=1 node tools/proof-browser.cjs # about 2 minutes; RECORD=1 also saves a video',
    'npm test                                          # the unit tests, one per refusal code (table below)',
    '```', '',
    'PowerShell: `$env:PROOF_DRY=1; $env:RECORD=1; node tools/proof-browser.cjs`.', '',
    'Why a dev build: in the store build, connecting a `localhost` agent page asks Chrome for permission in a system dialog that a script cannot click. The dev build allows `localhost` in advance. The rails, the engine and the panel are the same code.', '',
    'Our dry run (' + D.at.slice(0, 16).replace('T', ' ') + ' UTC, extension ' + String(D.extension).split(' ')[0] + '): **' + D.steps.filter(s => s.pass).length + ' of ' + D.steps.length + ' steps as expected**, nonce of the empty wallet stayed at 0. Video: [wallet panel](dry/video/wallet-panel.webm), [agent page](dry/video/agent-page.webm). Raw data: [dry/ethereum-browser-dry.json](dry/ethereum-browser-dry.json).', '',
    '| # | Agent asks | Dry run (no money) | Mainnet run | Same rails code? | Unit test |', '|---|---|---|---|---|---|',
    ...D.steps.map(s => { const m = pm[s.n], dc = codeOf(s), show = x => x.code ? '`' + x.code + '`' : short(x.verdict), mc = m ? (m.tx ? 'paid' : show(m)) : '—', u = UNIT[dc] || (m && UNIT[codeOf(m)]);
      const same = m && m.code === 'COOLDOWN' && s.code !== 'COOLDOWN' ? 'not shown without money (needs an earlier swap): see the unit test' : s.needsFunds ? (s.code === 'FUNDS' ? 'needs money: rails passed, ended in `FUNDS`' : 'needs money') : 'yes';
      return '| ' + s.n + ' | ' + s.title + ' | ' + show(s) + ' | ' + mc + ' | ' + same + ' | ' + (u ? (u[0] === '—' ? u[1] : '`' + u[0] + '`: ' + u[1]) : '—') + ' |'; }), '',
    'What the dry run cannot show: steps that move money (payments, swaps, the DCA step, the approved payment) stop at `FUNDS` after passing the rails, and `COOLDOWN` needs an earlier swap, so it is covered by its unit test. For `LINE_REACHED` the dry run lowers the daily line to 0.1, because an empty wallet has spent nothing. The paid steps are the ones you can check on Etherscan in the mainnet table.', '',
    'What this still does not do: put the rails on chain. They run in the wallet, before signing, by design. A refusal visible on chain would need a smart-contract account that enforces the limits itself; that is a different architecture.', '');
}
if (B) {
  L.push('## 1. Through the Chrome extension, Ethereum mainnet, real USDC', '',
    'The wallet code running as the extension in Chrome (a dev build: it allows the `localhost` agent page without the Chrome permission dialog; the rails are the same code as in the store build). An agent page on `localhost` calls `window.tide`; every owner action (Connect with the "real funds" checkbox, Approve, Cancel, Pause, Stop all, Kill, approving a plan and an order) is a click in the wallet panel.', '',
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
const X = read('x402-base-sepolia.json');
if (X) {
  L.push('## API payments (x402), through the extension on Base Sepolia', '',
    'An agent page calls a paid API that answers **402 Payment Required** (x402 v2). The agent asks the wallet (`tide_x402`); the wallet runs the rails and signs a USDC authorization; the API hands it to the public x402 test facilitator, which settles it on chain. The wallet itself broadcasts nothing.', '',
    '- Run: ' + X.at.slice(0, 16).replace('T', ' ') + ' UTC · ' + X.network + ' · ' + X.amount + ' · facilitator `' + X.facilitator + '`',
    '- Payer (the agent\'s account): `' + X.payer + '` · payee (the API): `' + X.payTo + '`', '',
    '| # | What happened | Owner | API answer | On chain |', '|---|---|---|---|---|',
    ...X.steps.map((s, i) => '| ' + (i + 1) + ' | ' + s.step + ' | ' + (s.waited ? 'asked (new API)' : 'not asked') + ' | ' + s.status + ' | ' + (s.link ? '[tx](' + s.link + ')' : '—') + ' |'), '',
    'Before this run, `extension/tools/x402/facilitator-check.mjs settle` had the same facilitator settle one more payment built by the wallet\'s x402 code (`src/core/x402.js`) for the same two accounts, outside the extension window: [tx](https://sepolia.basescan.org/tx/0x6d3fef5bd4d4641d60ddce83bcdf56e69d70b6da28d8d11191aef77c29e5d4ae). Three payments in all, every one on chain.', '',
    'Raw data: [x402-base-sepolia.json](x402-base-sepolia.json). Script: `extension/tools/x402/e2e-x402.mjs` (dev build, test USDC); `extension/tools/x402/facilitator-check.mjs verify` checks a wallet-made payment against the facilitator without moving anything.', '');
}
L.push('## Re-run it yourself', '', '- `CHAIN=ethereum node tools/proof-run.mjs --init` creates a new small wallet only for the run; fund it, then `CHAIN=ethereum node tools/proof-run.mjs` (it asks "yes" before anything is sent).',
  '- `node build.mjs && node tools/proof-browser.cjs` runs the full list through the extension in Chrome with real money (it asks "yes" first). Without money: see "Check the refusals yourself" above.',
  '- Payments go only to the second address of the same wallet, so the money stays with whoever runs it; only gas is spent.', '');
fs.writeFileSync(path.join(OUT, 'PROOF.md'), L.join('\n'));
console.log('PROOF.md written · sections: ' + [B && 'browser', E && 'engine', S && 'base-sepolia', T && 'time'].filter(Boolean).join(', '));
