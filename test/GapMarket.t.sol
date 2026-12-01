// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {AggregatorV3Interface} from "../contracts/interfaces/AggregatorV3Interface.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";
import {GappyFeed} from "./utils/GappyFeed.sol";
import {ReentrantMinter} from "./utils/ReentrantMinter.sol";

abstract contract GapMarketBase is Test {
    uint256 internal constant UNIT = 1e6;
    int256 internal constant FRIDAY = 200e8;
    uint256 internal constant FRIDAY_TIME = 1_000_000;
    uint64 internal constant CLOSE = uint64(FRIDAY_TIME + 40 hours);

    MockUSDG internal usdg;
    MockPriceFeed internal feed;
    GapMarket internal gap;

    address internal treasury = address(this);
    address internal underwriter = makeAddr("underwriter");
    address internal borrower = makeAddr("borrower");
    uint256 internal assetId;

    function setUp() public virtual {
        vm.warp(FRIDAY_TIME);
        usdg = new MockUSDG();
        feed = new MockPriceFeed("NVDA / USD");
        gap = new GapMarket(IERC20(address(usdg)));
        assetId = gap.addAsset(AggregatorV3Interface(address(feed)), "NVDA");
        gap.setStrikes(_defaultStrikes());
        feed.pushPrice(FRIDAY, FRIDAY_TIME);
        _fund(underwriter);
        _fund(borrower);
    }

    function _defaultStrikes() internal pure returns (int32[] memory s) {
        s = new int32[](5);
        s[0] = -1000;
        s[1] = -500;
        s[2] = -200;
        s[3] = 200;
        s[4] = 500;
    }

    function _fund(address who) internal {
        vm.startPrank(who);
        usdg.faucet(10_000e6);
        usdg.approve(address(gap), type(uint256).max);
        vm.stopPrank();
    }

    /// @dev Market of the strike at `index` in the default list.
    function _marketAt(uint256 weekendId, uint256 index) internal view returns (uint256) {
        return gap.weekendSummary(weekendId).markets[index].marketId;
    }

    function _yes(uint256 marketId) internal pure returns (uint256) {
        return marketId * 2;
    }

    function _no(uint256 marketId) internal pure returns (uint256) {
        return marketId * 2 + 1;
    }

    /// @dev Opens a weekend and returns it with the "down 5%" market.
    function _open() internal returns (uint256 weekendId, uint256 marketId) {
        weekendId = gap.openWeekend(assetId);
        marketId = _marketAt(weekendId, 1);
    }

    function _mint(address who, uint256 marketId, uint256 amount) internal {
        vm.prank(who);
        gap.mintSet(marketId, amount);
    }

    function _post(address who, uint256 tokenId, uint256 amount, uint256 price) internal returns (uint256) {
        vm.prank(who);
        return gap.postOffer(tokenId, amount, price);
    }

    function _restartFeed(int256 price) internal returns (uint80) {
        vm.warp(uint256(CLOSE) + 8 hours);
        feed.pushPrice(price, block.timestamp);
        return feed.latestRoundId();
    }
}

contract GapMarketAdminTest is GapMarketBase {
    function test_Defaults() public view {
        assertEq(address(gap.collateral()), address(usdg));
        assertEq(gap.UNIT(), 1e6);
        assertEq(gap.feeBps(), 100);
        assertEq(gap.treasury(), address(this));
        assertEq(gap.owner(), address(this));
        assertEq(gap.minPause(), 40 hours);
        assertEq(gap.voidAfter(), 7 days);
    }

    function test_AddAssetStoresFeedAndSymbol() public {
        vm.expectEmit(address(gap));
        emit GapMarket.AssetAdded(2, address(feed), "AAPL");
        uint256 id = gap.addAsset(AggregatorV3Interface(address(feed)), "AAPL");

        GapMarket.Asset memory asset = gap.getAsset(id);
        assertEq(address(asset.feed), address(feed));
        assertEq(asset.symbol, "AAPL");
        assertTrue(asset.active);
    }

    function test_AddAssetRejectsFeedWithoutEightDecimals() public {
        GappyFeed wrong = new GappyFeed();
        wrong.setDecimals(18);

        vm.expectRevert(GapMarket.BadFeed.selector);
        gap.addAsset(wrong, "BAD");
    }

    function test_OnlyOwnerAddsAssets() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, borrower));
        vm.prank(borrower);
        gap.addAsset(AggregatorV3Interface(address(feed)), "X");
    }

    function test_NoKeeperByDefault() public view {
        assertEq(gap.keeper(), address(0));
        assertEq(gap.forceVoidAfter(), 14 days);
    }

    function test_OwnerSetsTheKeeper() public {
        vm.expectEmit(address(gap));
        emit GapMarket.KeeperSet(borrower);
        gap.setKeeper(borrower);

        assertEq(gap.keeper(), borrower);
    }

    function test_OnlyOwnerSetsTheKeeper() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, borrower));
        vm.prank(borrower);
        gap.setKeeper(borrower);
    }

    function test_KeeperHasNoOtherOwnerPowers() public {
        gap.setKeeper(borrower);

        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, borrower));
        vm.prank(borrower);
        gap.setFeeBps(0);
    }

    function test_OnlyOwnerSetsStrikes() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, borrower));
        vm.prank(borrower);
        gap.setStrikes(_defaultStrikes());
    }

    function test_SetStrikesRejectsEmptyList() public {
        vm.expectRevert(GapMarket.BadStrikes.selector);
        gap.setStrikes(new int32[](0));
    }

    function test_SetStrikesRejectsMoreThanEight() public {
        int32[] memory s = new int32[](9);
        for (uint256 i; i < 9; ++i) {
            s[i] = int32(int256(i + 1));
        }

        vm.expectRevert(GapMarket.BadStrikes.selector);
        gap.setStrikes(s);
    }

    function test_SetStrikesAcceptsEight() public {
        int32[] memory s = new int32[](8);
        for (uint256 i; i < 8; ++i) {
            s[i] = int32(int256(i + 1));
        }
        gap.setStrikes(s);

        uint256 weekendId = gap.openWeekend(assetId);

        assertEq(gap.weekendSummary(weekendId).markets.length, 8);
    }

    function test_SetStrikesRejectsZero() public {
        int32[] memory s = new int32[](2);
        s[0] = -500;

        vm.expectRevert(GapMarket.BadStrikes.selector);
        gap.setStrikes(s);
    }

    function test_SetStrikesRejectsDuplicates() public {
        int32[] memory s = new int32[](3);
        s[0] = -500;
        s[1] = 200;
        s[2] = -500;

        vm.expectRevert(GapMarket.BadStrikes.selector);
        gap.setStrikes(s);
    }

    function test_OwnerSetsFeeUpToThreePercent() public {
        gap.setFeeBps(300);

        assertEq(gap.feeBps(), 300);
    }

    function test_FeeAboveThreePercentIsRejected() public {
        vm.expectRevert(GapMarket.BadFee.selector);
        gap.setFeeBps(301);
    }

    function test_OnlyOwnerSetsFee() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, borrower));
        vm.prank(borrower);
        gap.setFeeBps(0);
    }
}

