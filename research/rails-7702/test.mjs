// Local EVM tests (ethereumjs, hardfork Prague, real EIP-7702 type-4 transactions). No network, no money.
// The owner's EOA delegates to TideRails; an agent key pays through it; every rail that says no is a reverted transaction.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createVM, runTx } from '@ethereumjs/vm';
import { Common, Hardfork, Mainnet } from '@ethereumjs/common';
import { createLegacyTx, createEOACode7702Tx } from '@ethereumjs/tx';
import { createAccount, createAddressFromPrivateKey, hexToBytes, bytesToHex, eoaCode7702SignAuthorization } from '@ethereumjs/util';
import { createBlock } from '@ethereumjs/block';
import { encodeFunctionData, decodeFunctionResult, decodeErrorResult, parseUnits } from 'viem';

const load = n => JSON.parse(fs.readFileSync(new URL('./build/' + n + '.json', import.meta.url), 'utf8'));
const RAILS = load('TideRails'), USDC = load('MockUSDC');
const common = new Common({ chain: Mainnet, hardfork: Hardfork.Prague });
const vm = await createVM({ common });
const key = n => hexToBytes('0x' + String(n).repeat(64).slice(0, 64));
const OWNER = key(1), AGENT = key(2), DEPLOYER = key(3), STRANGER = key(4);
const addr = k => createAddressFromPrivateKey(k);
const SHOP = '0x' + '5b'.repeat(20), OTHER = '0x' + '6c'.repeat(20);
for (const k of [OWNER, AGENT, DEPLOYER, STRANGER]) await vm.stateManager.putAccount(addr(k), createAccount({ nonce: 0n, balance: 10n ** 20n }));
let ts = 1_765_000_000n, num = 1n;
const block = () => createBlock({ header: { timestamp: ts, number: num++, gasLimit: 30_000_000n, baseFeePerGas: 7n } }, { common });
const nonceOf = async k => (await vm.stateManager.getAccount(addr(k))).nonce;
async function send(k, to, data, extra = {}) {
  const tx = (extra.auth ? createEOACode7702Tx : createLegacyTx)({ nonce: await nonceOf(k), gasLimit: 2_000_000n, ...(extra.auth ? { maxFeePerGas: 100n, maxPriorityFeePerGas: 1n, authorizationList: extra.auth, chainId: 1n } : { gasPrice: 100n }), to, data, value: 0n }, { common }).sign(k);
  const r = await runTx(vm, { tx, block: block(), skipHardForkValidation: true });
  return { ok: !r.execResult.exceptionError, ret: bytesToHex(r.execResult.returnValue), created: r.createdAddress && r.createdAddress.toString(), logs: r.receipt.logs, gas: r.totalGasSpent };
}
const err = r => { try { return decodeErrorResult({ abi: RAILS.abi, data: r.ret }).errorName; } catch (e) { return 'raw:' + r.ret; } };
const call = async (to, abi, fn, args) => { const r = await vm.evm.runCall({ to: (await import('@ethereumjs/util')).createAddressFromString(to), data: hexToBytes(encodeFunctionData({ abi, functionName: fn, args })), gasLimit: 1_000_000n }); return decodeFunctionResult({ abi, functionName: fn, data: bytesToHex(r.execResult.returnValue) }); };
let pass = 0, fail = 0; const GAS = {};
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n  ' + (e && e.message)); } };

const railsAddr = (await send(DEPLOYER, undefined, RAILS.bytecode)).created, usdcAddr = (await send(DEPLOYER, undefined, USDC.bytecode)).created;
const owner = addr(OWNER).toString(), agent = addr(AGENT).toString();
const U = n => parseUnits(String(n), 6);
await send(DEPLOYER, usdcAddr, encodeFunctionData({ abi: USDC.abi, functionName: 'mint', args: [owner, U(100)] }));
const R = (fn, args) => encodeFunctionData({ abi: RAILS.abi, functionName: fn, args });
const bal = async a => call(usdcAddr, USDC.abi, 'balanceOf', [a]);

