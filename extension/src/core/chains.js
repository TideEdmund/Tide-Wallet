// Networks and tokens. Signing and sending on live networks: EVM (CHAINS: mainnets and the Base Sepolia / Sepolia testnets) and non-EVM mainnets
// (NONEVM: Bitcoin, Solana, Tron, Stellar; their own keys and transaction formats, src/core/nonevm/). "soon" (SOON: Tempo) is display only.
// Testnet token addresses are pinned and verified on-chain (tools/check-tokens.mjs). Mainnet USDC uses the official Circle addresses
// (field usdc.source). Other mainnet tokens come from
// src/core/registry.json: built by tools/build-registry.mjs from public lists (see static/logos/SOURCES.md); at runtime
// the extension never fetches third-party lists. List data is treated as untrusted: cleaned and validated on load.

import { getAddress } from 'viem';
import REGISTRY from './registry.json' with { type: 'json' };

export const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
// control characters, zero-width and bidi overrides
const CTL_RE = new RegExp('[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]', 'g');
export const cleanText = (x, n) => (x == null ? '' : String(x)).replace(CTL_RE, '').replace(/\s+/g, ' ').trim().slice(0, n);
const LOGO_RE = /^logos\/(chains|tokens)\/[a-z0-9][a-z0-9._-]{0,40}\.(png|svg|webp)$/;
const safeLogo = p => (typeof p === 'string' && LOGO_RE.test(p) && !p.includes('..') ? p : null);

