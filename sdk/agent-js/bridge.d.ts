// @tidewallet/agent/bridge — Node client for tide-bridge.
import { TideError, Limits, Info, CheckParams, CheckResult, PayParams, SwapParams, Sent, Refused, Final, explainRefusal, PlanParams, PlanResult, PlanView, OrderParams, OrderResult, OrderView, Report } from './index';
export interface BridgePending { status: 'pending'; approvalId: string; expiresAt: number; message: string; wait(): Promise<Final>; }
export class TideBridgeClient {
  constructor(opt?: { url?: string; token?: string; tokenFile?: string; name?: string; timeoutMs?: number; retries?: number });
  url: string; name: string;
  health(): Promise<{ bridge: string; version: string; page: boolean; tide: boolean; connected: boolean; pending: boolean; origin: string | null }>;
  connect(p?: { name?: string; reason?: string; wait?: boolean }): Promise<{ status: 'connected' | 'pending'; agent?: any; requestId?: string; expiresAt?: number }>;
  info(): Promise<Info>;
  limits(): Promise<Limits>;
  check(p: CheckParams): Promise<CheckResult>;
  pay(p: Omit<PayParams, 'signal'>): Promise<Sent | Refused | BridgePending | Final>;
  swap(p: Omit<SwapParams, 'signal'>): Promise<Sent | Refused | BridgePending | Final>;
  /** x402 through the bridge: the wallet signs the API payment if the rails allow; sent results carry payment { header, value }. */
  x402(p: { url: string; header?: string; body?: unknown; what?: string; idempotencyKey?: string; waitForApproval?: boolean }): Promise<Sent | Refused | BridgePending | Final>;
  /** fetch that pays a 402 through the wallet (one retry with the payment header). Rejects with err.code when not paid. */
  fetchPaid(url: string | URL, init?: RequestInit, opt?: { what?: string; waitForApproval?: boolean; fetch?: typeof fetch }): Promise<Response>;
  status(approvalId: string): Promise<{ status: string; expiresAt?: number; receipt?: any }>;
  wait(approvalId: string, expiresAt?: number): Promise<Final>;
  /** trading: POST /v1/plan · GET /v1/plans · POST /v1/plan/cancel · POST /v1/order · GET /v1/orders · POST /v1/order/cancel · GET /v1/report?days=7|30 */
  plan(p: PlanParams): Promise<PlanResult>;
  plans(): Promise<PlanView[]>;
  cancelPlan(planId: string): Promise<{ status: 'cancelled' }>;
  order(p: OrderParams): Promise<OrderResult>;
  orders(): Promise<OrderView[]>;
  cancelOrder(orderId: string): Promise<{ status: 'cancelled' }>;
  report(p?: { days?: 7 | 30 }): Promise<Report>;
}
export { TideError, explainRefusal };
export default TideBridgeClient;
