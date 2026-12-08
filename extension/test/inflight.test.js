// Audit 01/02: the send outcome is tied to the signature hash. A fake network with a pool keyed by hash, 'pending' / 'latest' counters,
// lookup by hash and controlled failures. We check: no second nonce on an unknown outcome, retries only with the same bytes,
// PENDING_UNKNOWN until settled, lines / history / receipts for the three outcomes (sent / not sent / unknown).  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, keccak256, parseUnits, parseEther } from 'viem';
import { createEngine, makeFailover } from '../src/core/engine.js';

const PHRASE = 'test test test test test test test test test test test junk';
const ADDR0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const PW = 'correct horse 1';
const PEER = '0x' + 'ab'.repeat(20);
const viemLike = (name, code, shortMessage, details) => Object.assign(new Error(shortMessage + (details ? '\n\nDetails: ' + details : '')), { name, code, shortMessage, details });

function mem() { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; }
// mode: queue of eth_sendRawTransaction behaviours: ok | net (drop, not accepted) | acceptNet (accepted, answer lost) | known | low (nonce too low, nonce NOT taken) | consumed (nonce taken by another transaction) | funds
function fakeNet() {
  const net = { eth: {}, usdc: {}, pool: new Map(), mode: [], attempts: [], pending: 0, latest: 0, lookupFail: false, mined: new Set() };
  const accept = raw => { const h = keccak256(raw); if (!net.pool.has(h)) { net.pool.set(h, parseTransaction(raw)); net.pending++; } return h; };
  const rpc = c => ({
    getChainId: async () => c.chainId,
    getBalance: async ({ address }) => net.eth[c.id + address.toLowerCase()] ?? 0n,
    readContract: async ({ args }) => net.usdc[c.id + String(args[0]).toLowerCase()] ?? 0n,
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }),
    estimateGas: async ({ data }) => (data ? 60000n : 21000n),
    getTransactionCount: async ({ blockTag }) => (blockTag === 'latest' ? net.latest : net.pending),
    sendRawTransaction: async ({ serializedTransaction: raw }) => {
      net.attempts.push(raw); const b = net.mode.shift() || net.dflt || 'ok';
      if (b === 'net') throw viemLike('HttpRequestError', undefined, 'HTTP request failed.', 'fetch failed');
      if (b === 'acceptNet') { accept(raw); throw viemLike('TimeoutError', undefined, 'The request took too long to respond.', 'timed out'); }
      if (b === 'known') throw viemLike('RpcRequestError', -32000, 'RPC Request failed.', 'already known');
      if (b === 'low') throw viemLike('NonceTooLowError', undefined, 'Nonce provided for the transaction is lower than the next one.', 'nonce too low');
      if (b === 'consumed') { net.latest = net.pending = net.pending + 1; throw viemLike('NonceTooLowError', undefined, 'Nonce provided for the transaction is lower than the next one.', 'nonce too low'); }
      if (b === 'funds') throw viemLike('TransactionRejectedRpcError', -32003, 'Transaction creation failed.', 'insufficient funds for gas * price + value');
      return accept(raw);
    },
    getTransaction: async ({ hash }) => { if (net.lookupFail) throw viemLike('HttpRequestError', undefined, 'HTTP request failed.', 'fetch failed'); if (net.pool.has(hash)) return { hash }; throw Object.assign(new Error('Transaction with hash "' + hash + '" could not be found.'), { name: 'TransactionNotFoundError' }); },
    waitForTransactionReceipt: ({ hash }) => new Promise(r => { if (net.mined.has(hash)) r({ status: 'success', blockNumber: 7n }); }),   // into a block only on the test's command
    getTransactionReceipt: async ({ hash }) => (net.mined.has(hash) ? { status: 'success' } : null)
  });
  return { net, rpc };
}
async function setup() {
  const store = mem(), session = mem(), { net, rpc } = fakeNet(); let t = 1_764_000_000_000;
  const mk = () => createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000, sendRetryMs: 0, rebroadcastMs: 0 });
  const E = mk(); await E.importVault(PHRASE, PW);
  net.eth['base-sepolia' + ADDR0.toLowerCase()] = parseEther('1'); net.usdc['base-sepolia' + ADDR0.toLowerCase()] = parseUnits('100', 6);
  return { E, mk, store, net, clock: { add: ms => { t += ms; } } };
}
const nonces = net => net.attempts.map(r => parseTransaction(r).nonce);
const sendEth = async (E, amount = 0.01) => E.transferExecute((await E.transferQuote({ chain: 'base-sepolia', asset: 'ETH', to: PEER, amount })).id);
async function agentOf(E) { return (await E.createAgent({ name: 'ferry', dailyLine: 50, approveAbove: 20, chains: ['base-sepolia'], allowlist: [{ chain: 'base-sepolia', address: PEER, label: 'feed' }] })).id; }
const pay = (E, id, x = {}) => E.agentPropose({ agentId: id, chain: 'base-sepolia', asset: 'USDC', amount: 5, to: PEER, source: 'price feed', what: 'data', ...x });
const spent = async E => (await E.listAgents())[0].spentToday;