// ---------- networks ----------
// All wallet networks in display order ("Select network" sheet): main list, "Additional networks", "Test networks".
// live (enabled:true): rpc + exactly one rpcFallback, both verified with live eth_chainId/eth_blockNumber (tools/check-chains.mjs);
// engine.makeFailover switches on primary failure or timeout; chainId is checked before every signature.
// soon (enabled:false): name and logo only; no rpc, no addresses, no keys created, the engine never touches them.
// gas: 'eip1559' (type 2) or 'legacy' (gasPrice, BNB Chain). l1Fee: 'op' = OP Stack network, the L1 data fee is added to the fee
// (GasPriceOracle 0x42…0F.getL1FeeUpperBound). multicall3: Multicall3 address (eth_getCode verified), token balances in one call.
// usdc: official USDC address of the network + source (agents pay with it); null = no Circle USDC on this network, agents unavailable there.
// Manifest: connect-src and host_permissions are exactly the rpc/rpcFallback hosts of live networks; build.mjs checks this.
export const USDC_SOURCE = 'Circle, developers.circle.com/stablecoins/usdc-contract-addresses (checked 2026-11-27)';
const MC3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const LIVE = [
  // id, name, chainId, symbol, nativeName, nativeLogo, rpc, fallback, explorer, group, extra
  ['ethereum', 'Ethereum', 1, 'ETH', 'Ether', 'eth.webp', 'https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://etherscan.io', 'main',
    { usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' }],
  ['linea', 'Linea', 59144, 'ETH', 'Ether', 'eth.webp', 'https://rpc.linea.build', 'https://linea-rpc.publicnode.com', 'https://lineascan.build', 'main',
    { usdc: '0x176211869cA2b568f2A7D4EE941E073a821EE1ff' }],
  ['base', 'Base', 8453, 'ETH', 'Ether', 'eth.webp', 'https://mainnet.base.org', 'https://base-rpc.publicnode.com', 'https://basescan.org', 'main',
    { usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', l1Fee: 'op' }],
  ['arbitrum', 'Arbitrum', 42161, 'ETH', 'Ether', 'eth.webp', 'https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com', 'https://arbiscan.io', 'main',
    { usdc: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' }],
  ['bnb', 'BNB Chain', 56, 'BNB', 'BNB', 'bnb.webp', 'https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com', 'https://bscscan.com', 'main',
    { gas: 'legacy', usdc: null, usdcNote: 'Circle does not issue USDC on BNB Chain (the USDC there is Binance-Peg). Agents cannot pay on BNB Chain.' }],
  ['optimism', 'OP', 10, 'ETH', 'Ether', 'eth.webp', 'https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com', 'https://optimistic.etherscan.io', 'main',
    { usdc: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', l1Fee: 'op' }],
  ['polygon', 'Polygon', 137, 'POL', 'POL', 'pol.webp', 'https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://polygonscan.com', 'main',
    { usdc: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359' }],
  ['monad', 'Monad', 143, 'MON', 'Monad', 'mon.svg', 'https://rpc.monad.xyz', 'https://rpc-mainnet.monadinfra.com', 'https://monadscan.com', 'main',
    { usdc: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603' }],
  // Arc: gas is paid in USDC; native coin = USDC (18 decimals), ERC-20 interface 0x3600…0000 (6 decimals), same balance.
  ['arc', 'Arc', 5042, 'USDC', 'USDC', 'usdc.webp', 'https://rpc.mainnet.arc.io', 'https://arc.drpc.org', 'https://explorer.arc.io', 'main',
    { usdc: '0x3600000000000000000000000000000000000000', usdcNative: true }],
  ['robinhood', 'Robinhood Chain', 4663, 'ETH', 'Ether', 'eth.webp', 'https://rpc.mainnet.chain.robinhood.com', 'https://robinhood.drpc.org', 'https://robinhoodchain.blockscout.com', 'main',
    { usdc: null, usdcNote: 'Not on the Circle USDC list. Agents cannot pay on Robinhood Chain.' }],
  ['zksync', 'zkSync Era', 324, 'ETH', 'Ether', 'eth.webp', 'https://mainnet.era.zksync.io', 'https://zksync.drpc.org', 'https://explorer.zksync.io', 'main',
    { usdc: '0x1d17CBcF0D6D143135aE902365D2E5e2A16538D4', multicall3: '0xF9cda624FBC7e059355ce98a31693d299FACd963' }],
  ['avalanche', 'Avalanche', 43114, 'AVAX', 'Avalanche', 'avax.webp', 'https://api.avax.network/ext/bc/C/rpc', 'https://avalanche-c-chain-rpc.publicnode.com', 'https://snowtrace.io', 'additional',
    { usdc: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E' }],
  ['hyperevm', 'HyperEVM', 999, 'HYPE', 'HYPE', 'hype.svg', 'https://rpc.hyperliquid.xyz/evm', 'https://hyperliquid.drpc.org', 'https://hyperevmscan.io', 'additional',
    { usdc: '0xb88339CB7199b77E23DB6E890353E22632Ba630f' }],
  ['megaeth', 'MegaETH', 4326, 'ETH', 'Ether', 'eth.webp', 'https://mainnet.megaeth.com/rpc', 'https://megaeth.drpc.org', 'https://mega.etherscan.io', 'additional',
    { usdc: null, usdcNote: 'Not on the Circle USDC list. Agents cannot pay on MegaETH.', l1Fee: 'op' }],
  ['sei', 'Sei', 1329, 'SEI', 'Sei', 'sei.svg', 'https://evm-rpc.sei-apis.com', 'https://sei-evm-rpc.publicnode.com', 'https://seiscan.io', 'additional',
    { usdc: '0xe15fC38F6D8c56aF07bbCBe3BAf5708A2Bf42392' }]
];
const SVG_LOGO = ['monad', 'arc', 'robinhood', 'hyperevm', 'megaeth', 'sei'];
// Mainnet prices (engine.getPrices, DefiLlama coins API): DefiLlama network name (token = '<llama>:<address>') and coingecko id of the native coin
// ('coingecko:<id>'). Verified with live coins.llama.fi/prices/current requests (tools/check-prices.mjs). null = DefiLlama has no such network:
// tokens there get no price, the native coin still gets one by coingecko id. Testnets never query DefiLlama.
export const LLAMA_CHAIN = { ethereum: 'ethereum', linea: 'linea', base: 'base', arbitrum: 'arbitrum', bnb: 'bsc', optimism: 'optimism', polygon: 'polygon',
  monad: 'monad', arc: 'arc', robinhood: 'robinhood', zksync: 'era', avalanche: 'avax', hyperevm: 'hyperliquid', megaeth: 'megaeth', sei: 'sei' };
export const NATIVE_CG = { ETH: 'ethereum', BNB: 'binancecoin', POL: 'polygon-ecosystem-token', MON: 'monad', USDC: 'usd-coin', AVAX: 'avalanche-2', HYPE: 'hyperliquid', SEI: 'sei-network' };
const MAINNETS = LIVE.map(([id, name, chainId, symbol, nativeName, nativeLogo, rpc, fb, explorer, group, x]) => ({
  id, name, chainId, symbol, nativeName, nativeLogo, family: 'evm', testnet: false, enabled: true, group, rpc, rpcFallback: [fb], explorer,
  logo: 'logos/chains/' + id + (SVG_LOGO.includes(id) ? '.svg' : '.png'),
  gas: x.gas || 'eip1559', l1Fee: x.l1Fee || null, multicall3: x.multicall3 || MC3,
  usdc: x.usdc ? { address: x.usdc, source: USDC_SOURCE, native: !!x.usdcNative } : null, usdcNote: x.usdcNote || null,
  llama: LLAMA_CHAIN[id] || null, nativeCg: NATIVE_CG[symbol] || null
}));
export const TESTNETS = [
  { id: 'base-sepolia', name: 'Base Sepolia', chainId: 84532, symbol: 'ETH', family: 'evm', testnet: true, enabled: true, group: 'test', gas: 'eip1559', l1Fee: null, multicall3: null,
    rpc: 'https://sepolia.base.org', rpcFallback: ['https://base-sepolia-rpc.publicnode.com'], explorer: 'https://sepolia.basescan.org', logo: 'logos/chains/base-sepolia.png',
    usdc: { address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', source: USDC_SOURCE + ' · testnet', native: false } },
  { id: 'sepolia', name: 'Sepolia', chainId: 11155111, symbol: 'ETH', family: 'evm', testnet: true, enabled: true, group: 'test', gas: 'eip1559', l1Fee: null, multicall3: null,
    rpc: 'https://ethereum-sepolia-rpc.publicnode.com', rpcFallback: ['https://sepolia.gateway.tenderly.co'], explorer: 'https://sepolia.etherscan.io', logo: 'logos/chains/sepolia.png',
    usdc: { address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', source: USDC_SOURCE + ' · testnet', native: false } }
];
// Networks the wallet works on (sign, send, swap). Testnets first: CHAINS[0] is the default network for chat and agents.
export const CHAINS = [...TESTNETS, ...MAINNETS];

// ---------- non-EVM mainnets: Bitcoin, Solana, Tron, Stellar (live, real money) ----------
// Own keys from the same phrase (src/core/nonevm/derive.js: BIP84 / SLIP-0010), own signing and transaction formats (nonevm/*.js),
// own nodes: rpc + exactly one rpcFallback (public, no API keys), both in CSP connect-src and host_permissions (build.mjs checks).
// The node sees the wallet address (like an EVM RPC); a balance is impossible without it. The address never goes to DefiLlama (prices are batched by coingecko id).
// Swaps on these networks are "soon" (swapQuote answers NO_DEX with a clear text); agents are EVM only (Circle USDC to an EVM address).
// decimals of the native coin; reserve = how much native coin the MAX button leaves for fees / reserve (a UI hint).
export const NONEVM = [
  { id: 'bitcoin', name: 'Bitcoin', family: 'bitcoin', symbol: 'BTC', nativeName: 'Bitcoin', decimals: 8, rpc: 'https://mempool.space/api', rpcFallback: ['https://blockstream.info/api'],
    explorer: 'https://mempool.space', txPath: '/tx/', addrPath: '/address/', nativeCg: 'bitcoin', llama: null, reserve: 0.00002, feeLevels: true, memo: false,
    addressHint: 'bc1…, 1… or 3…', path: "m/84'/0'/i'/0/0" },
  { id: 'solana', name: 'Solana', family: 'solana', symbol: 'SOL', nativeName: 'Solana', decimals: 9, rpc: 'https://api.mainnet-beta.solana.com', rpcFallback: ['https://solana-rpc.publicnode.com'],
    explorer: 'https://solscan.io', txPath: '/tx/', addrPath: '/account/', nativeCg: 'solana', llama: 'solana', reserve: 0.002, feeLevels: false, memo: false,
    addressHint: 'base58, 32–44 characters', path: "m/44'/501'/i'/0'" },
  { id: 'tron', name: 'Tron', family: 'tron', symbol: 'TRX', nativeName: 'Tron', decimals: 6, rpc: 'https://api.trongrid.io', rpcFallback: ['https://tron-rpc.publicnode.com'],
    explorer: 'https://tronscan.org', txPath: '/#/transaction/', addrPath: '/#/address/', nativeCg: 'tron', llama: 'tron', reserve: 2, feeLevels: false, memo: false,
    addressHint: 'T…, 34 characters', path: "m/44'/195'/i'/0/0" },
  { id: 'stellar', name: 'Stellar', family: 'stellar', symbol: 'XLM', nativeName: 'Stellar Lumens', decimals: 7, rpc: 'https://horizon.stellar.org', rpcFallback: ['https://horizon.stellar.lobstr.co'],
    explorer: 'https://stellar.expert/explorer/public', txPath: '/tx/', addrPath: '/account/', nativeCg: 'stellar', llama: null, reserve: 1.01, feeLevels: false, memo: true,
    addressHint: 'G…, 56 characters', path: "m/44'/148'/i'" }
].map(c => ({ ...c, chainId: null, testnet: false, enabled: true, nonEvm: true, group: 'main', gas: null, l1Fee: null, multicall3: null, usdc: null,
  usdcNote: 'Agents pay in USDC on EVM networks only in this version: ' + c.name + ' is for your own sends and receives.', logo: 'logos/chains/' + c.id + '.svg' }));
// non-EVM tokens: pinned by hand (official issuer addresses), the registry never touches them
const NONEVM_TOKENS = {
  bitcoin: [{ symbol: 'BTC', name: 'Bitcoin', decimals: 8, native: true, logo: 'logos/chains/bitcoin.svg', rank: 1 }],
  solana: [{ symbol: 'SOL', name: 'Solana', decimals: 9, native: true, logo: 'logos/chains/solana.svg', rank: 1 },
    // Circle: developers.circle.com/stablecoins/usdc-contract-addresses; Tether: tether.to/supported-protocols (SPL Token, not Token-2022)
    { symbol: 'USDC', name: 'USD Coin', decimals: 6, address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', usd: 1, logo: 'logos/tokens/usdc.webp', rank: 2 },
    { symbol: 'USDT', name: 'Tether USD', decimals: 6, address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', usd: 1, logo: 'logos/tokens/usdt.webp', rank: 3 }],
  tron: [{ symbol: 'TRX', name: 'Tron', decimals: 6, native: true, logo: 'logos/chains/tron.svg', rank: 1 },
    { symbol: 'USDT', name: 'Tether USD', decimals: 6, address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', usd: 1, logo: 'logos/tokens/usdt.webp', rank: 2 }],
  stellar: [{ symbol: 'XLM', name: 'Stellar Lumens', decimals: 7, native: true, logo: 'logos/chains/stellar.svg', rank: 1 },
    { symbol: 'USDC', name: 'USD Coin', decimals: 7, address: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', usd: 1, logo: 'logos/tokens/usdc.webp', rank: 2 }]
};

// ---------- "soon": listed with a logo, inactive; no RPC, no addresses, no keys ----------
// Tempo (chainId 4217) is an EVM network WITHOUT a native coin: the fee is paid in a TIP-20 stablecoin chosen per transaction
// (Tempo type 0x76, feeToken field). viem supports this type (viem/tempo), but the wallet has no verified list of mainnet TIP-20s,
// no fee-coin picker and no fee estimate in a stablecoin, and signing is not verified on real network data. We do not guess the format: soon.
const SOON_LIST = [
  ['tempo', 'Tempo', 'evm', null, 'additional', 'No native coin: every Tempo transaction pays its fee in a TIP-20 stablecoin (transaction type 0x76, feeToken). The wallet has no checked Tempo token list and no stablecoin-fee flow yet, so it does not sign there.']
];
export const SOON = SOON_LIST.map(([id, name, family, symbol, group, why]) => ({ id, name, chainId: null, symbol, family, testnet: false, enabled: false, group, soonReason: why,
  rpc: null, rpcFallback: [], explorer: null, logo: 'logos/chains/' + id + '.svg', usdc: null }));
export const SHOWCASE = SOON;                                              // old name: display-only networks

// display order: main list, then Additional networks, then Test networks
const ORDER = ['ethereum', 'linea', 'base', 'arbitrum', 'bnb', 'optimism', 'polygon', 'monad', 'arc', 'robinhood', 'zksync', 'bitcoin', 'solana', 'tron', 'stellar',
  'avalanche', 'hyperevm', 'megaeth', 'sei', 'tempo', 'base-sepolia', 'sepolia'];
// all live networks (EVM + non-EVM): CSP, host_permissions, prices; CHAINS is EVM only (viem, EVM signing)
export const LIVE_CHAINS = [...CHAINS, ...NONEVM];
export const ALL_CHAINS = [...CHAINS, ...NONEVM, ...SOON].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
export const MAINNET_IDS = MAINNETS.map(c => c.id);
export const nonEvmById = id => NONEVM.find(c => c.id === id) || null;
// agents pay only with the network's official USDC: testnets and mainnets with a Circle address
export const agentChainOk = c => !!(c && c.enabled && c.usdc);

// ---------- tokens ----------
// Pinned testnet tokens (verified on-chain). rank: lower means higher in the list.
const PINNED = {
  'base-sepolia': [
    { symbol: 'ETH', name: 'Ether (test)', decimals: 18, native: true, logo: 'logos/tokens/eth.webp', rank: 1 },
    { symbol: 'USDC', name: 'USD Coin (test)', decimals: 6, address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', usd: 1, logo: 'logos/tokens/usdc.webp', rank: 2 }
  ],
  sepolia: [
    { symbol: 'ETH', name: 'Ether (test)', decimals: 18, native: true, logo: 'logos/tokens/eth.webp', rank: 1 },
    { symbol: 'USDC', name: 'USD Coin (test)', decimals: 6, address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', usd: 1, logo: 'logos/tokens/usdc.webp', rank: 2 }
  ]
};

// one token from untrusted data -> clean record or null
export function normalizeToken(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (String(raw.symbol == null ? '' : raw.symbol).length > 12) return null;                // an overly long symbol is dropped, not truncated
  const symbol = cleanText(raw.symbol, 12), name = cleanText(raw.name, 40) || symbol;
  const decimals = raw.decimals;
  if (!/^[\w.$+\-]{1,12}$/.test(symbol)) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const t = { symbol, name, decimals, logo: safeLogo(raw.logo), rank: Number.isFinite(raw.rank) ? Math.max(1, Math.min(1e6, Math.round(raw.rank))) : 1e6 };
  if (raw.native) t.native = true;
  else { try { t.address = getAddress(String(raw.address)); } catch (e) { return null; } if (/^0x0{40}$/.test(t.address)) return null; }
  if (raw.usd) t.usd = raw.usd;
  return t;
}

function buildTokens() {
  const out = {};
  for (const c of CHAINS) {                                                   // soon networks have no tokens
    const list = [];
    if (PINNED[c.id]) PINNED[c.id].forEach(t => list.push(normalizeToken(t)));
    else {
      list.push(normalizeToken({ symbol: c.symbol, name: c.nativeName || c.symbol, decimals: 18, native: true, logo: 'logos/tokens/' + c.nativeLogo, rank: 1 }));
      const seen = new Set([c.symbol]), addrs = new Set();
      // the network's official USDC (Circle) is pinned second, priced 1 USD; registry entries with the same name (bridged, Binance-Peg) do not duplicate it
      if (c.usdc && !c.usdc.native) { const u = normalizeToken({ symbol: 'USDC', name: 'USD Coin', decimals: 6, address: c.usdc.address, usd: 1, logo: 'logos/tokens/usdc.webp', rank: 2 }); list.push(u); seen.add('USDC'); addrs.add(u.address.toLowerCase()); }
      if (c.usdc && c.usdc.native) list[0].usd = 1;                          // Arc: the native coin is USDC
      for (const raw of ((REGISTRY.chains || {})[c.id] || [])) {
        const t = normalizeToken(raw);
        if (!t || seen.has(t.symbol) || addrs.has(t.address.toLowerCase())) continue;     // duplicate symbol on one network: keep the first
        seen.add(t.symbol); addrs.add(t.address.toLowerCase()); list.push(t);
      }
    }
    out[c.id] = list.filter(Boolean);
  }
  for (const c of NONEVM) out[c.id] = NONEVM_TOKENS[c.id].map(t => ({ ...t }));
  for (const c of SOON) out[c.id] = [];
  return out;
}
export const TOKENS = buildTokens();
// TIDE (Robinhood Chain): its address is not known at build time. The engine adds it once the address is known
// (PASS_TOKEN in pass.js, or the one our server feed announces). Same rules as the registry: one entry per address and per symbol.
export const TIDE = { chain: 'robinhood', symbol: 'TIDE', name: 'Tide', decimals: 18, logo: 'logos/tokens/tide.webp', rank: 3 };
export function addRuntimeToken(chain, raw) {
  const list = TOKENS[chain], t = normalizeToken(raw); if (!list || !t || !t.address) return false;
  if (list.some(x => x.symbol === t.symbol || (x.address && x.address.toLowerCase() === t.address.toLowerCase()))) return false;
  list.push(t); return true;
}
// The official TIDE entry: added, or moved to a new signed address (0.2.9; before, a second address was refused and the list kept the old one
// while the pass read the new one). Only an entry this function made is replaced; a registry token with the same symbol is never touched.
export function setOfficialToken(chain, raw) {
  const list = TOKENS[chain], t = normalizeToken(raw); if (!list || !t || !t.address) return false;
  const i = list.findIndex(x => x.official && x.symbol === t.symbol);
  if (i >= 0 && list[i].address.toLowerCase() === t.address.toLowerCase()) return true;
  if (list.some((x, k) => k !== i && (x.symbol === t.symbol || (x.address && x.address.toLowerCase() === t.address.toLowerCase())))) return false;
  t.official = true;
  if (i >= 0) list.splice(i, 1, t); else list.push(t);
  return true;
}
export function clearOfficialToken(chain, symbol) { const list = TOKENS[chain], i = list ? list.findIndex(x => x.official && x.symbol === symbol) : -1; if (i >= 0) list.splice(i, 1); return i >= 0; }

// Swap: Uniswap v3 directly (testnets and mainnets with a verified deployment). Addresses are pinned and verified on-chain
// (tools/check-dex.mjs: router.factory() = quoter.factory() = factory, router.WETH9() = quoter.WETH9() = weth).
export const DEX = {
  'base-sepolia': { name: 'Uniswap v3', router: '0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4', quoter: '0xC5290058841028F1614F3A6F0F5816cAd0df5E27',
    factory: '0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24', weth: '0x4200000000000000000000000000000000000006', fees: [500, 3000, 10000] },
  sepolia: { name: 'Uniswap v3', router: '0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E', quoter: '0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3',
    factory: '0x0227628f3F023bb0B980b67D528571c95c6DaC1c', weth: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14', fees: [500, 3000, 10000] },
  // Mainnets: official Uniswap v3 deployments (docs.uniswap.org/contracts/v3/reference/deployments): SwapRouter02 + QuoterV2.
  // Verified with live calls (tools/check-dex.mjs --mainnets): router/quoter.factory() = factory, WETH9() = weth, a native -> USDC quote works.
  // Other live networks (Linea, Monad, Arc, Robinhood Chain, zkSync Era, HyperEVM, MegaETH, Sei) have no verified quoter/router:
  // swap there answers "Quote unavailable · no swaps on this network yet" (NO_DEX) instead of failing.
  ethereum: { name: 'Uniswap v3', router: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45', quoter: '0x61fFE014bA17989E743c5F6cB21bF9697530B21e',
    factory: '0x1F98431c8aD98523631AE4a59f267346ea31F984', weth: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', fees: [500, 3000, 10000] },
  arbitrum: { name: 'Uniswap v3', router: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45', quoter: '0x61fFE014bA17989E743c5F6cB21bF9697530B21e',
    factory: '0x1F98431c8aD98523631AE4a59f267346ea31F984', weth: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', fees: [500, 3000, 10000] },
  optimism: { name: 'Uniswap v3', router: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45', quoter: '0x61fFE014bA17989E743c5F6cB21bF9697530B21e',
    factory: '0x1F98431c8aD98523631AE4a59f267346ea31F984', weth: '0x4200000000000000000000000000000000000006', fees: [500, 3000, 10000] },
  polygon: { name: 'Uniswap v3', router: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45', quoter: '0x61fFE014bA17989E743c5F6cB21bF9697530B21e',
    factory: '0x1F98431c8aD98523631AE4a59f267346ea31F984', weth: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', fees: [500, 3000, 10000] },
  base: { name: 'Uniswap v3', router: '0x2626664c2603336E57B271c5C0b26F421741e481', quoter: '0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a',
    factory: '0x33128a8fC17869897dcE68Ed026d694621f6FDfD', weth: '0x4200000000000000000000000000000000000006', fees: [500, 3000, 10000] },
  bnb: { name: 'Uniswap v3', router: '0xB971eF87ede563556b2ED4b1C0b0019111Dd85d2', quoter: '0x78D78E420Da98ad378D7799bE8f4AF69033EB077',
    factory: '0xdB1d10011AD0Ff90774D0C6Bb92e5C5c8b4461F7', weth: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', fees: [500, 3000, 10000] },
  avalanche: { name: 'Uniswap v3', router: '0xbb00FF08d01D300023C629E8fFfFcb65A5a578cE', quoter: '0xbe0F5544EC67e9B3b2D979aaA43f18Fd87E6257F',
    factory: '0x740b1c1de25031C31FF4fC9A62f554A55cdC1baD', weth: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', fees: [500, 3000, 10000] }
};

// chainById/tokenOf: working networks only (signing possible). anyChainById: display networks too.
export const chainById = id => CHAINS.find(c => c.id === id) || null;
export const anyChainById = id => ALL_CHAINS.find(c => c.id === id) || null;
export const tokenOf = (chain, sym) => (TOKENS[chain] || []).find(t => t.symbol === sym) || null;
// symbol or address -> network token (address case-insensitive)
export function findToken(chain, ref) {
  const list = TOKENS[chain] || [], r = String(ref == null ? '' : ref).trim();
  if (!r) return null;
  if (ADDR_RE.test(r)) return list.find(t => t.address && t.address.toLowerCase() === r.toLowerCase()) || null;
  const exact = list.find(t => t.address && !ADDR_RE.test(t.address) && t.address === r); if (exact) return exact;   // non-EVM: mint / contract / issuer (case matters)
  return list.find(t => t.symbol === r) || list.find(t => t.symbol.toLowerCase() === r.toLowerCase()) || null;
}