contract GapMarketOpenTest is GapMarketBase {
    function test_StrangerCannotOpen() public {
        vm.expectRevert(GapMarket.NotKeeper.selector);
        vm.prank(borrower);
        gap.openWeekend(assetId);
    }

    function test_KeeperCanOpen() public {
        address bot = makeAddr("bot");
        gap.setKeeper(bot);

        vm.prank(bot);
        uint256 weekendId = gap.openWeekend(assetId);

        assertEq(gap.openWeekendOf(assetId), weekendId);
    }

    function test_OwnerCanStillOpenWhenAKeeperIsSet() public {
        gap.setKeeper(makeAddr("bot"));

        gap.openWeekend(assetId);

        assertEq(gap.openWeekendOf(assetId), 1);
    }

    function test_RotatingTheKeeperRemovesTheOldOne() public {
        address oldBot = makeAddr("oldBot");
        address newBot = makeAddr("newBot");
        gap.setKeeper(oldBot);
        gap.setKeeper(newBot);

        vm.expectRevert(GapMarket.NotKeeper.selector);
        vm.prank(oldBot);
        gap.openWeekend(assetId);

        vm.prank(newBot);
        gap.openWeekend(assetId);
        assertEq(gap.openWeekendOf(assetId), 1);
    }

    function test_SettingTheKeeperToZeroRemovesIt() public {
        address bot = makeAddr("bot");
        gap.setKeeper(bot);
        gap.setKeeper(address(0));

        vm.expectRevert(GapMarket.NotKeeper.selector);
        vm.prank(bot);
        gap.openWeekend(assetId);
    }

    function test_OpenRecordsFridayPriceRoundAndCloseTime() public {
        vm.expectEmit(address(gap));
        emit GapMarket.WeekendOpened(1, assetId, FRIDAY, CLOSE);
        uint256 weekendId = gap.openWeekend(assetId);

        GapMarket.Weekend memory w = gap.getWeekend(weekendId);
        assertEq(w.assetId, assetId);
        assertEq(w.refPrice, FRIDAY);
        assertEq(w.refRoundId, 1);
        assertEq(w.refUpdatedAt, FRIDAY_TIME);
        assertEq(w.closeTime, CLOSE);
        assertEq(uint8(w.status), uint8(GapMarket.Status.Open));
        assertEq(gap.openWeekendOf(assetId), weekendId);
    }

    function test_OpenCreatesOneMarketPerStrike() public {
        uint256 weekendId = gap.openWeekend(assetId);

        GapMarket.MarketSummary[] memory markets = gap.weekendSummary(weekendId).markets;
        int32[] memory strikes = _defaultStrikes();
        assertEq(markets.length, strikes.length);
        for (uint256 i; i < strikes.length; ++i) {
            assertEq(markets[i].strikeBps, strikes[i]);
            assertEq(gap.getMarket(markets[i].marketId).weekendId, weekendId);
        }
    }

    function test_ChangingStrikesDoesNotAffectAnOpenWeekend() public {
        uint256 weekendId = gap.openWeekend(assetId);
        int32[] memory s = new int32[](1);
        s[0] = -300;
        gap.setStrikes(s);

        assertEq(gap.weekendSummary(weekendId).markets.length, 5);
    }

    function test_CannotOpenTwice() public {
        gap.openWeekend(assetId);

        vm.expectRevert(GapMarket.AlreadyOpen.selector);
        gap.openWeekend(assetId);
    }

    function test_OpenRejectsZeroPrice() public {
        feed.pushPrice(0, block.timestamp);

        vm.expectRevert(GapMarket.BadPrice.selector);
        gap.openWeekend(assetId);
    }

    function test_OpenRejectsNegativePrice() public {
        feed.pushPrice(-1, block.timestamp);

        vm.expectRevert(GapMarket.BadPrice.selector);
        gap.openWeekend(assetId);
    }

    function test_OpenRejectsRoundWithoutTimestamp() public {
        feed.pushPrice(FRIDAY, 0);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.openWeekend(assetId);
    }

    function test_OpenRejectsUnknownAsset() public {
        vm.expectRevert(GapMarket.BadAsset.selector);
        gap.openWeekend(99);
    }

    function test_OpenRejectsWhenNoStrikesAreSet() public {
        GapMarket fresh = new GapMarket(IERC20(address(usdg)));
        uint256 id = fresh.addAsset(AggregatorV3Interface(address(feed)), "NVDA");

        vm.expectRevert(GapMarket.BadStrikes.selector);
        fresh.openWeekend(id);
    }
}

