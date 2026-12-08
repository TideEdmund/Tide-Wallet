// Tide Wallet key vault. The secret (BIP-39 recovery phrase) is encrypted with the user's password:
//   PBKDF2-SHA256, 600,000 iterations, 16-byte salt  ->  AES-GCM 256, 12-byte iv.
// The plain phrase exists only in memory while running; only the encrypted blob reaches disk.
// Works both in the extension service worker and in Node (WebCrypto in both).

const ITER = 600000;
export const MIN_PASSWORD = 8;
const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function rand(n) { const u = new Uint8Array(n); globalThis.crypto.getRandomValues(u); return u; }

async function keyFrom(password, salt, iter) {
  const base = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return 'Use a password of ' + MIN_PASSWORD + ' or more characters.';
  return null;
}

export async function seal(secret, password, iter = ITER) {
  const bad = checkPassword(password); if (bad) throw Object.assign(new Error(bad), { code: 'BAD_ARG' });
  const salt = rand(16), iv = rand(12), key = await keyFrom(password, salt, iter);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(secret)));
  return { v: 1, kdf: 'pbkdf2-sha256', iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

export async function open(blob, password) {
  if (!blob || blob.v !== 1 || blob.kdf !== 'pbkdf2-sha256') throw Object.assign(new Error('Unknown vault format.'), { code: 'BAD_VAULT' });
  try {
    const key = await keyFrom(String(password || ''), unb64(blob.salt), blob.iter);
    return dec.decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct)));
  } catch (e) {
    throw Object.assign(new Error('Wrong password.'), { code: 'BAD_PASSWORD' });
  }
}

// ---------- v6: sub-keys derived from the vault secret (chat history, etc.) ----------
// The key is derived from the plain phrase, which exists only in session memory (wallet unlocked): HKDF-SHA256 -> AES-GCM 256.
// Wallet locked: no phrase, no key, data cannot be read. Same AES-GCM and iv/ct format as the vault.
export async function subKey(secret, info) {
  const base = await subtle().importKey('raw', enc.encode(String(secret)), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('tide-wallet/v1'), info: enc.encode(String(info)) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealWith(key, text) {
  const iv = rand(12), ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  return { v: 1, alg: 'aes-gcm', iv: b64(iv), ct: b64(ct) };
}
export async function openWith(key, blob) {
  if (!blob || blob.v !== 1 || blob.alg !== 'aes-gcm') throw Object.assign(new Error('Unknown format.'), { code: 'BAD_BLOB' });
  return dec.decode(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct)));
}
