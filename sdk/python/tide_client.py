"""tide_client: thin Python client for tide-bridge (stdlib only: urllib). Python >= 3.8.

    from tide_client import TideClient, TideError
    tide = TideClient(name="credits-bot")          # token: argument, TIDE_BRIDGE_TOKEN or ~/.tide-bridge/token
    r = tide.pay(chain="base-sepolia", amount=2, to="0x...", source="vendor price page", what="API credits")
    if r["status"] == "pending":
        r = tide.wait(r["approvalId"], r["expiresAt"])

Same answer shapes as the JS SDK: {"status": "sent"|"refused"|"pending"|"cancelled"|"expired", ...}.
A refusal is a normal answer from the owner's rails. Errors raise TideError(code, message, retryable).
The bridge holds no keys and cannot bypass the rails.
"""
import json
import os
import time
import urllib.error
import urllib.request

__all__ = ["TideClient", "TideError", "explain_refusal"]
__version__ = "0.1.0"

EXPLAIN = {
    "KILLED": "The owner shut this agent down.",
    "EXPIRED": "The temporary access the owner gave this agent has ended.",
    "PAUSED": "The owner paused this agent (or pressed Stop all agents).",
    "OUTSIDE_HOURS": "Outside the working hours the owner set for this agent.",
    "NOT_ALLOWED": "This network is not on the agent's chart, or swaps are off for this agent.",
    "UNKNOWN_ADDRESS": "The recipient is not on the agent's allow-list for this network.",
    "TOKEN_NOT_ALLOWED": "This coin is not on the agent's swap list.",
    "NO_SOURCE": "No price source was given. Pass source with every payment and swap.",
    "NO_QUOTE": "The pool gave no quote for this pair and amount.",
    "PER_TX_LIMIT": "A single payment above the owner's per-payment limit. Refused whole.",
    "LINE_REACHED": "The daily line is used up (resets 00:00 UTC).",
    "WEEK_LINE_REACHED": "The weekly line is used up (resets Monday 00:00 UTC).",
    "MONTH_LINE_REACHED": "The monthly line is used up (resets on the 1st, 00:00 UTC).",
    "NEEDS_APPROVAL": "Above the approval threshold: waits for the owner. No answer means nothing is sent.",
    "FUNDS": "The wallet does not hold enough USDC or gas. Nothing was sent.",
    "SLIPPAGE": "The price moved past the slippage limit before signing. Nothing was signed.",
    "COOLDOWN": "Too soon after this agent's last trade (the owner's cooldown).",
    "DRAWDOWN_STOP": "Drawdown stop: the agent's coins fell too much in 24 h, so it paused itself. Only the owner can turn it on.",
    "PAIR_NOT_ALLOWED": "This pair is not on the agent's list of allowed pairs.",
    "SLIPPAGE_LIMIT": "You asked for more slippage than this agent may use.",
    "PRICE_DEVIATION": "The pool quote is too far from the DefiLlama price (the owner's pool price guard).",
    "NO_REF_PRICE": "No DefiLlama price to check the pool, and the owner refuses swaps without one.",
    "TRADE_VOLUME_REACHED": "The agent's daily trade volume is used up (resets 00:00 UTC).",
    "POSITION_LIMIT": "After this swap one coin would be above the owner's position limit.",
    "NOT_PENDING": "This plan or order is no longer open.",
    "BUSY": "The wallet is sending another payment. Nothing was sent; retry in a few seconds.",
    "RPC": "The network did not answer. Nothing was sent; retry in a few seconds.",
    "LOCKED": "Tide Wallet is locked. Ask the owner to unlock it.",
    "RATE_LIMIT": "More than 30 requests a minute. Wait a minute.",
    "NOT_CONNECTED": "The bridge site is not connected as an agent yet: press Connect agent on the bridge page.",
    "SITE_NOT_ALLOWED": "The owner has not connected the bridge site: Tide Wallet -> Menu -> Connected sites -> Connect this site.",
    "BRIDGE_OFFLINE": "The bridge tab is not open. Open the bridge page in Chrome and press Connect agent.",
    "BRIDGE_LOST": "The bridge tab closed mid-request. The result is unknown: check status before retrying.",
    "IDEMPOTENCY_UNKNOWN": "A request with this key may have reached the wallet. Check before sending again.",
    "UNCERTAIN": "The network did not confirm whether it was sent. The wallet counted it and checks it by hash. Do not send it again (not even with a new key): check the wallet activity.",
    "PENDING_UNKNOWN": "An earlier transaction of this wallet account is unresolved. Nothing new was signed. Wait, or ask the owner to check the activity.",
    "UNAUTHORIZED": "Missing or wrong bridge token.",
}
RETRYABLE = {"BUSY", "RPC", "UNAVAILABLE", "RATE_LIMIT", "LOCKED", "NONCE", "BRIDGE_OFFLINE"}


