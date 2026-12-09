// Prints the dry proof run (proof/dry/ethereum-browser-dry.json) as a Markdown table, for the GitHub Actions job summary.
// Run: node tools/proof-summary.mjs [path] >> "$GITHUB_STEP_SUMMARY"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.resolve(HERE, '../../proof/dry/ethereum-browser-dry.json');
const run = JSON.parse(fs.readFileSync(file, 'utf8'));
const esc = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const ok = run.steps.filter(s => s.pass).length;
const out = [
  '## Refusals, run by GitHub (dry run, empty wallet)',
  '',
  `${run.passed ? 'All passed' : 'Some failed'}: **${ok}/${run.steps.length}** steps · extension ${esc(run.extension)} · ${run.at}`,
  '',
  `Agent wallet (created for this run, empty): \`${run.agentWallet}\`. Nonce before and after every step is read from Ethereum mainnet: a refusal leaves it unchanged.`,
  '',
  '| # | Step | Code | Nonce | Pass |',
  '|---|---|---|---|---|',
  ...run.steps.map(s => `| ${s.n} | ${esc(s.title)} | ${esc(s.code || s.verdict || '')} | ${s.nonceBefore ?? ''} → ${s.nonceAfter ?? ''} | ${s.pass ? 'yes' : '**no**'} |`),
  '',
  esc(run.note),
];
console.log(out.join('\n'));
