"""Python agent: every N minutes "pays for API credits" through tide-bridge, logs verdicts, waits for the owner when asked.

    node sdk/bridge/bridge.mjs     (once; open the printed link in Chrome, Connect this site, Connect agent)
    SELLER=0x... python sdk/examples/python-agent/agent.py [--once] [--every 10] [--amount 1]

SELLER must be on the agent's allow-list in Tide Wallet. Network: base-sepolia (test network) unless CHAIN is set.
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "python"))
from tide_client import TideClient, TideError  # noqa: E402


def log(*a):
    print(time.strftime("%Y-%m-%dT%H:%M:%S"), *a, flush=True)


def cycle(tide, chain, amount, seller, every_min):
    key = "credits-py-%d" % int(time.time() // (every_min * 60))   # one purchase per period; retries reuse the key
    try:
        lim = tide.limits()
        log("limits: today left", lim["remaining"]["today"], "USDC · ask above", lim["approveAbove"], "· per payment", lim.get("perTxLimit") or "off")
        to = seller or next((x["address"] for x in lim.get("allowlist", []) if x["chain"] == chain), None)
        if not to:
            log("no SELLER and no allow-listed address on", chain, "- ask the owner to add one")
            return
        c = tide.check(chain=chain, amount=amount, to=to, source="api price list")
        log("check:", c["verdict"], c.get("code") or "", "(estimate)" if c.get("estimate") else "(wallet)")
        if c["verdict"] == "refused":
            log("skip: the wallet would refuse (%s). Not sending." % c.get("code"))
            return
        r = tide.pay(chain=chain, amount=amount, to=to, source="api price list", what="API credits", idempotency_key=key)
        if r["status"] == "pending":
            log("pending: waiting for the owner (%s)" % r["approvalId"])
            r = tide.wait(r["approvalId"], r["expiresAt"])
        if r["status"] == "sent":
            log("SENT", amount, "USDC · tx", (r.get("receipt") or {}).get("hash"), "(replayed)" if r.get("replayed") else "")
        elif r["status"] == "refused":
            log("REFUSED <%s> %s - %s · not retrying" % (r.get("rail"), r["code"], r.get("explain") or r.get("message")))
        else:
            log(r["status"].upper(), "-", r.get("message") or "nothing sent")
    except TideError as e:
        log("ERROR", e.code, "-", e.message, "(nothing sent; next cycle tries again)" if e.retryable else "")
        if e.code in ("IDEMPOTENCY_UNKNOWN", "BRIDGE_LOST"):
            log("the last payment may have gone through: check Tide Wallet activity first")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--every", type=float, default=float(os.environ.get("EVERY_MIN", 10)))
    ap.add_argument("--amount", type=float, default=float(os.environ.get("AMOUNT", 1)))
    a = ap.parse_args()
    tide = TideClient(name="credits-bot-py")
    chain = os.environ.get("CHAIN", "base-sepolia")
    while True:
        cycle(tide, chain, a.amount, os.environ.get("SELLER", ""), a.every)
        if a.once:
            break
        time.sleep(a.every * 60)


if __name__ == "__main__":
    main()
