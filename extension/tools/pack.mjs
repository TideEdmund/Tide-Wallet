// Packaging for the Chrome Web Store: dist/ -> release/tide-wallet-<version>.zip (only what the extension needs). --dist=<dir> for another source.
// Checks: manifest_version 3, description ≤ 132, icons in place, only allowed file types, no source maps, no eval/new Function.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DA = process.argv.find(a => a.startsWith('--dist=')), OA = process.argv.find(a => a.startsWith('--outdir='));
const D = path.resolve(DA ? DA.slice(7) : 'dist'), OUT = path.resolve(OA ? OA.slice(9) : 'release');
const man = JSON.parse(fs.readFileSync(path.join(D, 'manifest.json'), 'utf8'));
const bad = [];
if (man.manifest_version !== 3) bad.push('manifest_version must be 3');
if (/http:\/\/(localhost|127\.0\.0\.1)/.test(man.content_security_policy.extension_pages)) bad.push('CSP has a localhost chat proxy: pack builds with --release');
if ((man.host_permissions || []).some(h => /localhost|127\.0\.0\.1/.test(h))) bad.push('host_permissions has localhost: pack builds with --release');
if (fs.readFileSync(path.join(D, 'panel.js'), 'utf8').includes('Skip this step')) bad.push('panel.js has the testing Skip button: pack builds with --release');
// 0.3.0: a store package without our server has no assistant, no Hub, no TIDE card and no TIDE price. That happened once by mistake
// (npm run pack without CHAT_PROXY); now it needs to be asked for: PACK_OFFLINE=1.
const PROD = 'https://api.tidewallet.cc';
if (!man.content_security_policy.extension_pages.split(/\s+/).includes(PROD + ';') && !man.content_security_policy.extension_pages.split(/[\s;]+/).includes(PROD) && process.env.PACK_OFFLINE !== '1')
  bad.push('no ' + PROD + ' in the CSP: build with CHAT_PROXY=' + PROD + ' npm run pack (or PACK_OFFLINE=1 for a build without the server)');
if (!fs.readFileSync(path.join(D, 'bg.js'), 'utf8').includes(PROD) && process.env.PACK_OFFLINE !== '1') bad.push('bg.js has no ' + PROD + ': same cause');
if (!man.description || man.description.length > 132) bad.push('description must be 1..132 chars, now ' + (man.description || '').length);
if (man.name.length > 75) bad.push('name > 75 chars');
for (const s of ['16', '32', '48', '128']) if (!fs.existsSync(path.join(D, man.icons[s]))) bad.push('icon ' + s + ' missing');
const files = fs.readdirSync(D, { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => fs.statSync(path.join(D, f)).isFile()).sort();
for (const f of files) {
  if (!/\.(js|css|html|json|png|webp|svg|woff2|md)$/.test(f)) bad.push('unexpected file ' + f);
  if (/\.map$/.test(f)) bad.push('source map ' + f);
  if (f.endsWith('.js')) { const s = fs.readFileSync(path.join(D, f), 'utf8'); if (/\beval\s*\(/.test(s) || /new\s+Function\s*\(/.test(s)) bad.push('dynamic code in ' + f); }
}
if (bad.length) { console.error('PACK FAILED\n' + bad.join('\n')); process.exit(1); }

// ZIP (store, deflate), no external dependencies
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const local = [], central = []; let off = 0;
const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 11 << 5 | 25;          // fixed date: the same inputs -> the same zip
for (const f of files) {
  const data = fs.readFileSync(path.join(D, f)), comp = zlib.deflateRawSync(data, { level: 9 }), name = Buffer.from(f), crc = crc32(data);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(DOS_TIME, 10); h.writeUInt16LE(DOS_DATE, 12);
  h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
  local.push(h, name, comp);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(DOS_TIME, 12); c.writeUInt16LE(DOS_DATE, 14);
  c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
  central.push(c, name); off += 30 + name.length + comp.length;
}
const cd = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
fs.mkdirSync(OUT, { recursive: true });
const zip = path.join(OUT, 'tide-wallet-' + man.version + '.zip');
fs.writeFileSync(zip, Buffer.concat([...local, cd, end]));
console.log('packed ' + path.relative(process.cwd(), zip) + ' · ' + files.length + ' files · ' + Math.round(fs.statSync(zip).size / 1024) + ' KB');
console.log(files.join('\n'));
