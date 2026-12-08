// Non-EVM keys from the same BIP39 phrase as the EVM accounts. Account index i = EVM account index (m/44'/60'/0'/0/i).
//   Bitcoin  BIP84, native SegWit P2WPKH   m/84'/0'/i'/0/0     secp256k1 (BIP32)
//   Solana   Phantom / Solflare / Ledger    m/44'/501'/i'/0'    ed25519 (SLIP-0010, hardened only)
//   Tron     TronLink / Ledger              m/44'/195'/i'/0/0   secp256k1 (BIP32)
//   Stellar  SEP-0005                       m/44'/148'/i'       ed25519 (SLIP-0010)
// Keys are derived only from the phrase in the unlocked session's memory and are never stored: only addresses go to storage.
import { HDKey } from '@scure/bip32';
import { hmac } from '@noble/hashes/hmac';
import { sha512 } from '@noble/hashes/sha2';
import { ed25519 } from '@noble/curves/ed25519';
import { concat, utf8, parsePath } from './bytes.js';

export const PATHS = {
  bitcoin: i => "m/84'/0'/" + i + "'/0/0",
  solana: i => "m/44'/501'/" + i + "'/0'",
  tron: i => "m/44'/195'/" + i + "'/0/0",
  stellar: i => "m/44'/148'/" + i + "'"
};

// SLIP-0010 for ed25519: master = HMAC-SHA512("ed25519 seed", seed); child (hardened only) = HMAC-SHA512(chain, 0x00 || key || ser32(i | 2^31))
export function slip10Ed25519(seed, path) {
  let I = hmac(sha512, utf8('ed25519 seed'), seed), key = I.slice(0, 32), chain = I.slice(32);
  for (const { i, hard } of parsePath(path)) {
    if (!hard) throw new Error('ed25519 (SLIP-0010) supports only hardened steps');
    const idx = new Uint8Array(4); new DataView(idx.buffer).setUint32(0, (i | 0x80000000) >>> 0, false);
    I = hmac(sha512, chain, concat(new Uint8Array([0]), key, idx)); key = I.slice(0, 32); chain = I.slice(32);
  }
  return { privateKey: key, publicKey: ed25519.getPublicKey(key), chainCode: chain };
}
// BIP32 secp256k1: { privateKey, publicKey (33 bytes, compressed) }
export function bip32Secp(seed, path) {
  const k = HDKey.fromMasterSeed(seed).derive(path);
  return { privateKey: k.privateKey, publicKey: k.publicKey };
}
