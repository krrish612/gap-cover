# Gap Cover

> **Test-network prototype. Play money only.**
> This project runs on a test network with play tokens that have no value.
> It has not been audited or legally reviewed. Do not use it with real money.

Weekend gap cover markets for tokenized stocks. The full specification is in
[`gap-cover-build-spec.md`](gap-cover-build-spec.md).

## Status

Mock contracts and `GapMarket` are written, with unit, fuzz, invariant and scenario
tests (`forge test -vv`, `forge coverage`). An internal security review is in
`test/GapMarket.audit.t.sol`; it is not an independent audit. Some limits are accepted
and one question about weekend feed updates is still open (spec section 4.3). Deploy and
simulation scripts and the keeper are written and tested locally; nothing has been deployed
to a live network. The data script and web app are not done yet.

## Layout

| Folder | Contents |
|---|---|
| `contracts/` | Solidity contracts (`interfaces/`, `mocks/`) |
| `test/` | Foundry tests |
| `script/` | Deploy and simulation scripts |
| `keeper/` | TypeScript bot that opens and settles weekends |
| `data/` | Script that measures past weekend gaps |
| `web/` | Web app |
| `lib/` | Vendored libraries |

## Requirements

- [Foundry](https://getfoundry.sh/) (set up with v1.10.1). On Windows, use Git Bash.
- Solidity 0.8.24 (Foundry downloads it automatically)
- Node.js 24 or newer, for the keeper
- OpenZeppelin Contracts v5.1.0 and forge-std v1.17.0

If `lib/` is missing, restore it:

```bash
forge install --no-git OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.17.0
```

## Build and test

```bash
forge build
forge test
npm ci --prefix keeper          # once
npm --prefix keeper run check   # types, lint, tests; run `forge build` first
```

## Deploy to a test network

Test networks only. The scripts refuse any chain except 31337 (anvil), 46630 (Robinhood
Chain Testnet) and 421614 (Arbitrum Sepolia). Run these in Git Bash.

1. Make two **new** test wallets and fund both from the
   [faucet](https://faucet.testnet.chain.robinhood.com).
2. `cp .env.example .env`, then fill in `PRIVATE_KEY` and `MAKER_PRIVATE_KEY`.
3. Dry run (sends nothing), then deploy:

   ```bash
   set -a; source .env; set +a
   forge script script/Deploy.s.sol --rpc-url "$RPC_URL"
   forge script script/Deploy.s.sol --rpc-url "$RPC_URL" --broadcast --slow
   ```

   The broadcast writes `web/src/config/deployments.json`.
4. Put the printed `GapMarket` address into `GAP_MARKET_ADDRESS` in `.env`.

## Simulate a weekend

A live chain cannot skip 40 hours, so Friday's price is dated in the past and the run has
two phases. Trading stays open for 10 minutes between them.

```bash
set -a; source .env; set +a
forge script script/SimulateWeekend.s.sol --sig "friday()" --rpc-url "$RPC_URL" --broadcast --slow
# wait until the 10 minutes have passed
forge script script/SimulateWeekend.s.sol --sig "monday()" --rpc-url "$RPC_URL" --broadcast --slow
```

`friday()` opens a weekend per stock, offers "down 5%" cover and fills the NVDA offer
(odds 12%). `monday()` moves NVDA down 8%, settles, cancels the unsold offers and redeems
every winning token. It is safe to run again after a failure.

Locally, use `anvil`'s test accounts and skip the wait with
`cast rpc evm_increaseTime 600` then `cast rpc evm_mine`.

## Run the keeper

The keeper opens weekends after Friday 20:00 New York time, settles them once the feed
restarts, and voids expired ones. It reads `.env` (or the file named by `ENV_FILE`);
variables already set in the shell win. `PRIVATE_KEY` must be the owner or the keeper to
open weekends; any funded wallet can settle and void. Test networks only.

```bash
cd keeper
npm ci
npm run keeper -- --dry-run          # prints what it would do; sends nothing
npm run keeper                       # one pass, then exits
npm run keeper -- --mode=settle      # or open, or void
```

Run it on a schedule, for example every 15 minutes. Exit code 1 means something failed.
Warnings (a stale price, a feed that is not quiet) do not change the exit code.

How it behaves:

- It uses the latest block's timestamp. An idle local `anvil` does not move on by itself:
  `cast rpc evm_mine` first.
- It opens only while Friday 20:00 to Sunday 20:00 New York time, and only on a price whose
  trading period ends before that window does.
- After 14 days, `auto` still settles a result that can be proved and voids anything else.
  `--mode=void` voids without looking for a result.
- After a feed phase change, only the reference round's phase can settle. If that phase
  published nothing after the close, the weekend can only be voided, after 14 days.
