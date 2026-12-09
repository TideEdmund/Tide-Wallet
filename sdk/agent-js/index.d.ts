// @tidewallet/agent — types. The wallet decides; a refusal is a normal answer, not an exception.

export type Chain = 'base-sepolia' | 'sepolia' | 'ethereum' | 'base' | 'arbitrum' | 'optimism' | 'polygon' | 'linea' | 'zksync' | 'monad' | 'arc' | 'avalanche' | 'hyperevm' | 'sei' | (string & {});
export type Rail = 'switch' | 'chart' | 'sounding' | 'buoy' | 'lighthouse' | 'funds';

export interface TideProvider { request(args: { method: string; params?: object }): Promise<any>; isTide?: boolean; }

export interface RetryOptions { retries?: number; baseMs?: number; maxMs?: number; on?: string[]; }
export interface RateLimitOptions { max?: number; windowMs?: number; mode?: 'wait' | 'throw'; }

export interface StatusEvent { phase: 'connecting' | 'pending' | 'connected' | 'rejected' | 'expired' | 'retry' | 'approval' | 'waiting' | 'sent' | 'cancelled'; [k: string]: any; }

export interface ConnectOptions {
  name?: string; reason?: string;
  provider?: TideProvider; timeout?: number; signal?: AbortSignal;
  onStatus?: (e: StatusEvent) => void;
  /** false: return right away with connection.status = 'pending' instead of waiting for the owner. */
  wait?: boolean;
  retry?: RetryOptions; rateLimit?: RateLimitOptions | false; pollMs?: number;
  /** Per-call timeouts: reads (default 10 s, retried as UNAVAILABLE) and payments (default 120 s, TIMEOUT = outcome unknown). */
  readTimeoutMs?: number; moneyTimeoutMs?: number;
}

export interface AgentView {
  name: string; dailyLine: number; spentToday: number; remaining: number; approveAbove: number; chains: Chain[]; requireSource: boolean; paused: boolean;
  asset: 'USDC'; allowlist: { chain: Chain; address: string; label: string }[]; canSwap: boolean; swapTokens: Record<string, string[]>; swapSlippageBps: number;
  perTxLimit: number | null; weekLine: number | null; spentWeek: number; monthLine: number | null; spentMonth: number;
  hours: { from: string; to: string } | null; accessUntil: number | null; timelockSec: number;
  trading?: TradingRails;
}
/** Trading rails of the agent (null field = rail off). The wallet decides; read them, do not assume them. */
export interface TradingRails {
  maxSlippageBps: number; positionLimitPct: number | null; tradeDailyUsd: number | null; tradedToday: number; cooldownSec: number | null; lastTradeAt: number | null;
  pairs: string[]; drawdownPct: number | null; deviationPct: number; noRefPrice: 'auto' | 'refuse' | 'allow'; orderAutoUsd: number | null; drawdownStopped: boolean;
}
export interface Info { connected: boolean; pending?: boolean; allowed?: boolean; locked: boolean; agent?: AgentView; }

export interface Limits {
  asset: 'USDC';
  remaining: { today: number; week: number | null; month: number | null };
  spent: { today: number; week: number; month: number };
  lines: { day: number; week: number | null; month: number | null };
  perTxLimit: number | null; approveAbove: number; maxPayNow: number;
  hours: { from: string; to: string } | null; chains: Chain[]; canSwap: boolean; swapTokens: Record<string, string[]>;
  requireSource: boolean; allowlist: { chain: Chain; address: string; label: string }[]; paused: boolean; accessUntil: number | null; timelockSec: number;
  trading: TradingRails | null;
}

export interface PayParams { chain: Chain; amount: number | string; to: string; source: string; what?: string; asset?: 'USDC'; idempotencyKey?: string; waitForApproval?: boolean; signal?: AbortSignal; }
export interface SwapParams { chain: Chain; from: string; to: string; amount: number | string; source: string; what?: string; /** at most trading.maxSlippageBps (SLIPPAGE_LIMIT otherwise) */ slippageBps?: number; idempotencyKey?: string; waitForApproval?: boolean; signal?: AbortSignal; }
export interface CheckParams { type?: 'pay' | 'swap'; chain: Chain; amount: number | string; to?: string; from?: string; source?: string; asset?: 'USDC'; }

export interface Sent { status: 'sent'; receipt: any; receiptId?: string | null; approvalId?: string; replayed?: boolean; }
export interface Refused { status: 'refused'; rail: Rail | null; code: string; message: string; explain: string; replayed?: boolean; }
export interface Pending { status: 'pending'; approvalId: string; expiresAt: number; message: string; replayed?: boolean; wait(opt?: { signal?: AbortSignal; pollMs?: number }): Promise<Final>; }
export interface Final { status: 'sent' | 'cancelled' | 'expired' | 'unknown'; approvalId: string; receipt?: any; message?: string; }
export type PayResult = Sent | Refused | Pending;

