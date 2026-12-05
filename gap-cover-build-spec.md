# Gap Cover: build spec for Claude Code

*1 December 2026. Companion to `gap-cover-product-pack.md`, which explains why. This file says exactly what to build, and ends with ready-to-paste prompts for each phase.*

**Scope of this build (v0):** a working prototype on a **test network with play tokens only**. No real money until legal review (product pack, section 9).

---

## 1. What v0 must do

1. The owner or the keeper opens a weekend for a stock token after Friday's close. The contract records Friday's price.
2. For each token and weekend there are several markets, one per **strike**, such as "opens 5% or more lower".
3. An underwriter deposits play USDG and receives one YES and one NO token for each unit.
4. People trade YES and NO tokens through a simple on-chain order book. The price of the last YES trade worth at least 10 pUSDG is the market's odds.
5. Trading stops before the price feed restarts.
6. Anyone settles the weekend using **the first price-feed update after the pause**.
7. Winning tokens pay 1 USDG each. Losing tokens pay nothing.
8. If the feed has no update after the close within 7 days, the weekend can be voided and every token pays 0.5 USDG. Any weekend still unsettled after 14 days can be voided.
9. A web page shows the markets, the odds, buy and sell, and redeeming.

**Not in v0:** real money, mainnet, automatic market making, cross-chain, linking cover to Morpho loans beyond an event, and an API for the gap estimate (that's v1).

---

## 2. Stack

| Part | Choice | Why |
|---|---|---|
| Contracts | Solidity 0.8.24, OpenZeppelin Contracts 5.1.0 | Standard, audited building blocks |
| Framework | **Foundry** (preferred) or Hardhat 2.22 | Foundry tests are fast and support fuzzing. On Windows, Foundry needs Git Bash or WSL; Hardhat works anywhere with Node |
| Frontend | Next.js 14 + wagmi 2 + viem 2 + RainbowKit 2 | Common, well-documented wallet stack |
| Scripts | TypeScript with viem | Keeper and data scripts |
| Networks | Robinhood Chain testnet (check chain ID and RPC in Robinhood's docs); **Arbitrum Sepolia** as a fallback | Both are Arbitrum chains |

> **Note:** a half-finished `npm install` was left in `arbitrum-research/gap-cover/` (a `package.json` and partial `node_modules`). Delete that folder or let Claude Code replace it.

---

## 3. Repository layout

```
gap-cover/
  contracts/
    GapMarket.sol          main contract
    interfaces/
      AggregatorV3Interface.sol
    mocks/
      MockUSDG.sol         play stablecoin, 6 decimals, open mint
      MockPriceFeed.sol    Chainlink-style feed with round history
  test/                    unit, fuzz and scenario tests
  script/                  deploy, open weekend, settle
  keeper/                  TypeScript bot that opens and settles weekends
  data/                    script that measures past weekend gaps
  web/                     Next.js app
  README.md
```

---

## 4. Contracts in detail

### 4.1 `MockUSDG`

- ERC-20, name "Play USDG", symbol "pUSDG", **6 decimals**.
- `faucet(uint256 amount)`: anyone mints up to 10,000 pUSDG per call to themselves.

### 4.2 `MockPriceFeed`

Mimics Chainlink's `AggregatorV3Interface` closely enough for testing.

- Storage: rounds keyed by `uint80 roundId`, each with `answer` (int256, 8 decimals), `startedAt`, `updatedAt`.
- `pushPrice(int256 answer, uint256 timestamp)`: owner only; creates round `latestRoundId + 1`.
- `latestRoundData()` and `getRoundData(uint80)`: same return shape as Chainlink.
- `decimals()` returns 8; `description()` returns e.g. "NVDA / USD".

### 4.3 `GapMarket`

**Inherits:** `ERC1155` (outcome tokens), `Ownable`, `ReentrancyGuard`. Uses `SafeERC20`.

#### Constants and settings

| Name | Type | Default | Meaning |
|---|---|---|---|
| `collateral` | `IERC20` (immutable) | pUSDG | What contracts are paid in |
| `UNIT` | uint256 | `1e6` | 1 token pays 1 USDG |
| `feeBps` | uint16 | 100 (1%) | Fee on filled orders; owner can set, max 300. Each offer keeps the rate in force when it was posted |
| `minOddsValue` | uint256 | `10e6` (10 pUSDG) | A fill must pay at least this to change `lastPrice` |
| `treasury` | address | deployer | Receives fees |
| `minPause` | uint32 | 40 hours | A settlement price must be at least this long after Friday's price |
| `voidAfter` | uint32 | 7 days | This long after the close, anyone can void if the feed has no update since the close |
| `forceVoidAfter` | uint32 | 14 days | This long after the close, anyone can void any unsettled weekend |
| `keeper` | address | zero (none) | May open weekends; the owner sets and rotates it |

#### Data

```solidity
struct Asset {
    AggregatorV3Interface feed;
    string symbol;          // "NVDA"
    bool active;
}

struct Weekend {
    uint256 assetId;
    int256 refPrice;        // Friday's last price
    uint80 refRoundId;
    uint64 refUpdatedAt;
    uint64 closeTime;       // refUpdatedAt + minPause; trading stops here
    int256 settlePrice;
    uint80 settleRoundId;
    int32 gapBps;           // (settle - ref) * 10000 / ref
    Status status;          // Open, Settled, Voided
}

struct Market {
    uint256 weekendId;
    int32 strikeBps;        // e.g. -500 means "opens 5% or more lower"; +500 means "5% or more higher"
    bool yesWon;            // set at settlement
}

struct Offer {
    address maker;
    uint256 tokenId;        // YES or NO token of a market
    uint256 amount;         // tokens left
    uint256 price;          // pUSDG per token, 0 < price < UNIT
    bool active;
    uint16 feeBps;          // fee rate fixed when the offer was posted
}
```

**Token IDs:** `yesId = marketId * 2`, `noId = marketId * 2 + 1`.

**Strikes:** the owner sets a default list, for example `[-1000, -500, -200, +200, +500]`. Each new weekend creates one market per strike.

#### Functions

| Function | Who | Rules | Effect |
|---|---|---|---|
| `addAsset(feed, symbol)` | Owner | Feed's `decimals()` must be 8 | Adds a token |
| `setStrikes(int32[])` | Owner | 1-8 strikes, none zero, unique | Used for new weekends |
| `setFeeBps(uint16)` | Owner | At most 300 | Changes the fee for offers posted from now on |
| `setKeeper(address)` | Owner | Zero address removes the keeper | Replaces the keeper |
| `openWeekend(assetId)` | Owner or keeper | Asset active; no open weekend for it; strikes set; feed's latest `answer > 0` and `updatedAt > 0`; `block.timestamp < updatedAt + minPause` (else `TradingClosed`) | Records Friday's price and round; creates one market per strike; `closeTime = refUpdatedAt + minPause` |
| `mintSet(marketId, amount)` | Anyone | Weekend open; `block.timestamp < closeTime` | Takes `amount × UNIT` pUSDG (`amount` counts whole tokens; each token is worth up to 1 pUSDG); mints `amount` YES and `amount` NO |
| `burnSet(marketId, amount)` | Anyone | Weekend open | Burns `amount` YES and NO; returns pUSDG |
| `postOffer(tokenId, amount, price)` | Holder | Before `closeTime`; `0 < price < UNIT` | Moves tokens into the contract; creates a sell offer |
| `cancelOffer(offerId)` | Maker | Offer active | Returns the remaining tokens |
| `fillOffer(offerId, amount)` | Anyone | Before `closeTime`; enough left | Buyer pays `amount * price`; fee (the offer's rate, rounded down) to treasury; rest to maker; tokens to buyer; records `lastPrice[tokenId]` if `amount * price >= minOddsValue` |
| `linkCover(marketId, bytes32 loanRef)` | Holder of the market's YES token | Market exists (`BadMarket`); caller's YES balance above 0 (`InsufficientAmount`) | Emits `CoverLinked(holder, marketId, loanRef)`; no other effect in v0 |
| `settle(weekendId, uint80 roundId)` | Anyone | See settlement rule | Records price, gap and each market's winner |
| `voidWeekend(weekendId)` | Anyone | Status Open, and either `block.timestamp > closeTime + forceVoidAfter`, or `block.timestamp > closeTime + voidAfter` with a quiet feed (see the voiding rule) | Status Voided |
| `redeem(tokenId, amount)` | Holder | Weekend Settled or Voided | Burns tokens; pays `UNIT` per winning token, 0 per losing, `UNIT / 2` per token if voided |

#### Settlement rule (the most important part)

`settle(weekendId, roundId)` must prove that `roundId` is **the first feed update at or after `closeTime`**:

1. `getRoundData(roundId).updatedAt >= closeTime`
2. `getRoundData(roundId - 1).updatedAt < closeTime`
3. `answer > 0`
4. `roundId > refRoundId`
5. `roundId` is in the same feed phase as `refRoundId` (`roundId >> 64 == refRoundId >> 64`)
6. `getRoundData(roundId - 1).updatedAt >= refUpdatedAt`. A missing round (a revert, or `updatedAt == 0`) is rejected.

Then:

- `gapBps = (settlePrice - refPrice) * 10000 / refPrice`, rounded toward zero.
- For each market: if `strikeBps < 0`, YES wins when `gapBps <= strikeBps`. If `strikeBps > 0`, YES wins when `gapBps >= strikeBps`.

**Why this rule:** anyone can settle, but only with the one correct round, so nobody can choose a convenient later price.

**Known limit:** real Chainlink round IDs jump when a feed changes phase (`roundId = (phaseId << 64) | aggregatorRoundId`). A new phase's aggregator can hold rounds from before the switch, so only the reference round's phase may settle. If the old aggregator publishes nothing after the close, the weekend can only be voided, after `forceVoidAfter`. Note it in the README.

**Voiding rule:** between 7 and 14 days, a weekend can be voided only if the feed is provably quiet: the latest round is in the reference round's phase and `refUpdatedAt <= latestRoundData().updatedAt < closeTime`. So a losing side cannot void a result that exists, and a zero timestamp, older data or a new phase does not count as quiet. The 14-day path does not read the feed, so a broken feed cannot lock funds.

**Trust and timing limits:** the owner and keeper are trusted to open a weekend only after Friday's close. After 14 days both `settle` and `voidWeekend` are possible, so a valid result must be settled before then (accepted for v0: anyone, including the winning side, can settle).

**Other accepted limits:**
- A fill costing less than `10000 / feeBps` units (under 0.0001 pUSDG at 1%) pays no fee.
- The odds minimum raises the cost of moving the odds but does not stop self-trading: 10 pUSDG of capital and the fee (0.1 pUSDG at 1%) are enough.

**Feed assumption (audit finding O-01):** the settlement rule assumes the feed publishes nothing between `closeTime` and the market reopening; such an update would settle the market at a stale price.

Measured on 2026-12-01 with the data script (section 5.2) on the 24/5 Chainlink feeds for NVDA, AAPL and SPY on Robinhood Chain mainnet: no update while the market was closed in 23 weekends (26 June to 29 November 2026); the shortest pause was 48.4 hours. This is a short history, not a guarantee, and the contract does not enforce it.

- Use only the 24/5 feeds. Chainlink's 24/7 NVDA feed on the same chain published during all 4 weekends measured.
- All three feeds changed price scale once, on 23 June 2026. The contract trusts whatever scale a round has.

**Decision (owner, 2 December 2026): O-01 is accepted as a documented v0 limit.** The contract is not changed. `GapMarket` must only be given **24/5 feeds**, never 24/7 feeds. Add a feed with `addAsset` only after the data script has shown no update while closed. **Before any mainnet use (v1), the contract must be hardened** so that a settlement price from a closed-market update, or on a different price scale, is rejected, and the data script must be rerun on the feed in use.

#### Read functions (the tokenized parameter)

| Function | Returns |
|---|---|
| `impliedOdds(marketId)` | `lastPrice[yesId]` scaled to basis points, e.g. 1200 = 12%; 0 if no qualifying trade (or the price rounds to 0) |
| `weekendSummary(weekendId)` | Asset, prices, close time, status, gap, and each market's strike and odds |
| `openWeekendOf(assetId)` | The open weekend's ID, or 0 |
| `getAsset`, `getWeekend`, `getMarket`, `getOffer` | The stored struct for an ID |
| `assetCount`, `weekendCount`, `marketCount`, `offerCount` | Highest ID in use (IDs start at 1) |

#### Events

`AssetAdded`, `WeekendOpened(weekendId, assetId, refPrice, closeTime)`, `SetMinted`, `SetBurned`, `OfferPosted`, `OfferCancelled`, `OfferFilled(offerId, buyer, amount, price, fee)`, `CoverLinked`, `WeekendSettled(weekendId, settlePrice, gapBps)`, `WeekendVoided`, `Redeemed`, `KeeperSet(keeper)`.

#### Custom errors

`WeekendNotOpen`, `TradingClosed`, `AlreadyOpen`, `BadPrice`, `BadRound`, `NotFirstRoundAfterClose`, `TooEarlyToVoid`, `NotSettled`, `BadStrikes`, `NotMaker`, `InsufficientAmount`, `NotKeeper`, `BadAsset`, `BadFeed`, `BadFee`, `BadMarket`, `OfferNotActive`.

#### Invariants (must always hold)

1. pUSDG held by the contract equals exactly what it still owes (fees are paid out at once, so none are held):
   `open YES supply × UNIT` + `settled, unredeemed winning supply × UNIT` + `voided, unredeemed (YES + NO) supply × UNIT / 2`.
   This holds with `==` as long as nobody sends pUSDG straight to the contract. Such donations are the only case where held pUSDG may exceed it (`>=`).
2. For every open market, YES supply equals NO supply, counting tokens held in offers.
3. After settlement, total paid out never exceeds what was deposited.
4. A weekend can't be settled twice or settled after being voided.

---

## 5. Off-chain parts

### 5.1 Keeper (`keeper/`)

A TypeScript script using viem, run on a schedule (cron or GitHub Actions). Each run makes one pass and exits: 0 if nothing failed, 1 otherwise.

- Uses the owner account or the address set with `setKeeper`; only those two can open weekends.
- **Friday, after 20:00 New York time:** call `openWeekend` for each active asset with no open weekend. The window lasts until Sunday 20:00 New York time. The price must be valid, `now < updatedAt + minPause`, and `updatedAt + minPause` must also fall inside the window, so trading closes before the market reopens (this refuses a weekend-published price).
- **Sunday, after the feed restarts:** for each open weekend past `closeTime`, find the first round at or after `closeTime` by walking back from the latest round, then call `settle`. This must happen within 14 days of the close, after which anyone can void. If the feed has moved to a new phase, or the walk is longer than `MAX_ROUND_WALK` (default 500), search forward from the reference round inside its phase.
- **Any time:** void weekends that meet the voiding rule (section 4.3).
- `--mode=auto` (default) settles, then voids, then opens, so after 14 days a result that can still be proved is settled and anything else is voided. `--mode=open|settle|void` does one of these.
- `--dry-run` simulates and prints each call without sending it.
- The time is the latest block's timestamp. Only reads are retried; a transaction is never resent.
- Runs on test networks only (31337, 46630, 421614).
- Reads the RPC URL, contract address and private key from environment variables or `.env`; never logs the key.

### 5.2 Gap measurement (`data/`)

Product pack, section 10: measure past weekend gaps before relying on the idea.

- Input: `--feed`, `--rpc` and `--symbol`; optionally `--max-rounds`, `--out`, `--delay-ms` and `--batch`. The RPC URL is printed only as its origin. Read-only.
- Walk the feed's rounds backwards through every phase, in paced batches with exponential backoff. Absent rounds are counted and skipped; where phases overlap, the newer one is used.
- Take each weekend from the New York calendar: close at 20:00 on the last trading day, reopen Sunday at 20:00, or Monday after a Monday holiday, with 5 minutes' grace. The script must not assume that pauses exceed 40 hours.
- For each: Friday's last price, the first price at reopening, the pause, the longest quiet stretch in it, and the gap in percent.
- Report every update while closed, and separately those at or after Friday + 40 hours, which decide O-01 (section 4.3).
- Report pauses over 40 hours outside weekends, and price scale changes; a weekend whose two prices differ over 5 times is left out of the gap figures.
- Output `data/gaps-<SYMBOL>.csv` and a summary: weekends measured, median absolute gap, how often it was over 2%, 5% and 10%, and the O-01 verdict.

### 5.3 Testnet price feeds

On the test network, use `MockPriceFeed`. A `script/simulate-weekend` command pushes a Friday price, waits (or warps time in local tests), then pushes a Monday price, so the demo works end to end.

---

## 6. Web app (`web/`)

Routes. The landing page is the front door; the app lives under `/markets`.

| Route | Page | Shows | Actions |
|---|---|---|---|
| `/` | **Landing** | Five sections, left aligned, no 3D. (1) A hero with the headline, a two-line explanation, one **Get Started** button and a quiet **How it works** link, beside an interactive stage: Friday's close, the oracle blackout (hours measured from `historical-gaps.ts`), and Monday's open, with a choice of Calm open (+0.5%) or Gap shock (−8.0%) and of strike (−2%, −5%, −10%); it states whether YES or NO pays 1 pUSDG per token. (2) What Gap Cover is, the measured weekend gaps for NVDA, AAPL and SPY (a stock switch), and the oracle finding (23 of 23 quiet weekends against 4 of 4 mid-weekend updates). (3) What it does: protect a loan, trade weekend gap odds, settle trustlessly, one panel at a time. (4) A six-question FAQ. (5) A closing band with one **Get Started** button and live chain status as plain text | **Get Started** goes to `/markets`; **How it works** scrolls to section 3; the closing band also links **Protect a loan** and **Settled weekends**. The stage controls change the picture only; they send nothing. The stage shows percentages, never a price |
| `/markets` | **Markets** | Each asset's open weekend: Friday price, time until trading closes, every strike with its odds, the measured historical gap for that stock; a three-step quickstart for visitors with no wallet or no pUSDG | Connect wallet; get play pUSDG from the faucet; **Settle** after close |
| `/market/[id]` | **Market** | One strike: odds, order book, your YES and NO balances, the measured gap and how often the strike was reached, a payoff simulator | Mint a set; sell (post an offer); buy (fill an offer); cancel your offers |
| `/protect` | **Protect my loan** | A calculator: loan size, collateral, liquidation limit → the drop that liquidates you → the strike and number of contracts to buy | Buy the suggested contracts; link them to a loan reference |
| `/settled` | **Settled** | Past weekends: gap, which markets paid out | Redeem winning tokens |

The header names Markets, Protect Loan and Settled; the logo returns to `/`. `/market/[id]` counts as Markets.

Rules: show prices as percentages ("12% chance"); show "no odds yet" when odds are 0; show the play-money strip ("Testnet Prototype · Play pUSDG only · Not real money") on every page, `/` included; nothing should mention real money.

For each open weekend past `closeTime`, the Markets page shows a **Settle** action (with the days left before anyone can void it), so winners do not depend on the keeper.

**Quickstart.** On `/markets`, under a compact terminal header (title, live countdown to the close, and one action: mint 1,000 play pUSDG, or connect a wallet when none is connected), a single 44px strip shows three steps: connect a wallet, mint 1,000 play pUSDG (the faucet), then pick a strike or hedge a loan. Steps light up as they are done. The strip is collapsed by default; its chevron opens the actions for each step. It is hidden when no deployment is configured. Each strike tile shows the chance of YES and the contracts for sale on both sides, or "Post first offer" when nothing is offered. These come from chain state only.

**Historical context.** `web/src/lib/historical-gaps.ts` holds the 69 measured weekends (23 each for NVDA, AAPL and SPY, from `data/gaps-*.csv`) and the O-01 finding (24/5 feeds silent in 23 of 23 weekends; the 24/7 feed published mid-weekend in 4 of 4). A test reads the CSVs and fails if the module drifts from them. The app shows only these measured numbers, as context for the odds, and never presents them as a forecast. The landing chart's "Earnings shock" scenario is illustrative and is labelled so.

**Payoff simulator.** In the buy ticket on `/market/[id]`, a slider from -15% to +10% sets a Monday open. For the tokens being bought it shows the open price, whether the side wins, the payout (1.00 pUSDG per winning token, else 0), the net and the return on cost. It uses the contract's own rule (`web/src/lib/payoff.ts`): a strike below zero is hit by a gap at or below it, a strike above zero by a gap at or above it, equal counts. It reads nothing from the chain and sends nothing.

**Motion.** Animation uses GSAP (`gsap`, `@gsap/react`, `ScrollTrigger`) inside `useGSAP`, so it is reverted on unmount. Under `prefers-reduced-motion: reduce` it renders the finished state with no movement. Motion only moves transforms and opacity, and never delays a control the visitor can already use.

---

## 7. Tests Claude Code must write

**Unit**

- Opening: only the owner or keeper; the owner can rotate the keeper; records the right price and round; can't open twice; rejects a zero or negative price.
- Mint and burn: balances and pUSDG move correctly; blocked after `closeTime`.
- Offers: post, partial fill, full fill, cancel; fee goes to treasury at the offer's posted rate; only fills of at least `minOddsValue` move the odds; only the maker can cancel; blocked after `closeTime`.
- Settlement: accepts the first round after `closeTime`; rejects a later round, an earlier round, and a round before the weekend; computes `gapBps` correctly for up, down and zero moves; each strike's winner is right, including exactly on the strike.
- Void: blocked before 7 days; at 7 days allowed only if the feed has no update since the close; allowed after 14 days regardless; payout is half per token.
- Redeem: winners get `UNIT`, losers get 0; can't redeem before settlement.

**Fuzz**

- Random prices and strikes: the winner rule matches a reference calculation.
- Random sequences of mint, burn, offer, fill (plus settle, void and redeem): invariants 1 and 2 hold, with exact equality for invariant 1. Test `>=` only in a separate case with direct pUSDG donations.

**Scenario**

- Full weekend: open → underwriter mints → borrower buys "Down 5%" → feed restarts 8% lower → settle → borrower redeems 1 pUSDG per token; the underwriter's NO tokens pay 0.

**Target:** every function covered; all tests pass with `forge test` (or `npx hardhat test`).

---

## 8. Definition of done for v0

- [ ] Contracts compile with no warnings; all tests pass.
- [ ] Deployed to Robinhood Chain testnet (or Arbitrum Sepolia) with three mock assets.
- [ ] One full weekend run end to end on the test network using the simulate script.
- [ ] The web app can do every action in section 6 against the test deployment.
- [ ] The gap measurement script has produced a CSV for NVDA, AAPL and SPY.
- [ ] README explains setup, the settlement rule, its limits, and that this is play money only.
- [ ] Nothing in the repository holds a private key.

---

## 9. Prompts for Claude Code

Paste these one at a time, in order. Each ends with a check, so you know the phase is done before moving on.

### Prompt 1: project setup

```
Set up a new Foundry project called gap-cover for a Solidity 0.8.24 prototype. Use OpenZeppelin Contracts 5.1.0. Create the folders contracts/, contracts/interfaces/, contracts/mocks/, test/, script/, keeper/, data/ and web/. Add a .gitignore that excludes .env, out/, cache/, node_modules/ and broadcast/. Add a README stub that says this is a test-network prototype using play money only. If Foundry isn't installed, tell me how to install it on Windows with Git Bash, then wait. Finish by running forge build and showing me the result.
```

### Prompt 2: mocks

```
Read gap-cover-build-spec.md, sections 4.1 and 4.2. Implement contracts/mocks/MockUSDG.sol and contracts/mocks/MockPriceFeed.sol exactly as specified, plus contracts/interfaces/AggregatorV3Interface.sol matching Chainlink's interface. Write tests for both in test/Mocks.t.sol: the faucet limit, decimals, pushing rounds, and reading past rounds with getRoundData. Run forge test and show me the results.
```

### Prompt 3: the market contract

```
Read gap-cover-build-spec.md, section 4.3, carefully, especially the settlement rule and the invariants. Implement contracts/GapMarket.sol exactly as specified: ERC1155 outcome tokens, the order book, settlement with the first-round-after-close proof, voiding and redemption. Use custom errors and emit every event listed. Use SafeERC20 and ReentrancyGuard. Don't add features that aren't in the spec. When done, run forge build with no warnings and list anything in the spec you think is ambiguous instead of guessing.
```

### Prompt 4: tests

```
Read gap-cover-build-spec.md, section 7. Write every unit, fuzz and scenario test listed, in test/GapMarket.t.sol and test/GapMarket.invariant.t.sol. Include invariant tests for invariants 1 and 2 from section 4.3. Run forge test and forge coverage. Show me the results and fix any contract bugs the tests reveal, explaining each fix.
```

### Prompt 5: review

```
Review contracts/GapMarket.sol as a security auditor. Look for: reentrancy, rounding errors in fees and gapBps, ways to settle with the wrong round, ways to drain collateral, order-book griefing, and anything that breaks the invariants in gap-cover-build-spec.md section 4.3. List each finding with severity and a failing test that proves it, then fix the real ones.
```

### Prompt 6: deploy and simulate

```
Write Foundry scripts in script/: Deploy.s.sol (deploys MockUSDG, three MockPriceFeeds for NVDA, AAPL and SPY, and GapMarket with strikes -1000, -500, -200, 200, 500, then adds the three assets) and SimulateWeekend.s.sol (pushes a Friday price, opens weekends, mints sets and posts offers from a second account, then pushes a Monday price at least 40 hours later). Read RPC URL and private key only from environment variables, and add a .env.example with placeholders. Look up the chain ID and RPC URL for Robinhood Chain testnet in Robinhood's documentation; if you can't confirm them, use Arbitrum Sepolia and tell me. Then show me the exact commands to deploy.
```

### Prompt 7: keeper

```
Read gap-cover-build-spec.md, section 5.1. Write a TypeScript keeper in keeper/ using viem 2: open weekends after Friday's close, find the first round at or after closeTime and settle, and void expired weekends. Read the contract address, RPC URL and private key from environment variables and never print the key. Add a --dry-run flag that prints what it would do without sending transactions. Write tests for the round-finding logic.
```

### Prompt 8: gap measurement

```
Read gap-cover-build-spec.md, section 5.2. Write a TypeScript script in data/ that walks back through a Chainlink feed's rounds, finds every weekend pause (over 40 hours between updates), and records Friday's price, the first price after, and the gap in percent. Output data/gaps-<SYMBOL>.csv and print a summary: number of weekends, median gap, and how often the gap exceeded 2%, 5% and 10%. Take the feed address and RPC URL as arguments. Look up the real feed addresses for NVDA, AAPL and SPY on Robinhood Chain in Chainlink's documentation and run it if you can; otherwise tell me what you need.
```

### Prompt 9: web app

```
Read gap-cover-build-spec.md, section 6. Build the web app in web/ with Next.js 14, wagmi 2, viem 2 and RainbowKit 2. Pages: Home, Market, Protect my loan, Settled, exactly as described. Show odds as percentages and a play-money warning on every page. Read contract addresses from a config file generated by the deploy script. Keep the design clean and simple, and make it work on a phone. Run it locally and walk me through each page.
```

### Prompt 10: finish

```
Check the project against gap-cover-build-spec.md, section 8, the definition of done. For each item say done, not done, or blocked, with evidence. Finish the README: setup, running tests, deploying, running the keeper and the gap script, how settlement works and its limits, and a clear statement that this is a test-network prototype with play money only.
```

---

## 10. Tips for working with Claude Code on this

- **One prompt per phase.** Check the result before moving on.
- **Keep this spec in the project folder** so every prompt can say "read gap-cover-build-spec.md".
- **Ask for tests before trusting a change**, especially anything touching settlement or payouts.
- **Never paste a private key into a prompt.** Use a fresh test wallet, put its key in `.env`, and fund it only from a faucet.
