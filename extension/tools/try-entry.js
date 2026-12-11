// The browser build of the rail engine for tidewallet.cc/#docs/proof ("Try a refusal").
// It is the same src/core/engine.js the extension runs; only the storage is in memory and the network is Base Sepolia (read only).
import { createEngine } from '../src/core/engine.js';
import { createPublicClient, http, fallback } from 'viem';
const URLS = ['https://sepolia.base.org', 'https://base-sepolia-rpc.publicnode.com'];
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries([].concat(ks).filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => { for (const k of [].concat(ks)) m.delete(k); } }; };
const client = createPublicClient({ transport: fallback(URLS.map(u => http(u))) });
globalThis.TideTry = {
  // a fresh engine with an empty throwaway wallet; nothing is stored outside this tab
  start: async () => {
    const E = createEngine({ store: mem(), session: mem(), rpc: () => client, nonevm: {}, kdfIterations: 100000 });
    const pw = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
    const v = await E.createVault(pw); if (!v || !v.ok) throw new Error((v && v.message) || 'could not create the wallet');
    return { E, address: v.address, nonce: async () => client.getTransactionCount({ address: v.address, blockTag: 'pending' }) };
  }
};
