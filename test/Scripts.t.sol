// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../script/Deploy.s.sol";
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