test('failover: "nonce too low" on the backup is NOT taken as sent (no local hash); "already known" still is', async () => {
  const C = { id: 'base-sepolia', name: 'Base Sepolia', chainId: 84532, rpc: 'https://main.example', rpcFallback: ['https://backup.example'] };
  let backup = 'low';
  const f = async (url, init) => {
    if (url.includes('main')) return new Promise((res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    const body = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: backup === 'low' ? 'nonce too low' : 'already known' } }) };
  };
  const raw = '0x02f86b' + '00'.repeat(60);
  const fo = makeFailover(C, { fetch: f, timeoutMs: 20 });
  await assert.rejects(fo.request({ method: 'eth_sendRawTransaction', params: [raw] }), e => /nonce too low/.test(e.message) && e.sentElsewhere === true);
  backup = 'known'; fo.state.active = 0;
  assert.equal(await fo.request({ method: 'eth_sendRawTransaction', params: [raw] }), keccak256(raw));
});

test('owner send: lookup fails after "nonce too low" -> UNCERTAIN with the hash, one signature only, activity "unknown"', async () => {
  const { E, net, store } = await setup();
  net.mode = ['low']; net.lookupFail = true;
  const r = await sendEth(E);
  assert.equal(r.ok, false); assert.equal(r.code, 'UNCERTAIN'); assert.match(r.message, /did not confirm whether it was sent/); assert.doesNotMatch(r.message, /Nothing was sent/);
  assert.match(r.hash, /^0x[0-9a-f]{64}$/); assert.equal(r.hash, keccak256(net.attempts[0]));
  assert.deepEqual(nonces(net), [0], 'no second signature with a new nonce');
  const act = (await E.getActivity())[0]; assert.equal(act.status, 'unknown'); assert.equal(act.hash, r.hash);
  const fl = store.m.get('tm.inflight'); assert.equal(fl.length, 1); assert.equal(fl[0].hash, r.hash); assert.equal(fl[0].nonce, 0); assert.equal(fl[0].raw, net.attempts[0]);
});

test('owner send: network error on broadcast -> the same bytes are resent; all fail -> UNCERTAIN, never "Nothing was sent"', async () => {
  const { E, net } = await setup();
  net.mode = ['net', 'net', 'net'];
  const r = await sendEth(E);
  assert.equal(r.code, 'UNCERTAIN'); assert.equal(net.attempts.length, 3);
  assert.ok(net.attempts.every(x => x === net.attempts[0]), 'identical signed bytes every time');
  // accepted but the answer was lost: a retry of the same bytes answers "already known" -> sent, one transfer
  const T = await setup(); T.net.mode = ['acceptNet', 'known'];
  const r2 = await sendEth(T.E); assert.equal(r2.ok, true); assert.equal(r2.hash, keccak256(T.net.attempts[0])); assert.equal(T.net.pool.size, 1);
  assert.deepEqual(T.store.m.get('tm.inflight'), []);
});

test('PENDING_UNKNOWN: the next send is blocked until the first is reconciled; reconciliation resends the SAME bytes', async () => {
  const { E, net, store } = await setup();
  net.mode = ['net', 'net', 'net'];
  const r = await sendEth(E); assert.equal(r.code, 'UNCERTAIN');
  net.mode = ['net'];                                                        // settle: lookup "not found", a retry of the same bytes again without an answer
  const b = await sendEth(E); assert.equal(b.code, 'PENDING_UNKNOWN'); assert.match(b.message, /Nothing new was signed/);
  assert.equal(net.attempts.length, 4); assert.ok(net.attempts.every(x => x === net.attempts[0]), 'only the first signed bytes, no new nonce');
  // settle on the spot: the retry is accepted -> the first is sent, the second goes with the next nonce
  const c = await sendEth(E); assert.equal(c.ok, true);
  assert.deepEqual([...new Set(nonces(net))], [0, 1]); assert.equal(net.pool.size, 2);
  const acts = await E.getActivity(); assert.equal(acts.find(a => a.hash === r.hash).status, 'pending', 'unknown -> pending once found');
  assert.deepEqual(store.m.get('tm.inflight'), []);
});

