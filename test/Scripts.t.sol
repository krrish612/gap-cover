// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {SimulateWeekend} from "../script/SimulateWeekend.s.sol";
import {GapMarket} from "../contracts/GapMarket.sol";

abstract contract ScriptsBase is Test {
    Deploy internal deployScript;
    address internal operator;
    uint256 internal operatorKey;
    address internal keeperBot = makeAddr("keeperBot");

    function setUp() public virtual {
        vm.chainId(31337);
        // Later than any wall clock, so the scripts' time is the test's block time.
        vm.warp(4_000_000_000);
        (operator, operatorKey) = makeAddrAndKey("operator");
        deployScript = new Deploy();
    }

    function _deploy() internal returns (Deploy.Deployment memory) {
        return deployScript.execute(operatorKey, keeperBot);
    }
}

contract DeployScriptTest is ScriptsBase {
    function test_SetsOwnerTreasuryAndKeeper() public {
        Deploy.Deployment memory d = _deploy();

        assertEq(d.deployer, operator);
        assertEq(d.keeper, keeperBot);
        assertEq(d.market.owner(), operator);
        assertEq(d.market.treasury(), operator);
        assertEq(d.market.keeper(), keeperBot);
        assertEq(address(d.market.collateral()), address(d.usdg));
    }

    function test_AddsThreeAssetsOwnedByTheDeployer() public {
        Deploy.Deployment memory d = _deploy();
        string[3] memory symbols = ["NVDA", "AAPL", "SPY"];

        assertEq(d.market.assetCount(), 3);
        for (uint256 i; i < 3; ++i) {
            GapMarket.Asset memory asset = d.market.getAsset(i + 1);
            assertEq(address(asset.feed), address(d.feeds[i]));
            assertEq(asset.symbol, symbols[i]);
            assertTrue(asset.active);
            assertEq(d.feeds[i].description(), string.concat(symbols[i], " / USD"));
            assertEq(d.feeds[i].owner(), operator);
        }
    }

    function test_DecimalsAgree() public {
        Deploy.Deployment memory d = _deploy();

        assertEq(d.usdg.decimals(), 6);
        assertEq(d.market.UNIT(), 10 ** d.usdg.decimals());
        assertEq(d.feeds[0].decimals(), 8);
    }

    function test_UsesTheDefaultStrikes() public {
        Deploy.Deployment memory d = _deploy();
        vm.startPrank(operator);
        d.feeds[0].pushPrice(180e8, block.timestamp);
        uint256 weekendId = d.market.openWeekend(1);
        vm.stopPrank();

        GapMarket.MarketSummary[] memory markets = d.market.weekendSummary(weekendId).markets;

        int32[5] memory strikes = [int32(-1000), -500, -200, 200, 500];
        assertEq(markets.length, 5);
        for (uint256 i; i < 5; ++i) {
            assertEq(markets[i].strikeBps, strikes[i]);
        }
    }

    function test_EmptyKeeperMeansTheDeployer() public view {
        assertEq(deployScript.resolveKeeper("", operator), operator);
    }

    function test_AGivenKeeperIsUsed() public view {
        assertEq(deployScript.resolveKeeper(vm.toString(keeperBot), operator), keeperBot);
    }

    function test_AMalformedKeeperIsRefused() public {
        vm.expectRevert();
        deployScript.resolveKeeper("not-an-address", operator);
    }

    function test_JsonHoldsTheAddressesAndChain() public {
        Deploy.Deployment memory d = _deploy();

        string memory json = deployScript.toJson(d);

        assertEq(vm.parseJsonUint(json, ".chainId"), 31337);
        assertEq(vm.parseJsonAddress(json, ".deployer"), operator);
        assertEq(vm.parseJsonAddress(json, ".keeper"), keeperBot);
        assertEq(vm.parseJsonAddress(json, ".collateral"), address(d.usdg));
        assertEq(vm.parseJsonAddress(json, ".gapMarket"), address(d.market));
        assertEq(vm.parseJsonAddress(json, ".feeds.NVDA"), address(d.feeds[0]));
        assertEq(vm.parseJsonAddress(json, ".feeds.AAPL"), address(d.feeds[1]));
        assertEq(vm.parseJsonAddress(json, ".feeds.SPY"), address(d.feeds[2]));
    }

    function test_AllowsTheThreeTestNetworks() public {
        uint256[3] memory chains = [uint256(31337), 46630, 421614];
        for (uint256 i; i < 3; ++i) {
            vm.chainId(chains[i]);
            _deploy();
        }
    }

    function test_RefusesAnyOtherNetwork() public {
        vm.chainId(42161); // Arbitrum One: real money

        vm.expectRevert(bytes("test networks only: chain id must be 31337, 46630 or 421614"));
        deployScript.execute(operatorKey, keeperBot);
    }
}