contract GapMarketSetTest is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
    }

    function test_MintTakesCollateralAndMintsBothTokens() public {
        vm.expectEmit(address(gap));
        emit GapMarket.SetMinted(marketId, underwriter, 100);
        _mint(underwriter, marketId, 100);

        assertEq(gap.balanceOf(underwriter, _yes(marketId)), 100);
        assertEq(gap.balanceOf(underwriter, _no(marketId)), 100);
        assertEq(usdg.balanceOf(underwriter), 10_000e6 - 100 * UNIT);
        assertEq(usdg.balanceOf(address(gap)), 100 * UNIT);
    }

    function test_BurnReturnsCollateral() public {
        _mint(underwriter, marketId, 100);

        vm.expectEmit(address(gap));
        emit GapMarket.SetBurned(marketId, underwriter, 40);
        vm.prank(underwriter);
        gap.burnSet(marketId, 40);

        assertEq(gap.balanceOf(underwriter, _yes(marketId)), 60);
        assertEq(gap.balanceOf(underwriter, _no(marketId)), 60);
        assertEq(usdg.balanceOf(underwriter), 10_000e6 - 60 * UNIT);
        assertEq(usdg.balanceOf(address(gap)), 60 * UNIT);
    }

    function test_BurnNeedsBothTokens() public {
        _mint(underwriter, marketId, 10);
        uint256 yesId = _yes(marketId);
        vm.prank(underwriter);
        gap.safeTransferFrom(underwriter, borrower, yesId, 10, "");

        vm.expectRevert();
        vm.prank(underwriter);
        gap.burnSet(marketId, 1);
    }

    function test_MintIsBlockedFromCloseTime() public {
        vm.warp(CLOSE);

        vm.expectRevert(GapMarket.TradingClosed.selector);
        _mint(underwriter, marketId, 1);
    }

    function test_MintIsAllowedOneSecondBeforeCloseTime() public {
        vm.warp(CLOSE - 1);

        _mint(underwriter, marketId, 1);

        assertEq(gap.balanceOf(underwriter, _yes(marketId)), 1);
    }

    function test_BurnIsAllowedAfterCloseWhileUnsettled() public {
        _mint(underwriter, marketId, 5);
        vm.warp(CLOSE + 1 days);

        vm.prank(underwriter);
        gap.burnSet(marketId, 5);

        assertEq(usdg.balanceOf(address(gap)), 0);
    }

    function test_MintAndBurnAreBlockedAfterSettlement() public {
        _mint(underwriter, marketId, 5);
        gap.settle(weekendId, _restartFeed(FRIDAY));

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        _mint(underwriter, marketId, 1);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        vm.prank(underwriter);
        gap.burnSet(marketId, 1);
    }

    function test_UnknownMarketIsRejected() public {
        vm.expectRevert(GapMarket.BadMarket.selector);
        _mint(underwriter, 999, 1);

        vm.expectRevert(GapMarket.BadMarket.selector);
        _mint(underwriter, 0, 1);
    }

    function test_MintCannotBeReenteredFromTheReceiveHook() public {
        ReentrantMinter attacker = new ReentrantMinter(gap, usdg);

        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        attacker.attack(marketId);
    }

    function test_LinkCoverOnlyEmitsAnEvent() public {
        _mint(borrower, marketId, 1);

        vm.expectEmit(address(gap));
        emit GapMarket.CoverLinked(borrower, marketId, bytes32("loan-1"));
        vm.prank(borrower);
        gap.linkCover(marketId, bytes32("loan-1"));
    }
}

