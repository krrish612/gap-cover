// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {stdError} from "forge-std/StdError.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import {IERC1155Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";
import {GapMarketBase} from "./GapMarket.t.sol";
import {GappyFeed} from "./utils/GappyFeed.sol";
import {PhasedFeed} from "./utils/PhasedFeed.sol";

// Security audit of GapMarket.
//
// F-* findings are fixed. Their tests failed before the fix and are regression tests now.
// O-* findings are open because the fix is a product decision. Each test asserts the safe
// behaviour, so it FAILS today. They are skipped by default; to watch them fail:
//     SHOW_OPEN_FINDINGS=true forge test --match-contract GapMarketOpenFindings
// S-* tests check attacks that do not work.

/// @dev A weekend on a Chainlink-style proxy feed. The reference round is in phase 1.
abstract contract PhasedWeekend is GapMarketBase {
    PhasedFeed internal proxy;
    uint256 internal weekendId;

    function setUp() public virtual override {
        super.setUp();
        proxy = new PhasedFeed();
        proxy.setRound(1, 100, FRIDAY, FRIDAY_TIME);
        proxy.switchTo(1);
        uint256 id = gap.addAsset(proxy, "PHS");
        weekendId = gap.openWeekend(id);
    }

    function _id(uint16 phase, uint64 round) internal pure returns (uint80) {
        return uint80((uint256(phase) << 64) | round);
    }
}

/// @notice F-01 (High): after a phase change, two different rounds could settle one weekend.
contract AuditF01PhaseChange is PhasedWeekend {
    uint80 internal oldPhaseRound;
    uint80 internal newPhaseRound;

    function setUp() public override {
        super.setUp();
        // Old aggregator: first update after the close is 8% down.
        proxy.setRound(1, 101, 184e8, CLOSE + 8 hours);
        // New aggregator ran in parallel, so it has history from before the close too.
        proxy.setRound(2, 7, FRIDAY, FRIDAY_TIME + 1 hours);
        proxy.setRound(2, 8, FRIDAY, CLOSE + 9 hours);
        proxy.switchTo(2);
        vm.warp(uint256(CLOSE) + 10 hours);
        oldPhaseRound = _id(1, 101);
        newPhaseRound = _id(2, 8);
    }

    function test_F01_ARoundFromAnotherPhaseCannotSettle() public {
        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, newPhaseRound);
    }

    function test_F01_TheReferencePhaseRoundStillSettles() public {
        gap.settle(weekendId, oldPhaseRound);

        assertEq(gap.getWeekend(weekendId).gapBps, -800);
    }

    function test_F01_OnlyOneOfTheTwoRoundsCanSettle() public {
        uint256 snapshot = vm.snapshotState();
        uint256 accepted;
        try gap.settle(weekendId, oldPhaseRound) {
            ++accepted;
        } catch {}
        vm.revertToState(snapshot);
        try gap.settle(weekendId, newPhaseRound) {
            ++accepted;
        } catch {}

        assertEq(accepted, 1);
    }
}

/// @notice F-02 (Medium): the 7-day void trusted a latest round that said nothing about the
///         weekend's feed, so a weekend with a valid result could be voided.
contract AuditF02QuietVoid is PhasedWeekend {
    uint80 internal result;

    function setUp() public override {
        super.setUp();
        proxy.setRound(1, 101, 184e8, CLOSE + 8 hours);
        result = _id(1, 101);
    }

    function test_F02_ALatestRoundWithNoTimestampIsNotQuiet() public {
        proxy.switchTo(2); // the new aggregator has not reported yet: latest reads as zeros
        _expectNoVoidAtSevenDays();
    }

    function test_F02_AStaleLatestRoundFromANewPhaseIsNotQuiet() public {
        proxy.setRound(2, 7, FRIDAY, FRIDAY_TIME + 1 hours);
        proxy.switchTo(2);
        _expectNoVoidAtSevenDays();
    }

    function test_F02_ALatestRoundOlderThanTheReferenceIsNotQuiet() public {
        proxy.setRound(1, 102, FRIDAY, FRIDAY_TIME - 1);
        _expectNoVoidAtSevenDays();
    }

    function test_F02_TheForcedVoidStillWorksAfterAPhaseChange() public {
        proxy.switchTo(2);
        vm.warp(uint256(CLOSE) + 14 days + 1);

        gap.voidWeekend(weekendId);

        assertEq(uint8(gap.getWeekend(weekendId).status), uint8(GapMarket.Status.Voided));
    }

    function _expectNoVoidAtSevenDays() internal {
        vm.warp(uint256(CLOSE) + 7 days + 1);

        vm.expectRevert(GapMarket.TooEarlyToVoid.selector);
        gap.voidWeekend(weekendId);

        gap.settle(weekendId, result); // the valid result is still there
    }
}

