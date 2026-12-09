# Rails: rules, order of checks, refusal codes

This page states what the engine checks (`extension/src/core/engine.js`: `switchRail`, `railCheck`, `budgetRail`, `tradeVolRail`, `swapRails`; `extension/src/core/trading.js`). If this page and the code disagree, the code wins and this page is a bug.

## The five rails

Every agent action (payment, swap, plan step, order fill, dry run) passes these rails in order. The **first** refusal is the answer: nothing is signed, nothing is sent, later rails are not asked.

<p align="center"><img src="images/diagram-rails.svg" alt="The five rails in order" width="100%"></p>

| # | Rail (code tag) | Plain name in the wallet | Question |
|---|---|---|---|
| 1 | `<switch>` | **On/off** | May the agent act right now? (killed, access time, drawdown stop, paused, working hours, cooldown) |
| 2 | `<chart>` | **Allowed list** | Is the network, the recipient, the coin and the pair allowed? |
| 3 | `<sounding>` | **Price check** | Did the agent name a price source? Is there a sane quote? |
| 4 | `<buoy>` | **Spending limits** | Does it stay under the per-payment limit, the day / week / month lines, the trade volume and the position limit? |
| 5 | `<lighthouse>` | **Asks you** | Is it above the owner's approval threshold? Then it waits for the owner. |

After the rails: the funds check (`FUNDS`), then simulation and signing.

## Order of checks

### Payment (`tide_propose`, plan step `recurring_payment`)

```
<switch>      KILLED · EXPIRED · DRAWDOWN_STOP · PAUSED · OUTSIDE_HOURS
<chart>       NOT_ALLOWED · UNKNOWN_ADDRESS
<sounding>    NO_SOURCE
<buoy>        PER_TX_LIMIT · LINE_REACHED · WEEK_LINE_REACHED · MONTH_LINE_REACHED
<lighthouse>  NEEDS_APPROVAL
funds         FUNDS
```

### Swap (`tide_swap`, plan steps `dca` / `rebalance`, order fills)

```
<switch>      KILLED · EXPIRED · DRAWDOWN_STOP · PAUSED · OUTSIDE_HOURS · COOLDOWN
<chart>       NOT_ALLOWED · TOKEN_NOT_ALLOWED · PAIR_NOT_ALLOWED
<sounding>    NO_SOURCE · SLIPPAGE_LIMIT · NO_QUOTE · PRICE_DEVIATION · NO_REF_PRICE
<buoy>        PER_TX_LIMIT · LINE_REACHED · WEEK_LINE_REACHED · MONTH_LINE_REACHED · TRADE_VOLUME_REACHED · POSITION_LIMIT
<lighthouse>  NEEDS_APPROVAL   (plan steps and order fills: already approved once)
funds         FUNDS · SLIPPAGE (price moved past minOut at signing)
```

`tide_check` runs the same order on a copy of the agent and writes nothing.

## Refusal codes

