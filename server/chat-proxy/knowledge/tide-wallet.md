# Tide Wallet — knowledge base for the wallet assistant

Source: the project's own texts (the website, the documentation, the extension's developer notes and store listing). Nothing here is a promise. If a question is not covered here, say that you do not know.

## What Tide Wallet is

Tide Wallet gives AI agents a wallet with rails. You draw the line; the agent spends below it and stops at it. Every payment an agent proposes passes five checks before anything is signed, and each refusal says why in plain words.

- It is a self-custody wallet: a Chrome extension (Manifest V3) that opens in the Chrome side panel.
- Live networks: 15 EVM mainnets (Ethereum, Linea, Base, Arbitrum, BNB Chain, OP, Polygon, Monad, Arc, Robinhood Chain, zkSync Era, Avalanche, HyperEVM, MegaETH, Sei), which move real funds, and the test networks Base Sepolia and Sepolia. Also live with real funds: Bitcoin (native SegWit bc1q…), Solana (SOL, USDC, USDT), Tron (TRX, USDT) and Stellar (XLM, USDC); each account has its own address there from the same recovery phrase. On those four: send and receive only (swaps soon), and agents do not pay there (agents are EVM only). Tempo is listed as soon. Start with small amounts.
- Sending and swapping on mainnets work with real funds, so start with small amounts.
- There is no token, nothing to buy and no rewards. Not financial advice.
- Status in plain states: the five rails are specified; the rail engine works; the wallet works with real funds on the mainnets listed above (and with test coins on Base Sepolia and Sepolia); version 0.1; start with small amounts.

## Getting started