/// @notice F-03 (Low): a round before the settlement round could be older than the reference,
///         which only bad feed data produces, and it was accepted as proof of "first".
contract AuditF03PreviousRound is GapMarketBase {
    function test_F03_APreviousRoundOlderThanTheReferenceIsRejected() public {
        GappyFeed gappy = new GappyFeed();
        gappy.setRound(10, FRIDAY, FRIDAY_TIME);
        uint256 weekendId = gap.openWeekend(gap.addAsset(gappy, "GAP"));
        gappy.setRound(11, 184e8, CLOSE + 1 hours); // the real first round after the close
        gappy.setRound(12, FRIDAY, FRIDAY_TIME - 1 days); // out of order
        gappy.setRound(13, 230e8, CLOSE + 2 hours); // looks "first" next to round 12
        vm.warp(uint256(CLOSE) + 3 hours);

        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(weekendId, 13);

        gap.settle(weekendId, 11);
    }
}

/// @notice Open findings. See the header for how to run them.
contract GapMarketOpenFindings is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;
    uint256 internal yesId;

    modifier openFinding() {
        vm.skip(!vm.envOr("SHOW_OPEN_FINDINGS", false));
        _;
    }

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
        yesId = _yes(marketId);
    }

    /// @notice O-01 (High if the real feed does this): an update during the weekend settles
    ///         the market at a stale price, and the real reopening price is ignored.
    function test_O01_AWeekendUpdateAtFridaysPriceDoesNotSettle() public openFinding {
        feed.pushPrice(FRIDAY, CLOSE + 1 hours); // Saturday heartbeat
        uint80 heartbeat = feed.latestRoundId();
        _restartFeed(184e8); // the market actually reopens 8% down

        vm.expectRevert();
        gap.settle(weekendId, heartbeat);
    }

    /// @notice O-02 (Medium): after 14 days the losing side can void a result nobody settled.
    function test_O02_ALosingSideCannotVoidAValidResult() public openFinding {
        _restartFeed(184e8);
        vm.warp(uint256(CLOSE) + 14 days + 1);

        vm.expectRevert();
        vm.prank(underwriter);
        gap.voidWeekend(weekendId);
    }

    /// @notice O-03 (Medium): buying your own one-token offer sets the odds for about the fee.
    function test_O03_ATinySelfTradeDoesNotMoveTheOdds() public openFinding {
        _mint(underwriter, marketId, 100);
        uint256 honest = _post(underwriter, yesId, 10, 120_000);
        vm.prank(borrower);
        gap.fillOffer(honest, 10);
        assertEq(gap.impliedOdds(marketId), 1200);

        address attacker = makeAddr("attacker");
        _fund(attacker);
        _mint(attacker, marketId, 1);
        uint256 bait = _post(attacker, yesId, 1, UNIT - 1);
        vm.startPrank(attacker);
        gap.fillOffer(bait, 1);
        gap.burnSet(marketId, 1); // takes the deposit back
        vm.stopPrank();
        assertEq(10_000e6 - usdg.balanceOf(attacker), 9_999); // total cost: under 0.01 pUSDG

        assertEq(gap.impliedOdds(marketId), 1200);
    }

    /// @notice O-04 (Low): a fill costing under 100 units pays no fee at 1%.
    function test_O04_EveryFillPaysAFee() public openFinding {
        _mint(underwriter, marketId, 1);
        uint256 offerId = _post(underwriter, yesId, 1, 99);

        vm.prank(borrower);
        gap.fillOffer(offerId, 1);

        assertGt(usdg.balanceOf(treasury), 0);
    }

    /// @notice O-05 (Low): a fee change applies to offers already posted.
    function test_O05_APostedOfferKeepsItsFee() public openFinding {
        _mint(underwriter, marketId, 100);
        uint256 offerId = _post(underwriter, yesId, 100, 500_000);
        uint256 before = usdg.balanceOf(underwriter);
        gap.setFeeBps(300);

        vm.prank(borrower);
        gap.fillOffer(offerId, 100);

        assertEq(usdg.balanceOf(underwriter) - before, 49_500_000); // proceeds at 1%
    }

    /// @notice O-06 (Low): a weekend can be opened after its own close, so nobody can trade it.
    function test_O06_AnAlreadyClosedWeekendCannotBeOpened() public openFinding {
        gap.settle(weekendId, _restartFeed(FRIDAY));
        vm.warp(block.timestamp + 5 days); // the latest round is now 5 days old

        vm.expectRevert();
        gap.openWeekend(assetId);
    }

    /// @notice O-07 (Info): `linkCover` accepts any market ID and a caller with no cover.
    function test_O07_LinkCoverNeedsARealMarket() public openFinding {
        vm.expectRevert();
        gap.linkCover(999, bytes32("loan"));
    }
}

