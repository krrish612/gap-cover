// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {AggregatorV3Interface} from "../contracts/interfaces/AggregatorV3Interface.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";

/// @dev Names of the counters in `GapMarketHandler.ran`.
function flowKey(string memory flow) pure returns (bytes32 key) {
    assembly ("memory-safe") {
        key := mload(add(flow, 32))
    }
}

/// @dev Drives `GapMarket` through random but valid flows and keeps its own books.
///      Valid calls are made directly, so an unexpected revert fails the run.
///      Calls that must be refused are wrapped in `try` and counted if they succeed.
///      Outcome tokens only ever move between the actors and the market contract.
contract GapMarketHandler is Test {
    uint256 internal constant UNIT = 1e6;
    uint256 internal constant ACTOR_COUNT = 4;
    uint256 internal constant FUNDING = 1_000_000e6;

    GapMarket public immutable gap;
    MockUSDG public immutable usdg;
    MockPriceFeed[2] public feeds;
    address[] public actors;
    uint256 public currentTime = 1_000_000;

    // Books kept independently of the contract.
    uint256 public deposited;
    uint256 public paidOut;
    uint256 public feesCharged;
    mapping(address => uint256) public expectedBalance;
    mapping(uint256 weekendId => GapMarket.Status) public recordedStatus;
    mapping(uint256 weekendId => int256) public recordedSettlePrice;
    mapping(uint256 offerId => uint256) public feeAtPosting;
    mapping(uint256 tokenId => uint256) public expectedLastPrice;
    uint256 public forbiddenSuccesses;

    /// @notice How often each flow actually ran.
    mapping(bytes32 flow => uint256) public ran;

    modifier atCurrentTime() {
        vm.warp(currentTime);
        _;
    }

    constructor(GapMarket gap_, MockUSDG usdg_) {
        gap = gap_;
        usdg = usdg_;
        feeds[0] = new MockPriceFeed("NVDA / USD");
        feeds[1] = new MockPriceFeed("AAPL / USD");

        for (uint256 i; i < ACTOR_COUNT; ++i) {
            address actor = makeAddr(string.concat("actor", vm.toString(i)));
            actors.push(actor);
            vm.startPrank(actor);
            for (uint256 j; j < FUNDING / 10_000e6; ++j) {
                usdg.faucet(10_000e6);
            }
            usdg.approve(address(gap), type(uint256).max);
            vm.stopPrank();
            expectedBalance[actor] = FUNDING;
        }
    }

    // ---------------------------------------------------------------- time and prices

    function advanceTime(uint256 step) external atCurrentTime {
        currentTime += bound(step, 1 minutes, 2 hours);
    }

    /// @dev Long waits reach the void deadlines. Gated so most weekends get some trading.
    function waitDays(uint256 gate, uint256 step) external atCurrentTime {
        if (gate % 4 != 0) return;
        currentTime += bound(step, 1 days, 8 days);
    }

    /// @dev A feed update at the current time, before or after the close.
    function updateFeed(uint256 assetSeed, uint256 price) external atCurrentTime {
        _feed(_assetId(assetSeed)).pushPrice(_price(price), currentTime);
    }

    /// @dev Jumps past the close and publishes a price. Jumping is gated, because each
    ///      jump ends trading for every open weekend.
    function restartFeed(uint256 assetSeed, uint256 delay, uint256 price) external atCurrentTime {
        uint256 assetId = _assetId(assetSeed);
        uint256 weekendId = gap.openWeekendOf(assetId);
        if (weekendId == 0) return;
        uint256 closeTime = gap.getWeekend(weekendId).closeTime;
        if (currentTime < closeTime) {
            if (delay % 4 != 0) return;
            currentTime = closeTime + bound(delay, 0, 1 days);
        }
        vm.warp(currentTime);
        _feed(assetId).pushPrice(_price(price), currentTime);
    }

    // ---------------------------------------------------------------- weekends

    function openWeekend(uint256 assetSeed, uint256 price) external atCurrentTime {
        uint256 assetId = _assetId(assetSeed);
        if (gap.openWeekendOf(assetId) != 0) return;
        _feed(assetId).pushPrice(_price(price), currentTime);

        gap.openWeekend(assetId); // the handler is the keeper
        ran["open"]++;
    }

    function settle(uint256 assetSeed, uint256 actorSeed) external atCurrentTime {
        uint256 assetId = _assetId(assetSeed);
        uint256 weekendId = gap.openWeekendOf(assetId);
        if (weekendId == 0) return;
        uint80 roundId = _firstRoundAfterClose(assetId, weekendId);
        if (roundId == 0) return;
        (, int256 price,,,) = _feed(assetId).getRoundData(roundId);

        vm.prank(_actor(actorSeed));
        gap.settle(weekendId, roundId);

        recordedStatus[weekendId] = GapMarket.Status.Settled;
        recordedSettlePrice[weekendId] = price;
        ran["settle"]++;
    }

    function settleWrongRound(uint256 assetSeed, uint256 roundSeed) external atCurrentTime {
        uint256 assetId = _assetId(assetSeed);
        uint256 weekendId = gap.openWeekendOf(assetId);
        if (weekendId == 0) return;
        uint80 roundId = uint80(bound(roundSeed, 0, uint256(_feed(assetId).latestRoundId()) + 1));
        uint80 correct = _firstRoundAfterClose(assetId, weekendId);
        if (correct != 0 && roundId == correct) return;

        try gap.settle(weekendId, roundId) {
            forbiddenSuccesses++;
        } catch {
            ran["wrongRound"]++;
        }
    }

    function voidWeekend(uint256 assetSeed, uint256 actorSeed) external atCurrentTime {
        uint256 assetId = _assetId(assetSeed);
        uint256 weekendId = gap.openWeekendOf(assetId);
        if (weekendId == 0) return;
        uint256 closeTime = gap.getWeekend(weekendId).closeTime;
        (,,, uint256 latestUpdate,) = _feed(assetId).latestRoundData();
        bool quiet = currentTime > closeTime + 7 days && latestUpdate < closeTime;
        bool forced = currentTime > closeTime + 14 days;

        vm.prank(_actor(actorSeed));
        if (quiet || forced) {
            gap.voidWeekend(weekendId);
            recordedStatus[weekendId] = GapMarket.Status.Voided;
            ran[forced ? bytes32("forcedVoid") : bytes32("quietVoid")]++;
        } else {
            try gap.voidWeekend(weekendId) {
                forbiddenSuccesses++;
            } catch {
                ran["earlyVoid"]++;
            }
        }
    }

    function touchFinishedWeekend(uint256 weekendSeed, uint80 roundId) external atCurrentTime {
        uint256 count = gap.weekendCount();
        if (count == 0) return;
        uint256 weekendId = bound(weekendSeed, 1, count);
        if (recordedStatus[weekendId] == GapMarket.Status.Open) return;

        try gap.settle(weekendId, roundId) {
            forbiddenSuccesses++;
        } catch {}
        try gap.voidWeekend(weekendId) {
            forbiddenSuccesses++;
        } catch {}
        ran["touchFinished"]++;
    }

    // ---------------------------------------------------------------- sets and offers

    function mintSet(uint256 actorSeed, uint256 marketSeed, uint256 amount) external atCurrentTime {
        uint256 marketId = _findTradableMarket(marketSeed);
        if (marketId == 0) return;
        address actor = _actor(actorSeed);
        amount = bound(amount, 1, 1_000);

        vm.prank(actor);
        gap.mintSet(marketId, amount);

        deposited += amount * UNIT;
        expectedBalance[actor] -= amount * UNIT;
        ran["mint"]++;
    }

    function burnSet(uint256 actorSeed, uint256 marketSeed, uint256 amount) external atCurrentTime {
        uint256 count = gap.marketCount();
        for (uint256 i; i < count * ACTOR_COUNT; ++i) {
            uint256 marketId = _wrap(marketSeed, i / ACTOR_COUNT, count) + 1;
            if (!_isOpen(marketId)) continue;
            address actor = actors[_wrap(actorSeed, i, ACTOR_COUNT)];
            uint256 yes = gap.balanceOf(actor, marketId * 2);
            uint256 no = gap.balanceOf(actor, marketId * 2 + 1);
            uint256 pairs = yes < no ? yes : no;
            if (pairs == 0) continue;
            amount = bound(amount, 1, pairs);

            vm.prank(actor);
            gap.burnSet(marketId, amount);

            paidOut += amount * UNIT;
            expectedBalance[actor] += amount * UNIT;
            ran["burn"]++;
            return;
        }
    }

    function postOffer(uint256 actorSeed, uint256 tokenSeed, uint256 amount, uint256 price) external atCurrentTime {
        (uint256 tokenId, address actor) = _findHeldToken(actorSeed, tokenSeed, true);
        if (tokenId == 0) return;
        uint256 balance = gap.balanceOf(actor, tokenId);
        // Half of the offers sell the whole balance, so fills large enough to set the odds are common.
        amount = amount % 2 == 1 ? balance : bound(amount, 1, balance);
        price = bound(price, 1, UNIT - 1);

        uint256 currentFee = gap.feeBps();

        vm.prank(actor);
        uint256 offerId = gap.postOffer(tokenId, amount, price);

        feeAtPosting[offerId] = currentFee;
        ran["post"]++;
    }

    function fillOffer(uint256 actorSeed, uint256 offerSeed, uint256 amount) external atCurrentTime {
        uint256 offerId = _findOffer(offerSeed, true);
        if (offerId == 0) return;
        GapMarket.Offer memory offer = gap.getOffer(offerId);
        address buyer = _actor(actorSeed);
        amount = amount % 2 == 1 ? offer.amount : bound(amount, 1, offer.amount);
        uint256 cost = amount * offer.price;
        uint256 fee = cost * feeAtPosting[offerId] / 10_000;

        vm.prank(buyer);
        gap.fillOffer(offerId, amount);

        expectedBalance[buyer] -= cost;
        expectedBalance[offer.maker] += cost - fee;
        feesCharged += fee;
        if (cost >= 10e6) {
            expectedLastPrice[offer.tokenId] = offer.price;
            ran["oddsFill"]++;
        }
        ran["fill"]++;
    }

    function cancelOffer(uint256 offerSeed) external atCurrentTime {
        uint256 offerId = _findOffer(offerSeed, false);
        if (offerId == 0) return;
        address maker = gap.getOffer(offerId).maker;

        vm.prank(maker);
        gap.cancelOffer(offerId);
        ran["cancel"]++;
    }

    function transferTokens(uint256 actorSeed, uint256 toSeed, uint256 tokenSeed, uint256 amount)
        external
        atCurrentTime
    {
        (uint256 tokenId, address from) = _findHeldToken(actorSeed, tokenSeed, false);
        if (tokenId == 0) return;
        amount = bound(amount, 1, gap.balanceOf(from, tokenId));
        address to = _actor(toSeed);

        vm.prank(from);
        gap.safeTransferFrom(from, to, tokenId, amount, "");
        ran["transfer"]++;
    }

    function setFee(uint256 fee) external atCurrentTime {
        address owner = gap.owner();
        uint16 newFee = uint16(bound(fee, 0, 300));

        vm.prank(owner);
        gap.setFeeBps(newFee);
    }

    function redeem(uint256 actorSeed, uint256 tokenSeed, uint256 amount) external atCurrentTime {
        uint256 count = gap.marketCount();
        if (count == 0) return;
        for (uint256 i; i < count * 2; ++i) {
            uint256 tokenId = _wrap(tokenSeed, i, count * 2) + 2;
            if (_isOpen(tokenId / 2)) continue;
            address actor = _findHolder(actorSeed, tokenId);
            if (actor == address(0)) continue;
            amount = bound(amount, 1, gap.balanceOf(actor, tokenId));
            uint256 payout = amount * valueOf(tokenId);

            vm.prank(actor);
            gap.redeem(tokenId, amount);

            paidOut += payout;
            expectedBalance[actor] += payout;
            ran["redeem"]++;
            return;
        }
    }

    // ---------------------------------------------------------------- reference model

    /// @notice What one token is worth, worked out from the recorded prices.
    ///         An open weekend is owed per pair, so only its YES side carries the value.
    function valueOf(uint256 tokenId) public view returns (uint256) {
        uint256 weekendId = gap.getMarket(tokenId / 2).weekendId;
        GapMarket.Status status = recordedStatus[weekendId];
        bool isYes = tokenId % 2 == 0;
        if (status == GapMarket.Status.Open) return isYes ? UNIT : 0;
        if (status == GapMarket.Status.Voided) return UNIT / 2;
        return isYes == yesShouldWin(tokenId / 2) ? UNIT : 0;
    }

    function yesShouldWin(uint256 marketId) public view returns (bool) {
        GapMarket.Market memory market = gap.getMarket(marketId);
        int256 refPrice = gap.getWeekend(market.weekendId).refPrice;
        int256 scaledMove = (recordedSettlePrice[market.weekendId] - refPrice) * 10_000;
        int256 scaledStrike = market.strikeBps * refPrice;
        return market.strikeBps < 0 ? scaledMove <= scaledStrike : scaledMove >= scaledStrike;
    }

    function actorCount() external pure returns (uint256) {
        return ACTOR_COUNT;
    }

    // ---------------------------------------------------------------- helpers

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % ACTOR_COUNT];
    }

    function _assetId(uint256 seed) internal pure returns (uint256) {
        return seed % 2 + 1;
    }

    function _feed(uint256 assetId) internal view returns (MockPriceFeed) {
        return feeds[assetId - 1];
    }

    /// @dev 180 to 220 in steps of 10, so moves of exactly 5% and 10% happen often.
    function _price(uint256 seed) internal pure returns (int256) {
        return int256(bound(seed, 18, 22)) * 10e8;
    }

    function _wrap(uint256 seed, uint256 offset, uint256 length) internal pure returns (uint256) {
        return (seed % length + offset) % length;
    }

    function _isOpen(uint256 marketId) internal view returns (bool) {
        return recordedStatus[gap.getMarket(marketId).weekendId] == GapMarket.Status.Open;
    }

    function _isTradable(uint256 marketId) internal view returns (bool) {
        return _isOpen(marketId) && currentTime < gap.getWeekend(gap.getMarket(marketId).weekendId).closeTime;
    }

    function _findTradableMarket(uint256 seed) internal view returns (uint256) {
        uint256 count = gap.marketCount();
        for (uint256 i; i < count; ++i) {
            uint256 marketId = _wrap(seed, i, count) + 1;
            if (_isTradable(marketId)) return marketId;
        }
        return 0;
    }

    function _findHolder(uint256 seed, uint256 tokenId) internal view returns (address) {
        for (uint256 i; i < ACTOR_COUNT; ++i) {
            address actor = actors[_wrap(seed, i, ACTOR_COUNT)];
            if (gap.balanceOf(actor, tokenId) != 0) return actor;
        }
        return address(0);
    }

    /// @dev A token that some actor holds, starting the search at `tokenSeed`. 0 if none.
    function _findHeldToken(uint256 actorSeed, uint256 tokenSeed, bool mustBeTradable)
        internal
        view
        returns (uint256, address)
    {
        uint256 tokens = gap.marketCount() * 2;
        for (uint256 i; i < tokens; ++i) {
            uint256 tokenId = _wrap(tokenSeed, i, tokens) + 2;
            if (mustBeTradable && !_isTradable(tokenId / 2)) continue;
            address actor = _findHolder(actorSeed, tokenId);
            if (actor != address(0)) return (tokenId, actor);
        }
        return (0, address(0));
    }

    function _findOffer(uint256 seed, bool mustBeTradable) internal view returns (uint256) {
        uint256 count = gap.offerCount();
        for (uint256 i; i < count; ++i) {
            uint256 offerId = _wrap(seed, i, count) + 1;
            GapMarket.Offer memory offer = gap.getOffer(offerId);
            if (offer.active && (!mustBeTradable || _isTradable(offer.tokenId / 2))) return offerId;
        }
        return 0;
    }

    function _firstRoundAfterClose(uint256 assetId, uint256 weekendId) internal view returns (uint80) {
        GapMarket.Weekend memory weekend = gap.getWeekend(weekendId);
        MockPriceFeed feed = _feed(assetId);
        uint80 latest = feed.latestRoundId();
        for (uint80 id = weekend.refRoundId + 1; id <= latest; ++id) {
            (,,, uint256 updatedAt,) = feed.getRoundData(id);
            if (updatedAt >= weekend.closeTime) return id;
        }
        return 0;
    }
}

