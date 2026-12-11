// Tests for stats.mjs and its hook in the server. Run: node test-stats.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStats } from './stats.mjs';
import { createServer } from './server.mjs';

const DAY = 86400000;
let t = Date.UTC(2026, 11, 10, 12); const now = () => t;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tide-stats-'));

// 1. counters: known routes by result and caller kind; unknown paths in one bucket; tg sub-routes; events
{
  const s = createStats({ now });
  s.hit('/token', 200, 'site'); s.hit('/token', 200, 'site'); s.hit('/hub/news', 200, 'ext'); s.hit('/points/me', 401, 'ext');
  s.hit('/wp-login.php', 404, 'other'); s.hit('/.env', 404, 'other'); s.hit('/tg/register', 200, 'ext'); s.hit('/tg/whatever', 404, 'ext'); s.hit('/chat', 503, 'weird');
  s.event('pass.link.ripple'); s.event('pass.link.ripple'); s.event('bad name with spaces');
  const d = s.snapshot().days['2026-12-10'];
  assert.equal(d.req['/token|ok|site'], 2); assert.equal(d.req['/hub/news|ok|ext'], 1); assert.equal(d.req['/points/me|4xx|ext'], 1);
  assert.equal(d.req['other|4xx|other'], 2, 'scanner paths are not stored one by one');
  assert.equal(d.req['/tg/register|ok|ext'], 1); assert.equal(d.req['/tg/other|4xx|ext'], 1); assert.equal(d.req['/chat|5xx|other'], 1);
  assert.equal(d.ev['pass.link.ripple'], 2); assert.equal(Object.keys(d.ev).length, 1, 'bad event names dropped');
  assert.ok(!JSON.stringify(s.snapshot()).match(/wp-login|\.env/), 'no raw paths kept');
}

// 2. persistence: flush writes stats.json; a new instance reads it; days older than 400 are dropped on save
{
  const s = createStats({ dataDir: dir, now });
  s.hit('/token', 200, 'site'); s.flush();
  const f = path.join(dir, 'stats.json'); assert.ok(fs.existsSync(f));
  const s2 = createStats({ dataDir: dir, now }); assert.equal(s2.snapshot().days['2026-12-10'].req['/token|ok|site'], 1);
  t += 401 * DAY; s2.hit('/token', 200, 'site'); s2.flush();
  const days = Object.keys(JSON.parse(fs.readFileSync(f, 'utf8')).days); assert.deepEqual(days, [new Date(t).toISOString().slice(0, 10)]);
  t = Date.UTC(2026, 11, 10, 12);
}

// 3. the server counts its own requests (no origin = other, site origin = site); OPTIONS is not counted
{
  const srv = createServer({ env: { ALLOWED_ORIGINS: 'http://localhost' }, now, log: () => {} });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port;
  await fetch(base + '/health'); await fetch(base + '/token', { headers: { Origin: 'https://tidewallet.cc' } }); await fetch(base + '/token', { method: 'OPTIONS' });
  await fetch(base + '/nope');
  const d = srv.stats.snapshot().days['2026-12-10'];
  srv.close();
  assert.equal(d.req['/health|ok|other'], 1); assert.equal(d.req['/token|ok|site'], 1); assert.equal(d.req['other|4xx|other'], 1);
  assert.equal(Object.values(d.req).reduce((a, b) => a + b, 0), 3, 'OPTIONS not counted');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('stats: 3 groups passed');
