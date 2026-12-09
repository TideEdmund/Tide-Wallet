// Checks a wallet-made x402 payment against the public x402 test facilitator on Base Sepolia (test USDC only).
//   node tools/x402/facilitator-check.mjs verify   read-only: is the signature and payload accepted?
//   node tools/x402/facilitator-check.mjs settle   the facilitator moves 0.01 test USDC from test account 0 to test account 1 (it pays the gas)
import fs from 'node:fs'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
const X = await import('../../src/core/x402.js');
const { mnemonicToAccount } = await import('viem/accounts'); const { toHex } = await import('viem');
const w = JSON.parse(fs.readFileSync(new URL('../../test/.testnet-wallet.json', import.meta.url), 'utf8')); const m = w.mnemonic || w.phrase;
const payer = mnemonicToAccount(m, { addressIndex: 0 }), payee = mnemonicToAccount(m, { addressIndex: 1 }).address;
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e', mode = process.argv[2] || 'verify';
const req = { scheme: 'exact', network: 'eip155:84532', amount: '10000', asset: USDC, payTo: payee, maxTimeoutSeconds: 120, extra: { name: 'USDC', version: '2' } };
const header = Buffer.from(JSON.stringify({ x402Version: 2, resource: { url: 'https://api.example.test/weather', description: 'test' }, accepts: [req] })).toString('base64');
const parsed = X.parseRequired({ header }); const offers = X.payable(parsed, id => id === 84532 ? { address: USDC, decimals: 6, chain: 'base-sepolia' } : null);
const o = offers[0]; const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
const { typed } = X.authorizationFor(o, payer.address, Math.floor(Date.now() / 1000), nonce);
const sig = await payer.signTypedData(typed); const hd = X.paymentHeader(2, o, parsed.raw, sig, typed);
const body = { x402Version: 2, paymentPayload: hd.payload, paymentRequirements: req };
const r = await fetch('https://x402.org/facilitator/' + mode, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
console.log(mode, r.status, (await r.text()).slice(0, 600));
