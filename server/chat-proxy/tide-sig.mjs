// The official TIDE address is signed offline by the owner (Tidemark/tools/tide-sign.mjs, Ed25519). The server only relays the
// signature (PASS_TOKEN_SIG in .env) to the wallet, which checks it against the public key built into the extension. The server checks
// it too, at start, so a wrong or missing signature shows up in the log before any wallet sees it. No private key on this server.
import { createPublicKey, verify } from 'node:crypto';
export const TIDE_SIGN_PUBKEY = '5eb5afca7bb7945c5668bf489bedbfdb6e390f0c3a827d1267840079addbf815';   // same as extension/src/core/pass.js
export const tideSigMessage = addr => 'tide-wallet/official-token/v1\nsymbol: TIDE\nchainId: 4663\naddress: ' + String(addr).toLowerCase();
// TIDE_TEST_PUBKEY (local end-to-end runs only): check against a throwaway test key instead. Harmless if set by mistake in production:
// the server only relays, and every wallet checks the signature against its own built-in key.
export const testKey = env => (/^[0-9a-f]{64}$/.test(String(env.TIDE_TEST_PUBKEY || '')) ? String(env.TIDE_TEST_PUBKEY) : null);
export function tideSig(env = process.env, pub = testKey(env) || TIDE_SIGN_PUBKEY) {
  const token = String(env.PASS_TOKEN || '').trim(), sig = String(env.PASS_TOKEN_SIG || '').trim().toLowerCase();
  if (!/^0x[0-9a-fA-F]{40}$/.test(token)) return { sig: null, ok: false, why: 'no_token' };
  if (!/^[0-9a-f]{128}$/.test(sig)) return { sig: null, ok: false, why: 'no_sig' };
  try {
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(pub, 'hex').toString('base64url') }, format: 'jwk' });
    return verify(null, Buffer.from(tideSigMessage(token), 'utf8'), key, Buffer.from(sig, 'hex')) ? { sig, ok: true } : { sig: null, ok: false, why: 'bad_sig' };
  } catch (e) { return { sig: null, ok: false, why: 'bad_sig' }; }
}
