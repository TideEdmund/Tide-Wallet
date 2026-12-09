// x402: paying an HTTP API that answered 402 Payment Required. Pure helpers (no wallet state): parse what the server asked for,
// pick one offer the wallet can pay safely, and build the EIP-3009 authorization and the header the agent sends back.
// Spec: x402 v2 (headers PAYMENT-REQUIRED / PAYMENT-SIGNATURE / PAYMENT-RESPONSE, base64 JSON) and v1 (402 JSON body, X-PAYMENT).
// The wallet pays only: scheme "exact", EIP-3009 (transferWithAuthorization) with the network's official USDC, one payee,
// a flow it knows (no paymentFlow, no splits). Everything else in accepts[] is skipped, as the spec asks.

// v1 used plain network names; v2 uses CAIP-2 ("eip155:8453")
export const V1_NETWORKS = { base: 8453, 'base-sepolia': 84532, ethereum: 1, 'ethereum-sepolia': 11155111, sepolia: 11155111, avalanche: 43114, polygon: 137, arbitrum: 42161, optimism: 10, linea: 59144 };
export const MAX_VALID_SEC = 300;              // an authorization the wallet signs is valid for at most 5 minutes
export const X402_APIS_MAX = 30;

const b64dec = s => { const bin = atob(String(s).trim()); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); };
export const b64enc = s => { const u = new TextEncoder().encode(String(s)); let bin = ''; for (const b of u) bin += String.fromCharCode(b); return btoa(bin); };
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(String(a || ''));

export function hostOf(url) {
  try { const u = new URL(String(url)); return (u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') ? u.host.toLowerCase() : null; } catch (e) { return null; }
}
export function cleanApis(list) {
  if (!Array.isArray(list)) return null;
  const out = [...new Set(list.map(x => String(x || '').trim().toLowerCase()).filter(x => /^[a-z0-9.-]{1,253}(:\d{1,5})?$/.test(x)))];
  return out.length <= X402_APIS_MAX ? out : null;
}

// in: { header } (PAYMENT-REQUIRED value, v2) and/or { body } (the 402 JSON, v1 or v2), plus { url } of the request.
// out: { version, resource: { url, description }, offers: [...] } | { error }
export function parseRequired(input) {
  input = input || {};
  let pr = null;
  try {
    if (typeof input.header === 'string' && input.header.length > 0 && input.header.length < 20000) pr = JSON.parse(b64dec(input.header));
    else if (input.body && typeof input.body === 'object') pr = input.body;
    else if (typeof input.body === 'string' && input.body.length < 50000) pr = JSON.parse(input.body);
  } catch (e) { return { error: 'This is not an x402 payment request.' }; }
  if (!pr || typeof pr !== 'object' || !Array.isArray(pr.accepts)) return { error: 'This is not an x402 payment request.' };
  const version = Number(pr.x402Version) === 2 ? 2 : Number(pr.x402Version) === 1 ? 1 : null;
  if (!version) return { error: 'Unknown x402 version.' };
  const res = pr.resource && typeof pr.resource === 'object' ? pr.resource : null;
  const offers = pr.accepts.slice(0, 20).map(o => {
    if (!o || typeof o !== 'object') return null;
    const net = String(o.network || ''), m = /^eip155:(\d{1,12})$/.exec(net);
    const chainId = version === 2 ? (m ? Number(m[1]) : null) : (V1_NETWORKS[net] || null);
    const amount = String(version === 2 ? o.amount : o.maxAmountRequired ?? o.amount ?? '');
    return { scheme: String(o.scheme || ''), network: net, chainId, amount: /^\d{1,30}$/.test(amount) ? amount : null, asset: String(o.asset || ''), payTo: String(o.payTo || ''),
      maxTimeoutSeconds: Number(o.maxTimeoutSeconds) || 60, extra: o.extra && typeof o.extra === 'object' ? o.extra : {},
      resourceUrl: version === 1 ? (typeof o.resource === 'string' ? o.resource : null) : null, description: version === 1 ? String(o.description || '').slice(0, 200) : '', raw: o };
  }).filter(Boolean);
  return { version, resource: { url: res && typeof res.url === 'string' ? res.url : (offers.find(x => x.resourceUrl) || {}).resourceUrl || null, description: String((res && res.description) || (offers[0] && offers[0].description) || '').slice(0, 200) }, offers, raw: pr };
}

// which offers this wallet can pay: usdcOf(chainId) -> { address, decimals, chain } of the official USDC on a network the agent may use, or null
export function payable(parsed, usdcOf) {
  const ok = [];
  for (const o of parsed.offers) {
    if (o.scheme !== 'exact' || !o.chainId || !o.amount || BigInt(o.amount) <= 0n || !isAddr(o.payTo)) continue;
    const ex = o.extra || {};
    if (ex.assetTransferMethod && ex.assetTransferMethod !== 'eip3009') continue;   // Permit2 / ERC-7710: not in this version
    if (ex.paymentFlow != null || ex.splits != null) continue;                     // unknown flows and multi-payee: skipped
    if (typeof ex.name !== 'string' || typeof ex.version !== 'string' || !ex.name || ex.name.length > 64 || ex.version.length > 16) continue;
    const u = usdcOf(o.chainId); if (!u || String(o.asset).toLowerCase() !== String(u.address).toLowerCase()) continue;
    ok.push({ ...o, usdc: u, usd: Number(BigInt(o.amount)) / 10 ** u.decimals });
  }
  return ok.sort((a, b) => a.usd - b.usd);
}

// the EIP-712 typed data the payer signs (TransferWithAuthorization, x402 exact scheme on EVM)
export function authorizationFor(o, from, nowSec, nonceHex) {
  const validBefore = nowSec + Math.max(10, Math.min(MAX_VALID_SEC, Math.floor(o.maxTimeoutSeconds) || 60));
  const message = { from, to: o.payTo, value: BigInt(o.amount), validAfter: BigInt(nowSec - 60), validBefore: BigInt(validBefore), nonce: nonceHex };
  const typed = { domain: { name: o.extra.name, version: o.extra.version, chainId: o.chainId, verifyingContract: o.asset },
    types: { TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] },
    primaryType: 'TransferWithAuthorization', message };
  return { typed, validBefore };
}

// the header the agent puts on its retry: v2 PAYMENT-SIGNATURE, v1 X-PAYMENT (both base64 JSON)
export function paymentHeader(version, o, parsedRaw, sig, typed) {
  const m = typed.message, authorization = { from: m.from, to: m.to, value: m.value.toString(), validAfter: m.validAfter.toString(), validBefore: m.validBefore.toString(), nonce: m.nonce };
  const payload = version === 2
    ? { x402Version: 2, ...(parsedRaw && parsedRaw.resource ? { resource: parsedRaw.resource } : {}), accepted: o.raw, payload: { signature: sig, authorization }, ...(parsedRaw && parsedRaw.extensions ? { extensions: parsedRaw.extensions } : {}) }
    : { x402Version: 1, scheme: 'exact', network: o.network, payload: { signature: sig, authorization } };
  return { name: version === 2 ? 'PAYMENT-SIGNATURE' : 'X-PAYMENT', value: b64enc(JSON.stringify(payload)), payload };
}