// ---------- trading: the owner approves a plan or an order ONCE; every step still goes through the rails ----------
export type PlanType = 'dca' | 'rebalance' | 'recurring_payment';
export interface PlanParams {
  type: PlanType;
  /** dca: { chain, from, to, amount } · rebalance: { chain, targets: { ETH: 50, USDC: 50 }, tolerancePct?, maxStepUsd } · recurring_payment: { chain, to, amount } (USDC, allow-listed address) */
  params: { chain: Chain; from?: string; to?: string; amount?: number; targets?: Record<string, number>; tolerancePct?: number; maxStepUsd?: number };
  /** { everySec } (60 s … 90 days) or '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '7d' | '30d' */
  schedule: { everySec: number } | string;
  until?: number; maxRuns?: number;
  /** total cap of the plan in USD: a step that would cross it does not run */
  budget: number; source: string; what?: string;
}
export type PlanStatus = 'pending' | 'active' | 'paused' | 'completed' | 'cancelled' | 'rejected' | 'expired';
export interface PlanView { id: string; type: PlanType; chain: Chain; params: object; everySec: number; every: string; budget: number; spent: number; left: number; until: number | null; maxRuns: number | null; runs: number; missed: number;
  status: PlanStatus; createdAt: number; expiresAt: number | null; nextAt: number | null; stepUsd: number; text: string; endReason: string | null; history: { ts: number; status: 'done' | 'skipped' | 'idle' | 'missed'; rail?: Rail; code?: string; usd?: number; n?: number; message?: string }[]; }
export type OrderType = 'limit_buy' | 'limit_sell' | 'take_profit' | 'stop_loss';
/** pair 'BASE/QUOTE' (price = QUOTE per 1 BASE); amount in the coin you give: QUOTE for limit_buy, BASE otherwise */
export interface OrderParams { type: OrderType; chain: Chain; pair: string; amount: number; triggerPrice: number; expiresAt?: number; slippageBps?: number; source: string; what?: string; }
export type OrderStatus = 'pending' | 'active' | 'paused' | 'filled' | 'cancelled' | 'expired' | 'failed' | 'rejected';
export interface OrderView { id: string; type: OrderType; chain: Chain; pair: string; amount: number; from: string; to: string; triggerPrice: number; expiresAt: number; status: OrderStatus; notionalUsd: number; auto: boolean;
  lastPrice: number | null; fill: { ts: number; price: number | null; receive: number; usd: number; receiptId: string; hash: string } | null; text: string; endReason: string | null; history: object[]; }
export type PlanResult = { status: 'pending'; planId: string; expiresAt: number; message?: string; wait(o?: { signal?: AbortSignal; pollMs?: number }): Promise<{ status: PlanStatus | 'unknown'; id: string; plan?: PlanView }> } | Refused;
export type OrderResult = { status: 'pending'; orderId: string; expiresAt: number; message?: string; wait(o?: { signal?: AbortSignal; pollMs?: number }): Promise<{ status: OrderStatus | 'unknown'; id: string; order?: OrderView }> }
  | { status: 'active'; orderId: string; expiresAt: number; message?: string } | Refused;
export interface TradeRow { id: string; ts: number; chain: Chain; from: string; to: string; amount: number; receive: number; usd: number; pnl: number; unmatched: number; planId: string | null; orderId: string | null; }
export interface Report {
  days: 7 | 30; from: number; method: 'FIFO'; basis: string; paidUsd: number; swapVolumeUsd: number; trades: number; realizedUsd: number; unrealizedUsd: number; realizedAllTimeUsd: number;
  positions: { chain: Chain; sym: string; amount: number; cost: number; price: number | null; value: number | null; pnl: number | null }[];
  best: TradeRow[]; worst: TradeRow[]; recent: TradeRow[]; unmatched: boolean;
  refusals: { byRail: Partial<Record<Rail, number>>; byCode: Record<string, number>; total: number };
  series: { day: string; paid: number; swaps: number; realized: number; cum: number }[]; plans: number; orders: number;
}

export interface CheckResult { verdict: 'allowed' | 'refused' | 'needs_approval' | 'unknown' | 'error'; rail?: Rail | null; code?: string | null; message: string; estimate: boolean; source: 'wallet' | 'local'; note?: string; }

export class TideError extends Error {
  constructor(code: string, message?: string, extra?: { retryable?: boolean; rail?: string; retryAfterMs?: number; status?: number; data?: any });
  code: string; retryable: boolean; rail?: string; retryAfterMs?: number; status?: number; data?: any;
}

