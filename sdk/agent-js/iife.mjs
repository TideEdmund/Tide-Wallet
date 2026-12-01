// ESM source -> one IIFE file for <script> (global TideAgentSDK). No bundler: the source keeps all exports in one list at the end.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export const SRC = fileURLToPath(new URL('./src/tide-agent.js', import.meta.url));
export function toIife(src) {
  const m = src.match(/^export \{([^}]+)\};\s*$/m);
  if (!m) throw new Error('tide-agent.js: export list not found');
  const names = m[1].split(',').map(s => s.trim()).filter(Boolean);
  const body = src.replace(/^export \{[^}]+\};\s*$/m, '').replace(/^export default \w+;\s*$/m, '');
  return '/*! @tidewallet/agent ' + (src.match(/VERSION = '([^']+)'/) || [, ''])[1] + ' | IIFE build: window.TideAgentSDK */\n' +
    '(function (g) {\n\'use strict\';\n' + body + '\ng.TideAgentSDK = Object.freeze({ ' + names.join(', ') + ' });\n})(typeof window !== \'undefined\' ? window : globalThis);\n';
}
export function iifeSource() { return toIife(fs.readFileSync(SRC, 'utf8')); }