| Code | Rail | Plain meaning | Agent should |
|---|---|---|---|
| `KILLED` | `<switch>` | The owner shut this agent down for good. | stop |
| `EXPIRED` | `<switch>` | Temporary access (1 h / 1 d / 7 d) ended; the agent paused itself. | ask the owner for more time |
| `DRAWDOWN_STOP` | `<switch>` | The agent's portfolio fell more than the drawdown limit in 24 h; it paused itself. | wait for the owner to resume |
| `PAUSED` | `<switch>` | The owner paused the agent, or pressed *Stop all agents*. | wait |
| `OUTSIDE_HOURS` | `<switch>` | Outside the working hours (owner's local time). | try within the hours |
| `COOLDOWN` | `<switch>` | Too soon after the agent's last trade. | wait for the cooldown |
| `NOT_ALLOWED` | `<chart>` | Network not on the agent's list, or swaps are off (*Can swap*). | use an allowed network |
| `X402_OFF` | `<chart>` | API payments (x402) are off for this agent. | ask the owner to turn them on |
| `NO_OFFER` | `<chart>` | The 402 offers nothing the wallet pays: x402 `exact` in official USDC (EIP-3009) on one of the agent's networks. | use an API that accepts it |
| `UNKNOWN_ADDRESS` | `<chart>` | Recipient is not on the agent's allow-list for that network. | ask the owner to add it |
| `TOKEN_NOT_ALLOWED` | `<chart>` | Coin is not on the agent's swap list (empty list = USDC and the native coin). | use an allowed coin |
| `PAIR_NOT_ALLOWED` | `<chart>` | Pair is not in the allowed pairs (`ETH/USDC` allows both directions). | use an allowed pair |
| `NO_SOURCE` | `<sounding>` | No price source was named. | add `source` |
| `SLIPPAGE_LIMIT` | `<sounding>` | Requested slippage is above the agent's max slippage. | lower `slippageBps` |
| `NO_QUOTE` | `<sounding>` | The pool quoter gave no price (or no verified Uniswap v3 on this network). | try later or elsewhere |
| `PRICE_DEVIATION` | `<sounding>` | Pool price differs from DefiLlama by more than the guard. | try later |
| `NO_REF_PRICE` | `<sounding>` | No DefiLlama reference price (refused on mainnets in `auto`). | try later |
| `PER_TX_LIMIT` | `<buoy>` | One payment or trade is above the per-payment limit. | send less (it is not split for you) |
| `LINE_REACHED` | `<buoy>` | The day line would be crossed (resets 00:00 UTC). | wait for the reset |
| `WEEK_LINE_REACHED` | `<buoy>` | The week line would be crossed (resets Monday 00:00 UTC). | wait |
| `MONTH_LINE_REACHED` | `<buoy>` | The month line would be crossed (resets the 1st, 00:00 UTC). | wait |
| `TRADE_VOLUME_REACHED` | `<buoy>` | The daily swap volume would be crossed (00:00 UTC). | wait |
| `POSITION_LIMIT` | `<buoy>` | After the trade one coin would exceed X % of the agent portfolio. | trade less |
| `NEEDS_APPROVAL` | `<lighthouse>` | Above the threshold: waits for the owner until `expiresAt`. | wait, do not resend |
| `FUNDS` | after rails | Not enough of the coin, or of the native coin for the fee. | — |
| `SLIPPAGE` | after rails | The price moved past `minOut` by signing time; nothing signed. | retry later |

Non-rail errors (`LOCKED`, `BUSY`, `RPC`, `RATE_LIMIT`, …) have no `verdict`: see [AGENT-API.md](AGENT-API.md#errors).

## Notation and formulas

| Symbol | Meaning |
|---|---|
| $u$ | USD value of the action. Agent payments are USDC, so $u$ = amount. For a swap, $u$ = USDC value of the input from an on-chain quote. |
| $L_d, L_w, L_m$ | Day, week and month lines (USD). $L_w$, $L_m$ may be off. |
| $S_d, S_w, S_m$ | Spent today, this week, this month (USD). |
| $T$ | Per-payment limit (may be off). |
| $A$ | Approval threshold ("asks you above"). |
| $V_d, V_{max}$ | Swap volume today and the daily trade volume limit. |
| $\varepsilon$ | $10^{-9}$, tolerance for floating-point comparison. |

### `<switch>`

| Code | Condition |
|---|---|
| `KILLED` | the agent was killed (final) |
| `EXPIRED` | $t_{now} \ge$ `accessUntil` (1 h, 1 d or 7 d after connecting); the agent pauses itself |
| `DRAWDOWN_STOP` | the agent was paused by the drawdown stop ([TRADING.md](TRADING.md#trading-rails)) |
| `PAUSED` | paused by the owner or by *Stop all agents* |
| `OUTSIDE_HOURS` | working hours set and the owner's **local** time is outside `[from, to)`; a window may cross midnight |
| `COOLDOWN` | swaps only: $t_{now} - t_{lastTrade} < $ `cooldownSec` |

### `<chart>`

`NOT_ALLOWED` if the network is not in the agent's list (mainnets are off for every agent until the owner turns one on; non-EVM networks are never available to agents). `UNKNOWN_ADDRESS` if the recipient is not on the allow-list **for that network** (case-insensitive). For swaps: *Can swap*, the swap list (`TOKEN_NOT_ALLOWED`) and allowed pairs (`PAIR_NOT_ALLOWED`).

### `<sounding>`

`NO_SOURCE` if the agent requires a source (default: yes) and the request has none. For swaps: `SLIPPAGE_LIMIT` if the requested slippage exceeds `maxSlippageBps`; `NO_QUOTE` if the quoter gives no price; `PRICE_DEVIATION` if

$$
\left|\frac{q / x}{p_{from} / p_{to}} - 1\right| \cdot 100 > \texttt{deviationPct}
$$

where $q/x$ is the pool rate and $p$ are DefiLlama prices; `NO_REF_PRICE` if there is no reference price and `noRefPrice` is `refuse`, or `auto` on a mainnet.

### `<buoy>` — a payment is refused whole, never cut

$$
\texttt{PER\_TX\_LIMIT}: T \ne \text{off} \wedge u > T + \varepsilon \qquad
\texttt{LINE\_REACHED}: S_d + u > L_d + \varepsilon
$$

$$
\texttt{WEEK\_LINE\_REACHED}: L_w \ne \text{off} \wedge S_w + u > L_w + \varepsilon \qquad
\texttt{MONTH\_LINE\_REACHED}: L_m \ne \text{off} \wedge S_m + u > L_m + \varepsilon
$$

$$
\texttt{TRADE\_VOLUME\_REACHED}\ (\text{swaps}): V_{max} \ne \text{off} \wedge V_d + u > V_{max} + \varepsilon
$$

`POSITION_LIMIT` (swaps): after the trade, the value of the bought coin would exceed `positionLimitPct` % of the agent portfolio (stablecoins are exempt).

The message shows the arithmetic, e.g. `65 + 30 = 95 would cross the line at 90. Nothing was paid.` Counters reset in UTC: day at 00:00, week on Monday 00:00, month on the 1st 00:00. Only actions that were actually sent are counted ($S \leftarrow S + u$, rounded to $10^{-6}$); refused, cancelled and expired requests add nothing. Swaps count toward **both** the payment lines and the trade volume.

### `<lighthouse>`

$$
u > A + \varepsilon \Rightarrow \texttt{NEEDS\_APPROVAL},\qquad
t_{expires} = t_{created} + \tau \cdot 1000\ \text{ms},\quad \tau \in \{10, 30, 60, 300\}\ \text{s, default } 60
$$

- No answer before $t_{expires}$ → `expired`, **not sent**. Silence is the safe default.
- On *Approve*, `<switch>` and all lines (and, for swaps, the trade volume and a fresh quote with the price guard) are checked **again**. If anything fails now → `cancelled`.
- *Cancel*, killing the agent or *Stop all agents* cancel waiting requests.
- With the panel closed, the owner gets a system notification with **Approve** and **Cancel**.

### Funds

Sent only if the account holds the amount **and** the network fee: fee = gas × `maxFeePerGas` (EIP-1559) or gas × `gasPrice` (BNB Chain), plus the L1 data fee on OP Stack networks. Otherwise `FUNDS`.

## Templates

Starting points; any change makes the agent *Custom*. Week / month lines, working hours and temporary access start off; **mainnets start off**; time to answer starts at 60 s.

| Template | Day line | Asks you above | Per payment | Swaps |
|---|---|---|---|---|
| Careful | 10 | 5 | 5 | off |
| Standard | 50 | 20 | 20 | off |
| Open | 200 | 100 | 100 | on (USDC and the native coin) |

### Trading rails per template

| Field | Default (no template) | Careful | Standard | Open |
|---|---|---|---|---|
| Max slippage | 0.5 % | 0.3 % | 0.5 % | 1 % |
| Position limit | off | 20 % | 35 % | 60 % |
| Daily trade volume | off | 20 USD | 100 USD | 500 USD |
| Cooldown | off | 15 min | 5 min | 1 min |
| Allowed pairs | any | any | any | any |
| Drawdown stop | off | 5 % | 10 % | 20 % |
| Pool price guard | 2 % | 1 % | 2 % | 3 % |
| No reference price | auto | auto | auto | auto |
| Orders without approval | off | off | off | ≤ 25 USD |

Meaning of each field: [TRADING.md](TRADING.md#trading-rails).

## Swaps: quote and slippage

Quotes come from the Uniswap v3 quoter for fee tiers 0.05 %, 0.3 % and 1 %; the best output $q$ wins. With slippage $s$ in basis points:

$$
\text{minOut} = \left\lfloor q \cdot \frac{10000 - s}{10000} \right\rfloor
$$

- Owner swaps: $s$ = 50 by default (0.01 %–10 %). Agent swaps: default 50, an agent may ask for up to its `maxSlippageBps`.
- Price impact is estimated against a probe quote for 1/1000 of the amount.
- A token is approved for **exactly** the input amount, never "unlimited".
- The swap is simulated (`eth_estimateGas`) right before signing; if the price moved past `minOut` → `SLIPPAGE`, nothing signed. The router enforces `minOut` on-chain again.

## Other limits

| Rule | Value |
|---|---|
| Requests per site | 30 per minute (`RATE_LIMIT`) |
| Connection request lifetime | 5 minutes |
| Plan / order approval lifetime | 15 minutes |
| Quote lifetime | 30 s (swap), 60 s (send) |
| Money actions | one at a time; a second gets `BUSY` |
| Wrong passwords | 5 free tries, then a pause of $\min(15\ \text{min},\ 30\ \text{s} \cdot 2^{\,n-5})$ |
| Auto-lock | 5, 15 (default), 30 or 60 min of owner inactivity; agent requests do not extend it |
