// Daily counters for the owner's dashboard (tools/dashboard.mjs reads DATA_DIR/stats.json over SSH).
// What is counted: requests per known route, by result (ok / client error / server error) and by caller kind
// (extension / site / other), plus named events (pass links by tier, points links, phone links). Nothing else:
// no IP, no address, no user agent, no id of any kind. Unknown paths (scanners) go to one "other" bucket.
// Kept 400 days. Written at most once a minute and on exit.
import fs from 'node:fs';
import path from 'node:path';

const ROUTES = new Set(['/chat', '/hub/news', '/hub/vote', '/pass/link', '/points/link', '/points/me', '/points/top', '/points/claim', '/token',
  '/tg/register', '/tg/status', '/tg/unlink', '/tg/notify', '/tg/poll', '/health']);
const KEEP_DAYS = 400, FLUSH_MS = 60000;
const day = t => new Date(t).toISOString().slice(0, 10);

export function createStats(opts = {}) {
  const now = opts.now || Date.now;
  const file = opts.dataDir ? path.join(opts.dataDir, 'stats.json') : null;
  let S = { v: 1, days: {} }, dirty = false, timer = null;
  if (file) { try { const x = JSON.parse(fs.readFileSync(file, 'utf8')); if (x && x.days && typeof x.days === 'object') S = x; } catch (e) { /* first run */ } }
  const today = () => { const d = day(now()); return S.days[d] || (S.days[d] = { req: {}, ev: {} }); };
  const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  function save() {
    dirty = false; if (!file) return;
    const cut = day(now() - KEEP_DAYS * 86400000); for (const d of Object.keys(S.days)) if (d < cut) delete S.days[d];
    try { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(S)); fs.renameSync(tmp, file); } catch (e) { /* read-only disk: counters stay in memory */ }
  }
  const later = () => { dirty = true; if (!timer && file) { timer = setTimeout(() => { timer = null; save(); }, FLUSH_MS); if (timer.unref) timer.unref(); } };
  return {
    // one request: route, HTTP code, caller kind ('ext' | 'site' | 'other')
    hit(route, code, kind) {
      const r = route.startsWith('/tg/') && !ROUTES.has(route) ? '/tg/other' : ROUTES.has(route) ? route : 'other';
      const res = code < 400 ? 'ok' : code < 500 ? '4xx' : '5xx';
      bump(today().req, r + '|' + res + '|' + (kind === 'ext' || kind === 'site' ? kind : 'other')); later();
    },
    event(name, n = 1) { if (!/^[a-z0-9_.:-]{1,48}$/.test(name)) return; bump(today().ev, name, n); later(); },
    flush() { if (timer) { clearTimeout(timer); timer = null; } if (dirty) save(); },
    snapshot() { return JSON.parse(JSON.stringify(S)); }
  };
}
