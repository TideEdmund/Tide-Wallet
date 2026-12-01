// Analysis of local chat answer ratings (wallet: chat → gear → Export ratings → JSON in the clipboard).
// The JSON has no message text, addresses or amounts: only the rating, question category, route (local / model / offline / offline_only), views and cards, language, day.
//   node eval/ratings.mjs ratings.json        (or: … | node eval/ratings.mjs)
// Prints a summary by category and route: where answers are more often "Not quite", look there in eval/questions and local.js.
import fs from 'node:fs';
const src = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : fs.readFileSync(0, 'utf8');
let j; try { j = JSON.parse(src); } catch (e) { console.error('not JSON'); process.exit(2); }
if (!j || j.kind !== 'tide-wallet-chat-ratings' || !Array.isArray(j.items)) { console.error('not a Tide Wallet ratings export'); process.exit(2); }
const BAD = /0x[0-9a-fA-F]{6,}/;
if (BAD.test(JSON.stringify(j))) { console.error('export contains something that looks like an address — refusing'); process.exit(2); }
const by = (k) => { const o = {}; for (const r of j.items) { const key = Array.isArray(r[k]) ? (r[k].join('+') || '-') : String(r[k] || '-'); const b = o[key] || (o[key] = { up: 0, down: 0 }); b[r.rating === 'up' ? 'up' : 'down']++; } return o; };
const show = (title, o) => {
  console.log('\n' + title);
  Object.entries(o).sort((a, b) => (b[1].down - a[1].down) || (b[1].up + b[1].down) - (a[1].up + a[1].down)).forEach(([k, v]) => {
    const n = v.up + v.down; console.log('  ' + k.padEnd(28) + String(n).padStart(4) + '  useful ' + String(v.up).padStart(3) + '  not quite ' + String(v.down).padStart(3) + '  ' + Math.round(v.up / n * 100) + '%');
  });
};
console.log('ratings: ' + j.items.length + ' · exported ' + (j.exported || '?'));
show('by question category', by('category'));
show('by route', by('route'));
show('by view / card', by('tools'));
show('by language', by('lang'));