contract GapMarketOfferTest is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;
    uint256 internal yesId;

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
        yesId = _yes(marketId);
        _mint(underwriter, marketId, 100);
    }

    function test_PostMovesTokensIntoTheContract() public {
        vm.expectEmit(address(gap));
        emit GapMarket.OfferPosted(1, underwriter, yesId, 60, 120_000);
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);

        GapMarket.Offer memory offer = gap.getOffer(offerId);
        assertEq(offer.maker, underwriter);
        assertEq(offer.tokenId, yesId);
        assertEq(offer.amount, 60);
        assertEq(offer.price, 120_000);
        assertTrue(offer.active);
        assertEq(gap.balanceOf(underwriter, yesId), 40);
        assertEq(gap.balanceOf(address(gap), yesId), 60);
    }

    function test_PostAcceptsTheLowestAndHighestPrice() public {
        _post(underwriter, yesId, 1, 1);
        _post(underwriter, yesId, 1, UNIT - 1);
    }

    function test_PostRejectsZeroPrice() public {
        vm.expectRevert(GapMarket.BadPrice.selector);
        _post(underwriter, yesId, 1, 0);
    }

    function test_PostRejectsPriceOfOneUnit() public {
        vm.expectRevert(GapMarket.BadPrice.selector);
        _post(underwriter, yesId, 1, UNIT);
    }

    function test_PostRejectsZeroAmount() public {
        vm.expectRevert(GapMarket.InsufficientAmount.selector);
        _post(underwriter, yesId, 0, 120_000);
    }

    function test_PostRejectsUnknownToken() public {
        vm.expectRevert(GapMarket.BadMarket.selector);
        _post(underwriter, 1998, 1, 120_000);
    }

    function test_PostNeedsTheTokens() public {
        vm.expectRevert();
        _post(borrower, yesId, 1, 120_000);
    }

    function test_PartialFillPaysMakerAndTreasury() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);
        uint256 makerBefore = usdg.balanceOf(underwriter);

        vm.expectEmit(address(gap));
        emit GapMarket.OfferFilled(offerId, borrower, 25, 120_000, 30_000);
        vm.prank(borrower);
        gap.fillOffer(offerId, 25);

        assertEq(usdg.balanceOf(borrower), 10_000e6 - 3 * UNIT);
        assertEq(usdg.balanceOf(treasury), 30_000);
        assertEq(usdg.balanceOf(underwriter) - makerBefore, 3 * UNIT - 30_000);
        assertEq(usdg.balanceOf(address(gap)), 100 * UNIT);
        assertEq(gap.balanceOf(borrower, yesId), 25);
        assertEq(gap.getOffer(offerId).amount, 35);
        assertTrue(gap.getOffer(offerId).active);
        assertEq(gap.lastPrice(yesId), 0); // 3 pUSDG is under the odds minimum
    }

    function test_FullFillClosesTheOffer() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);

        vm.prank(borrower);
        gap.fillOffer(offerId, 60);

        assertEq(gap.getOffer(offerId).amount, 0);
        assertFalse(gap.getOffer(offerId).active);
        assertEq(gap.balanceOf(address(gap), yesId), 0);

        vm.expectRevert(GapMarket.OfferNotActive.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, 1);
    }

    function test_FillWithZeroFee() public {
        gap.setFeeBps(0);
        uint256 offerId = _post(underwriter, yesId, 10, 120_000);

        vm.prank(borrower);
        gap.fillOffer(offerId, 10);

        assertEq(usdg.balanceOf(treasury), 0);
    }

    function test_FeeRoundsDown() public {
        uint256 offerId = _post(underwriter, yesId, 1, 199);

        vm.prank(borrower);
        gap.fillOffer(offerId, 1);

        assertEq(usdg.balanceOf(treasury), 1);
    }

    function test_FillRejectsMoreThanIsLeft() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);

        vm.expectRevert(GapMarket.InsufficientAmount.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, 61);
    }

    function test_ZeroFillCannotMoveTheOdds() public {
        uint256 offerId = _post(underwriter, yesId, 60, 990_000);

        vm.expectRevert(GapMarket.InsufficientAmount.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, 0);

        assertEq(gap.lastPrice(yesId), 0);
    }

    function test_FillRejectsUnknownOffer() public {
        vm.expectRevert(GapMarket.OfferNotActive.selector);
        vm.prank(borrower);
        gap.fillOffer(999, 1);
    }

    function test_CancelReturnsRemainingTokens() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);
        vm.prank(borrower);
        gap.fillOffer(offerId, 25);

        vm.expectEmit(address(gap));
        emit GapMarket.OfferCancelled(offerId, 35);
        vm.prank(underwriter);
        gap.cancelOffer(offerId);

        assertEq(gap.balanceOf(underwriter, yesId), 75);
        assertEq(gap.balanceOf(address(gap), yesId), 0);
        assertFalse(gap.getOffer(offerId).active);
    }

    function test_OnlyTheMakerCancels() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);

        vm.expectRevert(GapMarket.NotMaker.selector);
        vm.prank(borrower);
        gap.cancelOffer(offerId);
    }

    function test_CannotCancelTwice() public {
        uint256 offerId = _post(underwriter, yesId, 60, 120_000);
        vm.startPrank(underwriter);
        gap.cancelOffer(offerId);

        vm.expectRevert(GapMarket.OfferNotActive.selector);
        gap.cancelOffer(offerId);
        vm.stopPrank();
    }

    function test_PostAndFillAreBlockedFromCloseTime() public {
        uint256 offerId = _post(underwriter, yesId, 10, 120_000);
        vm.warp(CLOSE);

        vm.expectRevert(GapMarket.TradingClosed.selector);
        _post(underwriter, yesId, 1, 120_000);

        vm.expectRevert(GapMarket.TradingClosed.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, 1);
    }

    function test_CancelStillWorksAfterSettlement() public {
        uint256 offerId = _post(underwriter, yesId, 10, 120_000);
        gap.settle(weekendId, _restartFeed(FRIDAY));

        vm.prank(underwriter);
        gap.cancelOffer(offerId);

        assertEq(gap.balanceOf(underwriter, yesId), 100);
    }

    /// @dev Only possible with a mock feed that reports a future timestamp.
    function test_NoTradingOnASettledWeekendEvenBeforeCloseTime() public {
        uint256 offerId = _post(underwriter, yesId, 10, 120_000);
        feed.pushPrice(FRIDAY, CLOSE);
        gap.settle(weekendId, 2);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, 1);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        _post(underwriter, yesId, 1, 120_000);
    }

    function test_TokensCannotBeSentDirectlyToTheContract() public {
        vm.expectRevert();
        vm.prank(underwriter);
        gap.safeTransferFrom(underwriter, address(gap), yesId, 1, "");
    }

    function test_ImpliedOddsFollowTheLastYesTrade() public {
        assertEq(gap.impliedOdds(marketId), 0);
        uint256 offerId = _post(underwriter, yesId, 100, 120_000);
        vm.prank(borrower);
        gap.fillOffer(offerId, 90); // 10.8 pUSDG

        assertEq(gap.lastPrice(yesId), 120_000);
        assertEq(gap.impliedOdds(marketId), 1200);
        assertEq(gap.weekendSummary(weekendId).markets[1].oddsBps, 1200);
    }

    function test_ImpliedOddsRejectsUnknownMarket() public {
        vm.expectRevert(GapMarket.BadMarket.selector);
        gap.impliedOdds(999);
    }
}