/// @dev From inside the ERC-1155 receive hook, tries every guarded function and records
///      what the market looks like at that moment.
contract HookProbe is ERC1155Holder {
    GapMarket private immutable _gap;
    MockUSDG private immutable _usdg;
    uint256 public watchedOffer;
    uint256 public watchedToken;

    uint256 public hookCalls;
    uint256 public blocked;
    uint256 public attempted;
    uint256 public seenCollateral;
    uint256 public seenOfferAmount;
    uint256 public seenLastPrice;
    uint256 public seenOwnBalance;

    constructor(GapMarket gap, MockUSDG usdg) {
        _gap = gap;
        _usdg = usdg;
        usdg.faucet(10_000e6);
        usdg.approve(address(gap), type(uint256).max);
    }

    function watch(uint256 offerId, uint256 tokenId) external {
        watchedOffer = offerId;
        watchedToken = tokenId;
    }

    function mint(uint256 marketId, uint256 amount) external {
        _gap.mintSet(marketId, amount);
    }

    function post(uint256 tokenId, uint256 amount, uint256 price) external returns (uint256) {
        return _gap.postOffer(tokenId, amount, price);
    }

    function fill(uint256 offerId, uint256 amount) external {
        _gap.fillOffer(offerId, amount);
    }

    function cancel(uint256 offerId) external {
        _gap.cancelOffer(offerId);
    }

    function onERC1155Received(address, address, uint256, uint256, bytes memory) public override returns (bytes4) {
        _probe();
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] memory, uint256[] memory, bytes memory)
        public
        override
        returns (bytes4)
    {
        _probe();
        return this.onERC1155BatchReceived.selector;
    }

    function _probe() private {
        ++hookCalls;
        seenCollateral = _usdg.balanceOf(address(_gap));
        seenOfferAmount = _gap.getOffer(watchedOffer).amount;
        seenLastPrice = _gap.lastPrice(watchedToken);
        seenOwnBalance = _gap.balanceOf(address(this), watchedToken);

        _expectGuard(abi.encodeCall(_gap.openWeekend, (1)));
        _expectGuard(abi.encodeCall(_gap.mintSet, (1, 1)));
        _expectGuard(abi.encodeCall(_gap.burnSet, (1, 1)));
        _expectGuard(abi.encodeCall(_gap.postOffer, (watchedToken, 1, 1)));
        _expectGuard(abi.encodeCall(_gap.cancelOffer, (watchedOffer)));
        _expectGuard(abi.encodeCall(_gap.fillOffer, (watchedOffer, 1)));
        _expectGuard(abi.encodeCall(_gap.settle, (1, 2)));
        _expectGuard(abi.encodeCall(_gap.voidWeekend, (1)));
        _expectGuard(abi.encodeCall(_gap.redeem, (watchedToken, 1)));
    }

    function _expectGuard(bytes memory data) private {
        ++attempted;
        (bool ok, bytes memory reason) = address(_gap).call(data);
        if (!ok && bytes4(reason) == ReentrancyGuard.ReentrancyGuardReentrantCall.selector) ++blocked;
    }
}

/// @notice S-01: cross-function and read-only reentrancy through the token hooks.
contract AuditS01Reentrancy is GapMarketBase {
    HookProbe internal probe;
    uint256 internal marketId;
    uint256 internal yesId;

    function setUp() public override {
        super.setUp();
        (, marketId) = _open();
        yesId = _yes(marketId);
        probe = new HookProbe(gap, usdg);
    }

    function test_S01_MintHookCannotReenterAndSeesFinalState() public {
        probe.watch(0, yesId);

        probe.mint(marketId, 10);

        _assertAllBlocked();
        assertEq(probe.seenCollateral(), 10 * UNIT);
        assertEq(probe.seenOwnBalance(), 10);
    }

    function test_S01_FillHookCannotReenterAndSeesFinalState() public {
        _mint(underwriter, marketId, 10);
        uint256 offerId = _post(underwriter, yesId, 10, 120_000);
        probe.watch(offerId, yesId);

        probe.fill(offerId, 4);

        _assertAllBlocked();
        assertEq(probe.seenOfferAmount(), 6);
        assertEq(probe.seenLastPrice(), 120_000);
        assertEq(probe.seenOwnBalance(), 4);
        assertEq(probe.seenCollateral(), 10 * UNIT);
    }

    function test_S01_CancelHookCannotReenterAndSeesFinalState() public {
        probe.mint(marketId, 10);
        uint256 offerId = probe.post(yesId, 10, 120_000);
        probe.watch(offerId, yesId);

        probe.cancel(offerId);

        _assertAllBlocked();
        assertEq(probe.seenOfferAmount(), 0);
        assertEq(probe.seenOwnBalance(), 10);
    }

    function test_S01_PostOfferRunsNoHook() public {
        probe.mint(marketId, 10);
        uint256 before = probe.hookCalls();

        probe.post(yesId, 10, 120_000);

        assertEq(probe.hookCalls(), before);
    }

    function _assertAllBlocked() internal view {
        assertGt(probe.attempted(), 0);
        assertEq(probe.blocked(), probe.attempted());
    }
}