abstract contract GapMarketInvariantBase is Test {
    MockUSDG internal usdg;
    GapMarket internal gap;
    GapMarketHandler internal handler;

    function setUp() public virtual {
        vm.warp(1_000_000);
        usdg = new MockUSDG();
        gap = new GapMarket(IERC20(address(usdg)));
        handler = new GapMarketHandler(gap, usdg);
        gap.addAsset(AggregatorV3Interface(address(handler.feeds(0))), "NVDA");
        gap.addAsset(AggregatorV3Interface(address(handler.feeds(1))), "AAPL");
        int32[] memory strikes = new int32[](2);
        strikes[0] = -500;
        strikes[1] = 500;
        gap.setStrikes(strikes);
        gap.setKeeper(address(handler));
    }

    /// @dev Token supply across every holder the handler can create, including escrow.
    function _supply(uint256 tokenId) internal view returns (uint256 total) {
        total = gap.balanceOf(address(gap), tokenId);
        for (uint256 i; i < handler.actorCount(); ++i) {
            total += gap.balanceOf(handler.actors(i), tokenId);
        }
    }

    /// @dev open YES * UNIT + settled unredeemed winners * UNIT
    ///      + voided unredeemed (YES + NO) * UNIT / 2
    function _owed() internal view returns (uint256 total) {
        uint256 lastTokenId = gap.marketCount() * 2 + 1;
        for (uint256 tokenId = 2; tokenId <= lastTokenId; ++tokenId) {
            total += _supply(tokenId) * handler.valueOf(tokenId);
        }
    }
}