contract GapMarketSettleTest is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
    }

    function test_SettlesWithTheFirstRoundAfterClose() public {
        uint80 roundId = _restartFeed(184e8);

        vm.expectEmit(address(gap));
        emit GapMarket.WeekendSettled(weekendId, 184e8, -800);
        vm.prank(borrower);
        gap.settle(weekendId, roundId);

        GapMarket.Weekend memory w = gap.getWeekend(weekendId);
        assertEq(w.settlePrice, 184e8);
        assertEq(w.settleRoundId, roundId);
        assertEq(w.gapBps, -800);
        assertEq(uint8(w.status), uint8(GapMarket.Status.Settled));
        assertEq(gap.openWeekendOf(assetId), 0);
    }

    function test_AcceptsARoundExactlyAtCloseTime() public {
        vm.warp(CLOSE);
        feed.pushPrice(FRIDAY, CLOSE);

        gap.settle(weekendId, 2);
    }

    function test_SkipsRoundsBeforeCloseTime() public {
        feed.pushPrice(150e8, CLOSE - 1);
        _restartFeed(210e8);

        vm.expectRevert(GapMarket.NotFirstRoundAfterClose.selector);
        gap.settle(weekendId, 2);

        gap.settle(weekendId, 3);
        assertEq(gap.getWeekend(weekendId).gapBps, 500);
    }

    function test_RejectsALaterRound() public {
        _restartFeed(184e8);
        feed.pushPrice(100e8, block.timestamp + 1 hours);

        vm.expectRevert(GapMarket.NotFirstRoundAfterClose.selector);
        gap.settle(weekendId, 3);
    }

    function test_RejectsTheReferenceRoundAndEarlier() public {
        _restartFeed(184e8);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 1);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 0);
    }

    function test_RejectsARoundThatDoesNotExist() public {
        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 50);
    }

    function test_RejectsZeroAnswer() public {
        uint80 roundId = _restartFeed(0);

        vm.expectRevert(GapMarket.BadPrice.selector);
        gap.settle(weekendId, roundId);
    }

    function test_RejectsNegativeAnswer() public {
        uint80 roundId = _restartFeed(-1);

        vm.expectRevert(GapMarket.BadPrice.selector);
        gap.settle(weekendId, roundId);
    }

    function test_GapUp() public {
        gap.settle(weekendId, _restartFeed(214e8));

        assertEq(gap.getWeekend(weekendId).gapBps, 700);
    }

    function test_GapZero() public {
        gap.settle(weekendId, _restartFeed(FRIDAY));

        assertEq(gap.getWeekend(weekendId).gapBps, 0);
    }

    function test_GapRoundsTowardZeroOnTheWayDown() public {
        // -4.99999999975% rounds to -499 bps, so "down 5%" does not pay.
        gap.settle(weekendId, _restartFeed(190e8 + 1));

        assertEq(gap.getWeekend(weekendId).gapBps, -499);
        assertFalse(gap.getMarket(marketId).yesWon);
    }

    function test_GapRoundsTowardZeroOnTheWayUp() public {
        gap.settle(weekendId, _restartFeed(210e8 - 1));

        assertEq(gap.getWeekend(weekendId).gapBps, 499);
        assertFalse(gap.getMarket(_marketAt(weekendId, 4)).yesWon);
    }

    function test_DownStrikeWinsExactlyOnTheStrike() public {
        gap.settle(weekendId, _restartFeed(190e8));

        _assertWinners([false, true, true, false, false]);
    }

    function test_UpStrikeWinsExactlyOnTheStrike() public {
        gap.settle(weekendId, _restartFeed(210e8));

        _assertWinners([false, false, false, true, true]);
    }

    function test_LargeDropWinsEveryDownStrike() public {
        gap.settle(weekendId, _restartFeed(160e8));

        _assertWinners([true, true, true, false, false]);
    }

    function test_SmallMoveWinsNothing() public {
        gap.settle(weekendId, _restartFeed(201e8));

        _assertWinners([false, false, false, false, false]);
    }

    function test_CannotSettleTwice() public {
        uint80 roundId = _restartFeed(184e8);
        gap.settle(weekendId, roundId);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.settle(weekendId, roundId);
    }

    function test_CannotSettleAnUnknownWeekend() public {
        uint80 roundId = _restartFeed(184e8);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.settle(99, roundId);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.settle(0, roundId);
    }

    function test_GapTooLargeForInt32Reverts() public {
        uint80 roundId = _restartFeed(FRIDAY * 1_000_000);

        vm.expectRevert(
            abi.encodeWithSelector(SafeCast.SafeCastOverflowedIntDowncast.selector, 32, int256(9_999_990_000))
        );
        gap.settle(weekendId, roundId);
    }

    function test_ANewWeekendCanOpenAfterSettlement() public {
        gap.settle(weekendId, _restartFeed(184e8));

        uint256 next = gap.openWeekend(assetId);

        assertEq(next, weekendId + 1);
        assertEq(gap.getWeekend(next).refPrice, 184e8);
    }

    function _assertWinners(bool[5] memory expected) internal view {
        for (uint256 i; i < 5; ++i) {
            assertEq(gap.getMarket(_marketAt(weekendId, i)).yesWon, expected[i]);
        }
    }
}

