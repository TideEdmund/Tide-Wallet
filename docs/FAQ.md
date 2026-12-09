# Frequently asked questions

Short answers. Step-by-step instructions are in the **[User guide](USER-GUIDE.md)**.

**Sections:** [General](#general) · [Safety and keys](#safety-and-keys) · [Password and recovery](#password-and-recovery) · [Sending and receiving](#sending-and-receiving) · [Swaps and prices](#swaps-and-prices) · [AI agents](#ai-agents) · [Trading](#trading) · [Chat and privacy](#chat-and-privacy) · [For developers](#for-developers)

---

## General

### What is Tide Wallet?
A self-custody crypto wallet for Chrome that lets AI agents pay, swap and run simple trading plans for you, but only inside limits you set (the *rails*). You draw the line; the agent spends below it and stops at it.

### Is it safe to use with real money?
It works on mainnets with real funds. Start with amounts you can afford to lose.

### Is there a token, an airdrop or rewards?
No. There is no token, nothing to buy and no rewards. Anyone offering a "Tide Wallet token" is not us.

### Is it free? Is it open source?
Yes, both. The code is under the [MIT License](../LICENSE). The name and logo are protected ([TRADEMARKS.md](../TRADEMARKS.md)) so that nobody can publish a fake "Tide Wallet".

### Where do I download it?
For now, build it from this repository ([User guide → Install](USER-GUIDE.md#install)). It is not in the Chrome Web Store yet. Do not install a "Tide Wallet" from anywhere else.

### Which browsers work?
Chrome 116 or newer, and Chromium-based browsers that support Chrome's side panel. There is no mobile app.

### Which networks are supported?
15 EVM mainnets (Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, Avalanche, Linea, zkSync Era, Monad, Arc, Robinhood Chain, HyperEVM, MegaETH, Sei) and Bitcoin, Solana, Tron and Stellar for sending and receiving. Tempo is coming. Details: [NETWORKS.md](NETWORKS.md).

### Can I use my MetaMask (or other wallet) recovery phrase?
Yes. Import any standard 12- or 24-word phrase. EVM accounts use the common path `m/44'/60'/0'/0/i`, so you see the same addresses. Use **Add account** for the second and later addresses.

---

## Safety and keys

### Where are my keys?
Only in your browser. The recovery phrase is stored encrypted with your password (PBKDF2-SHA256 with 600,000 iterations, then AES-GCM). It is decrypted only in memory while the wallet is unlocked, and erased from memory when it locks or the browser closes. Nothing is stored on our servers. [SECURITY-MODEL.md](SECURITY-MODEL.md)

### Will Tide Wallet ever ask for my recovery phrase?
**Never.** Not in a message, a form, an email, a support conversation or the chat. Anyone asking for it is trying to steal your funds.

### Can an AI agent steal my funds?
An agent never gets your keys; it can only propose. Each proposal must pass your rails: the allowed list of addresses, spending lines, and your approval above a threshold. An agent can still make a bad payment **within** what you allowed, so keep its lines small. You can pause, kill or stop all agents at any moment.

### Can a website see my balance or address?
Only sites you connect yourself (Menu → Connected sites). A connected site sees only its own agent: its limits, what it spent, and answers to its own requests. It never sees your keys or your other accounts. Sites you did not connect see nothing; the wallet does not inject anything into them.

### Does the wallet track me?
The extension has no analytics and no ads. It talks only to public network nodes, to DefiLlama for mainnet prices (one request that is the same for every user and carries no address), and, only if you use the chat with the model, to the chat server. [PRIVACY.md](PRIVACY.md)

---

## Password and recovery

### I forgot my password. What now?
On the unlock screen press **Forgot password?** → **Restore with recovery phrase**, type your words and set a new password. If it is the same wallet, your accounts, agents and settings stay. Nobody can reset the password for you: it never leaves your device.

### I lost my recovery phrase.
If the wallet still unlocks, write it down now: Settings → **Show recovery phrase**. If you have lost both the phrase and the password, the funds cannot be recovered by anyone.

### I typed the wrong password several times and now I have to wait.
After 5 wrong passwords the wallet waits 30 seconds, then twice as long after each further mistake, up to 15 minutes. This protects against guessing. Wait, or restore with your recovery phrase.

### How do I move the wallet to another computer?
Install Tide Wallet there and choose **I have a recovery phrase**. Agents, contacts and connected sites are local to each browser and are not copied.

### How do I remove the wallet from this computer?
Settings → **Remove wallet from this browser**, then your password. Make sure you have the recovery phrase first.

---

## Sending and receiving

### Why does one address work on many networks?
All EVM networks share the same address format, so your EVM address is the same on Ethereum, Base, Arbitrum and the others. Bitcoin, Solana, Tron and Stellar have their own addresses, shown under **Receive** and in the account menu.

### I sent coins on the wrong network.
If it is an EVM network the wallet supports, switch to it and the coins are there. If it is a network the wallet does not support, import your recovery phrase into a wallet that supports that network. Transactions cannot be reversed by us or anyone.

### What does "Status unknown — check Activity" mean?
The connection dropped while sending, so the wallet cannot be sure the network received the transaction. **Do not send again.** The wallet checks by itself and updates Activity to sent or failed, and it will never pay twice for the same transaction.

### Why is the fee in TRX so high for a USDT transfer on Tron?
USDT on Tron needs "energy". Without staked energy, TRX is burned to pay for it. The Send screen shows "about X, up to Y TRX" before you confirm.

### The exchange asks for a memo on Stellar.
Copy the memo exactly into the **Memo** field on the Send screen. Without it, the exchange may not credit your deposit.

---

## Swaps and prices

### Where do swaps happen?
Directly in Uniswap v3 pools, from your wallet, on Ethereum, Base, Arbitrum, OP, Polygon, BNB Chain, and Avalanche. There is no extra swap fee from Tide Wallet; you pay the pool fee and the network fee.

### What is the "minimum you will receive"?
The quote minus your slippage (0.5 % by default). You get at least that amount, or the swap does not happen and nothing is spent except, in rare cases, a failed transaction's network fee. Before signing, the wallet simulates the swap; if the price has already moved too far, nothing is signed.

### Does the wallet give the router unlimited access to my tokens?
No. It approves exactly the amount of the swap, every time.

### Why is a price shown as "—"?
The wallet has no trustworthy price for that coin right now. It never shows $0.00 for an unknown price. Your balance itself is correct.

---

## AI agents

### What is an "agent"?
A website, a program or an AI model that you connect to the wallet so it can propose payments for you, for example buying data, paying for compute, or topping up credits.

### What are the five rails?
Five checks in a fixed order before anything is signed: **on/off** (paused, killed, working hours, access time), **allowed list** (networks, addresses, coins), **price check** (a price source is required), **spending limits** (per payment, day, week, month) and **asks you** (above your threshold). The first one that says no stops the payment. [RAILS.md](RAILS.md)

### What does an agent pay with?
USDC only (the official Circle USDC of each network), and only on EVM networks. A new agent cannot pay on any mainnet until you turn that network on for it.

### What happens if I don't answer an approval?
Nothing is sent. Silence is the safe default. The countdown is 60 seconds by default (10, 30, 60 seconds or 5 minutes per agent).

### How do I stop an agent right now?
Pause or kill it in its card, or press **Stop all agents** to pause every agent, plan and order and cancel everything waiting at once.

### Why was my agent refused?
Each refusal names the rail and a code, for example `LINE_REACHED` (the daily line is used up) or `UNKNOWN_ADDRESS` (the recipient is not on its list). Open the request in Activity and press **Ask the chat why**, or see [the list of codes](RAILS.md#refusal-codes). A refusal always means nothing was sent.

### Does a refused payment count toward the limit?
No. Only payments that were actually sent count. Lines reset in UTC: daily at 00:00, weekly on Monday, monthly on the 1st.

---

## Trading

### Can an agent trade for me?
Only if you turn on **Can swap** for it. It can then propose swaps, plans (regular buys, rebalancing, recurring payments) and orders (limit, take-profit, stop-loss). You approve each plan or order once; every step still goes through all rails, and the plan's budget is a hard cap. [TRADING.md](TRADING.md)

### Will it make me money?
Tide Wallet does not predict prices and promises no returns. Trading can lose money. The rails limit how much an agent can do; they do not make its decisions good.

### Do plans run when my computer is off?
No. They run only while Chrome is open and the wallet is unlocked, or during a **Run without me** session (up to 24 hours, Chrome open, computer awake). A missed step is caught up once when you come back; the rest are skipped.

### What does "Run without me" keep in memory?
Only the private keys of the accounts that your approved plans and orders use, never the recovery phrase, until the session ends or the browser closes. Everything else stays locked behind your password.

---

## Chat and privacy

### Does the chat read my wallet?
The chat answers from your wallet's data on your device. Tables and cards are drawn locally. When a question needs the AI model, only a short summary goes to the chat server: coin symbols with rounded amounts, agent names and limits, contact names. **Never** addresses, keys, your recovery phrase, password or the sites you visit.

### Can the chat send money?
No. It only proposes: every swap, send, approval or rule change is a card that you confirm yourself.

### Can I use the chat without any server?
Partly. The quick buttons (*What's pending*, *My agents*, *Activity*, *Help*, *Watch a test agent*), the guide and refusal explanations are answered on your device. Any other question goes to the model through the chat server, after the first-message notice. Since 0.2.3 there is no offline-only mode; the wallet itself works without the chat.

### Which languages does the chat understand?
English and Russian.

---

## For developers

### How do I build an agent?
Three ways: a web page with `window.tide`, a Node or Python program through the local bridge, or an AI model through the MCP server. Start with the [SDK README](../sdk/README.md) and the [Agent API](AGENT-API.md).

### Can I fork Tide Wallet?
Yes, under the MIT License. Give your fork its own name and icons; see [TRADEMARKS.md](../TRADEMARKS.md).

### How do I report a security problem?
Privately, as described in [SECURITY.md](../SECURITY.md). Please do not open a public issue.

---

Not answered here? Write to **support@tidewallet.cc**. Never include your recovery phrase, private key or password.