test('restart: the in-flight record survives the service worker; a new engine blocks and reconciles from storage', async () => {
  const { E, mk, net } = await setup();
  net.mode = ['net', 'net', 'net']; const r = await sendEth(E); assert.equal(r.code, 'UNCERTAIN');
  const E2 = mk(); net.mode = ['net'];
  assert.equal((await sendEth(E2)).code, 'PENDING_UNKNOWN');
  net.mode = ['known']; assert.equal((await sendEth(E2)).ok, true);
});

test('definitive: nonce taken by another transaction (lookup OK, latest > ours) -> NOT_SENT, one fresh-nonce retry allowed', async () => {
  const { E, net, store } = await setup();
  net.mode = ['consumed'];
  const r = await sendEth(E); assert.equal(r.ok, true);
  assert.deepEqual(nonces(net), [0, 1], 'one retry with the next nonce'); assert.equal(net.pool.size, 1);
  net.mode = ['consumed', 'consumed'];
  const r2 = await sendEth(E); assert.equal(r2.code, 'NONCE'); assert.match(r2.message, /Nothing was sent/);
  assert.deepEqual(store.m.get('tm.inflight'), []);
  // nonce NOT taken (latest = ours) and ours is absent: that is no proof -> UNCERTAIN, no second signature
  const T = await setup(); T.net.mode = ['low'];
  const u = await sendEth(T.E); assert.equal(u.code, 'UNCERTAIN'); assert.deepEqual(nonces(T.net), [0]);
});

test('definitive refusal before any network error -> NOT_SENT ("Nothing was sent"), nothing in flight, no history', async () => {
  const { E, net, store } = await setup();
  net.mode = ['funds'];
  const r = await sendEth(E); assert.equal(r.code, 'FUNDS'); assert.match(r.message, /Nothing was sent/);
  assert.deepEqual(store.m.get('tm.inflight'), []); assert.equal((await E.getActivity()).filter(a => a.kind === 'send').length, 0);
  // a refusal after a connection failure proves nothing (the first attempt may have arrived) -> UNCERTAIN
  const T = await setup(); T.net.mode = ['net', 'funds'];
  assert.equal((await sendEth(T.E)).code, 'UNCERTAIN');
});

test('agent pay, three outcomes: sent counts; not sent counts nothing; unknown counts at once and is reverted when the nonce is taken by another tx', async () => {
  const { E, net, store, clock } = await setup(); const id = await agentOf(E);
  // sent
  const ok = await pay(E, id); assert.equal(ok.verdict, 'allowed'); assert.equal(await spent(E), 5);
  // not sent (definitive)
  net.mode = ['funds']; const no = await pay(E, id); assert.equal(no.code, 'FUNDS'); assert.equal(await spent(E), 5); assert.equal((await E.listReceipts(id)).length, 1);
  // unknown
  net.mode = ['net', 'net', 'net']; net.dflt = 'net';                         // the node is silent until the test says otherwise (getActivity settles too)
  const u = await pay(E, id); assert.equal(u.ok, false); assert.equal(u.code, 'UNCERTAIN'); assert.equal(u.verdict, undefined);
  assert.match(u.hash, /^0x[0-9a-f]{64}$/); assert.ok(u.receiptId);
  assert.equal(await spent(E), 10, 'counted against the line right away (safe direction)');
  const rc = (await E.listReceipts(id)).find(x => x.hash === u.hash); assert.equal(rc.status, 'unknown');
  assert.equal((await E.getActivity()).find(a => a.hash === u.hash).status, 'unknown');
  // not settled yet: the next payment is PENDING_UNKNOWN, nothing signed
  net.mode = ['net']; const before = net.attempts.length;
  const b = await pay(E, id); assert.equal(b.code, 'PENDING_UNKNOWN'); assert.ok(net.attempts.length > before); assert.ok(net.attempts.slice(before).every(x => x === net.attempts[before - 1]), 'only the old bytes were resent');
  assert.equal(await spent(E), 10, 'a blocked payment counts nothing');
  // settle: nonce taken by another transaction -> not sent: line, receipt and history are given back
  net.mode = ['consumed']; net.dflt = null; clock.add(21000);
  const after = await pay(E, id); assert.equal(after.verdict, 'allowed', JSON.stringify(after));
  assert.equal(await spent(E), 10, '5 sent + 5 reverted-and-re-paid');
  assert.equal((await E.listReceipts(id)).find(x => x.hash === u.hash).status, 'failed');
  assert.equal((await E.getActivity()).find(a => a.hash === u.hash).status, 'failed');
  assert.deepEqual(store.m.get('tm.inflight'), []);
  const rep = await E.agentReport(id); assert.equal(rep.total7, 10, 'a failed receipt is not counted as paid'); assert.equal((await E.agentPnl(id)).paidUsd, 10);
});