/// @dev Feeds whose round before the settlement round is missing, as at a Chainlink phase change.
contract GapMarketMissingRoundTest is GapMarketBase {
    GappyFeed internal gappy;
    uint256 internal weekendId;

    function setUp() public override {
        super.setUp();
        gappy = new GappyFeed();
        gappy.setRound(10, FRIDAY, FRIDAY_TIME);
        uint256 id = gap.addAsset(gappy, "GAP");
        weekendId = gap.openWeekend(id);
        vm.warp(CLOSE + 1 hours);
    }

    /// @dev A missing round reads as zeros here; it must not count as "before close".
    function test_CannotSettleWhenThePreviousRoundReadsAsZero() public {
        gappy.setRound(12, 100e8, block.timestamp);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 12);
    }

    function test_CannotSettleWhenThePreviousRoundReverts() public {
        gappy.setRevertWhenMissing(true);
        gappy.setRound(12, 100e8, block.timestamp);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 12);
    }

    function test_SettlesWhenThePreviousRoundExists() public {
        gappy.setRound(11, 190e8, block.timestamp);

        gap.settle(weekendId, 11);

        assertEq(gap.getWeekend(weekendId).gapBps, -500);
    }
}

contract GapMarketRedeemTest is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
        _mint(underwriter, marketId, 100);
        uint256 yesId = _yes(marketId);
        vm.prank(underwriter);
        gap.safeTransferFrom(underwriter, borrower, yesId, 100, "");
    }

    function test_WinnersGetOneUnitPerToken() public {
        gap.settle(weekendId, _restartFeed(184e8));
        uint256 yesId = _yes(marketId);

        vm.expectEmit(address(gap));
        emit GapMarket.Redeemed(borrower, yesId, 40, 40 * UNIT);
        vm.prank(borrower);
        gap.redeem(yesId, 40);

        assertEq(usdg.balanceOf(borrower), 10_000e6 + 40 * UNIT);
        assertEq(gap.balanceOf(borrower, yesId), 60);
        assertEq(usdg.balanceOf(address(gap)), 60 * UNIT);
    }

    function test_LosersGetNothing() public {
        gap.settle(weekendId, _restartFeed(184e8));
        uint256 noId = _no(marketId);
        uint256 before = usdg.balanceOf(underwriter);

        vm.prank(underwriter);
        gap.redeem(noId, 100);

        assertEq(usdg.balanceOf(underwriter), before);
        assertEq(gap.balanceOf(underwriter, noId), 0);
        assertEq(usdg.balanceOf(address(gap)), 100 * UNIT);
    }

    function test_NoTokensWinWhenTheStrikeIsMissed() public {
        gap.settle(weekendId, _restartFeed(FRIDAY));
        uint256 noId = _no(marketId);

        vm.prank(underwriter);
        gap.redeem(noId, 100);

        assertEq(usdg.balanceOf(underwriter), 10_000e6);
    }

    function test_CannotRedeemBeforeSettlement() public {
        uint256 yesId = _yes(marketId);

        vm.expectRevert(GapMarket.NotSettled.selector);
        vm.prank(borrower);
        gap.redeem(yesId, 1);
    }

    function test_CannotRedeemMoreThanHeld() public {
        gap.settle(weekendId, _restartFeed(184e8));
        uint256 yesId = _yes(marketId);

        vm.expectRevert();
        vm.prank(borrower);
        gap.redeem(yesId, 101);
    }

    function test_CannotRedeemAnUnknownToken() public {
        vm.expectRevert(GapMarket.BadMarket.selector);
        gap.redeem(1998, 1);
    }

    function test_VoidIsBlockedUpToTheDeadline() public {
        vm.warp(uint256(CLOSE) + 7 days);

        vm.expectRevert(GapMarket.TooEarlyToVoid.selector);
        gap.voidWeekend(weekendId);
    }

    function test_VoidPaysHalfPerToken() public {
        vm.warp(uint256(CLOSE) + 7 days + 1);
        vm.expectEmit(address(gap));
        emit GapMarket.WeekendVoided(weekendId);
        vm.prank(borrower);
        gap.voidWeekend(weekendId);

        assertEq(uint8(gap.getWeekend(weekendId).status), uint8(GapMarket.Status.Voided));
        assertEq(gap.openWeekendOf(assetId), 0);

        uint256 yesId = _yes(marketId);
        uint256 noId = _no(marketId);
        vm.prank(borrower);
        gap.redeem(yesId, 100);
        vm.prank(underwriter);
        gap.redeem(noId, 100);

        assertEq(usdg.balanceOf(borrower), 10_000e6 + 50 * UNIT);
        assertEq(usdg.balanceOf(underwriter), 10_000e6 - 50 * UNIT);
        assertEq(usdg.balanceOf(address(gap)), 0);
    }

    function test_CannotVoidAtSevenDaysWhenTheFeedHasRestarted() public {
        _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 7 days + 1);

        vm.expectRevert(GapMarket.TooEarlyToVoid.selector);
        gap.voidWeekend(weekendId);
    }

    function test_ARoundExactlyAtCloseBlocksTheSevenDayVoid() public {
        feed.pushPrice(184e8, CLOSE);
        vm.warp(uint256(CLOSE) + 7 days + 1);

        vm.expectRevert(GapMarket.TooEarlyToVoid.selector);
        gap.voidWeekend(weekendId);
    }

    function test_AnUpdateBeforeCloseDoesNotBlockTheSevenDayVoid() public {
        feed.pushPrice(184e8, CLOSE - 1);
        vm.warp(uint256(CLOSE) + 7 days + 1);

        gap.voidWeekend(weekendId);

        assertEq(uint8(gap.getWeekend(weekendId).status), uint8(GapMarket.Status.Voided));
    }

    function test_AValidResultCanStillSettleAfterSevenDays() public {
        uint80 roundId = _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 10 days);

        gap.settle(weekendId, roundId);

        assertEq(gap.getWeekend(weekendId).gapBps, -800);
    }

    function test_ForceVoidIsBlockedUpToFourteenDays() public {
        _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 14 days);

        vm.expectRevert(GapMarket.TooEarlyToVoid.selector);
        gap.voidWeekend(weekendId);
    }

    function test_ForceVoidAfterFourteenDaysEvenWithFeedUpdates() public {
        _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 14 days + 1);

        vm.prank(borrower);
        gap.voidWeekend(weekendId);

        assertEq(uint8(gap.getWeekend(weekendId).status), uint8(GapMarket.Status.Voided));
    }

    function test_ABrokenFeedCannotBlockTheForceVoid() public {
        vm.mockCallRevert(address(feed), abi.encodeWithSelector(feed.latestRoundData.selector), "feed down");
        vm.warp(uint256(CLOSE) + 14 days + 1);

        gap.voidWeekend(weekendId);

        assertEq(uint8(gap.getWeekend(weekendId).status), uint8(GapMarket.Status.Voided));
    }

    function test_CannotSettleAfterVoid() public {
        uint80 roundId = _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 14 days + 1);
        gap.voidWeekend(weekendId);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.settle(weekendId, roundId);
    }

    function test_CannotVoidAfterSettlement() public {
        gap.settle(weekendId, _restartFeed(184e8));
        vm.warp(uint256(CLOSE) + 7 days + 1);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.voidWeekend(weekendId);
    }

    function test_CannotVoidAnUnknownWeekend() public {
        vm.warp(uint256(CLOSE) + 30 days);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.voidWeekend(99);

        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.voidWeekend(0);
    }

    function test_WeekendSummaryReportsTheResult() public {
        gap.settle(weekendId, _restartFeed(184e8));

        GapMarket.WeekendSummary memory s = gap.weekendSummary(weekendId);

        assertEq(s.assetId, assetId);
        assertEq(s.symbol, "NVDA");
        assertEq(s.refPrice, FRIDAY);
        assertEq(s.settlePrice, 184e8);
        assertEq(s.closeTime, CLOSE);
        assertEq(uint8(s.status), uint8(GapMarket.Status.Settled));
        assertEq(s.gapBps, -800);
        assertTrue(s.markets[1].yesWon);
    }

    function test_WeekendSummaryRejectsUnknownWeekend() public {
        vm.expectRevert(GapMarket.WeekendNotOpen.selector);
        gap.weekendSummary(99);
    }
}

