// Team awards for Tide Points: appends one line to DATA_DIR/points.log. The running server notices it on the next request.
//   node points-award.mjs <address> <points> <act> "<note shown to the owner>"
//   node points-award.mjs 0x1234…abcd 250 bug "Reported the swap rounding issue"
//   node points-award.mjs 0x1234…abcd -50 fix "Correction: duplicate quest entry"
//   node points-award.mjs 0x1234…abcd 150 quest "Wrote the agent guide" --ref guide-agents   (a quest id from hub/news.json; once per address)
//   node points-award.mjs --show <address>          current total, level and the last entries
//   node points-award.mjs --top                     the public board
// Inside the container: docker compose exec api node points-award.mjs …  (DATA_DIR comes from .env)
import { createPoints } from './points.mjs';

const env = process.env, args = process.argv.slice(2);
if (!env.DATA_DIR) { console.error('DATA_DIR is not set: the ledger would not be saved.'); process.exit(2); }
const P = createPoints(env, {});
if (!P.persisted()) { console.error('Cannot write ' + P.file); process.exit(2); }
try {
  if (args[0] === '--top') { for (const x of P.top(20)) console.log(String(x.rank).padStart(2), x.address, String(x.total).padStart(6), 'level ' + x.level); process.exit(0); }
  if (args[0] === '--show') { console.log(JSON.stringify(P.summary(args[1]), null, 2)); process.exit(0); }
  const ri = args.indexOf('--ref'), ref = ri >= 0 ? args[ri + 1] : null, rest = ri >= 0 ? args.slice(0, ri).concat(args.slice(ri + 2)) : args;
  const [address, pts, act, ...note] = rest;
  if (!address || !pts || !act || !note.length) { console.error('Usage: node points-award.mjs <address> <points> <act> "<note>" [--ref <id>]'); process.exit(2); }
  const e = P.award(address, Number(pts), act, note.join(' '), ref);
  const s = P.summary(address);
  console.log('ok ' + e.id + ' · ' + (e.pts > 0 ? '+' : '') + e.pts + ' ' + e.act + ' · total ' + s.total + ' · level ' + s.level);
} catch (err) { console.error('refused: ' + err.message); process.exit(1); }
