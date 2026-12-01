// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AggregatorV3Interface} from "../contracts/interfaces/AggregatorV3Interface.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";

contract MockUSDGTest is Test {
    uint256 internal constant LIMIT = 10_000e6;

    MockUSDG internal usdg;
    address internal alice = makeAddr("alice");

    function setUp() public {
        usdg = new MockUSDG();
    }

    function test_NameAndSymbol() public view {
        assertEq(usdg.name(), "Play USDG");
        assertEq(usdg.symbol(), "pUSDG");
    }

    function test_HasSixDecimals() public view {
        assertEq(usdg.decimals(), 6);
    }

    function test_StartsWithNoSupply() public view {
        assertEq(usdg.totalSupply(), 0);
    }

    function test_FaucetMintsToCaller() public {
        vm.prank(alice);
        usdg.faucet(25e6);

        assertEq(usdg.balanceOf(alice), 25e6);
        assertEq(usdg.totalSupply(), 25e6);
    }

    function test_FaucetAllowsExactlyTheLimit() public {
        vm.prank(alice);
        usdg.faucet(LIMIT);

        assertEq(usdg.balanceOf(alice), LIMIT);
    }

    function test_FaucetRevertsOneUnitAboveTheLimit() public {
        vm.expectRevert(abi.encodeWithSelector(MockUSDG.FaucetLimitExceeded.selector, LIMIT + 1, LIMIT));
        vm.prank(alice);
        usdg.faucet(LIMIT + 1);
    }

    function test_FaucetLimitIsPerCallNotPerAccount() public {
        vm.startPrank(alice);
        usdg.faucet(LIMIT);
        usdg.faucet(LIMIT);
        vm.stopPrank();

        assertEq(usdg.balanceOf(alice), 2 * LIMIT);
    }

    function testFuzz_FaucetMintsAnyAmountUpToTheLimit(uint256 amount) public {
        amount = bound(amount, 0, LIMIT);

        vm.prank(alice);
        usdg.faucet(amount);

        assertEq(usdg.balanceOf(alice), amount);
    }

    function testFuzz_FaucetRevertsForAnyAmountAboveTheLimit(uint256 amount) public {
        amount = bound(amount, LIMIT + 1, type(uint256).max);

        vm.expectRevert(abi.encodeWithSelector(MockUSDG.FaucetLimitExceeded.selector, amount, LIMIT));
        usdg.faucet(amount);
    }
}

contract MockPriceFeedTest is Test {
    MockPriceFeed internal feed;
    address internal stranger = makeAddr("stranger");

    function setUp() public {
        feed = new MockPriceFeed("NVDA / USD");
    }

    function test_Metadata() public view {
        assertEq(feed.decimals(), 8);
        assertEq(feed.description(), "NVDA / USD");
        assertEq(feed.version(), 1);
    }

    function test_FirstPushCreatesRoundOne() public {
        feed.pushPrice(180e8, 1_000);

        assertEq(feed.latestRoundId(), 1);
        _assertRound(1, 180e8, 1_000);
    }

    function test_EachPushAddsTheNextRound() public {
        feed.pushPrice(180e8, 1_000);
        feed.pushPrice(171e8, 2_000);
        feed.pushPrice(175e8, 3_000);

        assertEq(feed.latestRoundId(), 3);
    }

    function test_LatestRoundDataReturnsTheNewestRound() public {
        feed.pushPrice(180e8, 1_000);
        feed.pushPrice(171e8, 2_000);

        (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound) =
            feed.latestRoundData();

        assertEq(roundId, 2);
        assertEq(answer, 171e8);
        assertEq(startedAt, 2_000);
        assertEq(updatedAt, 2_000);
        assertEq(answeredInRound, 2);
    }

    function test_GetRoundDataReadsPastRounds() public {
        feed.pushPrice(180e8, 1_000);
        feed.pushPrice(171e8, 2_000);
        feed.pushPrice(175e8, 3_000);

        _assertRound(1, 180e8, 1_000);
        _assertRound(2, 171e8, 2_000);
        _assertRound(3, 175e8, 3_000);
    }

    function test_StoresZeroAndNegativeAnswers() public {
        feed.pushPrice(0, 1_000);
        feed.pushPrice(-5e8, 2_000);

        _assertRound(1, 0, 1_000);
        _assertRound(2, -5e8, 2_000);
    }

    function test_OnlyOwnerCanPushAPrice() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        vm.prank(stranger);
        feed.pushPrice(180e8, 1_000);
    }

    function test_LatestRoundDataRevertsWithNoRounds() public {
        vm.expectRevert(MockPriceFeed.NoDataPresent.selector);
        feed.latestRoundData();
    }

    function test_GetRoundDataRevertsForRoundZero() public {
        feed.pushPrice(180e8, 1_000);

        vm.expectRevert(MockPriceFeed.NoDataPresent.selector);
        feed.getRoundData(0);
    }

    function test_GetRoundDataRevertsForAFutureRound() public {
        feed.pushPrice(180e8, 1_000);

        vm.expectRevert(MockPriceFeed.NoDataPresent.selector);
        feed.getRoundData(2);
    }

    function test_IsReadableThroughTheChainlinkInterface() public {
        feed.pushPrice(180e8, 1_000);
        AggregatorV3Interface aggregator = AggregatorV3Interface(address(feed));

        (, int256 answer,,,) = aggregator.latestRoundData();

        assertEq(answer, 180e8);
        assertEq(aggregator.decimals(), 8);
    }

    function testFuzz_PushedRoundReadsBackUnchanged(int256 answer, uint256 timestamp) public {
        feed.pushPrice(answer, timestamp);

        _assertRound(1, answer, timestamp);
    }

    function _assertRound(uint80 id, int256 expectedAnswer, uint256 expectedTime) internal view {
        (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound) =
            feed.getRoundData(id);

        assertEq(roundId, id);
        assertEq(answer, expectedAnswer);
        assertEq(startedAt, expectedTime);
        assertEq(updatedAt, expectedTime);
        assertEq(answeredInRound, id);
    }
}