contract GapMarketFuzzTest is GapMarketBase {
    int256 internal constant BPS = 10_000;

    function testFuzz_WinnerRuleMatchesReference(uint256 ref, uint256 settlement, uint256 down, uint256 up) public {
        int256 refPrice = int256(bound(ref, 1, 1e14));
        // Up to 1000 times the reference, so the gap always fits in int32.
        int256 settlePrice = int256(bound(settlement, 1, uint256(refPrice) * 1000));
        int32 downStrike = -int32(int256(bound(down, 1, 10_000)));
        int32 upStrike = int32(int256(bound(up, 1, 100_000)));

        _assertWinnerRule(refPrice, settlePrice, downStrike, upStrike);
    }

    /// @dev Random prices rarely land near a strike, so aim within a few ticks of each one.
    function testFuzz_WinnerRuleAroundTheStrike(uint256 ref, uint256 strikeSize, int256 nudge, bool upward) public {
        int256 refPrice = int256(bound(ref, 10_000, 1e14));
        int32 size = int32(int256(bound(strikeSize, 1, 9_000)));
        nudge = bound(nudge, -3, 3);
        int256 strike = upward ? int256(size) : -int256(size);
        int256 settlePrice = refPrice * (BPS + strike) / BPS + nudge;
        vm.assume(settlePrice > 0);

        _assertWinnerRule(refPrice, settlePrice, -size, size);
    }

    function testFuzz_OnlyTheFirstRoundAfterCloseSettles(uint256 seed, uint256 count) public {
        (uint256 weekendId,) = _open();
        count = bound(count, 1, 8);

        // Rounds 2 onward, in time order, spread on both sides of the close.
        uint256 time = FRIDAY_TIME;
        uint80 first;
        for (uint256 i; i < count; ++i) {
            time += bound(uint256(keccak256(abi.encode(seed, i))), 1, 20 hours);
            feed.pushPrice(FRIDAY, time);
            if (first == 0 && time >= CLOSE) first = feed.latestRoundId();
        }
        vm.warp(time);

        for (uint80 roundId; roundId <= feed.latestRoundId() + 1; ++roundId) {
            if (first != 0 && roundId == first) continue;
            try gap.settle(weekendId, roundId) {
                fail("a wrong round settled the weekend");
            } catch {}
        }

        if (first != 0) {
            gap.settle(weekendId, first);
            assertEq(gap.getWeekend(weekendId).settleRoundId, first);
        }
    }

    function testFuzz_FillSplitsThePaymentExactly(uint256 amount, uint256 price, uint256 fee) public {
        (, uint256 marketId) = _open();
        amount = bound(amount, 1, 5_000);
        price = bound(price, 1, UNIT - 1);
        gap.setFeeBps(uint16(bound(fee, 0, 300)));
        _mint(underwriter, marketId, amount);
        uint256 offerId = _post(underwriter, _yes(marketId), amount, price);
        uint256 makerBefore = usdg.balanceOf(underwriter);

        vm.prank(borrower);
        gap.fillOffer(offerId, amount);

        uint256 cost = amount * price;
        uint256 expectedFee = cost * gap.feeBps() / 10_000;
        assertEq(usdg.balanceOf(treasury), expectedFee);
        assertEq(usdg.balanceOf(underwriter) - makerBefore, cost - expectedFee);
        assertEq(10_000e6 - usdg.balanceOf(borrower), cost);
        assertEq(usdg.balanceOf(address(gap)), amount * UNIT);
    }

    /// @dev The reference compares `move * 10000` with `strike * refPrice`, with no division,
    ///      so it does not share the contract's rounding step.
    function _assertWinnerRule(int256 refPrice, int256 settlePrice, int32 downStrike, int32 upStrike) internal {
        int32[] memory strikes = new int32[](2);
        strikes[0] = downStrike;
        strikes[1] = upStrike;
        gap.setStrikes(strikes);
        feed.pushPrice(refPrice, FRIDAY_TIME);
        uint256 weekendId = gap.openWeekend(assetId);

        gap.settle(weekendId, _restartFeed(settlePrice));

        int256 scaledMove = (settlePrice - refPrice) * BPS;
        assertEq(gap.getMarket(_marketAt(weekendId, 0)).yesWon, scaledMove <= downStrike * refPrice, "down strike");
        assertEq(gap.getMarket(_marketAt(weekendId, 1)).yesWon, scaledMove >= upStrike * refPrice, "up strike");

        // The stored gap is the exact move rounded toward zero.
        int256 gapBps = gap.getWeekend(weekendId).gapBps;
        int256 remainder = scaledMove - gapBps * refPrice;
        assertLt(remainder < 0 ? -remainder : remainder, refPrice);
        assertTrue(remainder == 0 || (remainder > 0) == (scaledMove > 0));
    }
}

