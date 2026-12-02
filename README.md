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
and the finding about weekend feed updates (O-01) has been measured and accepted as a v0 limit
(spec section 4.3): use 24/5 feeds only, and harden the contract before any mainnet use. Deploy and simulation scripts and the keeper are written and tested
locally; nothing has been deployed to a live network. The gap measurement script has been
run on real mainnet feeds, read-only. The web app (`web/`) is written and has been tried against
a local `anvil` node; it has not been tried on a live test network.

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
- Node.js 24 or newer, for the keeper and the data script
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
npm ci --prefix data            # once
npm --prefix data run check
npm ci --prefix web             # once
npm --prefix web run check      # types, lint, tests; run `forge build` first
npm --prefix web run build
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

## Measure weekend gaps

Reads a Chainlink feed's whole history, writes `data/gaps-<SYMBOL>.csv` and prints the gap
figures and the O-01 verdict. It only reads: no wallet is needed.

```bash
cd data
npm ci
RPC=https://rpc.mainnet.chain.robinhood.com
npm run gaps -- --symbol NVDA --rpc $RPC --feed 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15
npm run gaps -- --symbol AAPL --rpc $RPC --feed 0x6B22A786bAa607d76728168703a39Ea9C99f2cD0
npm run gaps -- --symbol SPY  --rpc $RPC --feed 0x319724394D3A0e3669269846abE664Cd621f9f6A
```

Results of 2026-12-01, 23 weekends from 26 June 2026:

| Stock | Median gap | Over 2% | Over 5% | Over 10% | Updates while closed |
|---|---|---|---|---|---|
| NVDA | 0.52% | 3 | 0 | 0 | none |
| AAPL | 0.23% | 0 | 0 | 0 | none |
| SPY | 0.26% | 0 | 0 | 0 | none |

Read these with care:

- 23 weekends say little about rare large gaps. They are not odds for the future.
- Addresses come from Chainlink's
  [feed registry](https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json).
  No testnet registry file was found. Check addresses again before relying on them.
- The feeds publish on a 0.5% move or every 24 hours, so "Friday's price" can be hours old
  (the oldest was Friday 07:25 New York time) and trading then closes that much earlier.
- Use the 24/5 feeds, never the "(24/7)" ones: the 24/7 NVDA feed published during all 4
  weekends measured, which would settle markets early. `GapMarket` accepts any feed, so this is
  a rule for whoever calls `addAsset`. Hardening the contract (O-01) is required before any
  mainnet use.
- The public RPC is rate-limited; raise `--delay-ms` or lower `--batch` if requests fail.

## Run the web app

```bash
cd web
npm ci
npm run dev          # http://localhost:3000
```

| Page | What it does |
|---|---|
| `/` Markets | Each stock's open weekend, strikes and odds; play pUSDG faucet; **Settle** once trading has closed, with the days left before anyone can void |
| `/market/[id]` | One strike: odds, YES and NO offers, your balances; make or return sets, post, buy and cancel offers (cancel works at any time) |
| `/protect` | Loan, collateral and liquidation limit give the drop that liquidates you, the strike and contracts to buy, and a loan reference to link |
| `/settled` | Past weekends: gap, which side paid, and **Redeem** |

Setup notes:

- The app reads `web/src/config/deployments.json`, which `Deploy.s.sol` writes on `--broadcast`.
  The committed file is a placeholder (`{"chainId": 0}`) and the app then says "Not deployed yet".
  The file is read when the app is built: after a deploy, restart `npm run dev` or run
  `npm run build` again. Commit it only for the shared test deployment, never a local anvil one
  (`git checkout web/src/config/deployments.json` puts the placeholder back).
- Networks: Robinhood Chain Testnet (46630), Arbitrum Sepolia (421614) and a local anvil (31337,
  `NEXT_PUBLIC_ANVIL_RPC` changes its address).
- `NEXT_PUBLIC_WC_PROJECT_ID` is optional. Without it only browser wallets are offered.
- Locally: start `anvil`, deploy, run `SimulateWeekend.s.sol --sig "friday()"`, then connect a wallet
  on the anvil network. `cast rpc evm_increaseTime` and `evm_mine` move past the close.
- The Settle button finds the first price after the close by reading the feed. If the feed has
  not published, it says so; a weekend can be voided only as the contract allows (7 or 14 days).