contract GapMarketInvariantTest is GapMarketInvariantBase {
    function setUp() public override {
        super.setUp();

        bytes4[] memory selectors = new bytes4[](17);
        selectors[0] = GapMarketHandler.advanceTime.selector;
        selectors[1] = GapMarketHandler.waitDays.selector;
        selectors[2] = GapMarketHandler.updateFeed.selector;
        selectors[3] = GapMarketHandler.restartFeed.selector;
        selectors[4] = GapMarketHandler.openWeekend.selector;
        selectors[5] = GapMarketHandler.settle.selector;
        selectors[6] = GapMarketHandler.settleWrongRound.selector;
        selectors[7] = GapMarketHandler.voidWeekend.selector;
        selectors[8] = GapMarketHandler.touchFinishedWeekend.selector;
        selectors[9] = GapMarketHandler.mintSet.selector;
        selectors[10] = GapMarketHandler.burnSet.selector;
        selectors[11] = GapMarketHandler.postOffer.selector;
        selectors[12] = GapMarketHandler.fillOffer.selector;
        selectors[13] = GapMarketHandler.cancelOffer.selector;
        selectors[14] = GapMarketHandler.transferTokens.selector;
        selectors[15] = GapMarketHandler.setFee.selector;
        selectors[16] = GapMarketHandler.redeem.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    /// @notice Invariant 1, with exact equality.
    function invariant_CollateralEqualsExactlyWhatIsOwed() public view {
        assertEq(usdg.balanceOf(address(gap)), _owed());
    }

    /// @notice Invariant 2.
    function invariant_OpenMarketsHaveEqualYesAndNoSupply() public view {
        uint256 count = gap.marketCount();
        for (uint256 marketId = 1; marketId <= count; ++marketId) {
            if (handler.recordedStatus(gap.getMarket(marketId).weekendId) != GapMarket.Status.Open) continue;
            assertEq(_supply(marketId * 2), _supply(marketId * 2 + 1));
        }
    }

    function invariant_EscrowEqualsTheActiveOffers() public view {
        uint256[] memory offered = new uint256[](gap.marketCount() * 2 + 2);
        uint256 count = gap.offerCount();
        for (uint256 offerId = 1; offerId <= count; ++offerId) {
            GapMarket.Offer memory offer = gap.getOffer(offerId);
            assertEq(offer.active, offer.amount != 0, "active offers hold tokens, closed ones none");
            offered[offer.tokenId] += offer.amount;
        }
        for (uint256 tokenId = 2; tokenId < offered.length; ++tokenId) {
            assertEq(gap.balanceOf(address(gap), tokenId), offered[tokenId]);
        }
    }

    /// @notice Invariant 3.
    function invariant_PaidOutNeverExceedsDeposited() public view {
        assertLe(handler.paidOut(), handler.deposited());
        assertEq(usdg.balanceOf(address(gap)), handler.deposited() - handler.paidOut());
    }

    function invariant_EveryPaymentReachesTheRightAccount() public view {
        assertEq(usdg.balanceOf(gap.treasury()), handler.feesCharged());
        for (uint256 i; i < handler.actorCount(); ++i) {
            address actor = handler.actors(i);
            assertEq(usdg.balanceOf(actor), handler.expectedBalance(actor));
        }
    }

    /// @notice Invariant 4, and the stored winners match the reference rule.
    function invariant_FinishedWeekendsNeverChange() public view {
        uint256 weekends = gap.weekendCount();
        for (uint256 weekendId = 1; weekendId <= weekends; ++weekendId) {
            GapMarket.Weekend memory weekend = gap.getWeekend(weekendId);
            assertEq(uint8(weekend.status), uint8(handler.recordedStatus(weekendId)));
            assertEq(weekend.settlePrice, handler.recordedSettlePrice(weekendId));
        }
        uint256 count = gap.marketCount();
        for (uint256 marketId = 1; marketId <= count; ++marketId) {
            if (handler.recordedStatus(gap.getMarket(marketId).weekendId) != GapMarket.Status.Settled) continue;
            assertEq(gap.getMarket(marketId).yesWon, handler.yesShouldWin(marketId));
        }
    }

    /// @notice Only fills worth at least 10 pUSDG move the last price.
    function invariant_OnlyQualifyingFillsMoveTheOdds() public view {
        uint256 lastTokenId = gap.marketCount() * 2 + 1;
        for (uint256 tokenId = 2; tokenId <= lastTokenId; ++tokenId) {
            assertEq(gap.lastPrice(tokenId), handler.expectedLastPrice(tokenId));
        }
    }

    function invariant_NoRefusedCallEverSucceeds() public view {
        assertEq(handler.forbiddenSuccesses(), 0);
    }

    /// @dev Shows how often each flow ran in the last run (`forge test -vv`).
    function afterInvariant() public view {
        string[15] memory flows = [
            "open",
            "mint",
            "burn",
            "post",
            "fill",
            "oddsFill",
            "cancel",
            "transfer",
            "settle",
            "wrongRound",
            "quietVoid",
            "forcedVoid",
            "earlyVoid",
            "touchFinished",
            "redeem"
        ];
        for (uint256 i; i < flows.length; ++i) {
            console.log(flows[i], handler.ran(flowKey(flows[i])));
        }
    }
}

/// @dev Drives the handler by hand, to show that every flow it claims to test is reachable.
contract GapMarketHandlerReachabilityTest is GapMarketInvariantBase {
    function test_EveryFlowIsReachable() public {
        handler.openWeekend(0, 20);
        handler.mintSet(0, 0, 10);
        handler.burnSet(0, 0, 1);
        handler.postOffer(0, 0, 5, 500_000);
        handler.fillOffer(1, 0, 2);
        handler.cancelOffer(0);
        handler.mintSet(0, 0, 100);
        handler.postOffer(0, 0, 1, 900_000);
        handler.fillOffer(1, 0, 1);
        handler.transferTokens(0, 1, 2, 1);
        handler.voidWeekend(0, 0);
        handler.restartFeed(0, 1 hours, 18);
        handler.settleWrongRound(0, 0);
        handler.settle(0, 0);
        handler.touchFinishedWeekend(1, 2);
        handler.redeem(0, 0, 1);

        // A weekend the feed never restarts for.
        handler.openWeekend(1, 20);
        handler.waitDays(0, 8 days);
        handler.waitDays(0, 1 days);
        handler.voidWeekend(1, 0);

        // A weekend with a price that nobody settles in 14 days.
        handler.openWeekend(0, 20);
        handler.restartFeed(0, 0, 19);
        handler.waitDays(0, 8 days);
        handler.waitDays(0, 8 days);
        handler.voidWeekend(0, 0);

        string[15] memory flows = [
            "open",
            "mint",
            "burn",
            "post",
            "fill",
            "oddsFill",
            "cancel",
            "transfer",
            "settle",
            "wrongRound",
            "quietVoid",
            "forcedVoid",
            "earlyVoid",
            "touchFinished",
            "redeem"
        ];
        for (uint256 i; i < flows.length; ++i) {
            assertGt(handler.ran(flowKey(flows[i])), 0, flows[i]);
        }
        assertEq(handler.forbiddenSuccesses(), 0);
        assertEq(usdg.balanceOf(address(gap)), _owed());
    }
}

/// @dev pUSDG sent straight to the contract is the one case where it holds more than it owes.
contract GapMarketDonationTest is GapMarketInvariantBase {
    function testFuzz_DonationsOnlyAddASurplus(uint256 donation, uint256 mintAmount) public {
        donation = bound(donation, 1, 10_000e6);
        mintAmount = bound(mintAmount, 1, 50);
        handler.openWeekend(0, 20);
        handler.mintSet(0, 0, mintAmount);

        address donor = makeAddr("donor");
        vm.startPrank(donor);
        usdg.faucet(donation);
        assertTrue(usdg.transfer(address(gap), donation));
        vm.stopPrank();
        assertGe(usdg.balanceOf(address(gap)), _owed());

        handler.restartFeed(0, 1 hours, 18);
        handler.settle(0, 0);
        handler.redeem(0, 0, mintAmount); // winning YES
        handler.redeem(0, 1, mintAmount); // losing NO

        // Payouts are unchanged: nobody receives any of the donation.
        assertGe(usdg.balanceOf(address(gap)), _owed());
        for (uint256 i; i < handler.actorCount(); ++i) {
            address actor = handler.actors(i);
            assertEq(usdg.balanceOf(actor), handler.expectedBalance(actor));
        }
        assertEq(usdg.balanceOf(address(gap)), _owed() + donation);
    }
}