/// @notice S-02 to S-05: overflow, rounding, trapped tokens and one bad feed.
contract AuditS02Safety is GapMarketBase {
    uint256 internal weekendId;
    uint256 internal marketId;
    uint256 internal yesId;

    function setUp() public override {
        super.setUp();
        (weekendId, marketId) = _open();
        yesId = _yes(marketId);
        _mint(underwriter, marketId, 3);
    }

    function test_S02_HugeAmountsRevertInsteadOfWrapping() public {
        vm.expectRevert(stdError.arithmeticError);
        _mint(borrower, marketId, type(uint256).max / 2);

        uint256 offerId = _post(underwriter, yesId, 1, 500_000);
        vm.expectRevert(GapMarket.InsufficientAmount.selector);
        vm.prank(borrower);
        gap.fillOffer(offerId, type(uint256).max);

        gap.settle(weekendId, _restartFeed(184e8));
        vm.expectRevert(stdError.arithmeticError);
        vm.prank(underwriter);
        gap.redeem(yesId, type(uint256).max);
    }

    function test_S03_VoidPayoutsLeaveNoDustForOddAmounts() public {
        vm.warp(uint256(CLOSE) + 14 days + 1);
        gap.voidWeekend(weekendId);
        uint256 noId = _no(marketId);

        vm.startPrank(underwriter);
        for (uint256 i; i < 3; ++i) {
            gap.redeem(yesId, 1);
            gap.redeem(noId, 1);
        }
        vm.stopPrank();

        assertEq(usdg.balanceOf(address(gap)), 0);
        assertEq(usdg.balanceOf(underwriter), 10_000e6);
    }

    function test_S04_NobodyElseCanMoveEscrowedTokens() public {
        _post(underwriter, yesId, 3, 500_000);

        vm.expectRevert(
            abi.encodeWithSelector(IERC1155Errors.ERC1155MissingApprovalForAll.selector, borrower, address(gap))
        );
        vm.prank(borrower);
        gap.safeTransferFrom(address(gap), borrower, yesId, 3, "");
    }

    function test_S04_OfferedTokensCanBeRecoveredAfterAVoid() public {
        uint256 offerId = _post(underwriter, yesId, 3, 500_000);
        vm.warp(uint256(CLOSE) + 14 days + 1);
        gap.voidWeekend(weekendId);

        vm.startPrank(underwriter);
        gap.cancelOffer(offerId);
        gap.redeem(yesId, 3);
        vm.stopPrank();

        assertEq(usdg.balanceOf(underwriter), 10_000e6 - 3 * UNIT + 3 * UNIT / 2);
    }

    function test_S05_ABrokenFeedDoesNotAffectOtherAssets() public {
        MockPriceFeed broken = new MockPriceFeed("BAD / USD");
        broken.pushPrice(FRIDAY, FRIDAY_TIME);
        uint256 badWeekend = gap.openWeekend(gap.addAsset(broken, "BAD"));
        vm.mockCallRevert(address(broken), abi.encodeWithSelector(broken.getRoundData.selector), "down");
        vm.mockCallRevert(address(broken), abi.encodeWithSelector(broken.latestRoundData.selector), "down");

        gap.settle(weekendId, _restartFeed(184e8));
        vm.prank(underwriter);
        gap.redeem(yesId, 3);
        gap.openWeekend(assetId);

        // The broken asset is stuck only until the forced void.
        vm.expectRevert(GapMarket.BadRound.selector);
        gap.settle(badWeekend, 2);
        vm.warp(uint256(CLOSE) + 14 days + 1);
        gap.voidWeekend(badWeekend);
    }
}
