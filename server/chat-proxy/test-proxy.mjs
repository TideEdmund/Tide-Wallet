// Proxy check without a key and without a network: the OpenAI-compatible API call is replaced by a create function. node test-proxy.mjs
import assert from 'node:assert/strict';
import { CHAINS, TESTNET_CHAINS, MAINNET_CHAINS, KNOWLEDGE_MD, globalLimits, clientIp, createServer, SYSTEM_PROMPT, LIMITS, validateProposal, validateAgentAction, validateSend, cleanName, cleanContext, readResponse, readSSE, addChunk, accToCompletion, UpstreamError, DEFAULT_MODEL, validateView, VIEW_TOOLS, HELP_TOPICS, contextBlock } from './server.mjs';

const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + (e && e.message)); } }
async function up(opts) {
  const logs = [], srv = createServer({ env: { ALLOWED_ORIGINS: ORIGIN + ', http://localhost:5173', ...(opts.env || {}) }, log: (...a) => logs.push(a.join(' ')), ...opts });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const post = (body, h = {}) => fetch(base + '/chat', { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, ...h }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { srv, base, post, logs, close: () => new Promise(r => srv.close(r)) };
}
const msg = (text, extra) => ({ messages: [{ role: 'user', content: text }], context: { chain: 'base-sepolia', holdings: [{ symbol: 'ETH', amount: 0.5 }, { symbol: 'USDC', amount: 250 }], mentions: [] }, ...(extra || {}) });
const reply = (content, finish = 'stop', extra) => ({ object: 'chat.completion', choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content, ...(extra || {}) } }] });
const toolMsg = input => reply('Here is a card.', 'tool_calls', { reasoning_content: '...', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'propose_swap', arguments: typeof input === 'string' ? input : JSON.stringify(input) } }] });

await t('no CHAT_API_KEY: clear 503, server keeps running', async () => {
  const S = await up({});
  const r = await S.post(msg('hello')); assert.equal(r.status, 503); const j = await r.json(); assert.equal(j.error, 'not_configured'); assert.match(j.message, /offline mode/);
  assert.equal((await fetch(S.base + '/health')).status, 200);
  await S.close();
});

let seen = null;
const S = await up({ create: async p => { seen = p; return reply('The five rails are switch, chart, sounding, buoy and lighthouse.'); } });

await t('request shape (OpenAI-compatible): model, system first with knowledge, function tool propose_swap, tool_choice auto', async () => {
  const r = await S.post(msg('What are the rails?')); assert.equal(r.status, 200);
  assert.equal(seen.model, DEFAULT_MODEL); assert.equal(seen.max_tokens, 2000); assert.equal(seen.tool_choice, 'auto');
  const sys = seen.messages[0]; assert.equal(sys.role, 'system'); assert.ok(sys.content.startsWith(SYSTEM_PROMPT)); assert.match(sys.content, /<knowledge>[\s\S]*five rails[\s\S]*<\/knowledge>$/i);
  assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(sys.content), 'nothing time-varying in the system prompt');
  assert.equal(seen.tools[0].type, 'function'); assert.equal(seen.tools[0].function.name, 'propose_swap'); assert.deepEqual(seen.tools[0].function.parameters.properties.chain.enum, CHAINS); assert.deepEqual(CHAINS.slice(0, 2), ['base-sepolia', 'sepolia']); assert.equal(seen.tools[0].function.parameters.additionalProperties, false);
  const last = seen.messages[seen.messages.length - 1]; assert.equal(last.role, 'user'); assert.match(last.content, /^<context>\nnetwork: base-sepolia \(test network, test coins\)\nholdings on this network: 0\.5 ETH, 250 USDC/); assert.match(last.content, /What are the rails\?$/);
  assert.deepEqual(await r.json(), { text: 'The five rails are switch, chart, sounding, buoy and lighthouse.', proposal: null });
});

await t('history: text only, leading assistant dropped, same-role turns merged, context only in the last user message', async () => {
  await S.post({ messages: [{ role: 'assistant', content: 'hi' }, { role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'assistant', content: 'ok\n[proposed swap: 0.1 ETH → USDC on base-sepolia]' }, { role: 'user', content: 'c' }], context: { chain: 'sepolia' } });
  const h = seen.messages.slice(1);
  assert.deepEqual(h.map(m => m.role), ['user', 'assistant', 'user']); assert.equal(h[0].content, 'a\n\nb');
  assert.ok(h.every(m => typeof m.content === 'string')); assert.ok(!h[0].content.includes('<context>')); assert.match(h[2].content, /network: sepolia/);
});

