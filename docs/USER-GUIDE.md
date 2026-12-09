# User guide

Everything you need to use Tide Wallet day to day: install it, create or restore a wallet, keep your recovery phrase safe, send, receive and swap, and let AI agents spend within limits you set.

> [!WARNING]
> Mainnets move real money and transactions cannot be undone. Start with small amounts.

**Contents:** [Install](#install) · [Create a wallet](#create-a-wallet) · [Restore a wallet](#restore-a-wallet) · [Your recovery phrase](#your-recovery-phrase) · [Lock and unlock](#lock-and-unlock) · [Forgot your password](#forgot-your-password) · [Accounts](#accounts) · [Receive](#receive) · [Send](#send) · [Swap](#swap) · [Networks](#networks) · [History](#history) · [Contacts](#contacts) · [AI agents](#ai-agents) · [Approvals](#approvals) · [Stop all agents](#stop-all-agents) · [Plans and orders](#plans-and-orders) · [Chat](#chat) · [Settings](#settings) · [Remove the wallet](#remove-the-wallet) · [Troubleshooting](#troubleshooting) · [Stay safe](#stay-safe) · [FAQ](FAQ.md)

---

## Install

Tide Wallet is a Chrome extension (Chrome 116 or newer, and Chromium-based browsers that support the side panel). It is **not in the Chrome Web Store yet**. Until it is, install it from this repository:

1. Install [Node.js 22](https://nodejs.org) or newer.
2. Download this repository (green **Code** button → **Download ZIP**, then unzip) or clone it.
3. In a terminal, in the `extension` folder:
   ```bash
   npm ci
   npm run build
   ```
4. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and pick the `extension/dist` folder.
5. Pin the extension: the puzzle icon in the toolbar → the pin next to Tide Wallet.

Click the Tide Wallet icon to open the wallet in Chrome's **side panel**. You can switch to a small popup instead (Menu → **Switch to popup**) or open the wallet in a full tab (Menu → **Open full screen**).

> [!CAUTION]
> Only install Tide Wallet from this repository or, once it is listed, from the official Chrome Web Store page linked here. A copy from anywhere else may be a fake built to steal your recovery phrase. See [TRADEMARKS.md](../TRADEMARKS.md).

---

## Create a wallet

1. Open the wallet and choose **Create a new wallet**.
2. Set a **password** of 8 characters or more. It unlocks the wallet on this device only.
3. The wallet shows your **recovery phrase**: 12 words. Write them on paper, in order. Do not take a screenshot and do not store them in a cloud note or a chat.
4. Type the three words the wallet asks for, to prove your copy is right.

Until you finish step 4, a banner **Save your recovery phrase** stays on the home screen. You can come back to it later; it disappears once the check is done.

## Restore a wallet

Already have a recovery phrase (from Tide Wallet or another wallet that uses standard 12- or 24-word phrases)?

1. Choose **I have a recovery phrase**.
2. Type your 12 or 24 words. They are hidden by default; the wallet checks each word against the standard word list and the phrase checksum before going on.
3. Set a new password for this device.

The wallet derives the same addresses as other standard wallets: `m/44'/60'/0'/0/i` for EVM networks, native SegWit (`bc1q…`) for Bitcoin, and the common paths for Solana, Tron and Stellar ([NETWORKS.md](NETWORKS.md)). Add accounts with **Add account** to reach the second, third and further addresses of the same phrase.

---

## Your recovery phrase

The recovery phrase **is** your wallet. Anyone who has the words can take everything on every account, on every network, from any device.

- The **password cannot recover** the wallet. Only the phrase can.
- Tide Wallet never sends the phrase anywhere. On this device it is stored **encrypted with your password**; it exists in plain form only in memory while the wallet is unlocked.
- **Nobody from Tide Wallet will ever ask for it**, in a message, a form, a support email or the chat. If anyone asks, it is a scam.
- To see it again: Settings → **Show recovery phrase**, then your password.
- If the chat sees something that looks like a recovery phrase or a private key in your message, it refuses to send or save it.

## Lock and unlock

- The wallet **locks itself** after 15 minutes without use (change it to 5, 15, 30 or 60 minutes in Settings), and whenever the browser closes.
- Lock it at once: Settings → **Lock now**.
- Unlock with your password. After 5 wrong passwords in a row the wallet makes you wait 30 seconds, then twice as long after each further mistake (at most 15 minutes). Restarting the browser does not reset this.

## Forgot your password

On the unlock screen, press **Forgot password?**. Tide Wallet cannot show or reset your password: it never leaves this device. You have two choices:

- **Restore with recovery phrase.** Type your 12 or 24 words and set a new password. If the phrase belongs to this wallet, your accounts, agents, contacts and settings stay. If it is a different wallet, the wallet warns you first; continuing replaces everything on this device with the new wallet.
- **Erase this wallet.** Type the word `ERASE` to confirm. Everything about the wallet is removed from this browser: keys, accounts, agents, connected sites, chat history. Without the recovery phrase, the funds on that wallet are lost for good.

---

## Accounts

One recovery phrase can hold up to 20 accounts.

- Open the account menu in the header → **Add or import a wallet** (also under **View all accounts**). Four choices:
  - **Create a new account**: the next address of your phrase. Nothing new to back up; still one phrase and one password.
  - **Import a recovery phrase**: 12 or 24 words from another wallet. Its first account is added (another one under *Account number*), with its Bitcoin, Solana, Tron and Stellar addresses too.
  - **Import a private key**: one account from a 64-character key, **EVM networks only**.
  - **Watch an address**: an EVM address without a key. You see balances and history; Send, Swap and agents are not available for it, and a *Watch-only* banner says so.
- Imported phrases and keys are encrypted on this device with a key derived from **your** recovery phrase. Back them up where they came from: your own phrase does not bring them back on another device.
- Imported and watched accounts have a label in the list and a bin icon to remove them. Accounts of your own phrase cannot be removed.
- Rename an account with the pencil icon. Each account has its own coloured avatar, balances and history.
- Switch accounts in the header.
- Each account has **one address per network family**: one EVM address for all EVM networks, plus its own Bitcoin, Solana, Tron and Stellar addresses. The account menu shows them.

## Receive

1. Press **Receive**.
2. Pick the network family. All EVM networks share one address; Bitcoin, Solana, Tron and Stellar each have their own.
3. Share the address or the QR code.

> [!IMPORTANT]
> Send only coins of the matching network to an address. An EVM address works on every EVM network the wallet supports, but a coin sent on a network the wallet does not support cannot be shown or moved here.

## Send

1. Press **Send**, choose the network and the coin.
2. Enter the address, pick a saved contact, or press **Scan QR** (camera, or **Scan from image**). Payment links such as `ethereum:0x…@8453?value=…` fill in the network and the amount too.
3. Enter the amount, or **MAX** (it leaves enough for the network fee).
4. Review: the network fee in the coin and in dollars, and on a mainnet the line **Mainnet · real funds**.
5. **Press and hold** the button to send (or tick the box and press once).

The wallet checks the address before you can send: a typo in an address with mixed upper and lower case letters is caught, and an address of the wrong network family (for example a Bitcoin address on Base) is refused with a clear message.

**Network-specific notes** (the Send screen shows them when they apply):

- **Bitcoin:** choose a fee speed (slow, normal, fast). Change returns to your own address. Only confirmed coins are spent.
- **Solana:** sending a token to someone who never held it creates their token account in the same transaction; you pay a small rent (about 0.002 SOL).
- **Tron:** USDT transfers burn TRX for energy; the wallet shows "about X, up to Y TRX". Without enough TRX the send is refused before signing.
- **Stellar:** many exchanges need a **memo**; copy it exactly. USDC can be sent only to accounts that have a USDC trustline. A small XLM reserve always stays on the account.

**"Status unknown — check Activity".** If the connection drops while sending, the wallet cannot be sure the network received the transaction. It shows the transaction hash and the Activity button instead of "nothing was sent". **Do not send again.** The wallet checks by itself, and Activity updates to sent or failed. It never creates a second payment for the same transaction.

## Swap

Swaps go directly through Uniswap v3 pools. They are available on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, and Avalanche.

1. Press **Swap**, pick what you pay and what you receive.
2. Enter the amount. The quote shows the rate, what you receive, the **minimum you will receive**, the price impact, the fee and the route. It refreshes every 15 seconds while the screen is open.
3. **Slippage** is 0.5 % by default (0.01 % to 10 %). You receive at least the minimum, or nothing is swapped.
4. Press and hold to confirm.

When you swap a token (not the network's own coin), the wallet first approves the router for **exactly** this amount, never an unlimited amount, then swaps. Right before signing, the swap is simulated; if the price has moved past your slippage, nothing is signed.

"**Quote unavailable · no swaps on this network yet**" means the network has no verified swap contracts in the wallet. "No pool" or "low liquidity" means the pair cannot be swapped for this amount.

---

## Networks

| | Send and receive | Swap | AI agents |
|---|---|---|---|
| 15 EVM mainnets | yes | 7 of them | USDC, after you turn a mainnet on for the agent |
| Bitcoin, Solana, Tron, Stellar | yes | not yet | no |

Pick the network in the **Select network** sheet. More mainnets are under **Additional networks**. Full list and details: [NETWORKS.md](NETWORKS.md).

**Prices.** On mainnets, prices come from DefiLlama. The request is the same for every user and never contains your address. A price you cannot trust is shown as "—", never as $0.00. Hover a price to see its source and age.

## History

**Activity** lists sends, receives, swaps and agent events for the current account, newest first. Filter by network, type and agent. Open a row for the receipt and the block explorer link. On Bitcoin, Solana, Tron and Stellar, the address history is also read from the network.

## Contacts

Menu → **Contacts**: a name, an address and a network. Contacts are kept in this browser and show up as suggestions on the Send screen. The chat knows only contact **names**: when you ask it to "send 5 USDC to Bob", the wallet fills in Bob's address from your contacts and you confirm on the Send screen.

---

## AI agents

An agent is a website (or a program connected through the [SDK](../sdk/README.md)) that can **propose** payments, swaps and trading plans. The agent never gets your keys. Every proposal passes five checks, the rails, before anything is signed.

### Connect an agent site

1. Open the agent's website in Chrome.
2. In the wallet: Menu → **Connected sites** → **Connect this site**, and allow it in Chrome's prompt. Only sites you connect can talk to the wallet.
3. The site asks to connect. You see its **real address** (taken from Chrome, not from the page), its name and its reason.
4. Choose the account it pays from and a template, or tune the rails yourself, then approve.

### The five rails in plain words

| Rail | In the agent card | What it does |
|---|---|---|
| `<switch>` | On/off | Pause, resume or kill the agent; working hours; access for 1 hour, 1 day, 7 days or until you stop it |
| `<chart>` | Allowed list | Networks and recipient addresses the agent may pay; for swaps, which coins and pairs |
| `<sounding>` | Price check | Every payment must name its price source; swaps must get a sane price |
| `<buoy>` | Spending limits | Per payment, per day, per week, per month. A payment that would cross a line is refused whole |
| `<lighthouse>` | Asks you | Above your threshold, the payment waits for your click |

**Templates** are a starting point: **Careful** (daily line 10 USDC, asks above 5, at most 5 per payment, no swaps), **Standard** (50 / 20 / 20, no swaps), **Open** (200 / 100 / 100, swaps on). Change any field after; the card then shows "Custom".

A new agent cannot pay on any mainnet until you turn that network on in its card. Agents pay in **USDC** only, and only on EVM networks.

Each refusal says which rail stopped it and why, in plain words, and nothing is sent. Codes explained: [RAILS.md](RAILS.md#refusal-codes).

### Agent card

Open an agent on the **Agents** tab to see its rails, what it spent today, this week and this month, a 7-day report, its trading plans and orders, and buttons to **Pause**, **Kill** or **Disconnect** the site. Every change to the rails is written to your history.

## Approvals

When an agent asks for more than your threshold, the request waits in the **Approvals** inbox with a countdown (60 seconds by default; 10, 30, 60 seconds or 5 minutes per agent).

- The card says what the request is in plain words: a transfer to a contact, to an allow-list address or to an **unknown address**; a swap; a token approval (with the amount, or **UNLIMITED**); or a call to a contract the wallet does not know. It also says if the agent pays this address for the first time.
- **Approve** or **Cancel**. No answer before the timer ends means **not sent**.
- When you approve, the wallet checks the daily, weekly and monthly lines again: if other payments used them up while you were deciding, the request is cancelled.
- With the panel closed, you get a system notification with **Approve** and **Cancel**. The extension icon shows a red number while requests wait.

## Stop all agents

The **Stop all agents** button (Agents tab or Menu) pauses every agent, plan and order at once and cancels every waiting request. Nothing is paid after that. Turn agents back on one by one with **Resume** in each card.

## Plans and orders

An agent you allow to swap can also propose:

- **Plans:** regular buys (DCA), keeping a target balance between coins (rebalance) or a recurring payment.
- **Orders:** limit buy, limit sell, take-profit, stop-loss at a price you see.

You approve a plan or an order **once**. You see what it does, how often, its total budget and its end date. Every step still passes all five rails, and the budget is a hard cap. Three refused steps in a row pause a plan. If the agent's coins fall more than its drawdown limit in 24 hours, the agent pauses itself.

Plans and orders run **only while Chrome is open and the wallet is unlocked**. To let approved ones run while you are away, open a running plan or order → **Run without me**, choose 1, 4 or 8 hours or "until the plan ends" (never more than 24 hours) and enter your password. The wallet keeps only the keys of the accounts those plans use, never your recovery phrase; everything else stays locked. End it any time with **End** (no password needed). The computer must stay awake and Chrome open. Details: [TRADING.md](TRADING.md).

Tide Wallet does not predict prices and promises no profit. Trading can lose money.

---

## Chat

The **AI** tab is an assistant for your wallet. It answers about balances, agents, approvals, refusals and how things work.

- It **only proposes.** A swap, a send, a pause, a rail change or Stop all is always a card that you confirm. The chat cannot sign or change anything by itself.
- Many answers (balance, history, my agents, what is pending, help) are computed **on your device** at once.
- Before your **first** message, the chat shows what would go to the chat server and waits for **Continue**. The quick buttons, the guide and refusal explanations are answered on your device; other questions go to the model. If the server does not answer, the chat says so and offers *Try again*.
- What may be sent when a question needs the model: your message, coin symbols with rounded amounts, the network, agent names and limits, contact **names**. **Never** your addresses, keys, recovery phrase, password or the sites you use. Details: [PRIVACY.md](PRIVACY.md).
- Chat history is encrypted on this device and unreadable while the wallet is locked. Clear it in the chat settings.
- The chat understands English and Russian.

## Settings

The gear opens the menu:

| Item | What it does |
|---|---|
| Lock now | locks the wallet at once |
| Auto-lock | 5, 15, 30 or 60 minutes |
| Show recovery phrase | needs your password |
| Contacts | your saved recipients |
| Connected sites | sites that may talk to the wallet; connect or disconnect |
| Networks | primary and fallback node for each network, and which one is active |
| Open full screen / Switch to popup | where the wallet opens |
| Remove wallet from this browser | see below |

## Remove the wallet

Settings → **Remove wallet from this browser**, then your password. This erases the encrypted wallet, accounts, agents, contacts and chat history from this browser. Your funds stay on the blockchain: you can restore them anywhere with your recovery phrase. **Without the phrase they are lost.**

Uninstalling the extension in `chrome://extensions` also removes all of its data.

---

## Troubleshooting

| You see | What it means | What to do |
|---|---|---|
| **Status unknown — check Activity** | the network did not confirm whether a transaction was sent | do **not** send again; wait for Activity to update |
| **Not enough … for the network fee** / `FUNDS` | the balance does not cover the amount plus the fee | add funds, or lower the amount |
| **Quote unavailable · no swaps on this network yet** | no verified swap contracts on this network | swap on a supported network |
| **No pool** / **low liquidity** | the pair cannot be swapped, or not for this amount | try another pair or a smaller amount |
| **SLIPPAGE** | the price moved past your slippage before signing | try again, or raise slippage carefully |
| A price shows **—** or **stale** | no trustworthy price right now, or the last known one | balances are still correct; only the dollar value is missing |
| **This is an EVM (0x…) address, not Bitcoin** (or similar) | the address belongs to another network family | check the address and the network |
| **Try again in …** at unlock | too many wrong passwords | wait; or use **Forgot password?** with your phrase |
| An agent says `LOCKED` | the wallet is locked | unlock it; agents never extend auto-lock |
| An agent was refused with a code | a rail stopped it; nothing was sent | open the request in Activity → **Ask the chat why**, or see [RAILS.md](RAILS.md#refusal-codes) |
| The camera does not open in the side panel | Chrome may not show the camera prompt there | Menu → **Open full screen**, or use **Scan from image** |
| A network shows its fallback node | the main node did not answer; the wallet switched by itself | nothing to do |

Still stuck? Write to **support@tidewallet.cc**. Describe what you did and what you saw. **Never include your recovery phrase, private key or password.**

## Stay safe

- Write the recovery phrase on paper. Keep it offline. Never type it into a website, a chat or an email.
- Install the extension only from this repository or its official store page.
- Before approving, read the card: recipient, amount, and whether it says **unknown address** or **UNLIMITED**.
- Give agents small lines and an approval threshold you are comfortable with. A line limits how much an agent can spend in a day, not whether a payment is wise.
- Start with small amounts. Transactions cannot be undone.
- Lock the wallet when you step away. Use a strong password on a computer only you use.

More questions: **[FAQ](FAQ.md)**.
