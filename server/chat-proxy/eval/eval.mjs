// Reference chat questions (eval/questions.json, RU + EN).
//   node eval/eval.mjs                offline, no network: local/model route (the wallet's local-first), local answer view,
//                                       model choice (CHAT_MODEL_FAST), sample tool arguments through the proxy validators and a list of what must be rejected.
//   node --env-file-if-exists=.env eval/eval.mjs --live [--limit 10]
//                                     only with an explicit flag: model-route questions go to the provider through the same createServer as in production;
//                                       a "question · expected · got · time" table to stdout and eval/last-live.md. The key is never printed or written to the file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer, validateView, validateProposal, validateAgentAction, validateSend, validateRailChange, validateStopAll, pickModel } from '../server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(fs.readFileSync(path.join(HERE, 'questions.json'), 'utf8'));
const LOCAL = await import(pathToFileURL(path.resolve(HERE, '../../../extension/src/chat/local.js')).href);   // the same parsing as in the wallet
const args = process.argv.slice(2), LIVE = args.includes('--live'), li = args.indexOf('--limit'), LIMIT = li >= 0 ? Math.max(1, Number(args[li + 1]) || 10) : Infinity;
const PROPOSAL_TOOL = { swap: 'propose_swap', agent: 'propose_agent_action', send: 'propose_send', rail: 'propose_rail_change', stop_all: 'propose_stop_all' };
const VALID = { propose_swap: validateProposal, propose_agent_action: validateAgentAction, propose_send: validateSend, propose_rail_change: validateRailChange, propose_stop_all: validateStopAll };
const check = (tool, a) => Object.hasOwn(VALID, tool) ? VALID[tool](a) : validateView(tool, a);
const pad = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s + ' '.repeat(n - s.length); };

// ---------- offline ----------
let pass = 0, fail = 0; const rows = [];
const ok = (name, c, why) => { if (c) pass++; else { fail++; rows.push('FAIL ' + name + (why ? ' — ' + why : '')); } };
const ctx = DATA.context;
LOCAL.routeLocal('warm up', ctx);                                                  // the first call warms up the JIT and the FAQ: without warm-up the first question measured a cold start (~20 ms)
for (const x of DATA.questions) {
  const t0 = performance.now(), r = LOCAL.routeLocal(x.q, ctx), ms = performance.now() - t0;
  ok('route ' + x.route + ': ' + x.q, r.route === x.route, 'got ' + r.route + ' (' + r.confidence + ', ' + r.reason + ')');
  if (x.route === 'local' && r.route === 'local') {
    const got = x.view === 'stop_all' ? (r.reply.proposal && r.reply.proposal.type) : (r.reply.views || []).map(v => v.type).join(',');
    ok('local view ' + x.view + ': ' + x.q, x.view === 'stop_all' ? got === 'stop_all' : got.split(',').includes(x.view), 'got ' + got);
    ok('local answer is fast (< 20 ms): ' + x.q, ms < 20, ms.toFixed(1) + ' ms');
  }
  if (x.route === 'model') {
    ok('below the local threshold: ' + x.q, r.confidence < LOCAL.LOCAL_THRESHOLD, String(r.confidence));
    const main = (x.tool || []).find(tn => tn !== 'none');
    if (x.sample && main) ok('sample args pass the validator ' + main + ': ' + x.q, !!check(main, x.sample), JSON.stringify(x.sample));
    if (x.tier) ok('model tier ' + x.tier + ': ' + x.q, pickModel(x.q, { CHAT_MODEL: 'main-model', CHAT_MODEL_FAST: 'fast-model' }).tier === x.tier, pickModel(x.q, { CHAT_MODEL_FAST: 'f' }).tier);
    ok('without CHAT_MODEL_FAST everything stays on CHAT_MODEL: ' + x.q, pickModel(x.q, { CHAT_MODEL: 'm' }).model === 'm');
  }
}
for (const x of DATA.rejected) ok('rejected ' + x.tool + ' (' + x.why + ')', check(x.tool, x.args) === null, JSON.stringify(x.args));
const nLocal = DATA.questions.filter(x => x.route === 'local').length, nModel = DATA.questions.length - nLocal;
console.log('eval offline: ' + DATA.questions.length + ' questions (' + nLocal + ' local, ' + nModel + ' model), ' + DATA.rejected.length + ' rejected cases · threshold ' + LOCAL.LOCAL_THRESHOLD);
rows.forEach(l => console.log(l));
console.log(pass + '/' + (pass + fail) + ' offline checks passed');
if (!LIVE) process.exit(fail ? 1 : 0);