const S2 = await up({ create: async () => toolMsg({ chain: 'base-sepolia', from: 'eth', to: 'USDC', amount: '0.1' }) });
await t('tool_calls propose_swap -> proposal (arguments parsed as JSON) + model text', async () => {
  const j = await (await S2.post(msg('swap 0.1 @ETH to @USDC'))).json();
  assert.deepEqual(j, { text: 'Here is a card.', proposal: { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' } });
});
await S2.close();

await t('proposal validation: network from the enum, symbols, amount > 0', () => {
  assert.equal(validateProposal({ chain: 'solana', from: 'SOL', to: 'USDC', amount: '1' }), null, 'non-EVM: no chat cards');
  assert.equal(validateProposal({ chain: 'ethereum', from: 'ETH', to: 'USDC', amount: '1' }).chain, 'ethereum', 'mainnet cards are allowed (the wallet card says real funds)');
  assert.equal(validateProposal({ chain: 'sepolia', from: '', to: 'USDC', amount: '1' }), null);
  assert.equal(validateProposal({ chain: 'sepolia', from: 'ETH', to: 'ETH', amount: '1' }), null);
  assert.equal(validateProposal({ chain: 'sepolia', from: 'ETH', to: 'USDC', amount: '0' }), null);
  assert.equal(validateProposal({ chain: 'sepolia', from: 'ETH', to: 'USDC', amount: '-2' }), null);
  assert.equal(validateProposal({ chain: 'sepolia', from: 'ETH', to: 'USDC', amount: '1e9999' }), null);
  assert.equal(validateProposal({ chain: 'sepolia', from: '<b>ETH</b>', to: 'USDC', amount: '1' }), null);
  assert.equal(validateProposal('{"chain":"sepolia"}'), null);
  assert.deepEqual(validateProposal({ chain: 'sepolia', from: '@USDC', to: 'eth', amount: '12,5' }), { type: 'swap', chain: 'sepolia', from: 'USDC', to: 'ETH', amount: '12.5' });
});
const S3 = await up({ create: async () => toolMsg({ chain: 'mainnet', from: 'ETH', to: 'USDC', amount: '1' }) });
await t('invalid tool input from the model -> proposal null, text kept', async () => { const j = await (await S3.post(msg('swap'))).json(); assert.equal(j.proposal, null); assert.equal(j.text, 'Here is a card.'); });
await S3.close();
const S3b = await up({ create: async () => toolMsg('{"chain":"base-sepolia","from":"ETH"') });
await t('broken tool arguments JSON -> proposal null, no crash', async () => { const r = await S3b.post(msg('swap')); assert.equal(r.status, 200); assert.equal((await r.json()).proposal, null); });
await S3b.close();

const S4 = await up({ create: async () => reply('partial', 'content_filter') });
await t('content_filter -> polite text, no proposal', async () => { const j = await (await S4.post(msg('x'))).json(); assert.equal(j.proposal, null); assert.match(j.text, /^Sorry, I cannot help with that/); });
await S4.close();

const S5 = await up({ create: async () => reply('First sentence is complete. Second one is cut in the mid', 'length') });
await t('finish_reason length -> trimmed at the last full sentence', async () => { const j = await (await S5.post(msg('x'))).json(); assert.equal(j.text, 'First sentence is complete. …'); });
await S5.close();

const errs = { rate: new UpstreamError(429, false), conn: new UpstreamError(0, true), api: new UpstreamError(500, false), other: new Error('boom tk_ai_secret') };
let which = 'rate';
const S6 = await up({ create: async () => { throw errs[which]; } });
await t('provider errors: 429 -> 429, unreachable -> 502, other HTTP -> 502, other 500; no details leak', async () => {
  for (const [k, code] of [['rate', 429], ['conn', 502], ['api', 502], ['other', 500]]) { which = k; const r = await S6.post(msg('x')); assert.equal(r.status, code, k); const s = await r.text(); assert.ok(!/tk_ai|boom/.test(s), s); }
});
await S6.close();

await t('CORS: allowed origin echoed; other origins and no origin refused; preflight', async () => {
  let r = await S.post(msg('x')); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  r = await S.post(msg('x'), { origin: 'https://evil.example' }); assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null);
  r = await fetch(S.base + '/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg('x')) }); assert.equal(r.status, 403);
  r = await fetch(S.base + '/chat', { method: 'OPTIONS', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'POST' } }); assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  r = await fetch(S.base + '/chat', { method: 'GET', headers: { origin: ORIGIN } }); assert.equal(r.status, 405);
});

await t('limits: body 32 KB, 20 messages, 2000 chars, last message from the user, JSON only', async () => {
  assert.equal((await S.post('x'.repeat(LIMITS.bodyBytes + 10))).status, 413);
  assert.equal((await S.post({ messages: Array.from({ length: 21 }, () => ({ role: 'user', content: 'a' })) })).status, 400);
  assert.equal((await S.post(msg('a'.repeat(2001)))).status, 400);
  assert.equal((await S.post({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] })).status, 400);
  assert.equal((await S.post({ messages: [{ role: 'system', content: 'a' }] })).status, 400);
  assert.equal((await S.post('{not json')).status, 400);
  assert.equal((await S.post(msg('a'), { 'content-type': 'text/plain' })).status, 415);
});

await S.close();
const S7 = await up({ create: async () => reply('ok') });
await t('rate limit: 20 requests a minute per IP, then 429; logs carry no message text', async () => {
  const codes = []; for (let i = 0; i < 22; i++) codes.push((await S7.post(msg('SECRET-TEXT-' + i))).status);
  assert.equal(codes.filter(c => c === 200).length, 20); assert.equal(codes[21], 429);
  assert.ok(S7.logs.length >= 22 && !S7.logs.some(l => /SECRET-TEXT/.test(l)));
});
await S7.close();

// ---------- v3: agent and send tools, agent summary and contacts, stream ----------
await t('tools: propose_swap first, then propose_agent_action, propose_send, propose_rail_change, propose_stop_all (strict schemas)', async () => {
  let got = null; const Sx = await up({ create: async p => { got = p; return reply('ok'); } });
  await Sx.post(msg('hi')); await Sx.close();
  assert.deepEqual(got.tools.map(x => x.function.name).slice(0, 5), ['propose_swap', 'propose_agent_action', 'propose_send', 'propose_rail_change', 'propose_stop_all']);
  assert.deepEqual(got.tools.map(x => x.function.name).slice(5), ['show_activity', 'show_agent_status', 'show_agents_overview', 'show_agent_report', 'show_approvals', 'show_balances', 'show_help', 'advise_approval', 'show_rail_simulation', 'show_refusal_explain', 'show_agent_pnl', 'show_guide', 'show_hub', 'show_agent_demo']);
  assert.deepEqual(validateView('show_hub', {}), { type: 'show_actions', actions: ['hub'] }); assert.equal(validateView('show_hub', { x: 1 }), null);
  { const r = readResponse({ choices: [{ message: { content: '', tool_calls: [{ id: '1', type: 'function', function: { name: 'show_hub', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }, false); assert.match(r.text, /Tide Hub/); assert.deepEqual(r.views, [{ type: 'show_actions', actions: ['hub'] }]); }   // a button with no text never crashes (live 500, 2026-12-08)
  assert.deepEqual(got.tools[1].function.parameters.properties.action.enum, ['pause', 'resume']);
  assert.ok(got.tools.every(x => x.type === 'function' && x.function.parameters.additionalProperties === false));
  assert.deepEqual(got.tools[2].function.parameters.required, ['chain', 'asset', 'amount', 'to_contact']);
  assert.match(SYSTEM_PROMPT, /propose_agent_action/); assert.match(SYSTEM_PROMPT, /propose_send/); assert.match(SYSTEM_PROMPT, /never see addresses/);
});
await t('validateAgentAction / validateSend: names cleaned, addresses refused, enums and amounts checked', () => {
  assert.deepEqual(validateAgentAction({ agent: ' Shopping bot ', action: 'pause' }), { type: 'agent', agent: 'Shopping bot', action: 'pause' });
  assert.equal(validateAgentAction({ agent: 'Bot', action: 'kill' }), null);
  assert.equal(validateAgentAction({ agent: '', action: 'pause' }), null);
  assert.equal(validateAgentAction({ agent: 42, action: 'pause' }), null);
  assert.equal(validateAgentAction({ agent: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', action: 'resume' }), null);
  assert.deepEqual(validateSend({ chain: 'base-sepolia', asset: '@usdc', amount: '5', to_contact: '@Bob' }), { type: 'send', chain: 'base-sepolia', asset: 'USDC', amount: '5', to: 'Bob' });
  assert.equal(validateSend({ chain: 'base-sepolia', asset: 'USDC', amount: '5', to_contact: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' }), null);
  assert.equal(validateSend({ chain: 'mainnet', asset: 'USDC', amount: '5', to_contact: 'Bob' }), null);
  assert.equal(validateSend({ chain: 'sepolia', asset: 'USDC', amount: '0', to_contact: 'Bob' }), null);
  assert.equal(validateSend({ chain: 'sepolia', asset: '<b>', amount: '1', to_contact: 'Bob' }), null);
  assert.equal(cleanName('Bob‮\u0000 <script>'), 'Bob script');
});
await t('context: agents summary (no allowlist, no origins) and contact names only (addresses dropped)', async () => {
  let got = null; const Sx = await up({ create: async p => { got = p; return reply('ok'); } });
  await Sx.post(msg('how much did Bot spend?', { context: { chain: 'base-sepolia', holdings: [], mentions: [],
    agents: [{ name: 'Shopping bot', paused: false, spentToday: 3.456, spentWeek: 12, spentMonth: 40, dailyLine: 10, weekLine: 50, monthLine: null, perTxLimit: 5, approveAbove: 5, allowlist: [{ address: '0x1111111111111111111111111111111111111111' }], origins: ['https://bot.example'] }, { name: 'Night', paused: true, spentToday: 0, dailyLine: 20 }],
    contacts: [{ name: 'Bob', chain: 'base-sepolia', address: '0x2222222222222222222222222222222222222222' }, { name: '0x3333333333333333333333333333333333333333' }, 'Alice'] } }));
  await Sx.close();
  const last = got.messages[got.messages.length - 1].content;
  assert.match(last, /\nagents: Shopping bot \(active; spent today 3\.46 of 10 USDC; this week 12 of 50; this month 40; per payment up to 5; asks the owner above 5\) \| Night \(paused; spent today 0 of 20 USDC/);
  assert.match(last, /\ncontacts \(names only\): Bob \(base-sepolia\), Alice\n<\/context>/);
  assert.ok(!/0x1111|0x2222|0x3333|bot\.example/.test(last), last);
  const ca = cleanContext({ agents: Array.from({ length: 30 }, (_, i) => ({ name: 'A' + i })), contacts: Array.from({ length: 70 }, (_, i) => 'C' + i) });
  assert.equal(ca.agents.length, LIMITS.agents); assert.equal(ca.contacts.length, LIMITS.contacts);
});
await t('tool_calls propose_agent_action / propose_send -> proposals; empty text gets a default line', async () => {
  const call = (name, args, content = '') => reply(content, 'tool_calls', { tool_calls: [{ id: 'c', type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
  let next = call('propose_agent_action', { agent: 'Night', action: 'resume' });
  const Sx = await up({ create: async () => next });
  let j = await (await Sx.post(msg('turn Night on'))).json();
  assert.deepEqual(j.proposal, { type: 'agent', agent: 'Night', action: 'resume' }); assert.match(j.text, /only when you press its button/);
  next = call('propose_send', { chain: 'sepolia', asset: 'USDC', amount: '5', to_contact: 'Bob' }, 'Card ready.');
  j = await (await Sx.post(msg('send 5 USDC @Bob'))).json();
  assert.deepEqual(j, { text: 'Card ready.', proposal: { type: 'send', chain: 'sepolia', asset: 'USDC', amount: '5', to: 'Bob' } });
  next = call('propose_send', { chain: 'sepolia', asset: 'USDC', amount: '5', to_contact: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' }, 'x');
  j = await (await Sx.post(msg('отправь 5 USDC'))).json(); assert.equal(j.proposal, null);
  next = call('unknown_tool', { a: 1 }); j = await (await Sx.post(msg('x'))).json(); assert.equal(j.proposal, null);
  await Sx.close();
});
// v5: stage lines {t:'stage'} are checked by a separate test; here only the answer content
const ndjsonAll = async r => (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l));
const ndjson = async r => (await ndjsonAll(r)).filter(x => x.t !== 'stage');
const chunk = (delta, finish = null) => ({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: finish }] });
await t('stream:true -> NDJSON deltas as the model writes, tool call arguments glued from pieces, final done with proposal', async () => {
  let params = null;
  const Sx = await up({ createStream: async function* (p) { params = p; yield chunk({ role: 'assistant', content: '' }); yield chunk({ content: 'Here ' }); yield chunk({ content: 'is a card.' });
    yield chunk({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'propose_swap', arguments: '{"chain":"base-sepolia",' } }] });
    yield chunk({ tool_calls: [{ index: 0, function: { arguments: '"from":"ETH","to":"USDC","amount":"0.1"}' } }] }); yield chunk({}, 'tool_calls'); } });
  const r = await Sx.post(msg('swap 0.1 @ETH to @USDC', { stream: true }));
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /application\/x-ndjson/); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  const l = await ndjson(r);
  assert.deepEqual(l.filter(x => x.t === 'delta').map(x => x.text), ['Here ', 'is a card.']);
  assert.deepEqual(l[l.length - 1], { t: 'done', text: 'Here is a card.', proposal: { type: 'swap', chain: 'base-sepolia', from: 'ETH', to: 'USDC', amount: '0.1' } });
  assert.equal(params.tools.length, 5 + VIEW_TOOLS.length); assert.ok(!('stream' in params), 'stream flag is added by the provider client, not by the handler');
  assert.ok(Sx.logs.some(x => / 200 .*stream/.test(x)) && !Sx.logs.some(x => /Here is/.test(x)));
  await Sx.close();
});
await t('stream with a plain create (no stream support) -> one delta and done; old non-stream body still JSON', async () => {
  const Sx = await up({ create: async () => reply('Plain answer.') });
  const l = await ndjson(await Sx.post(msg('x', { stream: true })));
  assert.deepEqual(l, [{ t: 'delta', text: 'Plain answer.' }, { t: 'done', text: 'Plain answer.', proposal: null }]);
  assert.deepEqual(await (await Sx.post(msg('x'))).json(), { text: 'Plain answer.', proposal: null });
  await Sx.close();
});
await t('stream errors: before the first chunk -> normal status (429/502); in the middle -> error line, no details', async () => {
  let mode = 'before';
  const Sx = await up({ createStream: async function* () { if (mode === 'before') throw new UpstreamError(429, false); if (mode === 'net') throw new UpstreamError(0, true); yield chunk({ content: 'Half ' }); throw new Error('boom tk_ai_secret'); } });
  let r = await Sx.post(msg('x', { stream: true })); assert.equal(r.status, 429);
  mode = 'net'; r = await Sx.post(msg('x', { stream: true })); assert.equal(r.status, 502);
  mode = 'mid'; r = await Sx.post(msg('x', { stream: true })); assert.equal(r.status, 200);
  const txt = await r.text(), l = txt.split('\n').filter(Boolean).map(x => JSON.parse(x)).filter(x => x.t !== 'stage');
  assert.deepEqual(l[0], { t: 'delta', text: 'Half ' }); assert.equal(l[l.length - 1].t, 'error'); assert.ok(!/tk_ai|boom/.test(txt));
  await Sx.close();
});
await t('readSSE: data lines split across reads, comments and [DONE]; addChunk/accToCompletion -> readResponse', async () => {
  const parts = [': ping\n\ndata: {"choices":[{"index":0,"delta":{"content":"Hel', 'lo"}}]}\n\ndata: {"choices":[{"index":0,"delta":{"content":" there"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\ndata: {"choices":[{"delta":{"content":"late"}}]}\n'];
  const acc = { content: '', refusal: '', finish: null, tools: [] }, pieces = [];
  for await (const c of readSSE(parts)) pieces.push(addChunk(acc, c));
  assert.deepEqual(pieces, ['Hello', ' there']);
  assert.deepEqual(readResponse(accToCompletion(acc), false), { text: 'Hello there', proposal: null });
});

// ---------- v4: view tools ----------
await t('views: each view tool validated strictly (enums, required, extra keys, names, ids, reasons)', () => {
  assert.deepEqual(validateView('show_activity', { scope: 'agent', agent: 'Helper', type: 'refusals', period: 'week', limit: 10 }), { type: 'show_activity', scope: 'agent', kind: 'refusals', period: 'week', limit: 10, agent: 'Helper' });
  assert.deepEqual(validateView('show_activity', { scope: 'all' }), { type: 'show_activity', scope: 'all', kind: 'all', period: 'all', limit: 20 });
  assert.equal(validateView('show_activity', { scope: 'agent' }), null, 'agent scope needs a name');
  assert.equal(validateView('show_activity', { scope: 'all', period: 'year' }), null);
  assert.equal(validateView('show_activity', { scope: 'all', limit: 500 }), null);
  assert.equal(validateView('show_activity', { scope: 'all', limit: 2.5 }), null);
  assert.equal(validateView('show_activity', { scope: 'all', address: '0x1' }), null, 'extra key');
  assert.equal(validateView('show_activity', { scope: 'agent', agent: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' }), null, 'address as a name');
  assert.deepEqual(validateView('show_agent_status', { agent: ' @Helper ' }), { type: 'show_agent_status', agent: 'Helper' });
  assert.equal(validateView('show_agent_status', {}), null); assert.equal(validateView('show_agent_status', { agent: 5 }), null);
  assert.deepEqual(validateView('show_agents_overview', {}), { type: 'show_agents_overview' }); assert.equal(validateView('show_agents_overview', { x: 1 }), null);
  assert.deepEqual(validateView('show_agent_report', { agent: 'Helper' }), { type: 'show_agent_report', agent: 'Helper', period: 'week' });
  assert.deepEqual(validateView('show_agent_report', { agent: 'Helper', period: 'month' }), { type: 'show_agent_report', agent: 'Helper', period: 'month' });
  assert.equal(validateView('show_agent_report', { agent: 'Helper', period: 'day' }), null);
  assert.deepEqual(validateView('show_agent_pnl', { agent: 'Helper' }), { type: 'show_agent_pnl', agent: 'Helper', period: 'week' });   // trading: how the agent traded
  assert.deepEqual(validateView('show_agent_pnl', { agent: 'Helper', period: 'month' }), { type: 'show_agent_pnl', agent: 'Helper', period: 'month' });
  assert.equal(validateView('show_agent_pnl', { agent: 'Helper', period: 'year' }), null); assert.equal(validateView('show_agent_pnl', {}), null); assert.equal(validateView('show_agent_pnl', { agent: '0xabcdef1234' }), null);
  assert.deepEqual(validateView('show_refusal_explain', { code: 'PRICE_DEVIATION' }), { type: 'show_refusal_explain', code: 'PRICE_DEVIATION' });
  assert.deepEqual(validateView('show_approvals', {}), { type: 'show_approvals' }); assert.equal(validateView('show_approvals', []), null);
  assert.deepEqual(validateView('show_balances', {}), { type: 'show_balances' }); assert.deepEqual(validateView('show_balances', { chain: 'sepolia' }), { type: 'show_balances', chain: 'sepolia' });
  assert.equal(validateView('show_balances', { chain: 'mainnet' }), null);
  for (const topic of HELP_TOPICS) assert.deepEqual(validateView('show_help', { topic }), { type: 'show_help', topic });
  assert.equal(validateView('show_help', { topic: 'lottery' }), null); assert.equal(validateView('show_help', {}), null);
  assert.deepEqual(validateView('advise_approval', { approvalId: 'ap-mf3k-12', recommendation: 'review', reasons: ['Recipient is an unknown address', 'Uses 60% of the daily line'] }),
    { type: 'advise_approval', approvalId: 'ap-mf3k-12', recommendation: 'review', reasons: ['Recipient is an unknown address', 'Uses 60% of the daily line'] });
  assert.deepEqual(validateView('advise_approval', { approvalId: 'ap-1', recommendation: 'approve', reasons: ['to 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 <b>ok</b> see https://x.example/a'] }).reasons, ['to [address] bok/b see [link]']);
  assert.equal(validateView('advise_approval', { approvalId: 'ap-1', recommendation: 'buy', reasons: ['x y z'] }), null);
  assert.equal(validateView('advise_approval', { approvalId: 'ap 1;drop', recommendation: 'approve', reasons: ['abc'] }), null);
  assert.equal(validateView('advise_approval', { approvalId: 'ap-1', recommendation: 'approve', reasons: [] }), null);
  assert.equal(validateView('advise_approval', { approvalId: 'ap-1', recommendation: 'approve', reasons: ['a', 'b', 'c', 'd', 'e'] }), null);
  assert.equal(validateView('advise_approval', { approvalId: 'ap-1', recommendation: 'approve', reasons: [42] }), null);
  assert.equal(validateView('show_secret_keys', {}), null);
  assert.ok(VIEW_TOOLS.every(x => x.parameters.additionalProperties === false));
  assert.match(SYSTEM_PROMPT, /show_activity/); assert.match(SYSTEM_PROMPT, /advise_approval/); assert.match(SYSTEM_PROMPT, /Never about prices/);
});
await t('views: response {text, proposal, views}; several views in one answer; invalid views dropped; old format when no views', async () => {
  const tc = (name, args) => ({ id: 'v' + name, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });
  let next = reply('One waits for you.', 'tool_calls', { tool_calls: [tc('show_approvals', ''), tc('advise_approval', { approvalId: 'ap-x-1', recommendation: 'review', reasons: ['Unknown address'] }), tc('show_help', { topic: 'nope' }), tc('propose_agent_action', { agent: 'Night', action: 'pause' })] });
  const Sx = await up({ create: async () => next });
  let j = await (await Sx.post(msg('what is pending? should I approve?'))).json();
  assert.equal(j.text, 'One waits for you.'); assert.deepEqual(j.proposal, { type: 'agent', agent: 'Night', action: 'pause' });
  assert.deepEqual(j.views, [{ type: 'show_approvals' }, { type: 'advise_approval', approvalId: 'ap-x-1', recommendation: 'review', reasons: ['Unknown address'] }]);
  next = reply('', 'tool_calls', { tool_calls: [tc('show_agent_status', { agent: 'Night' })] });
  j = await (await Sx.post(msg('на каком этапе Night?'))).json();
  assert.deepEqual(j, { text: 'Вот что сейчас с агентом.', proposal: null, views: [{ type: 'show_agent_status', agent: 'Night' }] });
  next = reply('Plain.', 'stop'); j = await (await Sx.post(msg('hi'))).json();
  assert.deepEqual(j, { text: 'Plain.', proposal: null }, 'old format unchanged');
  next = reply('', 'tool_calls', { tool_calls: Array.from({ length: 6 }, (_, i) => tc('show_activity', { scope: 'all', limit: i + 1 })) });
  j = await (await Sx.post(msg('x'))).json(); assert.equal(j.views.length, LIMITS.views);
  await Sx.close();
});
await t('views in the stream: {t:"view"} lines at the end, then done with views', async () => {
  const Sx = await up({ createStream: async function* () { yield chunk({ content: 'Here ' }); yield chunk({ content: 'it is.' });
    yield chunk({ tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'show_activity', arguments: '{"scope":"agent","agent":"Hel' } }] });
    yield chunk({ tool_calls: [{ index: 0, function: { arguments: 'per","period":"week"}' } }, { index: 1, id: 'b', type: 'function', function: { name: 'show_balances', arguments: '{}' } }] }); yield chunk({}, 'tool_calls'); } });
  const l = await ndjson(await Sx.post(msg('show Helper activity for the week', { stream: true })));
  assert.deepEqual(l.map(x => x.t), ['delta', 'delta', 'view', 'view', 'done']);
  assert.deepEqual(l[2].view, { type: 'show_activity', scope: 'agent', kind: 'all', period: 'week', limit: 20, agent: 'Helper' });
  assert.deepEqual(l[4], { t: 'done', text: 'Here it is.', proposal: null, views: [l[2].view, { type: 'show_balances' }] });
  await Sx.close();
});
await t('context v4: waiting approvals, recent activity and account names, no addresses; recipient only as a word', async () => {
  const c = cleanContext({ chain: 'base-sepolia', approvals: [{ id: 'ap-1', agent: 'Helper', type: 'pay', amount: 45, asset: 'USDC', usd: 45, chain: 'base-sepolia', sharePct: 56, lineSpentPct: 20, avgUsd: 4, recipient: 'contact Bob', expiresInSec: 240, to: '0x1111111111111111111111111111111111111111' },
    { id: 'ap-2', agent: 'Night', type: 'pay', amount: 9, recipient: '0x2222222222222222222222222222222222222222' }, { id: 'bad id!', agent: 'X' }],
    activity: [{ type: 'refusal', agent: 'Helper', amount: 30, asset: 'USDC', verdict: 'refused', code: 'LINE_REACHED', agoMin: 3, to: '0x3333333333333333333333333333333333333333', hash: '0x' + 'ab'.repeat(32) }, { type: 'hack', agent: 'x' }],
    accounts: [{ name: 'Main', active: true, address: '0x4444444444444444444444444444444444444444' }, { name: '0x5555555555555555555555555555555555555555' }] });
  assert.equal(c.approvals.length, 2); assert.equal(c.approvals[1].recipient, 'unknown address'); assert.equal(c.activity.length, 1); assert.deepEqual(c.accounts, [{ name: 'Main', active: true }]);
  const b = contextBlock(c);
  assert.match(b, /waiting approvals: id ap-1: Helper pay 45 USDC \(about 45 USD\) on base-sepolia; rail lighthouse; kind transfer; recipient: contact Bob; 56% of the daily line; line already 20% spent; agent's usual payment about 4 USD; 240 s left/);
  assert.match(b, /recent activity \(newest first\): refusal, Helper, 30 USDC, refused LINE_REACHED, 3 min ago/);
  assert.match(b, /accounts \(names only\): Main \(active\)/);
  assert.ok(!/0x[0-9a-f]{6}/i.test(b), b);
});
// ---------- v5: rails from chat, Stop all, dry run, refusal breakdown, stream stages, fast model ----------
const V5 = await import('./server.mjs');
await t('v5 propose_rail_change: one rule, strict values (limits, hours, coins, pause, template); bad input -> no card', async () => {
  const v = V5.validateRailChange;
  assert.deepEqual(v({ agent: 'Courier', rule: 'perTxLimit', amount_usd: 30 }), { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 30 });
  assert.deepEqual(v({ agent: 'Courier', rule: 'weekLine', off: true }), { type: 'rail', agent: 'Courier', rule: 'weekLine', value: null });
  assert.deepEqual(v({ agent: 'Courier', rule: 'hours', hours_from: '09:00', hours_to: '18:00' }), { type: 'rail', agent: 'Courier', rule: 'hours', value: { from: '09:00', to: '18:00' } });
  assert.deepEqual(v({ agent: 'Courier', rule: 'hours', off: true }).value, null);
  assert.deepEqual(v({ agent: 'Courier', rule: 'swapTokens', tokens: ['eth', '@USDC', 'ETH'] }).value, ['ETH', 'USDC']);
  assert.equal(v({ agent: 'Courier', rule: 'paused', paused: false }).value, false);
  assert.equal(v({ agent: 'Courier', rule: 'template', template: 'open' }).value, 'open');
  for (const bad of [{ agent: 'Courier', rule: 'dailyLine', off: true }, { agent: 'Courier', rule: 'perTxLimit', amount_usd: -5 }, { agent: 'Courier', rule: 'perTxLimit', amount_usd: '30' }, { agent: 'Courier', rule: 'perTxLimit', amount_usd: 1e7 },
    { agent: 'Courier', rule: 'hours', hours_from: '9', hours_to: '18:00' }, { agent: 'Courier', rule: 'hours', hours_from: '10:00', hours_to: '10:00' }, { agent: 'Courier', rule: 'swapTokens', tokens: ['<script>'] },
    { agent: 'Courier', rule: 'allowlist', tokens: [] }, { agent: 'Courier', rule: 'template', template: 'yolo' }, { agent: '0x' + 'ab'.repeat(20), rule: 'paused', paused: true },
    { agent: 'Courier', rule: 'paused', paused: true, address: '0x' + '1'.repeat(40) }, { agent: 'Courier', rule: 'paused' }, null, []])
    assert.equal(v(bad), null, JSON.stringify(bad));
  assert.deepEqual(V5.validateStopAll({}), { type: 'stop_all' }); assert.equal(V5.validateStopAll({ all: true }), null);
  const out = readResponse(reply('', 'tool_calls', { tool_calls: [{ id: 'r', type: 'function', function: { name: 'propose_rail_change', arguments: '{"agent":"Courier","rule":"perTxLimit","amount_usd":30}' } }] }), false);
  assert.deepEqual(out, { text: 'Here is a before → after card. The rails change only when you press Apply.', proposal: { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 30 } });
  assert.deepEqual(readResponse(reply('', 'tool_calls', { tool_calls: [{ id: 's', type: 'function', function: { name: 'propose_stop_all', arguments: '' } }] }), true).proposal, { type: 'stop_all' });
});
await t('v5 views show_rail_simulation and show_refusal_explain: strict, camelCase out, no addresses', async () => {
  assert.deepEqual(validateView('show_rail_simulation', { agent: 'Courier', kind: 'pay', amount: 30, recipient: 'unknown' }), { type: 'show_rail_simulation', agent: 'Courier', kind: 'pay', amount: 30, hasSource: true, recipient: 'unknown' });
  assert.deepEqual(validateView('show_rail_simulation', { agent: 'Courier', kind: 'swap', amount: 10, from: 'usdc', to: 'ETH', chain: 'sepolia', has_source: false }), { type: 'show_rail_simulation', agent: 'Courier', kind: 'swap', amount: 10, hasSource: false, chain: 'sepolia', from: 'USDC', to: 'ETH' });
  assert.equal(validateView('show_rail_simulation', { agent: 'Courier', kind: 'pay', amount: 30, recipient: 'contact' }), null, 'contact needs a name');
  assert.equal(validateView('show_rail_simulation', { agent: 'Courier', kind: 'pay', amount: 30, to_address: '0x' + '1'.repeat(40) }), null, 'no addresses');
  assert.equal(validateView('show_rail_simulation', { agent: 'Courier', kind: 'pay', amount: '30' }), null);
  assert.deepEqual(validateView('show_refusal_explain', { agent: 'Courier', code: 'PER_TX_LIMIT', amount: 35 }), { type: 'show_refusal_explain', code: 'PER_TX_LIMIT', agent: 'Courier', amount: 35 });
  assert.equal(validateView('show_refusal_explain', { code: 'DROP_TABLE' }), null);
  assert.ok(VIEW_TOOLS.some(x => x.name === 'show_rail_simulation') && VIEW_TOOLS.some(x => x.name === 'show_refusal_explain'));
  assert.match(SYSTEM_PROMPT, /propose_rail_change/); assert.match(SYSTEM_PROMPT, /show_rail_simulation/); assert.match(SYSTEM_PROMPT, /propose_stop_all/); assert.ok(!/there is no tool for it/.test(SYSTEM_PROMPT));
});
await t('v5 stream stages: {t:"stage"} by real tool calls and the first text, before the deltas; no stages without events', async () => {
  const Sx = await up({ createStream: async function* () {
    yield chunk({ tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'show_activity', arguments: '{"scope":"all"}' } }] });
    yield chunk({ tool_calls: [{ index: 1, id: 'b', type: 'function', function: { name: 'propose_rail_change', arguments: '{"agent":"Courier","rule":"perTxLimit","amount_usd":30}' } }] });
    yield chunk({ content: 'Here ' }); yield chunk({ content: 'it is.' }); yield chunk({}, 'tool_calls'); } });
  const l = await ndjsonAll(await Sx.post(msg('why was Courier refused and raise its limit to 30', { stream: true })));
  assert.deepEqual(l.filter(x => x.t === 'stage').map(x => x.stage), ['history', 'rails', 'writing']);
  assert.ok(l.findIndex(x => x.t === 'stage' && x.stage === 'writing') < l.findIndex(x => x.t === 'delta'), 'writing before the first delta');
  assert.deepEqual(l[l.length - 1].proposal, { type: 'rail', agent: 'Courier', rule: 'perTxLimit', value: 30 });
  await Sx.close();
  const S2 = await up({ create: async () => reply('') });
  const l2 = await ndjsonAll(await S2.post(msg('x', { stream: true })));
  assert.deepEqual(l2.filter(x => x.t === 'stage'), [], 'no events -> no stages (the wallet shows one step: Thinking…)'); await S2.close();
});
await t('v5 two models: CHAT_MODEL_FAST for short simple questions, CHAT_MODEL for advice and rails; without FAST everything stays on CHAT_MODEL', async () => {
  assert.deepEqual(V5.pickModel('what is a contact?', { CHAT_MODEL: 'big' }), { model: 'big', tier: 'main' });
  assert.deepEqual(V5.pickModel('what is a contact?', { CHAT_MODEL: 'big', CHAT_MODEL_FAST: 'small' }), { model: 'small', tier: 'fast' });
  for (const q of ['should I approve it?', 'почему отказ?', 'raise the limit of Courier', 'что будет, если Courier заплатит 30', 'x'.repeat(200)]) assert.equal(V5.pickModel(q, { CHAT_MODEL_FAST: 'small' }).tier, 'main', q);
  const seenM = []; const Sx = await up({ env: { ALLOWED_ORIGINS: ORIGIN, CHAT_MODEL: 'big', CHAT_MODEL_FAST: 'small' }, create: async p => { seenM.push(p.model); return reply('ok'); } });
  await Sx.post(msg('what is a contact?')); await Sx.post(msg('should I approve the request from Courier?'));
  assert.deepEqual(seenM, ['small', 'big']); assert.equal((await (await fetch(Sx.base + '/health')).json()).fast, true);
  assert.ok(Sx.logs.some(x => /model fast/.test(x)) && !Sx.logs.some(x => /contact\?/.test(x)), 'tier in the log, never the text');
  await Sx.close();
});
await t('v5 context: agent hours, template and swap coins; approval kind and first_time as words; still no addresses', async () => {
  const c = cleanContext({ chain: 'base-sepolia', agents: [{ name: 'Courier', hours: { from: '09:00', to: '18:00' }, template: 'open', swapTokens: ['ETH', '<x>'], allowlist: [{ address: '0x' + '3'.repeat(40) }] }],
    approvals: [{ id: 'ap-1', agent: 'Courier', type: 'pay', amount: 5, asset: 'USDC', recipient: '0x' + '4'.repeat(40), kind: 'approve_unlimited', firstTime: true }, { id: 'ap-2', agent: 'Courier', type: 'pay', amount: 5, kind: 'nuke' }] });
  assert.deepEqual(c.agents[0].hours, { from: '09:00', to: '18:00' }); assert.equal(c.agents[0].template, 'open'); assert.deepEqual(c.agents[0].swapTokens, ['ETH']);
  assert.equal(c.approvals[0].kind, 'approve_unlimited'); assert.equal(c.approvals[0].firstTime, true); assert.equal(c.approvals[0].recipient, 'unknown address'); assert.equal(c.approvals[1].kind, 'transfer');
  const b = contextBlock(c); assert.match(b, /hours 09:00-18:00; template open; swap coins ETH/); assert.match(b, /kind approve_unlimited; recipient: unknown address; first_time/); assert.ok(!/0x[0-9a-f]{6}/i.test(b), b);
});

await t('audit 04: the prompt does not claim test networks only; wallet capabilities vs chat cards are separate; chains match the extension', async () => {
  assert.ok(!/test networks? only|only (on )?test networks|testnets? only|runs on test networks/i.test(SYSTEM_PROMPT), 'no testnet-only claim');
  assert.match(SYSTEM_PROMPT, /REAL funds/); assert.match(SYSTEM_PROMPT, /Bitcoin, Solana, Tron and Stellar/); assert.match(SYSTEM_PROMPT, /Agents pay and swap on EVM networks only/);
  assert.match(SYSTEM_PROMPT, /What the chat itself may propose as a card/); assert.match(SYSTEM_PROMPT, /moves real funds/);
  for (const id of CHAINS) assert.ok(SYSTEM_PROMPT.includes(id), 'prompt lists card chain ' + id);
  assert.ok(!/in development/i.test(KNOWLEDGE_MD.split('\n').find(l => /^- Status/.test(l)) || ''), 'knowledge status line updated');
  assert.match(KNOWLEDGE_MD, /move real funds|real funds/);
  let ext = null; try { ext = await import('../../extension/src/core/chains.js'); } catch (e) { /* proxy deployed alone */ }
  if (ext) { assert.deepEqual(CHAINS, ext.CHAINS.map(c => c.id), 'proxy card chains = extension live EVM chains'); assert.deepEqual(TESTNET_CHAINS, ext.CHAINS.filter(c => c.testnet).map(c => c.id)); }
  assert.match(contextBlock(cleanContext({ chain: 'ethereum' })), /network: ethereum \(mainnet, real funds\)/);
  assert.match(contextBlock(cleanContext({ chain: 'sepolia' })), /network: sepolia \(test network, test coins\)/);
  assert.equal(MAINNET_CHAINS.length, 15);
});

await t('audit 05: global budget — concurrency cap -> 503 busy at once; per-minute and per-day caps -> 429 with Retry-After; slots are released', async () => {
  assert.deepEqual(globalLimits({}), { concurrent: 8, perMinute: 120, perDay: 5000 });
  assert.deepEqual(globalLimits({ CHAT_MAX_CONCURRENT: '2', CHAT_GLOBAL_PER_MINUTE: '3', CHAT_GLOBAL_PER_DAY: 'x' }), { concurrent: 2, perMinute: 3, perDay: 5000 });
  let release = []; const calls = { n: 0 };
  const H = await up({ env: { ALLOWED_ORIGINS: ORIGIN, CHAT_MAX_CONCURRENT: '2', CHAT_GLOBAL_PER_MINUTE: '4', CHAT_GLOBAL_PER_DAY: '5' }, create: async () => { calls.n++; await new Promise(r => release.push(r)); return reply('ok'); } });
  const ips = ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4', '10.0.0.5', '10.0.0.6'];
  const p1 = H.post(msg('a')), p2 = H.post(msg('b'));
  while (calls.n < 2) await new Promise(r => setTimeout(r, 5));
  const busy = await H.post(msg('c')); assert.equal(busy.status, 503); assert.equal((await busy.json()).error, 'busy'); assert.equal(calls.n, 2, 'no upstream call when busy');
  release.forEach(r => r()); release = []; assert.equal((await p1).status, 200); assert.equal((await p2).status, 200);
  assert.equal(H.srv.budget().active, 0, 'slots released');
  const p3 = H.post(msg('d')), p4 = H.post(msg('e')); while (calls.n < 4) await new Promise(r => setTimeout(r, 5)); release.forEach(r => r()); release = []; await p3; await p4;
  const m = await H.post(msg('f')); assert.equal(m.status, 429); const mj = await m.json(); assert.equal(mj.error, 'global_rate_limited'); assert.ok(Number(m.headers.get('retry-after')) >= 1);
  assert.equal(calls.n, 4); void ips;
  await H.close();
  // a day: our own clock, a minute passes, but the daily limit stays
  let t0 = Date.UTC(2026, 10, 29, 23, 0, 0); const D = await up({ now: () => t0, env: { ALLOWED_ORIGINS: ORIGIN, CHAT_GLOBAL_PER_DAY: '2' }, create: async () => reply('ok') });
  assert.equal((await D.post(msg('a'))).status, 200); t0 += 61000; assert.equal((await D.post(msg('b'))).status, 200); t0 += 61000;
  const d = await D.post(msg('c')); assert.equal(d.status, 429); assert.equal((await d.json()).error, 'daily_budget'); const ra = Number(d.headers.get('retry-after')); assert.ok(ra > 0 && ra <= 3600, String(ra));
  t0 += 3600000; assert.equal((await D.post(msg('d'))).status, 200, 'new UTC day');
  await D.close();
  // stream: the slot is freed even on an error mid-stream
  const F = await up({ env: { ALLOWED_ORIGINS: ORIGIN, CHAT_MAX_CONCURRENT: '1' }, createStream: async function* () { yield { choices: [{ index: 0, delta: { content: 'hi' } }] }; throw new UpstreamError(502, false); } });
  const sr = await F.post(msg('s', { stream: true })); await sr.text(); assert.equal(F.srv.budget().active, 0);
  assert.equal((await F.post(msg('s2', { stream: true }))).status, 200, 'the next stream gets the slot');
  await F.close();
});

await t('audit 05: TRUST_PROXY takes the right-most X-Forwarded-For hop (left parts are client-controlled); off -> socket address; single-value header option', () => {
  const rq = (xff, extra) => ({ socket: { remoteAddress: '127.0.0.1' }, headers: { ...(xff != null ? { 'x-forwarded-for': xff } : {}), ...(extra || {}) } });
  assert.equal(clientIp(rq('6.6.6.6, 1.2.3.4'), {}), '127.0.0.1', 'TRUST_PROXY off: header ignored');
  assert.equal(clientIp(rq('6.6.6.6, 1.2.3.4'), { TRUST_PROXY: '1' }), '1.2.3.4', 'spoofed left part ignored');
  assert.equal(clientIp(rq('6.6.6.6, 1.2.3.4, 172.16.0.2'), { TRUST_PROXY: '2' }), '1.2.3.4', 'two trusted hops');
  assert.equal(clientIp(rq(null), { TRUST_PROXY: '1' }), '127.0.0.1');
  assert.equal(clientIp(rq('6.6.6.6', { 'x-real-ip': '1.2.3.4' }), { TRUST_PROXY: '1', TRUST_PROXY_HEADER: 'X-Real-IP' }), '1.2.3.4');
  assert.equal(clientIp(rq('6.6.6.6, 1.2.3.4'), {}, true), '1.2.3.4', 'opts.trustProxy = 1 hop');
});

await t('chathelp: show_guide and show_agent_demo views (validator, tool list, default text); knowledge names the guide, the simulation and the newest screens', async () => {
  const { GUIDE_TOPICS, TOOLS } = await import('./server.mjs');
  for (const topic of GUIDE_TOPICS) assert.deepEqual(validateView('show_guide', { topic }), { type: 'show_guide', topic });
  assert.equal(validateView('show_guide', { topic: 'casino' }), null); assert.equal(validateView('show_guide', { topic: 'agents', x: 1 }), null);
  assert.deepEqual(validateView('show_agent_demo', {}), { type: 'show_agent_demo' });
  assert.deepEqual(validateView('show_agent_demo', { daily_line: 50, per_payment: 20, ask_above: 5.555 }), { type: 'show_agent_demo', dailyLine: 50, perTxLimit: 20, approveAbove: 5.56 });
  for (const bad of [{ daily_line: 0 }, { daily_line: -5 }, { per_payment: '10' }, { ask_above: 1e9 }, { agent: 'Courier' }]) assert.equal(validateView('show_agent_demo', bad), null, JSON.stringify(bad));
  const names = TOOLS.map(x => x.name); assert.ok(names.includes('show_guide') && names.includes('show_agent_demo'));
  assert.match(SYSTEM_PROMPT, /show_guide/); assert.match(SYSTEM_PROMPT, /show_agent_demo/);
  for (const re of [/Watch a test agent/, /nothing is sent/i, /Help guide/, /Token page/, /Status bar/, /Received/, /Refresh balances/]) assert.match(KNOWLEDGE_MD, re);
  assert.ok(!/Coffee bot[^\n]*\$15/.test(KNOWLEDGE_MD), 'the simulation text matches the engine (no $15 daily-line step)');
});
console.log(''); console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
