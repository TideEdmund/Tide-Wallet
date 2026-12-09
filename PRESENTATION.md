<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/lockup-light-text.svg">
    <img src="docs/images/lockup-dark-text.svg" alt="Tide Wallet" width="300">
  </picture>
</p>

<h1 align="center">Tide Wallet: the deck</h1>

<p align="center"><b>A self-custody wallet with rails for AI agents.</b><br>
You draw the line. The agent spends below it and stops at it.</p>

<p align="center"><sub>12 slides · every number on them is from this repository · <a href="README.md">README</a> · <a href="docs/USER-GUIDE.md">User guide</a> · <a href="docs/FAQ.md">FAQ</a> · <a href="docs/">docs</a></sub></p>

---

## 1 · The problem

AI agents now buy data, pay for compute and trade. To spend, an agent needs a key. Today that leaves two bad options:

| Option | What goes wrong |
|---|---|
| **Give the agent a hot key** | it can spend everything, on anything, at any time; one bug or prompt injection drains the wallet |
| **Sign every transaction by hand** | safe, but the agent is no longer autonomous; you are the bottleneck |

What is missing is the middle: **let the agent spend, within limits you set, and stop at the limit by itself.**

---

## 2 · The answer: rails

The agent never holds a key. It **proposes**; the wallet checks the proposal against five rails, in order, **before anything is signed**.

<p align="center"><img src="docs/images/diagram-rails.svg" alt="The five rails: switch, chart, sounding, buoy, lighthouse. The first rail that says no ends the check." width="100%"></p>

- The first rail that says no ends the check. The agent gets the rail, a code and a plain-words reason.
- A payment that would cross a line is **refused whole**, never cut to fit.
- Above your threshold the wallet **waits for your click**. No answer means not sent.

Templates: **Careful** 10 / 5 / 5, **Standard** 50 / 20 / 20, **Open** 200 / 100 / 100 USDC (daily line / ask above / per payment). Every field can be tuned. → [docs/RAILS.md](docs/RAILS.md)

---

## 3 · The rules, as formulas

With $u$ the USD value of the action, $S$ what was already spent in the period, $L$ the line, $T$ the per-payment limit and $A$ the approval threshold:

$$
\texttt{PER\_TX\_LIMIT}: u > T \qquad \texttt{LINE\_REACHED}: S_d + u > L_d \qquad \texttt{WEEK / MONTH}: S_{w,m} + u > L_{w,m}
$$

$$
u > A \Rightarrow \texttt{NEEDS\_APPROVAL},\qquad t_{expires} = t_{created} + \tau,\quad \tau \in \{10, 30, 60, 300\}\ \text{s}
$$

Swaps add a minimum output and a pool-price guard against an independent reference (DefiLlama):

$$
\text{minOut} = \left\lfloor q \cdot \frac{10000 - s}{10000} \right\rfloor \qquad
\left|\frac{q / x}{p_{from} / p_{to}} - 1\right| \cdot 100 > \texttt{deviationPct} \Rightarrow \texttt{PRICE\_DEVIATION}
$$

Counters reset in UTC (day 00:00, week Monday, month the 1st). Only actions that were actually sent are counted. Approving re-checks every line, because other payments may have gone through while you were deciding.

---

## 4 · Where things live

<p align="center"><img src="docs/images/diagram-architecture.svg" alt="Architecture: agent page with window.tide, content-script bridge, the service worker with vault, rails, trading and failover RPC, the side panel, and the outside services" width="100%"></p>

- `window.tide` exists **only on sites the owner connected**; there are no static content scripts.
- The site's origin is taken from Chrome, never from the page. One site = one agent; a site sees only its own agent.
- Every network has a primary and a fallback public node, no API keys; `chainId` is checked before every signature.
- The extension's CSP is **exactly** this list of hosts, and it asks for no site access at install. The build fails otherwise. → [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 5 · Keys

<p align="center"><img src="docs/images/diagram-keys.svg" alt="Key lifecycle: encrypted vault on disk, plain phrase only in session memory while unlocked, keys derived per signature, erased on lock" width="100%"></p>

- **At rest:** the recovery phrase is encrypted with your password (PBKDF2-SHA256, 600,000 iterations → AES-GCM 256).
- **In use:** the plain phrase lives in session memory only while the wallet is unlocked; lock, auto-lock or closing the browser erases it.
- **Wrong password:** 5 free tries, then $\min(15\ \text{min},\ 30\ \text{s} \cdot 2^{\,n-5})$. The counter survives a restart.
- **Run without me** (optional, password again): only the keys of accounts with approved plans or orders, never the phrase, at most 24 h. → [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md)

---

## 6 · Every send is tied to its hash

<p align="center"><img src="docs/images/diagram-send-outcome.svg" alt="Send outcome: sign, hash and in-flight record before broadcast; outcomes sent, not sent, unknown; settle loop" width="100%"></p>

Networks drop connections. A wallet that says "nothing was sent" after a timeout invites a double payment. Tide Wallet stores the signed bytes and their hash **before** broadcasting. When the outcome is unknown, it blocks a new nonce on that account, and settles by resending **the same bytes**. One transaction per nonce means a retry can never pay twice.

---

## 7 · What the owner sees

