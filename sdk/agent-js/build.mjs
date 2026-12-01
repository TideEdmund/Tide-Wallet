// node build.mjs -> dist/tide-agent.iife.js (+ copy for the bridge page). No dependencies.
import fs from 'node:fs';
import { iifeSource } from './iife.mjs';
const out = iifeSource();
fs.mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('./dist/tide-agent.iife.js', import.meta.url), out);
console.log('dist/tide-agent.iife.js', out.length, 'bytes');