await t('delegation: the owner signs an EIP-7702 authorization and sets an agent in the same type-4 transaction', async () => {
  const n = await nonceOf(OWNER);
  const auth = eoaCode7702SignAuthorization({ chainId: '0x1', address: railsAddr, nonce: '0x' + (n + 1n).toString(16) }, OWNER);   // sender = authority: nonce + 1
  const r = await send(OWNER, owner, R('setAgent', [agent, usdcAddr, U(50), U(20), [SHOP]]), { auth: [auth] });
  assert.ok(r.ok, err(r)); GAS.delegateAndSet = r.gas;
  const code = await vm.stateManager.getCode(addr(OWNER)); assert.equal(bytesToHex(code), '0xef0100' + railsAddr.slice(2).toLowerCase(), 'the EOA now points at TideRails');
  const [a] = await call(owner, RAILS.abi, 'agentOf', [agent]); assert.equal(a.dailyLine, U(50)); assert.equal(a.perTx, U(20));
});
await t('pay below the rails: tokens move from the owner EOA, Paid event emitted', async () => {
  const r = await send(AGENT, owner, R('pay', [SHOP, U(15)])); assert.ok(r.ok, err(r)); GAS.pay = r.gas;
  assert.equal(await bal(SHOP), U(15)); assert.equal(await bal(owner), U(85)); assert.ok(r.logs.length >= 2);
});
await t('refusals are reverted transactions with a named error: per payment, daily line, unknown address', async () => {
  let r = await send(AGENT, owner, R('pay', [SHOP, U(21)])); assert.equal(r.ok, false); assert.equal(err(r), 'PerTxLimit'); GAS.refused = r.gas;
  assert.ok((await send(AGENT, owner, R('pay', [SHOP, U(19)]))).ok);                    // 34 spent
  r = await send(AGENT, owner, R('pay', [SHOP, U(19)])); assert.equal(err(r), 'LineReached', '34 + 19 > 50');
  r = await send(AGENT, owner, R('pay', [OTHER, U(1)])); assert.equal(err(r), 'UnknownAddress');
  assert.equal(await bal(SHOP), U(34), 'refused payments moved nothing');
});
await t('a new UTC day resets the daily line', async () => {
  ts += 86400n; assert.ok((await send(AGENT, owner, R('pay', [SHOP, U(20)]))).ok); assert.equal(await bal(SHOP), U(54));
});
await t('only the owner configures: a stranger and the agent cannot change rails; a stranger cannot pay', async () => {
  assert.equal(err(await send(STRANGER, owner, R('setAgent', [addr(STRANGER).toString(), usdcAddr, U(1000), U(1000), [OTHER]]))), 'NotOwner');
  assert.equal(err(await send(AGENT, owner, R('setAgent', [agent, usdcAddr, U(1000), U(1000), [OTHER]]))), 'NotOwner');
  assert.equal(err(await send(AGENT, owner, R('setPanic', [false]))), 'NotOwner');
  assert.equal(err(await send(STRANGER, owner, R('pay', [SHOP, U(1)]))), 'UnknownAgent');
});
await t('pause, Stop all (panic) and kill from the owner; refused on chain', async () => {
  assert.ok((await send(OWNER, owner, R('setPaused', [agent, true]))).ok);
  assert.equal(err(await send(AGENT, owner, R('pay', [SHOP, U(1)]))), 'Paused');
  assert.ok((await send(OWNER, owner, R('setPaused', [agent, false]))).ok);
  assert.ok((await send(OWNER, owner, R('setPanic', [true]))).ok); assert.equal(err(await send(AGENT, owner, R('pay', [SHOP, U(1)]))), 'Paused');
  assert.ok((await send(OWNER, owner, R('setPanic', [false]))).ok); assert.ok((await send(AGENT, owner, R('pay', [SHOP, U(1)]))).ok);
  assert.ok((await send(OWNER, owner, R('kill', [agent]))).ok); assert.equal(err(await send(AGENT, owner, R('pay', [SHOP, U(1)]))), 'Killed');
  assert.equal(err(await send(OWNER, owner, R('setAgent', [agent, usdcAddr, U(50), U(20), [SHOP]]))), 'Killed', 'a killed agent stays dead');
});
await t('bad configs are refused (per payment above the line, zero line, self as agent)', async () => {
  const a2 = addr(STRANGER).toString();
  assert.equal(err(await send(OWNER, owner, R('setAgent', [a2, usdcAddr, U(10), U(20), [SHOP]]))), 'BadConfig');
  assert.equal(err(await send(OWNER, owner, R('setAgent', [a2, usdcAddr, 0n, 0n, [SHOP]]))), 'BadConfig');
  assert.equal(err(await send(OWNER, owner, R('setAgent', [owner, usdcAddr, U(10), U(5), [SHOP]]))), 'BadConfig');
});
await t('the owner keeps the account: a plain transfer from the EOA still works, and revoking the delegation clears the code', async () => {
  const before = await bal(OTHER);
  assert.ok((await send(OWNER, usdcAddr, encodeFunctionData({ abi: USDC.abi, functionName: 'transfer', args: [OTHER, U(2)] }))).ok);
  assert.equal(await bal(OTHER), before + U(2));
  const n = await nonceOf(OWNER);
  const revoke = eoaCode7702SignAuthorization({ chainId: '0x1', address: '0x' + '00'.repeat(20), nonce: '0x' + (n + 1n).toString(16) }, OWNER);
  assert.ok((await send(OWNER, owner, '0x', { auth: [revoke] })).ok);
  assert.equal((await vm.stateManager.getCode(addr(OWNER))).length, 0, 'no code: the EOA is plain again');
  const r = await send(AGENT, owner, R('pay', [SHOP, U(1)])); assert.ok(r.ok && r.logs.length === 0, 'after revoking, an agent call is a no-op: no Paid event, nothing moves');
});
console.log('\ngas: ' + Object.entries(GAS).map(([k, v]) => k + ' ' + v).join(' · '));
console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