- Create a wallet: set a password of 8 or more characters, write down the 12-word recovery phrase on paper, in order, then type three of the words to check your copy.
- Or import a wallet with an existing recovery phrase (12 or 24 words) and a new password.
- The password unlocks the wallet on this device. It cannot recover the wallet: the recovery phrase does. A forgotten password cannot be shown or reset. On the unlock screen, Forgot password? offers two choices: Restore with recovery phrase (type the words and set a new password; if it is the same wallet, accounts, agents and settings stay) or Erase this wallet (type ERASE; without the recovery phrase the funds are lost).
- Auto-lock: 5, 15, 30 or 60 minutes (15 by default). The wallet also locks when the browser closes. Settings → Lock now locks it at once.
- Settings → Show recovery phrase needs the password. Settings → Remove wallet from this browser needs the password and erases the encrypted wallet from this browser.
- More accounts: the account menu in the header (Add account) adds the next address from the same recovery phrase (derivation path m/44'/60'/0'/0/i: account 1 is index 0, account 2 is index 1, and so on). There is still one recovery phrase and one password. Accounts can be renamed (the pencil in the account menu) and each has its own coloured avatar made from its address. Each account has its own balances and its own history; switch accounts in the header.
- Agents belong to the account they were connected to. When a site connects, the owner picks the account for its agent (by default the current one). An agent pays only from its own account.
- Receive: the same address works on Base Sepolia and Sepolia. Test funds come from public test-network faucets.
- Get test ETH: the button on an empty balance and on the Receive screen. Pick the network; the wallet opens a known public faucet page in a new tab and copies your address so you can paste it there. The wallet itself requests nothing from a faucet. Faucets: Base Sepolia — the faucet list in the Base docs (docs.base.org, Network faucets); Sepolia — the Sepolia PoW faucet (sepolia-faucet.pk910.de) and the Google Cloud Web3 faucet. Faucets are run by others and may ask you to sign in or to have some mainnet balance.

## Send, contacts and QR codes

- Send: pick the network and the coin, enter the address and the amount, review the network fee, then hold to send. A send cannot be undone.
- Contacts (Menu → Contacts): a name, an address and a network, kept in this browser. Saved contacts show up as chips on the Send screen.
- Scan a QR code on the Send screen: the camera (Chrome asks for camera access only when you press Use camera) or Scan from image (pick a picture with a QR code). It reads a plain address (0x…) and payment links like ethereum:0x…@84532?value=… (address, network and amount for ETH). The picture and the camera stay on this device; nothing is uploaded. It works where Chrome can read QR codes (BarcodeDetector); otherwise the button explains that and you paste the address. In the side panel Chrome may not show the camera prompt: open the wallet in a tab (Menu → Open full screen) once, or use Scan from image.

## History

- Activity shows sends, swaps and agent events for the current account, newest first, grouped by day.
- Filters above the list: network (All, Base Sepolia, Sepolia), type (All, Sends, Swaps, Agents, and Receives when there are any) and agent (a dropdown). The filters are remembered in this browser.

## Networks and coins

- Working networks: the EVM mainnets above (real funds; each confirmation says "Mainnet · real funds") and the test networks Base Sepolia (chain id 84532) and Sepolia (chain id 11155111), where the fee is paid in test ETH.
- Coins on the test networks: ETH (native, test) and USDC (test). The USDC contracts are pinned and checked on the network.
- Swaps on mainnets: Uniswap v3 on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain and Avalanche. Other live networks show "Quote unavailable · no swaps on this network yet". Agents start on a test network; the owner turns a mainnet on in the agent card. Agents pay only official USDC (Circle), so BNB Chain, Robinhood Chain and MegaETH are not available to agents.
- Prices on mainnets come from DefiLlama (coins.llama.fi). The wallet asks for the prices of every coin in its built-in list on all mainnets at once, so the request never contains your address or shows which coins you hold. Official USDC counts as $1 unless DefiLlama shows it more than 2 % off its peg; then the real price is shown. The price tooltip names the source and its age (for example "price: DefiLlama · 2 min ago"). If DefiLlama does not answer, the wallet shows the last known prices marked "stale", or "—" when it has none. The 24h change on mainnets is DefiLlama's.
- Test networks never ask DefiLlama. Test pool prices are not market prices. Test ETH has no price in the wallet; test USDC is counted 1:1 in USD.

## Swaps (owner)

- Swap ETH and USDC on each test network, directly through Uniswap v3 pools. The wallet asks three pools (0.05 %, 0.3 %, 1 %) and takes the best quote.
- A quote shows the rate, what you receive, the minimum you will receive, the price impact, the fee and the route. It lives 30 seconds.
- Minimum to receive = quote minus slippage. Slippage is 0.5 % by default and can be set from 0.01 % to 10 %. You get at least the minimum or nothing is swapped.
- USDC to ETH: first a separate approval for exactly the swap amount (not unlimited), then the swap.
- Before signing, the swap is simulated. If the price moved past the slippage limit, the answer is SLIPPAGE and nothing is signed.
- To confirm, press and hold the button for one second, or tick the box and press once.
- Last swap: after a successful swap the pair is remembered and shown as a chip "Last swap: ETH → USDC" on the swap screen. Up to 5 recent pairs per network are kept.
- Favorites: the star in the token picker marks a token as a favorite (up to 20 per network). Favorites come first in the picker and appear as chips on the swap screen.

## Agents and the five rails

An agent has a name, a daily line in USD, networks and addresses it may pay (the chart), a price-source switch and an approval threshold. Optional rails: a per-payment limit, a week line, a month line, working hours and temporary access. The wallet checks the rails in this order; the first rail that says no ends the check, and nothing is signed:

1. `<switch>` — Pause, resume or kill an agent, working hours and temporary access. Codes: KILLED ("Agent was shut down. Nothing was paid."), EXPIRED (temporary access ended: the agent paused itself), PAUSED ("Agent is paused. Nothing was paid."), OUTSIDE_HOURS (outside the working hours, the owner's local time; a window can cross midnight, for example 21:00–09:00). Pause can be undone; kill cannot, and it cancels the agent's waiting requests.
2. `<chart>` — the networks and addresses the agent may pay. Off the chart, the money never leaves. Codes: NOT_ALLOWED (network not on the chart), UNKNOWN_ADDRESS.
3. `<sounding>` — a price source first. A payment without a source does not move. Code: NO_SOURCE. It is on for every new agent.
4. `<buoy>` — the limits. PER_TX_LIMIT: one payment above the per-payment limit. LINE_REACHED: the daily line (reset 00:00 UTC). WEEK_LINE_REACHED: the week line (reset Monday 00:00 UTC). MONTH_LINE_REACHED: the month line (reset on the 1st, 00:00 UTC). A payment that would cross a line is refused whole, not cut. Empty per-payment, week and month fields mean that limit is off.
5. `<lighthouse>` — you approve big transfers. Above the threshold, a payment waits in the approvals inbox behind a time-lock: 60 s by default, or 10 s, 30 s or 5 min (agent card → Time to answer). You approve, you cancel, or the time runs out and it is not sent. Code: NEEDS_APPROVAL. While you decide, the day, week and month lines are checked again when you approve: if other payments used them up, the request is cancelled with LINE_REACHED, WEEK_LINE_REACHED or MONTH_LINE_REACHED.

Templates (a starting point; any change after that makes the agent "custom"): Careful — daily line 10, ask above 5, per payment 5, no swaps. Standard — daily line 50, ask above 20, per payment 20, no swaps. Open — daily line 200, ask above 100, per payment 100, swaps on.

Temporary access: 1 hour, 1 day, 7 days or until you stop it. When the time runs out the agent pauses itself (EXPIRED) and its waiting requests are cancelled. Resume in the agent card turns it on again.

Stop all agents (Agents tab or Menu): one tap pauses every agent and cancels every waiting request and connection request. Nothing is paid after that. Turn agents on again one by one (Resume in each card).

The agent card also shows a 7-day report: spending per day (UTC), top recipients and refusals per rail.

After the rails: FUNDS when the wallet does not hold enough USDC or test ETH for the network fee. BUSY means another money action is still running (one at a time; a double click is one payment). Every allowed payment leaves a receipt with the transaction hash (the `<log>`).

In v1 agents pay only in USDC (the line in USD = the amount in USDC, 1:1).

## Agent swaps

- An agent may also propose a swap (method `tide_swap`), but only if the owner turns on "Can swap" in the agent card. It is off by default: a swap is then refused by `<chart>` with NOT_ALLOWED.
- Swap list: the owner picks which coins the agent may swap. An empty list means only USDC and the native coin of the network (ETH). A coin outside the list is refused with TOKEN_NOT_ALLOWED.
- `<sounding>`: a price source is required for every agent swap (NO_SOURCE), and the pool quote must work (NO_QUOTE otherwise).
- `<buoy>`: the USD value of what the agent gives (quoted in USDC; USDC counts 1:1) goes into the same daily line as payments. Crossing the line refuses the swap whole (LINE_REACHED).
- `<lighthouse>`: above the threshold the swap waits for your approval (60 s by default), like a payment.
- Slippage for agent swaps: 0.5 % by default; the agent may ask for less, or for more only up to the "Max slippage" the owner set in the Trading group (SLIPPAGE_LIMIT otherwise). The receipt shows from, to, the amount, the slippage and the minimum received (minOut).
- In the agent journal, swaps are marked separately (from → to, amount, minimum).

## Agent trading: trading rails, plans, orders, report

- Everything stays inside the owner's rails. A plan step or an order goes through the same five rails as any agent swap or payment. Trading rails only add refusals; they never loosen the lines, the chart or the lighthouse.
- Trading rails (agent card → Rails → Trading, off or conservative by default): Max slippage (SLIPPAGE_LIMIT, default 0.5 %), Position limit (POSITION_LIMIT: after a swap one coin may be at most X % of the coins this agent trades; USDC is never limited), Daily trade volume in USD (TRADE_VOLUME_REACHED: swaps only, resets 00:00 UTC; swaps still count on the daily line together with payments), Cooldown between trades (COOLDOWN), Allowed pairs (PAIR_NOT_ALLOWED; ETH/USDC allows both directions), Drawdown stop (DRAWDOWN_STOP), Pool price guard (PRICE_DEVIATION, default 2 %), No reference price (NO_REF_PRICE: auto refuses on mainnets and allows on test networks), Orders without approval up to a USD amount (off by default: every order waits for the owner).
- Templates: Careful 0.3 % slippage, 20 % position, 20 USD a day, 15 min cooldown, 5 % drawdown, 1 % price guard; Standard 0.5 %, 35 %, 100 USD, 5 min, 10 %, 2 %; Open 1 %, 60 %, 500 USD, 1 min, 20 %, 3 %, orders up to 25 USD without approval. Careful and Standard still keep swaps off.
- Order of checks for a swap: <switch> KILLED / EXPIRED / DRAWDOWN_STOP / PAUSED / OUTSIDE_HOURS / COOLDOWN → <chart> NOT_ALLOWED / TOKEN_NOT_ALLOWED / PAIR_NOT_ALLOWED → <sounding> NO_SOURCE / SLIPPAGE_LIMIT / NO_QUOTE / PRICE_DEVIATION / NO_REF_PRICE → <buoy> PER_TX_LIMIT / LINE_REACHED / WEEK_LINE_REACHED / MONTH_LINE_REACHED / TRADE_VOLUME_REACHED / POSITION_LIMIT → <lighthouse>.
- Drawdown stop: the coins this agent trades (its swap list, on its networks) are worth X % less than the same coins at prices 24 hours ago (DefiLlama 24h change). Deposits and withdrawals do not trigger it. The agent pauses itself, waiting requests are cancelled, the owner gets a notification; every request then gets DRAWDOWN_STOP until the owner resumes the agent.
- Plans (`tide_plan`): DCA (buy X with N every period), rebalance (keep target shares within a tolerance, one swap of at most maxStepUsd per check) and recurring payment (USDC to an address on the allow-list). The owner sees a plan card (what, how much, how often, the total budget cap, until when) and approves it once, or rejects it; no answer in 15 minutes means nothing runs. The budget is a hard cap. Each step goes through all rails; a refused step is skipped and logged, three refusals in a row pause the plan. Manage plans in Agents → Plans & orders: pause, resume, cancel, history.
- Orders (`tide_order`): limit buy, limit sell, take profit, stop loss on a pair like ETH/USDC with a trigger price and an expiry. The owner approves an order once (or allows small orders without approval). The wallet checks the price once a minute (DefiLlama on mainnets) and at the trigger swaps through all rails, checking the pool quote against DefiLlama (PRICE_DEVIATION). Orders can be cancelled and expire.
- Honest limit: plans and orders run only while the browser is open and the wallet is unlocked (keys live only in the session). A run missed while the browser was closed or the wallet locked is caught up once; the rest are skipped. Stop all agents pauses all running plans and orders and cancels the waiting ones.
- Report (agent card → Report, or ask the chat "how did the agent trade this week"): paid in payments, swap volume, realized P&L by FIFO in USD at the pool quote at trade time, unrealized P&L of open positions at current prices, best and worst trades, refusals by rail and by code, and a chart for 7 or 30 days. Network fees are not included. Coins the agent sells but did not buy have an unknown cost and count as zero P&L.

## Agent sites (window.tide)

- A web page (https or localhost) that acts as an AI agent can ask to connect through `window.tide` with `tide_connect`. The owner sees the real site address (taken from Chrome, not from the page), its name and reason, and decides in the side panel. A request waits 5 minutes.
- On approval the owner creates a new agent for the site (daily line, threshold, network, allowed address) or binds the site to an existing agent. One site = one agent.
- Methods: `tide_connect`, `tide_info`, `tide_propose` (payment in USDC), `tide_swap` (swap through the rails), `tide_check` (dry run), `tide_status` (state of a request waiting for approval), `tide_disconnect`, and for trading `tide_plan`, `tide_plans`, `tide_plan_cancel`, `tide_order`, `tide_orders`, `tide_order_cancel`, `tide_report` (each site sees only its own agent).
- A connected site sees only its own agent: name, daily line, what is left today, threshold, networks, allowed addresses, swap settings and the answers to its own requests, including transaction hashes. It never sees your keys or recovery phrase.
- Requests from agent sites do not extend auto-lock. A locked wallet answers LOCKED: ask the owner to unlock it. Limit: 30 requests a minute per site (RATE_LIMIT).
- The owner can disconnect a site at any time: agent card → Connected sites → Disconnect.

## The wallet assistant (this chat)

- The chat only proposes. It never signs, never sends and never changes a setting by itself. Every action is a card that the owner reviews:
  - Swap: "swap 0.1 @ETH to @USDC". The card's "Open swap" opens the swap screen with the fields filled in; you confirm there.
  - Send to a saved contact: "send 5 USDC @Bob". The chat knows only contact names; the wallet fills in the address from your own contacts when you press "Open send"; you check and confirm on the Send screen.
  - Pause or resume an agent: "pause Shopping bot", "resume Night". The card has a Pause or Resume button; the agent changes only when you press it.
  - Change one rail of an agent: "set Courier per-payment limit to 30 USDC", "turn off the week line of Courier", "make Courier work any time", "switch Helper to the Careful template". The card shows the rule as was → now with Apply and Cancel. Apply goes the same way as the agent settings (the same checks) and writes a "rails changed" line to the history. A change that loosens the limits (a higher limit, a line turned off, open hours, more swap coins, resume, the Open template) is marked with a warning. Rules the chat can change: per-payment limit, daily, week and month lines, the approval threshold, working hours, swap coins, pause and the template. The chat never adds or removes addresses on the allow-list: do that in the agent card.
  - Stop everything: "stop everything", "стоп всё". A red card opens the same confirmation as the Stop all agents button; every agent pauses and waiting requests are cancelled only after you confirm.
- Dry run ("what if Courier sends 30 USDC to an unknown address?", "would a swap of 10 USDC pass?"): the wallet runs the request through its own five rails without sending anything and without changing counters, history or the nonce, and shows the rail that would stop it, or that it would pass or wait for your approval. Funds are checked only for a real payment.
- Why a refusal happened: in the history, open a refused agent request and press "Ask the chat why", or click the refused verdict in a chat activity table. The chat explains which rail stopped it, shows the rule and its value now and the attempt itself, and, when a rule change would let a payment you wanted through, offers a rail change card (nothing changes until you press Apply).
- Plain-words approvals: every waiting request in the chat and in the Approvals inbox says what it is: a transfer to a contact, an allow-list address or an unknown address; a swap inside your wallet (the router is allowed exactly the amount, never an unlimited one); a token approval with its amount or UNLIMITED; or a call to a contract the wallet does not know. It also says when the agent pays an address for the first time, by your local history.
- Speed: simple requests (balance, history and activity, an agent's status, my agents, what's pending, help and the guide, common how-to questions such as how to start an agent, what the rails do, approvals, fees, swaps, auto-lock or backup, the test agent, stop everything) are answered at once on your device, without the chat server; the tag under the answer says "on this device". Advice, explanations, rail changes, dry runs and anything mixed or unclear go to the assistant. While it works, the chat shows real stages, for example "Looking at the history → Checking the limits → Writing the answer".
- It can also answer "what's my balance" (coins on the current network) and "how much did agent X spend today / this week / this month" from the wallet's own numbers, without a card.
- Views: the chat answers visually inside the message, drawn by the wallet from its own local data (the model never sees addresses):
  - Activity table ("show Helper's activity for the week", "show refusals today"): time, agent or account, action, amount, coin with its network, verdict (allowed, refused with its code, waits, sent) and a Details link that opens the receipt; a total line with the sum and the number of refusals.
  - Agent status ("what is Helper doing?", "at which stage is Helper?"): status (active, paused, expired, outside hours, killed), template, day / week / month lines as bars, per-payment limit, working hours, temporary access with a countdown, the last request and the five rails it went through (passed, current or refused), waiting approvals, and Open agent and Pause / Resume buttons.
  - Agents overview ("my agents"): name, site, status, spent today of the line, refusals in 7 days, waiting requests.
  - Agent report ("report for Helper", week or month): a small chart of spending by day, top recipients and refusals by rail.
  - Waiting approvals ("what's pending?"): cards with a timer and Approve / Cancel. Approve from the chat asks once more inside the card ("Approve 45 USDC to Bob?") and then goes the same way as the Approvals inbox, with every line checked again.
  - Advice on a waiting approval ("should I approve it?"): approve, review or cancel with 2 to 4 reasons from the wallet's facts (known recipient or not, share of the daily line, usual size for this agent). It is only about this payment against your rules, never about prices or investing. You decide: the wallet acts only on your click.
  - Balances ("show my balance"): coins with logos and networks, amounts, USD where known, total.
  - Help ("how do I connect a site?", "how do the rails work?"): numbered steps with buttons that open the right screen.
  - Help guide ("help", "what can you do", "how does this work", "/help", "помощь", "что ты умеешь", "как начать"): an interactive card with topics Start here, Agents, Rails, Swaps & sends, Trading, Safety and For builders. Each topic has a few short lines, a small animated diagram (static when the system asks for reduced motion), buttons that open the right screen and example questions answered on the device. Its tips follow the wallet's state: with no agents yet it suggests Watch a test agent and Connect your first agent; with funds on a mainnet it says to start agents small; Get test ETH is offered only on a test network when nothing is held on mainnets.
  - Watch a test agent ("watch a test agent", "show me how an agent works", "покажи тестового агента"): a card labelled "Simulation · nothing is sent" that plays a sample agent, Coffee bot (daily line $20, per payment $10, asks you above $8, allowed: Café on Base), through the wallet's own rail engine on a throwaway copy: $3 to Café is paid; $9 to Café waits for you (approved in the simulation); $5 to an unknown address is refused at the allowed list; $12 is refused by the per-payment limit; then $9 is refused because 12 + 9 would cross the $20 daily line. Each step lights the five checkpoints (On/off, Allowed list, Price check, Spending limits, Asks you) with a one-line reason. Play, Pause, Replay and Step; Cancel on the waiting step reruns the rest without that payment; "Try it with your own numbers" reruns it with your daily line, per-payment limit and ask-above. It never touches real agents, balances, history or the network. At the end: Create a real agent and Connect an agent site.
  - Views are live while open: timers and statuses update; a view whose data could not be refreshed says "as of HH:MM".
- Quick chips above the input: What's pending, My agents, Activity, Help (answered on the device), and Watch a test agent while the wallet has no agents. An empty chat suggests Help and Watch a test agent first; these two are answered on the device even before the first-message notice.
- Type "@" to mention a coin you hold on the current network, or a saved contact (the list has two groups: Coins and Contacts).
- Answers appear as they are written (streaming); a card, if any, comes at the end.
- What goes to the chat server: the text of your messages, the coins you mention, the symbols of coins on your balance with rounded amounts, the current network, a short summary of your agents (name, paused or not, spent today, this week and this month, the lines and limits; no allowed addresses and no sites), waiting approvals in short (request id, agent, amount or pair, share of the line, recipient only as "contact Bob", "on allow-list" or "unknown address", the kind of transaction as a word such as transfer, swap, approve or contract call, whether the address is new for this agent, seconds left), the last events in short (type, agent, amount, coin, verdict or code, minutes ago), account names and the names of your contacts with their networks. Never: your wallet address, contact or recipient addresses, hashes, sites, recovery phrase, password or keys.
- Without the chat server (for example a build with no server, or when it does not answer) the wallet answers only the quick buttons (What's pending, My agents, Activity, Help, Watch a test agent), the guide questions and refusal explanations on the device; any other question gets "the assistant did not answer" with Try again. It never invents an answer on the device.
- Summary on open: when you open the chat and something needs your eye, a small card at the top lists it, built on your device from local data only: agents at 75 % or more of a daily, week or month line, waiting requests with a timer, refusals since you last looked (grouped by code; click one and the chat explains it), paused agents or Stop all, and low gas on a network where an agent works. Nothing to say, no card. Collapse it or close it; a closed summary stays closed until something new happens.
- Chat history is kept between openings, encrypted on this device with a key from your wallet (AES-GCM); while the wallet is locked it cannot be read. It keeps the last 200 messages, up to 30 days. Cards restored from the history are marked expired and their buttons are off: ask again for a fresh card. Chat settings (the gear in the chat header) → Clear history… asks first and removes it; erasing the wallet removes it too.
- There is no offline-only mode since 0.2.3: the quick buttons, the guide and refusal explanations are answered on the device and send nothing; other questions go to the model through the chat server after the first-message notice. The wallet itself works without the chat.
- Rating answers: the small "⋯" next to an answer (it shows on hover or keyboard focus) offers Useful, Not quite and Copy text. Ratings stay on this device only, with the kind of question and the view or card used, never the message text, addresses or amounts. Chat settings → Export ratings copies them as JSON for the developers; nothing is sent automatically.

## Home, token page and transactions

- Home shows the total and the coins of the current account. The round arrow next to the total (Refresh balances) reads balances again; while Home is open and visible the wallet also refreshes quietly every 45 seconds.
- The eye next to the total hides amounts (dots on Home and in the chat balance table); the choice is remembered in this browser.
- Incoming coins: the wallet has no indexer. It compares two balance reads of the same account; when a coin grows without a recent action of yours on that network, Activity gets a "Received" line with the amount and the network. Decreases from elsewhere are not reported. Only coins in the wallet's token list are read.
- Token page: tap a coin on Home. It shows the price and 24 h change, a price chart with ranges 1D, 1W, 1M, 3M, 1Y and All from DefiLlama on mainnets (the source and its age under the chart; the last good chart is shown as stale when DefiLlama does not answer), your balance, Receive, Swap and Send buttons and the token details with a link to the block explorer. Test networks have no chart.
- Status bar: after a send or a swap, a bar above the bottom navigation follows the transaction until it is confirmed or fails (several at once: the latest with a count). Tap it, or any line in Activity, to open the transaction details: amounts, fee, network, account, recipient, status, hash with copy and View on block explorer.

## Safety

- Self-custody: your keys stay in this browser, encrypted with your password (PBKDF2-SHA256, 600 000 iterations, and AES-GCM). On disk there is only ciphertext. The decrypted phrase lives only in session memory and is wiped when the wallet locks or the browser closes.
- Tide Wallet will never ask for your recovery phrase or private key in a message, a form or a support chat. Anyone with the twelve words controls the wallet. Never type them into a chat.
- Before every signature the wallet checks the chain id of the network endpoint. A wrong chain id is refused and nothing is sent.
- The extension talks only to public RPC endpoints of the supported networks (a main and a backup for each). It has no analytics and no ads.
- What the rails do not cover: a payment to an address on the chart can still be a bad payment; the line limits how much goes out in a day, not whether a payment is wise; approving under time pressure is still your decision; price data can be wrong.

## Contact and support

- Support email: support@tidewallet.cc (questions, bugs, privacy requests, and developers building agent sites).
- Tide Wallet support will never ask for your recovery phrase, private key or password.

## FAQ

### What is Tide Wallet?
<!-- id: what -->
<!-- keys: what is tide, tide wallet, что такое tide, о кошельке, о проекте, что за кошел -->
Tide Wallet gives AI agents a wallet with rails: you draw a daily line, the agent spends below it and stops at it. It is a self-custody Chrome extension: EVM mainnets with real funds, Bitcoin, Solana, Tron and Stellar (send and receive), and the test networks Base Sepolia and Sepolia. Start with small amounts.

### How do I start an agent?
<!-- id: start_agent -->
<!-- keys: start an agent, start agent, launch, first agent, set up an agent, connect an agent, connect agent, agents connect, tide_connect, window.tide, connect this site, запустить агент, запуск агент, первого агента, подключить агент, подключ, сайт агента -->
<!-- actions: connect_site, watch_demo, docs -->
In this order: open the agent's site in a tab; in the wallet press Menu → Connected sites → Connect this site (Chrome asks only for that one site); when the site asks to connect, pick a template (Careful, Standard or Open) and how long it may work; then set the limits in the agent card: daily line, per-payment cap, ask-you-above threshold, networks and allowed addresses. Start on a test network or with small amounts, watch Activity and the agent report, and press Pause or Stop all agents any time.

### What are the five rails?
<!-- id: rails -->
<!-- keys: rail, rails, рельс, рельсы, switch, chart, sounding, buoy, lighthouse, five checks, пять проверок -->
<!-- actions: watch_demo, agents -->
Five checks before an agent's money moves, in this order: On/off <switch> (paused, shut down, working hours, access time), Allowed list <chart> (networks and addresses), Price check <sounding> (a price source is required), Spending limits <buoy> (per payment, day, week, month; a payment that would cross a line is refused whole) and Asks you <lighthouse> (above your threshold it waits for you, 60 s by default; no answer means not sent). The first rail that says no ends the check, and nothing is signed.

### How can I watch a test agent?
<!-- id: demo -->
<!-- keys: test agent, watch a test agent, sample agent, demo agent, simulation, simulate, симуляц, тестового агента, тестовый агент, пример агента -->
<!-- actions: watch_demo, new_agent -->
Ask "watch a test agent" or tap the chip under the chat. The chat plays a sample agent, Coffee bot, through the wallet's own rail engine: a small payment is paid, a bigger one waits for you, and an unknown address, a payment above the per-payment cap and one that would cross the daily line are refused, each with its reason. It is a simulation: nothing is sent, and no real agent, balance or counter changes. You can rerun it with your own numbers.

### Why was a payment refused?
<!-- id: refused -->
<!-- keys: why refused, refused, refusal, rejected, blocked, отказ, почему отказ, отклон, заблокир -->
<!-- actions: activity -->
A refusal means nothing was sent. Open Activity, tap the refused line and press "Ask the chat why": the chat shows which rail stopped it, the rule and its value now and, when a rule change would let a payment you wanted through, a rail change card that changes nothing until you press Apply. The summary at the top of the chat also lists new refusals by code.

### How do approvals and the time to answer work?
<!-- id: approvals -->
<!-- keys: approval, approvals, approve, одобр, time to answer, time-lock, timelock, таймер, threshold, порог, lighthouse, маяк, inbox, ask above -->
<!-- actions: inbox, agents -->
Above an agent's ask-you-above threshold a payment waits for you behind a timer: 60 s by default, or 10 s, 30 s or 5 min (agent card → Time to answer). Approve or Cancel under the bell, in a system notification or in a chat card; no answer in time means not sent. When you approve, the day, week and month lines are checked again.

### What is Run without me?
<!-- id: run_without_me -->
<!-- keys: run without me, without me, trading session, без меня, сессия торгов -->
<!-- actions: plans -->
Plans and orders normally run only while the browser is open and the wallet is unlocked. Run without me (on a running plan or order card) keeps them going for 1, 4 or 8 hours or until the plan ends, at most 24 hours. After your password the wallet keeps only the keys of the accounts with running approved plans or orders, in Chrome's session memory, never the phrase. Every step still passes all rails. It ends on time, on End, on Stop all agents or when the browser closes.

### What are plans, orders and the P&L report?
<!-- id: plans -->
<!-- keys: plan, plans, план, order, orders, ордер, dca, rebalance, limit order, stop loss, take profit, p&l, pnl, profit, прибыл, убыт -->
<!-- actions: plans, agents -->
Plans (DCA, rebalance, recurring payment) and orders (limit buy, limit sell, take profit, stop loss) come from an agent, and you approve each one once; the plan budget is a hard cap and every step still passes all rails. Manage them in Agents → Plans & orders: pause, resume, cancel, history. The agent report shows payments, swap volume, realized P&L by FIFO, unrealized P&L at current prices, best and worst trades and refusals, for 7 or 30 days.

### Can an agent swap or trade?
<!-- id: agent_trade -->
<!-- keys: agent swap, can swap, tide_swap, свап агент, агент свап, обмен агент, token_not_allowed, trading rails, торговые рельсы, drawdown, просадк, cooldown -->
<!-- actions: agents, plans -->
Only if you turn on "Can swap" in the agent card (off by default). It may swap only coins from its swap list (empty means USDC and the network's own coin), needs a price source, counts the USD value on its daily line and waits for you above the threshold. Trading rails add more checks: max slippage (0.5 % by default), position limit, daily trade volume, cooldown, allowed pairs, a drawdown stop and a pool price guard against DefiLlama.

### How does a swap work?
<!-- id: swap -->
<!-- keys: how swap, slippage, слиппедж, проскальз, minimum received, minimum, минимум, quote, котиров, uniswap -->
<!-- actions: swap -->
The wallet asks Uniswap v3 pools (0.05 %, 0.3 % and 1 %) and takes the best quote. The quote shows the rate, what you receive, the minimum received (the quote minus your slippage: 0.5 % by default, from 0.01 % to 10 %), the price impact, the fee and the route, and it lives 30 seconds. You get at least the minimum or nothing is swapped. You confirm by holding the button; on a mainnet it moves real funds.

### Why does it say no swaps on this network?
<!-- id: no_swaps -->
<!-- keys: no swaps, quote unavailable, cannot swap, can't swap, нет обмен, недоступ, swaps soon -->
<!-- actions: swap, networks -->
Swaps need a verified Uniswap v3 setup. They work on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain and Avalanche, and on the test networks Base Sepolia and Sepolia. Other EVM networks show "Quote unavailable · no swaps on this network yet"; on Bitcoin, Solana, Tron and Stellar swaps are coming later. Sending and receiving work everywhere.

### What fees do I pay?
<!-- id: fees -->
<!-- keys: fee, fees, комисси, gas, газ, network fee -->
<!-- actions: swap, send -->
Every send and swap pays the network fee (gas) in that network's own coin; the wallet shows it before you confirm, so keep a little ETH or the network's coin. A swap also includes the pool fee of its route (0.05 %, 0.3 % or 1 %). The wallet adds no fee of its own to swaps and sends. Agent payments pay gas from the agent's account too; if it is short, the answer is FUNDS.

### Can I use Bitcoin, Solana, Tron or Stellar?
<!-- id: nonevm -->
<!-- keys: bitcoin, btc, solana, tron, stellar, биткоин, солан, трон, non-evm -->
<!-- actions: receive, send -->
Yes, with real funds: each account has its own address there from the same recovery phrase, and Receive shows it with a QR code. On these four networks you can send and receive only: no swaps yet, no chat cards and no agents (agents work on EVM networks only).

### Can I swap ETH to SOL?
<!-- id: cross_swap -->
<!-- keys: cross-network, cross-chain, crosschain, between networks, bridge, eth to sol, eth to btc, между сетями, мост, кроссчейн -->
<!-- actions: swap, receive -->
Not yet: Tide Wallet has no cross-network swaps. A swap happens inside one network (for example ETH → USDC on Ethereum or on Base), and the wallet has no bridge between networks. Bitcoin, Solana, Tron and Stellar are send and receive only. What you can do instead: swap inside your current network (the chat prepares the card, amounts in coins or in dollars), and to get SOL, BTC, TRX or XLM, receive them to your own address on that network: Receive → pick the network.

### What is Tide Pass and what does the TIDE token give?
<!-- id: tide_pass -->
<!-- keys: tide pass, pass, tide token, token tide, tide hub, hub, holder, holders, perks, tier, ripple, current, токен tide, токен, пасс, холдер, холдерам, перки, бонусы, утилита, уровень -->
<!-- actions: hub -->
Tide Pass is what holding the future TIDE token does inside the wallet. TIDE will live on Robinhood Chain; until it is live the Hub says Soon. The wallet checks your share of the TIDE supply across its own accounts by itself; nothing leaves the device. Tiers: Ripple (0.01% of supply): holder ring, the Abyss theme, an assistant reserve after the shared daily limit. Current (0.1%): also 40 open plans and orders per agent, trading sessions up to 48 h, the Coral theme, 2× assistant messages a minute. Tide (0.5%): 60 open plans and orders per agent, sessions up to 72 h, every theme, early posts and roadmap votes. Everyone keeps today's wallet; a tier only adds. The chat reserve and votes need "Link pass" in the Hub: it signs a plain message with the holding account and shares that one address with the Tide Wallet server, no transaction. The pass unlocks product features only: no payouts, no yield, no fee share. Open it from the banner on Home or here.

### What are Tide Points and how do I earn them?
<!-- id: tide_points -->
<!-- keys: tide points, points, очки, поинты, баллы, earn, заработать, rewards, награды, ревард, реварды, leaderboard, лидеры, airdrop, эирдроп, дроп -->
<!-- actions: hub -->
Tide Points are earned for things our server can check and for work the team rewards, and they unlock wallet features without holding TIDE. Open Tide Hub → Tide Points → Link: the wallet signs a plain-text message with one account (no transaction, costs nothing). Linking gives 100 points once; a roadmap vote gives 10 (from 500 points, once per poll); bug and security reports give 50 to 1000, set by the team; quests are listed in the Hub; an invite gives 50 (and 25 to the invited wallet) once that wallet makes 3 transactions; an agent payment through Tide on a mainnet gives 5, checked on chain. Automatic points are capped at 300 a week. 500 points open the Ripple perks (themes, holder ring, roadmap votes); 2000 add early posts. Points unlock features only: no payouts and no conversion to tokens is promised. Only the linked address and its points are on our server; chat messages are never tied to it. Unlink in the Hub removes the token from the device.

### Can my agent pay for APIs (x402)?
<!-- id: x402 -->
<!-- keys: x402, 402, pay api, paid api, api payment, оплата api, платный api, pay per call, facilitator -->
<!-- actions: agents -->
Yes, if you allow it. Open the agent's card → API payments (x402) and turn it on. When an API answers 402 Payment Required, the agent asks the wallet; the wallet checks the same lines and limits, and a new API waits for you with Always allow this API. It signs a USDC payment for exactly that amount to that API, valid a few minutes; the API's payment service sends it on chain. Only the official USDC on the agent's networks, and only one payee per payment.

### Can I answer agent requests from my phone?
<!-- id: phone_alerts -->
<!-- keys: phone, телефон, telegram, телеграм, alerts, уведомления, push, notify, decline from phone, отклонить с телефона -->
<!-- actions: inbox -->
Yes, through Telegram: Menu → Phone alerts → Link Telegram, then press Start in the bot chat. When an agent asks above your line, the phone shows the agent, amount, coin and network (no addresses). From the phone you can Decline that request or Stop all agents. Approving is only in the wallet, in your browser: our server can never make the wallet send anything. Alerts arrive while the browser is open. Unlink in the same place.

### Which networks and coins are supported?
<!-- id: networks -->
<!-- keys: network, networks, сеть, сети, chain, base sepolia, sepolia, coin, coins, монет, token, токен, mainnet -->
<!-- actions: networks -->
EVM mainnets (Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Linea, zkSync Era, Monad, Arc, Robinhood Chain, Avalanche, HyperEVM, MegaETH, Sei) with real funds, and the test networks Base Sepolia and Sepolia with test ETH and test USDC. Also Bitcoin, Solana (SOL, USDC, USDT), Tron (TRX, USDT) and Stellar (XLM, USDC) with real funds: send and receive, with an own address per account (Receive shows it with a QR); swaps and agent payments there: not yet. Tempo: soon.

### What is on a token page?
<!-- id: token -->
<!-- keys: token page, coin page, price chart, chart, график, страница токена, страница монеты -->
<!-- actions: home -->
Tap a coin on Home. Its page shows the price and the 24 h change, a price chart (1D, 1W, 1M, 3M, 1Y, All) from DefiLlama on mainnets with the source and its age, your balance, Receive, Swap and Send buttons and the token details with a link to the block explorer. Test networks have no chart.

### How do I refresh my balance?
<!-- id: refresh -->
<!-- keys: refresh, обнов, incoming, received, пришл, deposit, не вижу -->
<!-- actions: home, activity -->
Press the round arrow next to the total on Home; while Home is open the wallet also refreshes quietly every 45 seconds. When a balance grows without an action of yours, Activity shows a "Received" line with the amount and the network. Coins outside the wallet's token list do not show up.

### What is the status bar?
<!-- id: txbar -->
<!-- keys: status bar, transaction details, детали транзакц, hash, хеш, explorer, confirmation, подтвержд -->
<!-- actions: activity -->
After you send or swap, a bar above the bottom navigation follows the transaction until the network confirms it or it fails. Tap it, or a line in Activity, to open the transaction details: amounts, fee, network, status, the hash with a copy button and View on block explorer.

### How do I hide my balance?
<!-- id: hide -->
<!-- keys: hide balance, hide, скрыть баланс, скрыть, eye, глаз -->
<!-- actions: home -->
Press the eye next to the total on Home. Amounts turn into dots on Home and in the chat's balance table until you press it again; the choice is remembered in this browser.

### Is my recovery phrase safe?
<!-- id: backup -->
<!-- keys: phrase, seed, recovery, фраз, сид, backup, back up, бэкап, key, keys, ключ, private, безопасн, safe, password, пароль -->
<!-- actions: backup, settings -->
It is encrypted with your password and stays in this browser; the decrypted phrase lives only in session memory until the wallet locks. Write the 12 words on paper, in order, and keep the paper offline; Settings → Show recovery phrase needs the password. Tide Wallet will never ask for it: never type it into this chat or any form. A forgotten password cannot be reset: Forgot password? on the unlock screen restores the wallet with the phrase.

### How does auto-lock work?
<!-- id: autolock -->
<!-- keys: auto-lock, autolock, auto lock, автоблок, lock time, блокировк -->
<!-- actions: settings -->
The wallet locks after 5, 15, 30 or 60 minutes (15 by default; Settings → Auto-lock after) and when the browser closes; Settings → Lock now locks it at once. Locking wipes the phrase from memory. Agent requests do not extend it: a locked wallet answers LOCKED to agent sites.

### What does the chat send to the server?
<!-- id: chat_privacy -->
<!-- keys: chat, чат, privacy, приватн, server, сервер, data, данные, assistant, ассистент, offline, офлайн, tide hub, news, chat history, история чата -->
<!-- actions: chat_settings -->
Only your message text, the coins you mention, the coin symbols on your balance with rounded amounts, the current network, a short agents summary (names, paused or not, spending and lines; no addresses, no sites), waiting approvals and recent events in short (the recipient only as "contact Bob", "on allow-list" or "unknown address"), account names and contact names with their networks. Never your address, contact or recipient addresses, hashes, phrase, password or keys. The quick buttons, Help, the guide, the test agent and refusal explanations are answered on the device and send nothing. Separately, the Tide Hub tab reads the news feed from the server at most every 10 minutes, with no address or data about you. There is no offline-only mode since 0.2.3.

### How do I stop all agents?
<!-- id: stop_all -->
<!-- keys: stop all, all agents, останов, всех агентов, паник, panic, emergency, остановить -->
<!-- actions: agents -->
Press Stop all agents on the Agents tab or in the Menu. Every agent pauses at once and every waiting request is cancelled; nothing is paid after that. Turn agents on again one by one with Resume in each card. To stop one agent, ask me to pause it: I will show a card with a Pause button.

### What do the refusal codes mean?
<!-- id: codes -->
<!-- keys: code, код, per_tx_limit, outside_hours, week_line, month_line, expired, line_reached, лимит, limit, hours, часы, cooldown, price_deviation, position_limit, drawdown_stop, slippage_limit -->
<switch>: KILLED (shut down), EXPIRED (temporary access ended), DRAWDOWN_STOP (the agent's coins fell too much in 24 h), PAUSED, OUTSIDE_HOURS (outside working hours), COOLDOWN (too soon after the last trade). <chart>: NOT_ALLOWED, UNKNOWN_ADDRESS, TOKEN_NOT_ALLOWED, PAIR_NOT_ALLOWED. <sounding>: NO_SOURCE, SLIPPAGE_LIMIT, NO_QUOTE, PRICE_DEVIATION (pool too far from DefiLlama), NO_REF_PRICE. <buoy>: PER_TX_LIMIT (one payment above the per-payment limit), LINE_REACHED (day), WEEK_LINE_REACHED (week from Monday, UTC), MONTH_LINE_REACHED (month from the 1st, UTC), TRADE_VOLUME_REACHED (daily swap volume), POSITION_LIMIT. <lighthouse>: NEEDS_APPROVAL. A refusal means nothing was sent.

### What are templates and temporary access?
<!-- id: templates -->
<!-- keys: template, шаблон, careful, standard, open, temporary, временн, access, доступ, срок -->
<!-- actions: agents -->
Templates are starting rails: Careful (daily line 10, ask above 5, per payment 5), Standard (50, 20, 20) and Open (200, 100, 100, swaps on). Temporary access lets an agent work for 1 hour, 1 day, 7 days or until you stop it; when the time runs out it pauses itself (EXPIRED) and its waiting requests are cancelled. Any change after the template makes the agent "custom".

### How do I get test ETH?
<!-- id: faucet -->
<!-- keys: test eth, faucet, кран, тестов, get test, получить eth, где взять -->
<!-- actions: faucet, receive -->
Press Get test ETH on an empty balance or on the Receive screen and pick the network. The wallet opens a public faucet page in a new tab and copies your address; paste it there. The wallet itself requests nothing. The same address works on Base Sepolia and Sepolia. Test coins have no value.

### Can the chat change my agent's rails?
<!-- id: chat_rails -->
<!-- keys: change rail, change limit, лимит, рельс, линию, dry run, прогон, что будет, stop everything, стоп всё -->
Only with your press. Ask "set Courier per-payment limit to 30 USDC": the chat shows a card with the rule as was → now, and the rails change only when you press Apply, the same way as in the agent settings, with a line in the history. Loosening changes carry a warning. Ask "what if Courier sends 30 USDC to an unknown address?" for a dry run: nothing is sent and no counters change. "Stop everything" shows a red card with the same confirmation as the Stop all agents button.

### Where do the prices come from?
<!-- id: prices -->
<!-- keys: price, prices, цена, цены, курс, defillama, llama, stale, 24h, usd -->
On mainnets, from DefiLlama (coins.llama.fi). The wallet asks for the prices of every coin in its built-in list on all mainnets at once, so the request never contains your address and does not show which coins you hold. Official USDC counts as $1 unless DefiLlama shows it more than 2 % off its peg. The price tooltip shows the source and its age; if DefiLlama does not answer, you see the last known prices marked "stale", or "—". Test networks never ask DefiLlama: test USDC is $1 and test pool rates are not market prices.