export class TideAgent {
  constructor(provider: TideProvider, opt?: Omit<ConnectOptions, 'provider'>);
  static connect(opt?: ConnectOptions): Promise<TideAgent>;
  agent: AgentView | null;
  connection: { status: 'pending' | 'connected' | 'rejected' | 'expired' | 'disconnected'; requestId?: string; expiresAt?: number } | null;
  on(event: 'status', fn: (e: StatusEvent) => void): () => void;
  call(method: string, params?: object, opt?: { signal?: AbortSignal }): Promise<any>;
  requestConnect(opt?: { name?: string; reason?: string; wait?: boolean; signal?: AbortSignal }): Promise<TideAgent>;
  waitConnected(opt?: { signal?: AbortSignal; pollMs?: number }): Promise<TideAgent>;
  info(opt?: { signal?: AbortSignal }): Promise<Info>;
  limits(opt?: { signal?: AbortSignal }): Promise<Limits>;
  check(p: CheckParams, opt?: { signal?: AbortSignal; local?: boolean }): Promise<CheckResult>;
  pay(p: PayParams & { waitForApproval: true }, opt?: object): Promise<Sent | Refused | Final>;
  pay(p: PayParams, opt?: { waitForApproval?: boolean; signal?: AbortSignal }): Promise<PayResult | Final>;
  swap(p: SwapParams, opt?: { waitForApproval?: boolean; signal?: AbortSignal }): Promise<PayResult | Final>;
  /** x402: pay an API that answered 402 (header = PAYMENT-REQUIRED value for v2, body = the 402 JSON for v1). A sent result carries payment. */
  x402(p: { url: string; header?: string; body?: unknown; what?: string; idempotencyKey?: string; waitForApproval?: boolean }, opt?: { waitForApproval?: boolean; signal?: AbortSignal }): Promise<(PayResult & { payment?: { header: 'PAYMENT-SIGNATURE' | 'X-PAYMENT'; value: string } }) | Final>;
  /** fetch() that pays a 402 through the wallet's rails (waiting for the owner if needed) and retries once. Throws TideError if not paid. */
  fetch(url: string | URL, init?: RequestInit, opt?: { what?: string; waitForApproval?: boolean; fetch?: typeof fetch }): Promise<Response & { tidePayment?: { receipt: unknown; settlement: string | null } }>;
  status(approvalId: string, opt?: { signal?: AbortSignal }): Promise<{ status: 'pending' | 'sending' | 'approved' | 'cancelled' | 'expired' | 'unknown'; expiresAt?: number; receipt?: any; message?: string }>;
  waitApproval(approvalId: string, opt?: { expiresAt?: number; signal?: AbortSignal; pollMs?: number }): Promise<Final>;
  disconnect(opt?: { signal?: AbortSignal }): Promise<{ ok?: boolean }>;
  plan(p: PlanParams, opt?: { signal?: AbortSignal }): Promise<PlanResult>;
  plans(opt?: { signal?: AbortSignal }): Promise<PlanView[]>;
  cancelPlan(planId: string, opt?: { signal?: AbortSignal }): Promise<{ status: 'cancelled' }>;
  waitPlan(planId: string, opt?: { expiresAt?: number; signal?: AbortSignal; pollMs?: number }): Promise<{ status: PlanStatus | 'unknown'; id: string; plan?: PlanView }>;
  order(p: OrderParams, opt?: { signal?: AbortSignal }): Promise<OrderResult>;
  orders(opt?: { signal?: AbortSignal }): Promise<OrderView[]>;
  cancelOrder(orderId: string, opt?: { signal?: AbortSignal }): Promise<{ status: 'cancelled' }>;
  waitOrder(orderId: string, opt?: { expiresAt?: number; signal?: AbortSignal; pollMs?: number }): Promise<{ status: OrderStatus | 'unknown'; id: string; order?: OrderView }>;
  report(p?: { days?: 7 | 30 }, opt?: { signal?: AbortSignal }): Promise<Report>;
}

export class RateLimiter { constructor(opt?: RateLimitOptions); acquire(signal?: AbortSignal): Promise<void>; waitMs(): number; penalize(): void; }
export function waitForTide(opt?: { timeout?: number; provider?: TideProvider; signal?: AbortSignal; window?: any }): Promise<TideProvider>;
export function explainRefusal(code: string): string;
export function toLimits(agent: AgentView): Limits;
export function estimate(agent: AgentView, act: CheckParams): CheckResult;
export const EXPLAIN: Record<string, string>;
export const RETRYABLE: Set<string>;
export const NOTHING_SENT: Set<string>;
export const VERSION: string;
export default TideAgent;
