"""python -m unittest sdk/python/test_tide_client.py — the client against a fake bridge (stdlib only)."""
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from tide_client import TideClient, TideError, explain_refusal

TOKEN = "py-token"
SEEN = []


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _j(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def _do(self):
        n = int(self.headers.get("content-length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        SEEN.append((self.command, self.path, self.headers.get("authorization"), self.headers.get("x-agent-name"), body))
        if self.headers.get("authorization") != "Bearer " + TOKEN:
            return self._j(401, {"ok": False, "error": {"code": "UNAUTHORIZED", "message": "bad token"}})
        if self.path == "/v1/limits":
            return self._j(200, {"ok": True, "remaining": {"today": 40}, "approveAbove": 5})
        if self.path == "/v1/pay":
            if body["amount"] > 10:
                return self._j(200, {"ok": True, "status": "refused", "rail": "buoy", "code": "PER_TX_LIMIT", "message": "no"})
            if body["amount"] > 5:
                return self._j(200, {"ok": True, "status": "pending", "approvalId": "ap-1", "expiresAt": 1})
            return self._j(200, {"ok": True, "status": "sent", "receipt": {"hash": "0x1"}})
        if self.path.startswith("/v1/wait/ap-1"):
            return self._j(200, {"ok": True, "status": "expired", "approvalId": "ap-1"})
        if self.path == "/v1/plan":
            if not body.get("source"):
                return self._j(200, {"ok": True, "status": "refused", "rail": "sounding", "code": "NO_SOURCE", "message": "no source"})
            return self._j(200, {"ok": True, "status": "pending", "planId": "pl-1", "expiresAt": 1})
        if self.path == "/v1/plans":
            return self._j(200, {"ok": True, "plans": [{"id": "pl-1", "status": "active"}]})
        if self.path == "/v1/order":
            return self._j(200, {"ok": True, "status": "pending", "orderId": "od-1", "expiresAt": 1})
        if self.path == "/v1/order/cancel":
            return self._j(200, {"ok": True, "status": "cancelled"})
        if self.path.startswith("/v1/report"):
            return self._j(200, {"ok": True, "days": 30 if "days=30" in self.path else 7, "method": "FIFO", "realizedUsd": 1.5})
        if self.path == "/v1/info":
            return self._j(503, {"ok": False, "error": {"code": "BRIDGE_OFFLINE", "message": "tab closed", "retryable": True}})
        return self._j(404, {"ok": False, "error": {"code": "NOT_FOUND", "message": "nope"}})

    do_GET = _do
    do_POST = _do


class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), Fake)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = "http://127.0.0.1:%d" % cls.srv.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def test_flow(self):
        c = TideClient(url=self.url, token=TOKEN, name="py-bot")
        self.assertEqual(c.limits()["remaining"]["today"], 40)
        self.assertEqual(c.pay(amount=2, to="0xab", source="s", what="w")["status"], "sent")
        self.assertEqual(SEEN[-1][4]["chain"], "base-sepolia")
        self.assertEqual(SEEN[-1][3], "py-bot")
        r = c.pay(amount=50, to="0xab", source="s", what="w")
        self.assertEqual((r["status"], r["code"]), ("refused", "PER_TX_LIMIT"))
        p = c.pay(amount=7, to="0xab", source="s", what="w", idempotency_key="k1")
        self.assertEqual(SEEN[-1][4]["idempotencyKey"], "k1")
        self.assertEqual(c.wait(p["approvalId"], p["expiresAt"])["status"], "expired")
        with self.assertRaises(TideError) as e:
            c.info()
        self.assertEqual(e.exception.code, "BRIDGE_OFFLINE")
        self.assertTrue(e.exception.retryable)
        self.assertIn("per-payment", explain_refusal("per_tx_limit"))

    def test_trading(self):
        c = TideClient(url=self.url, token=TOKEN, name="py-trader")
        p = c.plan("dca", {"chain": "base-sepolia", "from": "USDC", "to": "ETH", "amount": 5}, {"everySec": 86400}, budget=50, source="DefiLlama", max_runs=10)
        self.assertEqual((p["status"], p["planId"]), ("pending", "pl-1"))
        self.assertEqual(SEEN[-1][4]["maxRuns"], 10)
        r = c.plan("dca", {"from": "USDC", "to": "ETH", "amount": 5}, "1d", budget=50)
        self.assertEqual((r["status"], r["code"]), ("refused", "NO_SOURCE"))
        self.assertEqual(c.wait_trade("plan", "pl-1", poll=0)["status"], "active")
        o = c.order("limit_buy", "ETH/USDC", 10, 2900, source="DefiLlama", slippage_bps=30)
        self.assertEqual(o["orderId"], "od-1"); self.assertEqual(SEEN[-1][4]["triggerPrice"], 2900); self.assertEqual(SEEN[-1][4]["slippageBps"], 30)
        self.assertEqual(c.cancel_order("od-1")["status"], "cancelled")
        self.assertEqual(c.report(days=30)["days"], 30)
        self.assertIn("DefiLlama", explain_refusal("PRICE_DEVIATION"))

    def test_bad_token_and_offline(self):
        with self.assertRaises(TideError) as e:
            TideClient(url=self.url, token="nope").limits()
        self.assertEqual(e.exception.code, "UNAUTHORIZED")
        with self.assertRaises(TideError) as e:
            TideClient(url="http://127.0.0.1:9", token="x", retries=0).pay(amount=1, to="0x", source="s")
        self.assertEqual(e.exception.code, "BRIDGE_OFFLINE")


if __name__ == "__main__":
    unittest.main()
