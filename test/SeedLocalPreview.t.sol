// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {SeedLocalPreview} from "../script/SeedLocalPreview.s.sol";
import {GapMarket} from "../contracts/GapMarket.sol";

contract SeedLocalPreviewTest is Test {
    Deploy internal deployScript;
    SeedLocalPreview internal seed;
    GapMarket internal market;
    uint256 internal operatorKey;
    uint256 internal makerKey;
    address internal operator;
    address internal maker;

    function setUp() public {
        vm.chainId(31337);
        // Later than any wall clock, so the scripts' time is the test's block time.
        vm.warp(4_000_000_000);
        (operator, operatorKey) = makeAddrAndKey("operator");
        (maker, makerKey) = makeAddrAndKey("maker");
        deployScript = new Deploy();
        market = deployScript.execute(operatorKey, makeAddr("keeperBot")).market;
        seed = new SeedLocalPreview();
    }

    function _strikeMarket(uint256 weekendId, int32 strike) internal view returns (GapMarket.MarketSummary memory) {
        GapMarket.MarketSummary[] memory markets = market.weekendSummary(weekendId).markets;
        for (uint256 i; i < markets.length; ++i) {
            if (markets[i].strikeBps == strike) return markets[i];
        }
        revert("no such strike");
    }

    function test_SettlesAPriorWeekendWithTheStatedGaps() public {
        seed.runSeed(market, operatorKey, makerKey);

        // Weekends 1 to 3 are the prior one, in asset order.
        assertEq(uint8(market.getWeekend(1).status), uint8(GapMarket.Status.Settled));
        assertEq(int256(market.getWeekend(1).gapBps), -640);
        assertEq(int256(market.getWeekend(2).gapBps), 120);
        assertEq(int256(market.getWeekend(3).gapBps), -230);
        assertTrue(_strikeMarket(1, -500).yesWon);
        assertFalse(_strikeMarket(1, -1000).yesWon);
        assertTrue(_strikeMarket(3, -200).yesWon);
        assertFalse(_strikeMarket(2, 200).yesWon);
    }

    function test_LeavesWinningTokensUnredeemedForTheOwner() public {
        seed.runSeed(market, operatorKey, makerKey);

        uint256 nvdaDownFive = _strikeMarket(1, -500).marketId;
        assertEq(market.balanceOf(operator, nvdaDownFive * 2), 100);
    }

    function test_OpensTheLiveWeekendForAllThreeAssetsWithTradingStillOpen() public {
        seed.runSeed(market, operatorKey, makerKey);

        for (uint256 asset = 1; asset <= 3; ++asset) {
            uint256 id = market.openWeekendOf(asset);
            assertEq(id, asset + 3);
            GapMarket.Weekend memory w = market.getWeekend(id);
            assertEq(uint8(w.status), uint8(GapMarket.Status.Open));
            // About four hours to the close.
            assertGt(w.closeTime, block.timestamp + 3 hours);
            assertLt(w.closeTime, block.timestamp + 5 hours);
        }
    }

    function test_SetsLiveOddsOnTheStatedStrikesAndLeavesTheRestEmpty() public {
        seed.runSeed(market, operatorKey, makerKey);

        uint256 nvda = market.openWeekendOf(1);
        assertEq(market.impliedOdds(_strikeMarket(nvda, -500).marketId), 1200);
        assertGt(market.impliedOdds(_strikeMarket(nvda, -1000).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(nvda, -200).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(nvda, 500).marketId), 0);
        assertEq(market.impliedOdds(_strikeMarket(nvda, 200).marketId), 0);

        uint256 aapl = market.openWeekendOf(2);
        assertGt(market.impliedOdds(_strikeMarket(aapl, -500).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(aapl, -200).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(aapl, 200).marketId), 0);
        assertEq(market.impliedOdds(_strikeMarket(aapl, 500).marketId), 0);

        uint256 spy = market.openWeekendOf(3);
        assertGt(market.impliedOdds(_strikeMarket(spy, -500).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(spy, -200).marketId), 0);
        assertGt(market.impliedOdds(_strikeMarket(spy, 200).marketId), 0);
    }

    function test_LeavesEnoughYesCoverOnNvdaDownFiveForTheProtectDefault() public {
        seed.runSeed(market, operatorKey, makerKey);

        // 10,000 pUSDG of collateral covered at -5% needs 500 YES tokens.
        uint256 yesId = _strikeMarket(market.openWeekendOf(1), -500).marketId * 2;
        uint256 available;
        for (uint256 id = 1; id <= market.offerCount(); ++id) {
            GapMarket.Offer memory o = market.getOffer(id);
            if (o.active && o.tokenId == yesId) available += o.amount;
        }
        assertGe(available, 500);
    }

    function test_LeavesNoActiveOfferOnTheSettledWeekend() public {
        seed.runSeed(market, operatorKey, makerKey);

        for (uint256 id = 1; id <= market.offerCount(); ++id) {
            GapMarket.Offer memory o = market.getOffer(id);
            if (!o.active) continue;
            assertGt(market.getMarket(o.tokenId / 2).weekendId, 3);
        }
    }

    function test_RefusesADeploymentThatAlreadyHasWeekends() public {
        seed.runSeed(market, operatorKey, makerKey);

        vm.expectRevert("seed a fresh deployment: weekends already exist");
        seed.runSeed(market, operatorKey, makerKey);
    }

    function test_RefusesEveryChainButLocalAnvil() public {
        uint256[2] memory chains = [uint256(46630), 421614];
        for (uint256 i; i < 2; ++i) {
            vm.chainId(chains[i]);
            vm.expectRevert("SeedLocalPreview is for the local anvil chain (31337) only");
            seed.runSeed(market, operatorKey, makerKey);
        }
    }
}