contract GapMarketScenarioTest is GapMarketBase {
    function test_FullWeekend() public {
        // Open.
        address bot = makeAddr("bot");
        gap.setKeeper(bot);
        vm.prank(bot);
        uint256 weekendId = gap.openWeekend(assetId);
        uint256 marketId = _marketAt(weekendId, 1); // down 5%
        uint256 yesId = _yes(marketId);
        uint256 noId = _no(marketId);

        // The underwriter deposits 500 pUSDG and offers the YES tokens at 12%.
        _mint(underwriter, marketId, 500);
        uint256 offerId = _post(underwriter, yesId, 500, 120_000);

        // The borrower buys "Down 5%".
        vm.prank(borrower);
        gap.fillOffer(offerId, 500);
        assertEq(gap.impliedOdds(marketId), 1200);
        assertEq(usdg.balanceOf(borrower), 10_000e6 - 60e6);
        assertEq(usdg.balanceOf(underwriter), 10_000e6 - 500e6 + 59_400_000);
        assertEq(usdg.balanceOf(treasury), 600_000);

        // The feed restarts 8% lower and anyone settles.
        uint80 roundId = _restartFeed(184e8);
        vm.prank(makeAddr("passerby"));
        gap.settle(weekendId, roundId);
        assertEq(gap.getWeekend(weekendId).gapBps, -800);

        // The borrower redeems 1 pUSDG per token.
        vm.prank(borrower);
        gap.redeem(yesId, 500);
        assertEq(usdg.balanceOf(borrower), 10_000e6 - 60e6 + 500e6);

        // The underwriter's NO tokens pay nothing.
        uint256 beforeRedeem = usdg.balanceOf(underwriter);
        vm.prank(underwriter);
        gap.redeem(noId, 500);
        assertEq(usdg.balanceOf(underwriter), beforeRedeem);

        assertEq(usdg.balanceOf(address(gap)), 0);
        assertEq(gap.balanceOf(borrower, yesId), 0);
        assertEq(gap.balanceOf(underwriter, noId), 0);
    }
}
