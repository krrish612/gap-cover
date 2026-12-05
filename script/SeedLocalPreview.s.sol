// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";
import {TestnetScript} from "./utils/TestnetScript.sol";

/// @notice Gives a fresh local `anvil` deployment real on-chain history, so the web app has
///         something to show. Local chain 31337 only. Every number the app displays comes from
///         these transactions; nothing is faked in the UI.
///         1. A prior weekend is opened, traded and settled (NVDA -6.4%, AAPL +1.2%, SPY -2.3%),
///            so `/settled` has a ledger. Its winning tokens are left unredeemed, so the owner and
///            maker accounts have something to claim.
///         2. The live weekend is opened for all three stocks with about four hours to the close.
///            The maker posts YES and NO offers across the strikes and the borrower fills at
///            least 10 pUSDG of YES on most of them, which sets live odds.
/// @dev Reads `GAP_MARKET_ADDRESS`, `PRIVATE_KEY` (owner of the market and feeds) and
///      `MAKER_PRIVATE_KEY` (the underwriter), as `SimulateWeekend` does. Needs a deployment with no
///      weekends yet. Prices are 8-decimal feed units; pUSDG amounts have 6 decimals.
contract SeedLocalPreview is TestnetScript {
    struct Session {
        GapMarket market;
        MockUSDG usdg;
        uint256 operatorKey;
        uint256 makerKey;
        address operator;
        address maker;
    }

    /// @dev What the maker offers on one strike, and what the borrower buys from the first YES offer.
    struct Plan {
        int32 strike;
        uint256 sets; // sets minted, so this many YES and this many NO
        uint256 yesFirst; // YES tokens in the first offer
        uint256 priceFirst; // pUSDG base units per token
        uint256 yesSecond;
        uint256 priceSecond;
        uint256 noQty;
        uint256 priceNo;
        uint256 fill; // tokens the borrower buys from the first offer
    }

    uint256 public constant PRIOR_WINDOW = 300;
    uint256 public constant ACTIVE_WINDOW = 4 hours;
    uint256 private constant ASSETS = 3;

    function run() external {
        _requireConfiguredChain();
        runSeed(_envMarket(), _envKey("PRIVATE_KEY"), _envKey("MAKER_PRIVATE_KEY"));
    }

    function runSeed(GapMarket market, uint256 operatorKey, uint256 makerKey) public {
        require(block.chainid == ANVIL, "SeedLocalPreview is for the local anvil chain (31337) only");
        Session memory s = _session(market, operatorKey, makerKey);
        require(market.weekendCount() == 0, "seed a fresh deployment: weekends already exist");

        _prior(s);
        _active(s);
        console.log("Seeded. Weekends:", market.weekendCount());
        console.log("Offers:", market.offerCount());
    }

    // ---------------------------------------------------------------- prior weekend

    function _prior(Session memory s) private {
        uint256[ASSETS] memory weekends;
        vm.startBroadcast(s.operatorKey);
        for (uint256 i; i < ASSETS; ++i) {
            _feed(s.market, i + 1).pushPrice(_priorFriday(i), _now() - s.market.minPause() + PRIOR_WINDOW);
            weekends[i] = s.market.openWeekend(i + 1);
        }
        vm.stopBroadcast();

        // Cover on every strike: 100 sets each, the YES side offered at a price that fits the strike.
        uint256 deposit = ASSETS * 5 * 100 * s.market.UNIT();
        vm.startBroadcast(s.makerKey);
        s.usdg.faucet(deposit);
        require(s.usdg.approve(address(s.market), deposit), "approve failed");
        uint256[ASSETS][5] memory offerIds;
        for (uint256 i; i < ASSETS; ++i) {
            GapMarket.MarketSummary[] memory markets = s.market.weekendSummary(weekends[i]).markets;
            for (uint256 j; j < markets.length && j < 5; ++j) {
                s.market.mintSet(markets[j].marketId, 100);
                offerIds[j][i] = s.market.postOffer(markets[j].marketId * 2, 100, _priorPrice(markets[j].strikeBps));
            }
        }
        vm.stopBroadcast();

        // The borrower buys YES on the strikes that mattered, enough to set the odds.
        vm.startBroadcast(s.operatorKey);
        s.usdg.faucet(1_000 * s.market.UNIT());
        require(s.usdg.approve(address(s.market), 1_000 * s.market.UNIT()), "approve failed");
        _buyPrior(s, weekends[0], offerIds, 0, -500, 100); // NVDA down 5%
        _buyPrior(s, weekends[0], offerIds, 0, -200, 50);
        _buyPrior(s, weekends[1], offerIds, 1, 200, 50); // AAPL up 2%
        _buyPrior(s, weekends[2], offerIds, 2, -200, 40); // SPY down 2%
        _buyPrior(s, weekends[2], offerIds, 2, -500, 100);

        // Monday: the first round after the close is the settling round. Its timestamp is the
        // close itself, so no waiting is needed. The contract reads the round, not the clock.
        for (uint256 i; i < ASSETS; ++i) {
            MockPriceFeed feed = _feed(s.market, i + 1);
            feed.pushPrice(_priorMonday(i), s.market.getWeekend(weekends[i]).closeTime);
            s.market.settle(weekends[i], feed.latestRoundId());
        }
        vm.stopBroadcast();

        // Unsold offers on a settled weekend are dead; take them down.
        for (uint256 id = 1; id <= s.market.offerCount(); ++id) {
            if (!s.market.getOffer(id).active) continue;
            vm.broadcast(s.makerKey);
            s.market.cancelOffer(id);
        }
    }

    function _buyPrior(
        Session memory s,
        uint256 weekendId,
        uint256[ASSETS][5] memory offerIds,
        uint256 asset,
        int32 strike,
        uint256 amount
    ) private {
        GapMarket.MarketSummary[] memory markets = s.market.weekendSummary(weekendId).markets;
        for (uint256 j; j < markets.length && j < 5; ++j) {
            if (markets[j].strikeBps != strike) continue;
            require(amount * _priorPrice(strike) >= s.market.minOddsValue(), "prior fill too small to set odds");
            s.market.fillOffer(offerIds[j][asset], amount);
            return;
        }
        revert("prior strike not found");
    }

    // ---------------------------------------------------------------- live weekend

    function _active(Session memory s) private {
        uint256[ASSETS] memory weekends;
        vm.startBroadcast(s.operatorKey);
        for (uint256 i; i < ASSETS; ++i) {
            _feed(s.market, i + 1).pushPrice(_activeFriday(i), _now() - s.market.minPause() + ACTIVE_WINDOW);
            weekends[i] = s.market.openWeekend(i + 1);
        }
        vm.stopBroadcast();

        uint256 unit = s.market.UNIT();
        // Three thousand six hundred sets at one pUSDG each, and room to spare.
        vm.startBroadcast(s.makerKey);
        s.usdg.faucet(4_000 * unit);
        require(s.usdg.approve(address(s.market), 4_000 * unit), "approve failed");
        vm.stopBroadcast();

        for (uint256 i; i < ASSETS; ++i) {
            Plan[] memory plans = _plans(i);
            for (uint256 p; p < plans.length; ++p) {
                _list(s, weekends[i], plans[p]);
            }
        }
    }

    function _list(Session memory s, uint256 weekendId, Plan memory plan) private {
        uint256 marketId = _marketAt(s.market, weekendId, plan.strike);
        require(plan.fill * plan.priceFirst >= s.market.minOddsValue(), "fill too small to set the odds");

        vm.startBroadcast(s.makerKey);
        s.market.mintSet(marketId, plan.sets);
        uint256 first = s.market.postOffer(marketId * 2, plan.yesFirst, plan.priceFirst);
        s.market.postOffer(marketId * 2, plan.yesSecond, plan.priceSecond);
        s.market.postOffer(marketId * 2 + 1, plan.noQty, plan.priceNo);
        vm.stopBroadcast();

        uint256 cost = plan.fill * plan.priceFirst;
        vm.startBroadcast(s.operatorKey);
        s.usdg.faucet(cost);
        require(s.usdg.approve(address(s.market), cost), "approve failed");
        s.market.fillOffer(first, plan.fill);
        vm.stopBroadcast();
    }

    /// @dev Strikes with no plan (NVDA +2%, AAPL and SPY -10% and +5%) stay empty on purpose, so
    ///      the app shows what a market with nothing for sale looks like. Prices are per token.
    function _plans(uint256 asset) private pure returns (Plan[] memory plans) {
        if (asset == 0) {
            // NVDA
            plans = new Plan[](4);
            plans[0] = Plan(-1000, 400, 300, 50_000, 100, 80_000, 300, 930_000, 220);
            plans[1] = Plan(-500, 1_000, 600, 120_000, 400, 150_000, 500, 890_000, 100);
            plans[2] = Plan(-200, 300, 150, 350_000, 150, 400_000, 200, 660_000, 40);
            plans[3] = Plan(500, 340, 300, 40_000, 40, 70_000, 200, 970_000, 260);
        } else if (asset == 1) {
            // AAPL
            plans = new Plan[](3);
            plans[0] = Plan(-500, 300, 250, 80_000, 50, 100_000, 200, 930_000, 150);
            plans[1] = Plan(-200, 250, 200, 250_000, 50, 300_000, 150, 760_000, 50);
            plans[2] = Plan(200, 250, 200, 220_000, 50, 260_000, 150, 790_000, 60);
        } else {
            // SPY
            plans = new Plan[](3);
            plans[0] = Plan(-500, 300, 250, 60_000, 50, 90_000, 200, 950_000, 200);
            plans[1] = Plan(-200, 250, 200, 300_000, 50, 340_000, 150, 710_000, 40);
            plans[2] = Plan(200, 250, 200, 280_000, 50, 320_000, 150, 730_000, 40);
        }
    }

    // ---------------------------------------------------------------- helpers

    function _session(GapMarket market, uint256 operatorKey, uint256 makerKey)
        private
        view
        returns (Session memory s)
    {
        _requireTestNetwork();
        s = Session({
            market: market,
            usdg: MockUSDG(address(market.collateral())),
            operatorKey: operatorKey,
            makerKey: makerKey,
            operator: vm.addr(operatorKey),
            maker: vm.addr(makerKey)
        });
        require(s.operator != s.maker, "MAKER_PRIVATE_KEY must be a different account");
        require(market.owner() == s.operator, "PRIVATE_KEY must be the owner of the market and its feeds");
        require(market.assetCount() >= ASSETS, "expected the NVDA, AAPL and SPY assets");
    }

    function _envMarket() private view returns (GapMarket) {
        string memory raw = vm.envOr("GAP_MARKET_ADDRESS", string(""));
        require(bytes(raw).length != 0, "GAP_MARKET_ADDRESS is not set: copy it from the deploy output");
        address market = vm.parseAddress(raw);
        require(market.code.length != 0, "no contract at GAP_MARKET_ADDRESS on this chain");
        return GapMarket(market);
    }

    /// @dev The later of the chain's time and this machine's. An idle local chain reports
    ///      the time of its last block, which can be long past.
    function _now() private view returns (uint256) {
        uint256 wall = vm.unixTime() / 1000;
        // Only picks a timestamp to publish; the contract enforces its own deadlines.
        // forge-lint: disable-next-line(block-timestamp)
        return block.timestamp > wall ? block.timestamp : wall;
    }

    function _marketAt(GapMarket market, uint256 weekendId, int32 strike) private view returns (uint256) {
        GapMarket.MarketSummary[] memory markets = market.weekendSummary(weekendId).markets;
        for (uint256 i; i < markets.length; ++i) {
            if (markets[i].strikeBps == strike) return markets[i].marketId;
        }
        revert("this weekend has no market at that strike");
    }

    function _feed(GapMarket market, uint256 assetId) private view returns (MockPriceFeed) {
        return MockPriceFeed(address(market.getAsset(assetId).feed));
    }

    /// @dev YES price per token by strike: a bigger move is a longer shot.
    function _priorPrice(int32 strike) private pure returns (uint256) {
        if (strike == -1000) return 60_000;
        if (strike == -500) return 140_000;
        if (strike == -200) return 320_000;
        if (strike == 200) return 280_000;
        return 80_000;
    }

    function _priorFriday(uint256 i) private pure returns (int256) {
        return [int256(190e8), 228e8, 595e8][i];
    }

    /// @dev NVDA down 6.4%, AAPL up 1.2%, SPY down 2.3%: 190 to 177.84, 228 to 230.736, 595 to 581.315.
    function _priorMonday(uint256 i) private pure returns (int256) {
        return [int256(177.84e8), 230.736e8, 581.315e8][i];
    }

    function _activeFriday(uint256 i) private pure returns (int256) {
        return [int256(180e8), 230e8, 600e8][i];
    }
}
