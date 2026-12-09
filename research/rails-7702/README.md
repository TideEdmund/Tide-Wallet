# Rails on chain with EIP-7702 (research prototype)

> **Not audited. Test networks only.** Never delegate a mainnet account to this code. It is here to show how the rails could be enforced by the chain itself, and to be reviewed.

## Why

Today Tide Wallet checks the rails inside the extension, before signing. That is safe, but a refusal leaves nothing on chain: an unchanged nonce only shows that nothing was sent ([proof/PROOF.md](../../proof/PROOF.md)).

With [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) an ordinary account (EOA) can point at contract code. If that code holds the rails, an agent's payment goes through the account's own code, and a payment the rails refuse is a **reverted transaction with a named error** (`PerTxLimit`, `LineReached`, `UnknownAddress`, `Paused`, `Killed`), visible on any explorer.

## How it works

```
owner key ──(type-4 tx: authorization + setAgent)──▶ owner EOA → code: TideRails (0xef0100‖address)
agent key ──(pay(to, amount))──────────────────────▶ owner EOA runs TideRails.pay:
                                                      killed? paused / panic? allow-list? per payment? daily line?
                                                      yes → USDC.transfer from the owner EOA, event Paid
                                                      no  → revert with the rail's error (the agent pays the gas)
```

- **Storage** lives in the owner's EOA under an ERC-7201 namespace (`tide.rails.v1`), so it cannot collide with another delegate.
- **Only the owner configures**: `setAgent`, `setAllowed`, `setPaused`, `kill`, `setPanic` require `msg.sender == address(this)`, i.e. a transaction from the owner key to its own address.
- **An agent key can only call `pay`**, with one token, to allow-listed recipients, under a per-payment limit and a UTC daily line. Effects are written before the token call.
- **The owner keeps the account.** The owner key can still send anything, and can revoke the delegation at any time with an authorization to `address(0)`. After that, an agent's `pay` call does nothing (no code, no `Paid` event): the wallet must read the `Paid` event, not just the receipt status.
- **Stop all agents** is `setPanic(true)` on chain.

## What the tests show (`npm test`, local EVM, hardfork Prague)

Real type-4 transactions in an in-process EVM (ethereumjs), no network:

1. The owner signs an authorization and sets an agent in one type-4 transaction; the account's code becomes `0xef0100‖TideRails`.
2. A payment below the rails moves USDC from the owner EOA and emits `Paid`.
3. Refusals are reverted transactions with named errors: per payment, daily line, unknown address. Nothing moves.
4. A new UTC day resets the line.
5. A stranger or the agent cannot change rails; a stranger cannot pay.
6. Pause, Stop all and Kill are enforced; a killed agent cannot be set again.
7. Bad configs are refused.
8. The owner can still send directly and can revoke the delegation; after that, agent calls are no-ops.

Gas measured in the tests (first payment, cold storage): delegation + setAgent **108 200**, a payment **89 578**, a refusal **33 345**. A refusal costs the agent gas, so a misbehaving agent burns its own funds, not the owner's.

## On Base Sepolia

`node deploy-testnet.mjs` shows balances and the plan; with test ETH on the three test addresses, `--run` deploys, delegates, and sends one paid and one refused payment, writing `results/base-sepolia.json` with explorer links. It refuses any chain other than 84532.

## Before this could touch real money

- An external audit of `TideRails.sol` (and a second one of the wallet flow that signs the authorization).
- Wallet UX for the authorization: show exactly which code the account will run, on which network, and how to revoke it.
- Agent key management: today agents are web pages without keys; this design needs an agent key with its own gas.
- Decide what the extension shows when the chain rails and the wallet rails disagree (the stricter one wins).
- Multi-token agents, week and month lines, working hours, swaps: the wallet has them; the prototype has one token and a daily line only.
- Replay and chain id: authorizations here are signed for one chain id; never use chain id 0 (valid on every chain).

Files: `contracts/TideRails.sol`, `contracts/MockUSDC.sol` (tests only), `compile.mjs`, `test.mjs`, `deploy-testnet.mjs`.
