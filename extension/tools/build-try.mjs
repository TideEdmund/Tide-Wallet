// Builds the browser copy of the rail engine for the docs page "Try a refusal": ../proof-page/try-engine.js
// Run: node tools/build-try.mjs [out file]   (default extension/dist-try/try-engine.js; same esbuild and the same src/core as the extension build; prints the SHA-256 to compare)
import { build } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(process.argv[2] || path.join(HERE, '..', 'dist-try', 'try-engine.js'));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await build({ entryPoints: [path.join(HERE, 'try-entry.js')], outfile: OUT, bundle: true, platform: 'browser', target: 'chrome116', format: 'iife', minify: true, legalComments: 'eof', logLevel: 'warning', define: { __DEV__: 'false' } });
const b = fs.readFileSync(OUT);
console.log('try-engine.js ' + b.length + ' bytes · sha256 ' + crypto.createHash('sha256').update(b).digest('hex'));
