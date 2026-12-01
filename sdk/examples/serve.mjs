// Tiny static server for the examples (no dependencies): node sdk/examples/serve.mjs [port]
// Serves the sdk/ folder on 127.0.0.1 only. Open http://localhost:5173/examples/browser-agent/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };
export function serve(port = 5173) {
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.resolve(ROOT, '.' + p);
    if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile() || /node_modules|\.env/.test(f)) { r.writeHead(404); r.end('not found'); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
  });
  return new Promise(res => s.listen(port, '127.0.0.1', () => res(s)));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 5173);
  serve(port).then(() => console.log('Examples on http://localhost:' + port + '/examples/browser-agent/  (127.0.0.1 only)'));
}