test('agent pay unknown -> reconciled as sent: line stays counted, receipt and activity become normal', async () => {
  const { E, net } = await setup(); const id = await agentOf(E);
  net.mode = ['net', 'net', 'net']; const u = await pay(E, id); assert.equal(u.code, 'UNCERTAIN'); assert.equal(await spent(E), 5);
  net.mode = ['known']; const r = await pay(E, id, { amount: 1 }); assert.equal(r.verdict, 'allowed');
  assert.equal(await spent(E), 6);
  assert.equal((await E.listReceipts(id)).find(x => x.hash === u.hash).status, undefined);
  assert.equal((await E.getActivity()).find(a => a.hash === u.hash).status, 'pending');
});

test('approval: unknown outcome marks the request "unknown" (not cancelled); mined -> approved', async () => {
  const { E, net } = await setup(); const id = await agentOf(E);
  const w = await pay(E, id, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  const steps = []; E.on('txstep', d => steps.push(d.step));
  net.mode = ['net', 'net', 'net'];
  const r = await E.approve(w.approvalId); assert.equal(r.code, 'UNCERTAIN'); assert.ok(r.hash);
  assert.equal((await E.listApprovals()).find(x => x.id === w.approvalId).status, 'unknown');
  assert.ok(steps.includes('unknown') && !steps.includes('broadcast'), 'the UI track gets "unknown", not "sent"');
  assert.equal(await spent(E), 25);
  net.pool.set(r.hash, {}); net.mined.add(r.hash); net.mode = ['known'];
  assert.equal((await pay(E, id, { amount: 1 })).verdict, 'allowed');      // settle before the next send: found by hash
  assert.equal((await E.listApprovals()).find(x => x.id === w.approvalId).status, 'approved');
  assert.equal(await spent(E), 26);
});

test('approval: PENDING_UNKNOWN keeps the request waiting (nothing signed)', async () => {
  const { E, net } = await setup(); const id = await agentOf(E);
  net.mode = ['net', 'net', 'net']; assert.equal((await pay(E, id)).code, 'UNCERTAIN');
  const w = await pay(E, id, { amount: 25 }); assert.equal(w.verdict, 'needs_approval');
  net.mode = ['net']; const n = net.attempts.length;
  const r = await E.approve(w.approvalId); assert.equal(r.code, 'PENDING_UNKNOWN');
  assert.equal((await E.listApprovals()).find(x => x.id === w.approvalId).status, 'pending');
  assert.equal(net.attempts.length, n + 1); assert.equal(net.attempts.at(-1), net.attempts[0], 'only the old bytes were resent');
  assert.equal(await spent(E), 5);
  net.mode = ['known']; assert.ok((await E.approve(w.approvalId)).ok); assert.equal(await spent(E), 30);
});

test('plan step with an unknown outcome: budget and line counted, history "unknown"; nonce taken by another tx -> step and budget returned', async () => {
  const { E, net, clock } = await setup(); const id = await agentOf(E), SITE = 'https://bot.example';
  await E.allowSite(SITE); const c = await E.siteConnect(SITE, { name: 'bot' }); assert.ok((await E.approveConnect(c.requestId, { agentId: id })).ok);
  const p = await E.sitePlan(SITE, { type: 'recurring_payment', params: { chain: 'base-sepolia', to: PEER, amount: 5 }, schedule: { everySec: 3600 }, budget: 30, source: 'invoice', what: 'API plan' });
  assert.equal(p.verdict, 'needs_approval'); assert.ok((await E.approvePlan(p.planId)).ok);
  net.mode = ['net', 'net', 'net']; net.dflt = 'net';
  await E._tradeTick();
  let pl = (await E.listPlans()).find(x => x.id === p.planId);
  assert.equal(pl.spent, 5); assert.equal(pl.runs, 1); assert.equal(pl.history[0].status, 'unknown'); assert.equal(await spent(E), 5);
  // the next step waits (PENDING_UNKNOWN), nothing signed and nothing counted
  clock.add(3600001); await E.unlock(PW); const n = new Set(net.attempts).size; await E._tradeTick();
  pl = (await E.listPlans()).find(x => x.id === p.planId); assert.equal(pl.spent, 5); assert.equal(new Set(net.attempts).size, n, 'no new signature');
  assert.equal(pl.history[0].code, 'PENDING_UNKNOWN');
  // settle: nonce taken by another transaction -> the step and budget are given back, the next step runs
  net.dflt = null; net.mode = ['consumed']; clock.add(21000);
  await E._tradeTick();
  pl = (await E.listPlans()).find(x => x.id === p.planId);
  assert.ok(pl.history.some(h => h.status === 'failed'), 'the unknown step is now failed');
  assert.equal(pl.spent, 5, 'reverted 5, then the next step paid 5'); assert.equal(pl.runs, 1); assert.equal(await spent(E), 5);
});
