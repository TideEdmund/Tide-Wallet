// B9/B10 (0.2.9): bg.js logic is tested by loading it with a fake chrome; this file checks the pure parts through the built-in feed rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const NEWS = JSON.parse(fs.readFileSync(new URL('../../server/chat-proxy/hub/news.json', import.meta.url), 'utf8'));
const MANI = JSON.parse(fs.readFileSync(new URL('../static/manifest.json', import.meta.url), 'utf8'));
const verNum = v => String(v || '').split('.').slice(0, 3).map(x => Math.min(9999, parseInt(x, 10) || 0)).reduce((a, x) => a * 10000 + x, 0);

test('B10: the "update to 0.2.9" entry is unpublished (hidden) until the store has 0.2.9, and targets older versions only', () => {
  const u = NEWS.items.find(x => x.id === 'update-0.2.9'); assert.ok(u);
  assert.equal(u.hidden, true, 'flip to false on the server once 0.2.9 is in the Chrome Web Store');
  assert.equal(u.below, '0.2.9');
  assert.ok(verNum('0.2.8') < verNum(u.below) && verNum('0.2.9') >= verNum(u.below) && verNum('0.2.10') >= verNum(u.below) && verNum('0.3.0') >= verNum(u.below));
  assert.doesNotMatch(JSON.stringify(u), /airdrop|profit|invest|audit/i);
});
test('B10: bg.js uses the same version rule and drops hidden entries', () => {
  const src = fs.readFileSync(new URL('../src/bg.js', import.meta.url), 'utf8');
  assert.match(src, /const forMe = x => x && x\.hidden !== true && !\(typeof x\.below === 'string'/);
  assert.match(src, /n\.items\.filter\(forMe\)/); assert.match(src, /forMe\(n\.banner\)/); assert.match(src, /\.filter\(x => !x\.tier && forMe\(x\)\)/);
  assert.ok(MANI.version);
});