<p align="center">
  <img src="docs/images/home.png" width="190" alt="Home: balance across networks">
  <img src="docs/images/agent-rails.png" width="190" alt="Agent card: five rails in plain words">
  <img src="docs/images/approvals.png" width="190" alt="Requests above the threshold wait for the owner">
  <img src="docs/images/chat-notice.png" width="190" alt="Chat: what is sent">
</p>
<p align="center"><sub>Balances shown are examples.</sub></p>

- One panel: balances, send, receive, swap, agents, approvals, history.
- **Stop all agents**: one button pauses every agent, plan and order and cancels everything waiting.
- A built-in chat that **only proposes**: every action is a card you confirm. The quick buttons and the guide are answered on the device; other questions go to the model with a summary that has no addresses or keys. → [docs/PRIVACY.md](docs/PRIVACY.md)

---

## 8 · Agents that trade, inside the rails

- **Plans:** DCA, rebalance, recurring payment. **Orders:** limit buy / sell, take-profit, stop-loss.
- **One approval** per plan or order; **every step** still passes all five rails. A plan's budget is a hard cap.
- **Trading rails:** max slippage, position limit, daily trade volume, cooldown, allowed pairs, drawdown stop, pool-price guard.
- **Safety stops:** three refusals in a row pause a plan; a drawdown stop pauses the agent.
- **Report:** payments, swap volume, realized and unrealized P&L (FIFO in USD at trade-time prices).

<p align="center">
  <img src="docs/images/trading-report.png" width="190" alt="Agent report with P&L">
  <img src="docs/images/run-without-me.png" width="190" alt="Run without me sheet">
</p>

No price predictions, no promised returns. → [docs/TRADING.md](docs/TRADING.md)

---

## 9 · Networks

| | Send / receive | Swap | Agents |
|---|---|---|---|
| **15 EVM mainnets** (Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Avalanche, Linea, zkSync Era, Monad, Arc, Robinhood Chain, HyperEVM, MegaETH, Sei) | yes | Uniswap v3 on 7 of them | USDC where Circle issues it; off until the owner turns a mainnet on |
| **Bitcoin, Solana, Tron, Stellar** | yes | not yet | no (agents are EVM-only) |

One recovery phrase, up to 20 accounts, one address per network family. Non-EVM transactions are built by the wallet itself and parsed back before signing. → [docs/NETWORKS.md](docs/NETWORKS.md)

---

## 10 · For developers: three ways in

| Your agent is… | Use | Time |
|---|---|---|
| a **web page** | `window.tide` or `@tidewallet/agent` | minutes |
| a **Node / Python** process | the local bridge on `127.0.0.1:7417` (token per start, no keys) | minutes |
| an **LLM** | the MCP server: `tide_pay`, `tide_swap`, `tide_check`, `tide_plan`, `tide_order`, … | minutes |

```js
const r = await window.tide.request({ method: 'tide_propose', params: {
  chain: 'base', asset: 'USDC', amount: 12, to: '0x…', source: 'price feed', what: 'dataset licence' } });
// 'allowed' (receipt) | 'refused' (rail, code) | 'needs_approval' (approvalId, expiresAt)
```

`tide_check` runs the same rails as a dry run and writes nothing. → [docs/AGENT-API.md](docs/AGENT-API.md) · [sdk/README.md](sdk/README.md)

---

## 11 · How it compares

| | Hot key in the agent | Browser wallet, sign by hand | **Tide Wallet** |
|---|---|---|---|
| Agent can act without you | yes | no | **yes, below your lines** |
| Spending limits per agent (tx / day / week / month) | no | no | **yes** |
| Recipient allow-list, working hours, access expiry | no | no | **yes** |
| Approval above a threshold, with a timeout | no | every transaction | **only above the threshold** |
| Kill switch for every agent at once | revoke the key | n/a | **Stop all agents** |
| Key ever reaches the agent | yes | no | **no** |
| Unknown send outcome handled without double pay | depends on your code | depends on the wallet | **hash-tied, same-bytes retry** |

---

## 12 · Proof, and what is not done

**Checked in this repository**

| Suite | Result |
|---|---|
| Extension unit tests (engine, rails, trading, sessions, non-EVM vectors, prices, chat) | 232 / 232 |
| SDK, bridge, MCP | 30 / 30 |
| Chat server | 33 / 33 |
| End-to-end suites in Chromium | wallet, agent site, rails, chat, trading, session, non-EVM |
| Build gate | no `eval`, no remote code, CSP = node list, else the build fails |
| Public export | secret, personal-data and language scan on every file |

**Not done yet**

- Not yet in the Chrome Web Store.
- Swaps on Bitcoin, Solana, Tron and Stellar; agents on non-EVM networks; Tempo.

---

<p align="center"><b>Code: MIT</b> (<a href="LICENSE">LICENSE</a>) · <b>Name and logo: protected</b> (<a href="TRADEMARKS.md">TRADEMARKS.md</a>) · Security: <a href="SECURITY.md">SECURITY.md</a></p>
<p align="center"><a href="https://tidewallet.cc">tidewallet.cc</a> · support@tidewallet.cc · <a href="https://x.com/tidewalletcc">x.com/tidewalletcc</a> · <a href="https://t.me/tidewalletcc">t.me/tidewalletcc</a></p>
