// Base Sepolia ONLY (chain 84532): deploy TideRails, delegate a test EOA to it with EIP-7702, set an agent, then show a paid line
// and a refused line on chain. Uses the test wallet of the extension (extension/test/.testnet-wallet.json, gitignored):
//   index 0 = owner EOA (delegates, holds test USDC), index 1 = deployer and the allowed recipient, index 2 = the agent key.
// Every account needs a little test ETH for gas (faucet). Without it the script prints what to fund and sends nothing.
//   node deploy-testnet.mjs          plan + balances only
//   node deploy-testnet.mjs --run    send (test network only; refuses any other chain id)
import fs from 'node:fs';
import { createPublicClient, createWalletClient, http, encodeFunctionData, decodeErrorResult, parseUnits, formatEther, formatUnits, erc20Abi } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';

const RPC = 'https://sepolia.base.org', USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e', EXPLORER = 'https://sepolia.basescan.org/tx/';
const RAILS = JSON.parse(fs.readFileSync(new URL('./build/TideRails.json', import.meta.url), 'utf8'));
const w = JSON.parse(fs.readFileSync(new URL('../../extension/test/.testnet-wallet.json', import.meta.url), 'utf8'));
const m = w.mnemonic || w.phrase; const [owner, deployer, agent] = [0, 1, 2].map(i => mnemonicToAccount(m, { addressIndex: i }));
const pc = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
if ((await pc.getChainId()) !== 84532) { console.log('Not Base Sepolia. Nothing sent.'); process.exit(2); }
const need = { [owner.address]: 0.0003, [deployer.address]: 0.0005, [agent.address]: 0.0003 };
let short = false;
for (const a of [owner, deployer, agent]) { const e = Number(formatEther(await pc.getBalance({ address: a.address }))); console.log(a.address + ' · ' + e.toFixed(6) + ' ETH (needs ~' + need[a.address] + ')'); if (e < need[a.address]) short = true; }
const u = await pc.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [owner.address] }); console.log('owner test USDC: ' + formatUnits(u, 6));
console.log('\nPlan: deploy TideRails · owner delegates (EIP-7702) and sets the agent: line 2 USDC, 1 per payment, recipient = ' + deployer.address + '\n      agent pays 0.5 (paid) · agent pays 1.5 (refused on chain: PerTxLimit)');
if (short || u < parseUnits('1', 6)) { console.log('\nFund the addresses above with Base Sepolia test ETH (faucet), then run with --run. Nothing was sent.'); process.exit(0); }
if (!process.argv.includes('--run')) { console.log('\nDry: add --run to send on Base Sepolia.'); process.exit(0); }

const wc = a => createWalletClient({ account: a, chain: baseSepolia, transport: http(RPC) });
const out = { network: 'Base Sepolia (84532)', at: new Date().toISOString(), owner: owner.address, agent: agent.address, recipient: deployer.address, steps: [] };
const step = (title, hash, extra) => { out.steps.push({ title, hash, link: hash ? EXPLORER + hash : null, ...extra }); console.log(title + (hash ? ' · ' + EXPLORER + hash : '') + (extra && extra.error ? ' · ' + extra.error : '')); };
const dh = await wc(deployer).deployContract({ abi: RAILS.abi, bytecode: RAILS.bytecode }); const dr = await pc.waitForTransactionReceipt({ hash: dh });
out.rails = dr.contractAddress; step('deployed TideRails at ' + dr.contractAddress, dh);
const auth = await wc(owner).signAuthorization({ contractAddress: dr.contractAddress, executor: 'self' });
const sh = await wc(owner).sendTransaction({ authorizationList: [auth], to: owner.address, data: encodeFunctionData({ abi: RAILS.abi, functionName: 'setAgent', args: [agent.address, USDC, parseUnits('2', 6), parseUnits('1', 6), [deployer.address]] }) });
await pc.waitForTransactionReceipt({ hash: sh }); step('owner delegated to TideRails and set the agent', sh);
const pay = async (amt, label) => {
  const h = await wc(agent).sendTransaction({ to: owner.address, gas: 150000n, data: encodeFunctionData({ abi: RAILS.abi, functionName: 'pay', args: [deployer.address, parseUnits(String(amt), 6)] }) });   // fixed gas: a refusal is sent, not stopped by an estimate
  const r = await pc.waitForTransactionReceipt({ hash: h }); let error = null;
  if (r.status !== 'success') { try { await pc.call({ account: agent.address, to: owner.address, data: encodeFunctionData({ abi: RAILS.abi, functionName: 'pay', args: [deployer.address, parseUnits(String(amt), 6)] }), blockNumber: r.blockNumber - 1n }); } catch (e) { const d = e && (e.data || (e.cause && e.cause.data)); try { error = decodeErrorResult({ abi: RAILS.abi, data: d }).errorName; } catch (x) { error = 'reverted'; } } }
  step(label + ' → ' + r.status, h, error ? { error } : {});
};
await pay(0.5, 'agent pays 0.5 USDC'); await pay(1.5, 'agent pays 1.5 USDC (per payment limit 1)');
fs.mkdirSync(new URL('./results/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL('./results/base-sepolia.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log('\nwritten results/base-sepolia.json');
