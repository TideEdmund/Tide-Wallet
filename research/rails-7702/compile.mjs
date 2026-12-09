// Compiles contracts/*.sol with solc-js 0.8.28 (optimizer on, evmVersion prague) into build/<Name>.json { abi, bytecode }.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const solc = require('solc');
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const sources = Object.fromEntries(fs.readdirSync(path.join(dir, 'contracts')).filter(f => f.endsWith('.sol')).map(f => [f, { content: fs.readFileSync(path.join(dir, 'contracts', f), 'utf8') }]));
const input = { language: 'Solidity', sources, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'prague', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errs = (out.errors || []).filter(e => e.severity === 'error');
for (const e of out.errors || []) console.log(e.severity + ': ' + e.formattedMessage.split('\n')[0]);
if (errs.length) process.exit(1);
fs.mkdirSync(path.join(dir, 'build'), { recursive: true });
for (const [file, cs] of Object.entries(out.contracts)) for (const [name, c] of Object.entries(cs)) {
  fs.writeFileSync(path.join(dir, 'build', name + '.json'), JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object, deployedBytecode: '0x' + c.evm.deployedBytecode.object }, null, 2));
  console.log('compiled ' + name + ' (' + (c.evm.deployedBytecode.object.length / 2) + ' bytes)');
}
