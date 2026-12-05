# Gap Cover

> **Testnet Prototype · Play `pUSDG` only · Not real money**
>
> Live app: **<https://gap-cover-iota.vercel.app>** (Vercel, production)
>
> This project runs on a test network with play tokens that have no value.
> It has not been audited or legally reviewed. Do not use it with real money.

Weekend gap cover markets for tokenized stocks. Tokenized stocks trade 24 hours a day, 5 days a
week, and their Chainlink price feeds go silent from Friday evening to Sunday night. Gap Cover
lets people trade YES and NO tokens on how far Monday's first price lands from Friday's close
(fixed strikes at -10%, -5%, -2%, +2% and +5%), and lets a borrower with a stock-backed loan
buy that cover against a Monday-morning liquidation. The full specification is in
[`gap-cover-build-spec.md`](gap-cover-build-spec.md).

**Try it:** open the [live app](https://gap-cover-iota.vercel.app), connect a wallet on Robinhood
Chain Testnet, mint play pUSDG from the faucet button, and pick a strike on `/markets`. The
"Closes in" chip on that page opens the market window: when each weekend closes and what happens
after. You need no real funds. Get testnet gas from the
[faucet](https://faucet.testnet.chain.robinhood.com).

## Live deployment: Robinhood Chain Testnet

Chain ID **46630**, RPC `https://rpc.testnet.chain.robinhood.com`, explorer
<https://explorer.testnet.chain.robinhood.com>. Deployed by `script/Deploy.s.sol` on 2026-12-05.

| Contract | Address |
|---|---|
| `GapMarket` | [`0x9eD0b7eb3e49D187d319dF849C598F9857e9F6F2`](https://explorer.testnet.chain.robinhood.com/address/0x9eD0b7eb3e49D187d319dF849C598F9857e9F6F2) |
| `MockUSDG` (pUSDG, a free faucet token) | [`0x7d89a49Dd39CFE55Ad72215AAd43253d615216f1`](https://explorer.testnet.chain.robinhood.com/address/0x7d89a49Dd39CFE55Ad72215AAd43253d615216f1) |
| `MockPriceFeed` NVDA | [`0x792863e758d6662B8186cCF25a02787a5A87F1E4`](https://explorer.testnet.chain.robinhood.com/address/0x792863e758d6662B8186cCF25a02787a5A87F1E4) |
| `MockPriceFeed` AAPL | [`0x10edAA30F40C5D9A2eF1f110770176821fEe292c`](https://explorer.testnet.chain.robinhood.com/address/0x10edAA30F40C5D9A2eF1f110770176821fEe292c) |
| `MockPriceFeed` SPY | [`0xE9889E7df2ffD1159B0038647b442c45C5BC6Fa2`](https://explorer.testnet.chain.robinhood.com/address/0xE9889E7df2ffD1159B0038647b442c45C5BC6Fa2) |

Deployment transactions: `MockUSDG` [`0x019f89db…baa910`](https://explorer.testnet.chain.robinhood.com/tx/0x019f89dbfa134e8b7b324c6abd55c8b2e9c3b341cf168f0478123d8458baa910),
`GapMarket` [`0x81dc8c3d…df9eb6`](https://explorer.testnet.chain.robinhood.com/tx/0x81dc8c3dd9751d35a65143cd1736e80c750e2c213ef40d0eb05b6af26ddf9eb6).

The feeds are mocks that this project's owner pushes prices into: the testnet has no stock feeds,
so the on-chain weekend is a rehearsal of the contract, not a market with real prices.

### A full weekend, run on the live chain

`script/SimulateWeekend.s.sol` plays Friday, waits out the trading window, then plays Monday.
All transactions succeeded and are on the explorer.

| Step | What happened | Transaction |
|---|---|---|
| Friday | NVDA weekend opened (reference 180.00) | [`0xfb0540e0…c68525`](https://explorer.testnet.chain.robinhood.com/tx/0xfb0540e09939c4bffdb3bf8154fe83cae5ba3640bea215477e453a8aebc68525) |
| Friday | AAPL weekend opened (230.00) | [`0xd3948a01…d86bf5`](https://explorer.testnet.chain.robinhood.com/tx/0xd3948a01da88c9a21f879b32b2401d6b33214a7846c1511e005e308c67d86bf5) |
| Friday | SPY weekend opened (600.00) | [`0x8928fd37…f45362`](https://explorer.testnet.chain.robinhood.com/tx/0x8928fd37e07875a8ea70c5de613c4a6cc59c36038e98f02e5fdf9a33aaf45362) |
| Friday | Underwriter's down-5% offer on NVDA filled (odds 12%) | [`0xc6d97e80…f984b0`](https://explorer.testnet.chain.robinhood.com/tx/0xc6d97e804ae518b80bb0ab69920a0427ad0952988b36b9c0068e0f60a5f984b0) |
| Monday | NVDA settled, down 8%: the down-5% and down-2% strikes paid YES | [`0xe4c85ad5…54cdf8`](https://explorer.testnet.chain.robinhood.com/tx/0xe4c85ad56438cccf8f6758a28b42839d1a3eb89ebeccfc01ca27a531c654cdf8) |
| Monday | AAPL settled, up 1% | [`0x38b4a72f…b4b342`](https://explorer.testnet.chain.robinhood.com/tx/0x38b4a72fbd14335b0a277485e1e20e9bc6714707fb598b2067f62c315ab4b342) |
| Monday | SPY settled, down 2% | [`0xea8451f6…68e0c1`](https://explorer.testnet.chain.robinhood.com/tx/0xea8451f657c8ca47d6e88ddd03c856c088f563e3b5d82c2a455dd77abb68e0c1) |

A second Friday was then opened with a 36-hour trading window, so `/markets` shows live open
weekends next to the settled one on `/settled`: openings
[`0x49d587dd…bb0503`](https://explorer.testnet.chain.robinhood.com/tx/0x49d587dd07a0ee3b512ab6e0586b5fde4bd5d1510543034123e78bb125bb0503) (NVDA),
[`0x223119a7…919dc2`](https://explorer.testnet.chain.robinhood.com/tx/0x223119a72bcf4851cfe3094f061d92498d4fdf530e20f0c3e18f20ce30919dc2) (AAPL),
[`0x0d317499…463232`](https://explorer.testnet.chain.robinhood.com/tx/0x0d317499d811e0c947b7c35ddf4a926b257c14942ee1877aa0c9eb1ebe463232) (SPY), fill
[`0x4f01f059…9f3f25`](https://explorer.testnet.chain.robinhood.com/tx/0x4f01f0598d5cfceb80a0e7237db327a8d9a43234fbf132904697cdd4259f3f25). That trading window
ends on 2026-12-07 at about 07:00 UTC. After it ends, run `monday()` and then `friday()` again
(see [Simulate a weekend](#simulate-a-weekend)) to open a new one.

## What was measured: real weekends on Arbitrum One's Chainlink feeds

The data script (`data/`) read the real 24/5 Chainlink feeds for NVDA, AAPL and SPY. Their
history gives **69 measured weekends**: 23 per stock, from 26 June to 1 December 2026.

- **O-01 (can a feed publish while the market is closed?):** the 24/5 feeds published nothing
  during **23 of 23** weekends. The 24/7 NVDA feed published mid-weekend in **4 of 4** weekends
  checked, which would settle a market early. So only 24/5 feeds are safe for v0, and a 24/7 feed
  must never be listed. `GapMarket.addAsset` accepts any 8-decimal feed, so this is a rule for
  whoever calls it; the contract must check a feed's schedule on-chain before any mainnet use.
- **Gap sizes:** the median absolute gap was 0.52% for NVDA, 0.23% for AAPL and 0.26% for SPY.
  The largest was 2.68%. 3 of 69 weekends reached 2% and none reached 5%.
- 23 weekends per stock says little about rare large gaps. This is context for the odds, not a
  forecast.

## Architecture

- **`GapMarket`** (`contracts/`): one ERC-1155 contract. For each stock and weekend it creates one
  binary market per strike. A set (1 YES + 1 NO) costs 1 pUSDG to mint and to burn. Sellers post
  offers, buyers fill them, and a fee fixed at posting time (default 1%, at most 3%) comes from the
  seller's side. Anyone can `settle` with the first Chainlink round at or after the close.
  `voidWeekend` is the fallback: after 7 days if the feed was quiet, after 14 days regardless, and
  a voided weekend pays 0.50 pUSDG per token.
- **`keeper/`:** a TypeScript bot that opens weekends after Friday 20:00 New York time, settles
  them, and voids expired ones.
- **`data/`:** the TypeScript script that measured the weekends above.
- **`web/`:** a Next.js 14 app (wagmi, viem, RainbowKit, GSAP). `/` explains the product and links
  to `/markets` (open weekends and strike odds), `/market/[id]` (order book and trade), `/protect`
  (cover for a loan) and `/settled` (results and redemption). Every number comes from chain state.
- **`script/`:** Foundry scripts to deploy, simulate a weekend and seed a local preview.

## Tests

Four suites, all green on the committed tree:

| Suite | Command | Result |
|---|---|---|
| Contracts (Foundry: unit, fuzz, invariant, scenario, audit review) | `forge test` | 200 passed, 0 failed, 3 skipped |
| Keeper | `npm --prefix keeper run check` | 207 tests, types and lint clean |
| Data | `npm --prefix data run check` | 90 tests, types and lint clean |
| Web | `npm --prefix web run check` and `npm --prefix web run build` | 88 tests, types, lint and build clean |

## Scope of v0, and what comes next

**v0 is a test-network prototype.** It has not been audited, the price feeds on the live
deployment are mocks, pUSDG is a free faucet token, only three stocks are listed, and the contract
accepts any 8-decimal feed (so using only 24/5 feeds is a rule for whoever lists an asset).

**v1 roadmap**
- Check a feed's publishing schedule on-chain, so a 24/7 feed cannot be listed (O-01).
- An independent audit and a legal review before any real funds.
- Real Chainlink 24/5 feeds on a live network, and real collateral instead of pUSDG.
- A keeper that runs on a schedule, with alerts.
- More stocks and strikes, and an upgrade to a patched Next.js before wide hosting.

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

- [Foundry](https://getfoundry.sh/) (set up with v1.10.1). On Windows, use Git Bash; on macOS
  and Linux, any shell. Install with `curl -L https://foundry.paradigm.xyz | bash`, then `foundryup`.
- Solidity 0.8.24 (Foundry downloads it automatically)
- Node.js 24 or newer, for the keeper, the data script and the web app
- OpenZeppelin Contracts v5.1.0 and forge-std v1.17.0
- `curl`, `git`, and (optional) the `gh` CLI

If `lib/` is missing, restore it:

```bash
forge install --no-git OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.17.0
```

## Build and test

```bash
forge build
forge test
forge coverage                  # line and branch coverage of the contracts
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

`.env.example` is set for Robinhood Chain Testnet (`CHAIN_ID=46630`,
`RPC_URL=https://rpc.testnet.chain.robinhood.com`). To use the fallback, Arbitrum Sepolia, swap
the two lines for the commented ones: `CHAIN_ID=421614` and
`RPC_URL=https://sepolia-rollup.arbitrum.io/rpc`, and fund both wallets from an Arbitrum
Sepolia faucet. The commands are the same. For a local run, start `anvil` and use
`RPC_URL=http://127.0.0.1:8545`, `CHAIN_ID=31337`.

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

## How a weekend settles, and its limits

1. **Open.** After Friday's close, the owner or keeper calls `openWeekend`. The feed's latest
   price becomes Friday's reference price. Trading closes 40 hours after that price was
   published (`minPause`), not at a clock time.
2. **Trade.** Sets (1 YES + 1 NO for 1 pUSDG) are minted and returned, and offers are posted,
   bought and cancelled, until the close. Cancelling works at any time.
3. **Settle: the first round after the close.** Anyone can call `settle(weekendId, roundId)`.
   The round must be the *first* one the feed published at or after the close: its own time is
   at or after the close and the round before it is earlier. The caller cannot choose a
   convenient price, and the keeper and the web app find the round by walking the feed. The
   gap is `(settle price - Friday price) / Friday price` in basis points, rounded toward zero.
   A "down" strike's YES wins if the gap is at or below it; an "up" strike's if at or above.
4. **Chainlink phase-jump limit.** A feed's round IDs carry a phase in their high bits, and a
   new phase's aggregator can hold older rounds. Only the phase of the reference round can
   settle a weekend. If the feed moved to a new phase and the old phase published nothing
   after the close, the weekend cannot be settled and can only be voided.
5. **Void fallback.** If nothing settles it, anyone can call `voidWeekend`: after **7 days**
   if the feed was quiet (nothing newer than the close, in the reference phase), and after
   **14 days** regardless, without reading the feed so a broken feed cannot lock funds. A voided
   weekend pays 0.50 pUSDG for every YES and every NO token.
6. **Odds** are the price of the last YES fill worth at least `minOddsValue` = **10 pUSDG**, so
   small trades cannot move the odds. Before one happens a market shows "No odds yet".
7. **Fees.** 1% of each fill, fixed when the offer was posted, comes out of the seller's side;
   the buyer pays only price times amount. The owner can set it up to 3%.

Not covered: feeds must be 24/5 (see O-01 above); the contract was reviewed by its author's
tooling, not independently audited; pUSDG is a free faucet token with no value.

Known limits of the apps, accepted for v0:

- The web Settle button looks up to 500 rounds after Friday's reference round. On a 24/5 feed
  that is far more than a weekend holds. The keeper searches from both ends, so it can settle
  cases the page reports as "no settling round within 500 rounds".
- The web app reads the latest 300 offers and the latest 60 weekends. On a busy deployment older
  ones drop out of the lists (cancel them with the contract directly).
- The demo run (`SimulateWeekend.s.sol`) back-dates Friday's price so trading closes 10 minutes
  after `friday()`; the real rule is 40 hours after the reference price.
- Web dependency advisories: `web/` uses Next.js 14, as the spec requires, and `npm audit`
  reports advisories that are fixed only in Next 15.5+. They concern self-hosted server features
  (image optimizer, middleware, rewrites, Server Component DoS) that this client-side test app
  does not use. The app is now hosted, so upgrade to a patched Next before wide use. `keeper/` and `data/` audit clean.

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
| `/` | The landing page: what Gap Cover is, an interactive weekend stage, the measured weekends and a FAQ; **Get Started** goes to `/markets` |
| `/markets` | Each stock's open weekend with a strike ladder and a probability bar per strike; play pUSDG faucet; **Settle** once trading has closed, with the days left before anyone can void; the **Closes in** chip opens the market window (close times per stock and the settle and void steps) |
| `/market/[id]` | One strike: odds, YES and NO order books with depth bars, and a Buy / Sell / Mint-Burn / My offers card showing the cost and fee split (cancel works at any time, with Undo) |
| `/protect` | Loan, collateral and liquidation limit give the drop that liquidates you on a gauge, the strike and contracts to buy, a fill preview, then Buy cover and Link to loan |
| `/settled` | Past weekends: gap badge, which side paid per strike, a banner to **Claim** everything redeemable, and per-token **Redeem** |

The top bar shows your pUSDG balance with a one-tap faucet. Press `Ctrl K` (or `/`) for the
command menu, and `G` then `M`, `P` or `S` to jump between pages. Every page carries the
play-money notice, and phones get a bottom navigation bar.

Setup notes:

- The app reads `web/src/config/deployments.json`, which `Deploy.s.sol` writes on `--broadcast`.
  The committed file is the shared Robinhood Chain Testnet deployment (chain 46630), so a fresh
  clone works as is. With `{"chainId": 0}` the app says "Not deployed yet". The file is read when
  the app is built: after a deploy, restart `npm run dev` or run `npm run build` again. Never
  commit a local anvil deployment (`git checkout web/src/config/deployments.json` restores the
  shared one).
- Networks: Robinhood Chain Testnet (46630), Arbitrum Sepolia (421614) and a local anvil (31337,
  `NEXT_PUBLIC_ANVIL_RPC` changes its address).
- `NEXT_PUBLIC_WC_PROJECT_ID` is optional. Without it only browser wallets are offered.
- Locally: start `anvil`, deploy, run `SimulateWeekend.s.sol --sig "friday()"`, then connect a wallet
  on the anvil network. `cast rpc evm_increaseTime` and `evm_mine` move past the close.
- The Settle button finds the first price after the close by reading the feed. If the feed has
  not published, it says so; a weekend can be voided only as the contract allows (7 or 14 days).
