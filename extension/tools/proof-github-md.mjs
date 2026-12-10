// Writes proof/github/README.md: the latest refusal run by GitHub Actions, readable and checkable without a GitHub login.
// Run: node tools/proof-github-md.mjs <run id> <commit sha> [rekor log index]
// Input: proof/github/latest.json (the exact file GitHub Actions signed). Output: proof/github/README.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '../../proof/github');
const REPO = 'TideEdmund/Tide-Wallet';
const [runId, sha, rekor] = process.argv.slice(2);
if (!runId || !sha) { console.error('usage: node tools/proof-github-md.mjs <run id> <commit sha> [rekor log index]'); process.exit(2); }

const bytes = fs.readFileSync(path.join(DIR, 'latest.json'));
const run = JSON.parse(bytes.toString('utf8'));
const digest = crypto.createHash('sha256').update(bytes).digest('hex');
const esc = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const ok = run.steps.filter(s => s.pass).length;
const moved = run.steps.filter(s => s.nonceBefore !== s.nonceAfter).length;

const L = [
  '# Refusals, run by GitHub',
  '',
  'A refusal sends nothing, so there is no transaction to look up. These 25 steps are therefore run by **GitHub Actions**, not by us: the extension is built from the public code and driven in Chromium on a wallet created for the run and left **empty**. The owner’s clicks (Cancel, Approve, Pause, Stop all, Kill) are made in the wallet panel. After every step the agent wallet’s nonce is read from Ethereum mainnet; a refusal must leave it unchanged.',
  '',
  `**Latest run: ${run.passed ? 'all passed' : 'SOME FAILED'}, ${ok}/${run.steps.length} steps, nonce moved on ${moved} of ${run.steps.length}.** Extension ${esc(String(run.extension).split(' ')[0])}, ${run.at}.`,
  '',
  '## Check it without a GitHub login',
  '',
  'Every link below is public JSON or a raw file; no account is needed.',
  '',
  `1. The result file GitHub signed: [latest.json](latest.json) ([raw](https://raw.githubusercontent.com/${REPO}/main/proof/github/latest.json)). Its SHA-256 is \`${digest}\`.`,
  `2. The signature for exactly that SHA-256, from GitHub’s attestation API: [api.github.com/repos/${REPO}/attestations/sha256:${digest.slice(0, 12)}…](https://api.github.com/repos/${REPO}/attestations/sha256:${digest}). The signed statement names this workflow (\`.github/workflows/proof.yml\`) and commit \`${sha.slice(0, 7)}\`.`,
  ...(rekor ? [`3. The same signature in the public Sigstore transparency log, entry ${rekor}: [rekor.sigstore.dev](https://rekor.sigstore.dev/api/v1/log/entries?logIndex=${rekor}) · [search.sigstore.dev](https://search.sigstore.dev/?logIndex=${rekor}).`] : []),
  `${rekor ? 4 : 3}. The run itself and its status: [api.github.com/repos/${REPO}/actions/runs/${runId}](https://api.github.com/repos/${REPO}/actions/runs/${runId}) · [steps](https://api.github.com/repos/${REPO}/actions/runs/${runId}/jobs) · [run page](https://github.com/${REPO}/actions/runs/${runId}).`,
  '',
  `With the GitHub CLI: \`curl -sLO https://raw.githubusercontent.com/${REPO}/main/proof/github/latest.json && gh attestation verify latest.json -R ${REPO}\`.`,
  '',
  `**Which wallet.** \`${run.agentWallet}\` is the throwaway empty wallet of this run; a new one is made every run, so its nonce is always 0. The agent wallet of the real-money mainnet proof is a different one, \`0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43\` ([Etherscan](https://etherscan.io/address/0x17486CacfBbAb46b1Aa7A56f71DC00E5470dFB43), [PROOF.md](../PROOF.md)): its nonce counts the paid steps.`,
  '',
  '## The 25 steps',
  '',
  '| # | Step | Wallet answer | Nonce | Pass |',
  '|---|---|---|---|---|',
  ...run.steps.map(s => `| ${s.n} | ${esc(s.title)} | ${esc(s.code || s.verdict || '')} | ${s.nonceBefore ?? ''} → ${s.nonceAfter ?? ''} | ${s.pass ? 'yes' : '**no**'} |`),
  '',
  esc(run.note),
  '',
  'Runs every Monday and on every release tag; this page and latest.json are replaced by each run. Videos of each run stay with the run on GitHub for 90 days.',
  '',
];
fs.writeFileSync(path.join(DIR, 'README.md'), L.join('\n'));
console.log('proof/github/README.md written · ' + ok + '/' + run.steps.length + ' · sha256 ' + digest.slice(0, 12));