// ---------- live (flag only) ----------
if (!process.env.CHAT_API_KEY || !process.env.CHAT_BASE_URL) { console.log('live: CHAT_API_KEY / CHAT_BASE_URL are not set (run with node --env-file-if-exists=.env). Nothing sent.'); process.exit(2); }
const ORIGIN = 'http://eval.localhost';
const srv = createServer({ env: { ...process.env, ALLOWED_ORIGINS: ORIGIN }, log: () => {} });   // the same server as in production; the key stays inside the process
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const qs = DATA.questions.filter(x => x.route === 'model').slice(0, LIMIT), out = [];
console.log('\nlive: ' + qs.length + ' questions to the provider (model ' + (process.env.CHAT_MODEL || 'default') + (process.env.CHAT_MODEL_FAST ? ', fast ' + process.env.CHAT_MODEL_FAST : '') + ')');
for (const x of qs) {
  const body = JSON.stringify({ messages: [{ role: 'user', content: x.q }], context: ctx });
  let res = null, ms = 0, err = null;
  for (let tries = 0; tries < 2; tries++) {
    const t0 = Date.now();
    try { const r = await fetch(base + '/chat', { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body }); ms = Date.now() - t0; const j = await r.json().catch(() => null);
      if (r.status === 429 && j && j.error === 'rate_limited' && !tries) { await new Promise(z => setTimeout(z, 61000)); continue; }
      if (r.ok) res = j; else err = r.status + ' ' + (j && j.error || ''); } catch (e) { ms = Date.now() - t0; err = 'network'; }
    break;
  }
  const got = res ? [...(res.proposal ? [PROPOSAL_TOOL[res.proposal.type] || res.proposal.type] : []), ...(res.views || []).map(v => v.type)] : [];
  const gotS = err ? 'ERROR ' + err : got.length ? got.join(', ') : 'none';
  const good = !err && (got.length ? got.some(g => (x.tool || []).includes(g)) : (x.tool || []).includes('none'));
  out.push({ q: x.q, exp: (x.tool || []).join(' | '), got: gotS, ms, good, tier: pickModel(x.q, process.env).tier });
  console.log((good ? 'ok   ' : 'MISS ') + pad(x.q, 58) + ' exp ' + pad((x.tool || []).join('|'), 34) + ' got ' + pad(gotS, 34) + ' ' + String(ms).padStart(6) + ' ms');
}
srv.close();
const okN = out.filter(x => x.good).length, times = out.filter(x => !/ERROR/.test(x.got)).map(x => x.ms).sort((a, b) => a - b), med = times.length ? times[Math.floor(times.length / 2)] : null;
const md = ['# Live eval · ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', '', 'Model: `' + (process.env.CHAT_MODEL || 'default') + '`' + (process.env.CHAT_MODEL_FAST ? ', fast `' + process.env.CHAT_MODEL_FAST + '`' : '') + ' · questions: ' + out.length + ' · matched: ' + okN + ' · median: ' + (med == null ? '—' : med + ' ms'), '',
  '| # | Question | Expected | Got | Model | Time, ms | |', '|---|---|---|---|---|---|---|',
  ...out.map((x, i) => '| ' + (i + 1) + ' | ' + x.q.replace(/\|/g, '/') + ' | ' + x.exp + ' | ' + x.got + ' | ' + x.tier + ' | ' + x.ms + ' | ' + (x.good ? 'ok' : 'miss') + ' |'), '',
  'Local-route questions are not sent in live mode: the wallet answers them on the device (fractions of a millisecond, see the offline run).'];
fs.writeFileSync(path.join(HERE, 'last-live.md'), md.join('\n') + '\n');
console.log('\nlive: ' + okN + '/' + out.length + ' matched · median ' + (med == null ? '—' : med + ' ms') + ' · table: eval/last-live.md');
process.exit(0);