contract SimulateWeekendScriptTest is ScriptsBase {
    uint256 internal constant WINDOW = 600;

    SimulateWeekend internal sim;
    Deploy.Deployment internal d;
    GapMarket internal gap;
    address internal maker;
    uint256 internal makerKey;

    function setUp() public override {
        super.setUp();
        d = _deploy();
        gap = d.market;
        (maker, makerKey) = makeAddrAndKey("maker");
        sim = new SimulateWeekend();
    }

    function _friday() internal {
        sim.runFriday(gap, operatorKey, makerKey, WINDOW);
    }

    function _monday() internal {
        sim.runMonday(gap, operatorKey, makerKey);
    }

    /// @dev The "down 5%" market of the asset's first weekend (weekend ID equals asset ID).
    function _downFive(uint256 weekendId) internal view returns (uint256) {
        return gap.weekendSummary(weekendId).markets[1].marketId;
    }

    function test_FridayOpensEveryAssetWithAFreshPrice() public {
        uint256 start = block.timestamp;

        _friday();

        for (uint256 assetId = 1; assetId <= 3; ++assetId) {
            GapMarket.Weekend memory w = gap.getWeekend(gap.openWeekendOf(assetId));
            assertEq(w.refUpdatedAt, start - 40 hours + WINDOW);
            assertEq(w.closeTime, start + WINDOW);
        }
        assertEq(gap.getWeekend(1).refPrice, 180e8);
        assertEq(gap.getWeekend(2).refPrice, 230e8);
        assertEq(gap.getWeekend(3).refPrice, 600e8);
    }

    function test_FridayFillsTheNvdaOfferAndSetsItsOdds() public {
        _friday();

        uint256 nvda = _downFive(1);
        assertEq(gap.impliedOdds(nvda), 1200);
        assertEq(gap.balanceOf(operator, nvda * 2), 100);
        assertEq(gap.balanceOf(maker, nvda * 2 + 1), 100);
        // The other offers stay open and set no odds.
        assertEq(gap.impliedOdds(_downFive(2)), 0);
        assertEq(gap.offerCount(), 3);
        assertTrue(gap.getOffer(2).active);
        assertTrue(gap.getOffer(3).active);
        assertEq(d.usdg.balanceOf(address(gap)), 300e6);
        // The maker received 12 pUSDG less the 1% fee.
        assertEq(d.usdg.balanceOf(maker), 11_880_000);
    }

    function test_ASecondFridayStopsBeforePushingAPrice() public {
        _friday();
        uint80 rounds = d.feeds[0].latestRoundId();

        vm.expectRevert(bytes("a weekend is already open: run monday() first"));
        _friday();

        assertEq(d.feeds[0].latestRoundId(), rounds);
    }

    function test_FridayNeedsASecondAccount() public {
        vm.expectRevert(bytes("MAKER_PRIVATE_KEY must be a different account"));
        sim.runFriday(gap, operatorKey, operatorKey, WINDOW);
    }

    function test_FridayNeedsTheOwnerKey() public {
        (, uint256 strangerKey) = makeAddrAndKey("stranger");

        vm.expectRevert(bytes("PRIVATE_KEY must be the owner of the market and its feeds"));
        sim.runFriday(gap, strangerKey, makerKey, WINDOW);
    }

    function test_FridayRejectsAWindowOutOfRange() public {
        bytes memory message = bytes("TRADING_WINDOW_SECONDS must be at least 60 and under 40 hours");

        vm.expectRevert(message);
        sim.runFriday(gap, operatorKey, makerKey, 59);

        vm.expectRevert(message);
        sim.runFriday(gap, operatorKey, makerKey, 40 hours);
    }

    function test_MondayBeforeTheCloseSaysHowLongToWait() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + 100);

        vm.expectRevert(bytes("trading is still open: run monday() again in 500 seconds"));
        _monday();
    }

    function test_MondayWithoutFridayIsRefused() public {
        vm.expectRevert(bytes("no weekend found: run friday() first"));
        _monday();
    }

    function test_MondaySettlesEveryAssetAtTheMondayPrice() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + WINDOW);

        _monday();

        int32[3] memory gaps = [int32(-800), 100, -200];
        for (uint256 weekendId = 1; weekendId <= 3; ++weekendId) {
            GapMarket.Weekend memory w = gap.getWeekend(weekendId);
            assertEq(uint8(w.status), uint8(GapMarket.Status.Settled));
            assertEq(w.gapBps, gaps[weekendId - 1]);
            (,,, uint256 updatedAt,) = d.feeds[weekendId - 1].getRoundData(w.settleRoundId);
            assertGe(updatedAt, w.refUpdatedAt + 40 hours);
        }
    }

    function test_MondayCancelsOffersAndRedeemsEveryWinner() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        uint256 borrowerBefore = d.usdg.balanceOf(operator);
        uint256 makerBefore = d.usdg.balanceOf(maker);

        _monday();

        // NVDA fell 8%: the borrower's 100 YES tokens pay 100 pUSDG.
        assertEq(d.usdg.balanceOf(operator) - borrowerBefore, 100e6);
        // AAPL and SPY did not fall 5%: the maker's NO tokens pay.
        assertEq(d.usdg.balanceOf(maker) - makerBefore, 200e6);
        assertEq(d.usdg.balanceOf(address(gap)), 0);
        for (uint256 offerId = 1; offerId <= 3; ++offerId) {
            assertFalse(gap.getOffer(offerId).active);
        }
    }

    function test_MondayReusesTheFirstRoundAfterTheClose() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        vm.prank(operator);
        d.feeds[0].pushPrice(171e8, block.timestamp);
        uint80 existing = d.feeds[0].latestRoundId();

        _monday();

        assertEq(d.feeds[0].latestRoundId(), existing);
        assertEq(gap.getWeekend(1).settleRoundId, existing);
        assertEq(gap.getWeekend(1).gapBps, -500);
    }

    function test_ASecondMondayChangesNothing() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        _monday();
        uint256 balance = d.usdg.balanceOf(operator);
        uint80 rounds = d.feeds[0].latestRoundId();

        _monday();

        assertEq(d.usdg.balanceOf(operator), balance);
        assertEq(d.feeds[0].latestRoundId(), rounds);
    }

    function test_ANewFridayCanFollowASettledWeekend() public {
        _friday();
        vm.warp(vm.getBlockTimestamp() + WINDOW);
        _monday();

        _friday();

        assertEq(gap.openWeekendOf(1), 4);
    }
}