def explain_refusal(code):
    return EXPLAIN.get(str(code or "").upper(), "Unknown code %s. The wallet decided; see its message." % code)


class TideError(Exception):
    def __init__(self, code, message=None, retryable=None, status=None):
        self.code = code or "ERR"
        self.message = message or explain_refusal(self.code)
        self.retryable = (self.code in RETRYABLE) if retryable is None else bool(retryable)
        self.status = status
        self.hash = None
        super().__init__("%s: %s" % (self.code, self.message))


class TideClient:
    def __init__(self, url=None, token=None, token_file=None, name="python-agent", timeout=120, retries=2):
        self.url = (url or os.environ.get("TIDE_BRIDGE_URL") or "http://127.0.0.1:7417").rstrip("/")
        self._token = token or os.environ.get("TIDE_BRIDGE_TOKEN")
        self._token_file = token_file or os.environ.get("TIDE_BRIDGE_TOKEN_FILE") or os.path.join(os.path.expanduser("~"), ".tide-bridge", "token")
        self.name = name
        self.timeout = timeout
        self.retries = retries

    def _tok(self):
        if self._token:
            return self._token
        try:
            with open(self._token_file, "r", encoding="utf-8") as f:
                return f.read().strip()
        except OSError:
            raise TideError("UNAUTHORIZED", "No bridge token: start tide-bridge (it writes %s) or set TIDE_BRIDGE_TOKEN." % self._token_file, False)

    def _req(self, method, path, body=None, timeout=None):
        money = path in ("/v1/pay", "/v1/swap", "/v1/plan", "/v1/order")   # money and proposals: never retried blindly
        attempt = 0
        while True:
            data = json.dumps(body).encode("utf-8") if body is not None else None
            headers = {"Authorization": "Bearer " + self._tok(), "X-Agent-Name": self.name}
            if data is not None:
                headers["Content-Type"] = "application/json"
            rq = urllib.request.Request(self.url + path, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(rq, timeout=timeout or self.timeout) as res:
                    out = json.loads(res.read().decode("utf-8"))
                    out.pop("ok", None)
                    return out
            except urllib.error.HTTPError as e:
                try:
                    er = json.loads(e.read().decode("utf-8")).get("error") or {}
                except Exception:
                    er = {}
                code = er.get("code") or "HTTP_%d" % e.code
                # UNCERTAIN / PENDING_UNKNOWN are never retried (the first may have gone out)
                if not money and code in ("BUSY", "RPC", "UNAVAILABLE") and attempt < self.retries:
                    attempt += 1
                    time.sleep(0.5 * 2 ** attempt)
                    continue
                err = TideError(code, er.get("message"), er.get("retryable"), e.code)
                err.hash = er.get("hash")  # UNCERTAIN: transaction hash to check the outcome
                raise err
            except (urllib.error.URLError, OSError) as e:
                # no answer from the bridge: a payment may have been dispatched, so it is never retried blindly
                if not money and attempt < self.retries:
                    attempt += 1
                    time.sleep(0.5 * 2 ** attempt)
                    continue
                raise TideError("BRIDGE_OFFLINE", "tide-bridge is not reachable at %s (%s). Is it running?" % (self.url, getattr(e, "reason", e)))

    def health(self):
        return self._req("GET", "/v1/health")

    def connect(self, name=None, reason=None, wait=True):
        return self._req("POST", "/v1/connect", {"name": name or self.name, "reason": reason, "wait": wait}, timeout=330)

    def info(self):
        return self._req("GET", "/v1/info")

    def limits(self):
        return self._req("GET", "/v1/limits")

    def check(self, chain="base-sepolia", amount=None, to=None, source=None, type="pay", **kw):
        return self._req("POST", "/v1/check", dict(kw, type=type, chain=chain, amount=amount, to=to, source=source))

    def pay(self, chain="base-sepolia", amount=None, to=None, source=None, what=None, idempotency_key=None, wait_for_approval=False):
        body = {"chain": chain, "amount": amount, "to": to, "source": source, "what": what, "waitForApproval": bool(wait_for_approval)}
        if idempotency_key:
            body["idempotencyKey"] = idempotency_key
        return self._req("POST", "/v1/pay", body, timeout=400 if wait_for_approval else None)

    def swap(self, chain="base-sepolia", from_=None, to=None, amount=None, source=None, what=None, idempotency_key=None, wait_for_approval=False):
        body = {"chain": chain, "from": from_, "to": to, "amount": amount, "source": source, "what": what, "waitForApproval": bool(wait_for_approval)}
        if idempotency_key:
            body["idempotencyKey"] = idempotency_key
        return self._req("POST", "/v1/swap", body, timeout=400 if wait_for_approval else None)

    # ---------- trading: the owner approves a plan or an order ONCE; every step still goes through the rails ----------
    def plan(self, type, params, schedule, budget, source=None, what=None, until=None, max_runs=None):
        """DCA / rebalance / recurring_payment. -> {"status": "pending", "planId", "expiresAt"} or {"status": "refused", "rail", "code", ...}"""
        body = {"type": type, "params": params, "schedule": schedule, "budget": budget, "source": source, "what": what}
        if until is not None:
            body["until"] = until
        if max_runs is not None:
            body["maxRuns"] = max_runs
        return self._req("POST", "/v1/plan", body)

    def plans(self):
        return self._req("GET", "/v1/plans").get("plans", [])

    def cancel_plan(self, plan_id):
        return self._req("POST", "/v1/plan/cancel", {"planId": plan_id})

    def order(self, type, pair, amount, trigger_price, chain="base-sepolia", source=None, what=None, expires_at=None, slippage_bps=None):
        """limit_buy / limit_sell / take_profit / stop_loss. amount is in the coin you give. -> pending / active / refused"""
        body = {"type": type, "chain": chain, "pair": pair, "amount": amount, "triggerPrice": trigger_price, "source": source, "what": what}
        if expires_at is not None:
            body["expiresAt"] = expires_at
        if slippage_bps is not None:
            body["slippageBps"] = slippage_bps
        return self._req("POST", "/v1/order", body)

    def orders(self):
        return self._req("GET", "/v1/orders").get("orders", [])

    def cancel_order(self, order_id):
        return self._req("POST", "/v1/order/cancel", {"orderId": order_id})

    def report(self, days=7):
        return self._req("GET", "/v1/report" + ("?days=30" if days == 30 else ""))

    def wait_trade(self, kind, item_id, poll=5, timeout=960):
        """Polls plans() / orders() until the owner answers: active / rejected / expired / cancelled."""
        end = time.time() + timeout
        while True:
            items = self.plans() if kind == "plan" else self.orders()
            x = next((i for i in items if i.get("id") == item_id), None)
            if x is None:
                return {"status": "unknown", "id": item_id}
            if x.get("status") != "pending" or time.time() > end:
                return {"status": x.get("status"), "id": item_id, kind: x}
            time.sleep(poll)

    def status(self, approval_id):
        return self._req("GET", "/v1/status/" + urllib.request.quote(str(approval_id), safe=""))

    def wait(self, approval_id, expires_at=None):
        q = "?expiresAt=%d" % int(expires_at) if expires_at else ""
        return self._req("POST", "/v1/wait/" + urllib.request.quote(str(approval_id), safe="") + q, {}, timeout=400)
