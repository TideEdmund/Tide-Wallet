// Offline signature of the official TIDE address (0.2.9). The wallet trusts a TIDE address from our server only when this signature
// checks against the public key built into the extension (extension/src/core/pass.js TIDE_SIGN_PUBKEY). The private key never goes to
// the server: a hacked server, Cloudflare or DNS can serve a fake address, but cannot sign it.
//
//   node tools/tide-sign.mjs keygen            new key -> %USERPROFILE%\.tidewallet\tide-sign.key (refuses to overwrite); prints the PUBLIC key
//   node tools/tide-sign.mjs pub               prints the public key of the existing key file
//   node tools/tide-sign.mjs sign 0x…          prints the two .env lines for launch day: PASS_TOKEN=… and PASS_TOKEN_SIG=…
//   node tools/tide-sign.mjs verify 0x… <sig>  checks a signature against the public key built into the extension
// Key file elsewhere: TIDE_SIGN_KEY=<path>. Keep a copy of the key file offline (USB). Losing it = a new extension release to change the key.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';

export const tideSigMessage = addr => 'tide-wallet/official-token/v1\nsymbol: TIDE\nchainId: 4663\naddress: ' + String(addr).toLowerCase();
const KEY = process.env.TIDE_SIGN_KEY || path.join(os.homedir(), '.tidewallet', 'tide-sign.key');
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const rawPub = k => Buffer.from(createPublicKey(k).export({ format: 'jwk' }).x, 'base64url').toString('hex');
const pubFromHex = hex => createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(hex, 'hex').toString('base64url') }, format: 'jwk' });
function builtInPub() {
  const src = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../extension/src/core/pass.js'), 'utf8');
  const m = src.match(/TIDE_SIGN_PUBKEY = '([0-9a-f]{64})'/); if (!m) throw new Error('TIDE_SIGN_PUBKEY not found in extension/src/core/pass.js');
  return m[1];
}
const die = m => { console.error(m); process.exit(1); };

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'keygen') {
  if (fs.existsSync(KEY)) die('Key file already exists: ' + KEY + ' (not overwritten).');
  const { privateKey } = generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(KEY), { recursive: true });
  fs.writeFileSync(KEY, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  console.log('Key file: ' + KEY + '\nPublic key (goes into extension/src/core/pass.js TIDE_SIGN_PUBKEY):\n' + rawPub(privateKey));
} else if (cmd === 'pub') {
  console.log(rawPub(createPrivateKey(fs.readFileSync(KEY))));
} else if (cmd === 'sign') {
  if (!ADDR.test(a || '')) die('Usage: sign 0x<40 hex>');
  const k = createPrivateKey(fs.readFileSync(KEY)), pub = rawPub(k), built = builtInPub();
  if (pub !== built) die('This key does not match TIDE_SIGN_PUBKEY in the extension. Wallets would reject the signature.');
  const sig = sign(null, Buffer.from(tideSigMessage(a), 'utf8'), k).toString('hex');
  console.log('PASS_TOKEN=' + a + '\nPASS_TOKEN_SIG=' + sig);
} else if (cmd === 'verify') {
  if (!ADDR.test(a || '') || !/^[0-9a-f]{128}$/.test(b || '')) die('Usage: verify 0x<40 hex> <128 hex>');
  const okSig = verify(null, Buffer.from(tideSigMessage(a), 'utf8'), pubFromHex(builtInPub()), Buffer.from(b, 'hex'));
  console.log(okSig ? 'OK: signed by the key built into the extension' : 'BAD: not signed by our key'); process.exit(okSig ? 0 : 1);
} else die('Commands: keygen | pub | sign 0x… | verify 0x… <sig>');
