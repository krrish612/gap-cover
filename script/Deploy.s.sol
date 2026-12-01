// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";
import {TestnetScript} from "./utils/TestnetScript.sol";

/// @notice Deploys play pUSDG, three mock price feeds and `GapMarket`.
/// @dev Reads `PRIVATE_KEY`, and optionally `KEEPER_ADDRESS` and `CHAIN_ID`.
contract Deploy is TestnetScript {
    struct Deployment {
        MockUSDG usdg;
        GapMarket market;
        MockPriceFeed[3] feeds; // NVDA, AAPL, SPY: asset IDs 1, 2, 3
        address deployer;
        address keeper;
    }

    string internal constant CONFIG_DIR = "web/src/config";
    string internal constant CONFIG_FILE = "web/src/config/deployments.json";

    function run() external returns (Deployment memory d) {
        _requireConfiguredChain();
        uint256 key = _envKey("PRIVATE_KEY");
        address keeper = resolveKeeper(vm.envOr("KEEPER_ADDRESS", string("")), vm.addr(key));

        d = execute(key, keeper);
        _report(d);

        // A dry run computes addresses that will not exist, so it must not overwrite the file.
        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast) || vm.isContext(VmSafe.ForgeContext.ScriptResume)) {
            vm.createDir(CONFIG_DIR, true);
            vm.writeJson(toJson(d), CONFIG_FILE);
            console.log("Wrote", CONFIG_FILE);
        } else {
            console.log("Dry run: nothing was sent and", CONFIG_FILE, "was not written.");
        }
    }

    /// @notice Deploys and configures everything. The deployer owns the market and the feeds.
    function execute(uint256 deployerKey, address keeper) public returns (Deployment memory d) {
        _requireTestNetwork();
        d.deployer = vm.addr(deployerKey);
        d.keeper = keeper;
        string[3] memory symbols = _symbols();
        int32[] memory strikes = new int32[](5);
        strikes[0] = -1000;
        strikes[1] = -500;
        strikes[2] = -200;
        strikes[3] = 200;
        strikes[4] = 500;

        vm.startBroadcast(deployerKey);
        d.usdg = new MockUSDG();
        d.market = new GapMarket(IERC20(address(d.usdg)));
        for (uint256 i; i < 3; ++i) {
            d.feeds[i] = new MockPriceFeed(string.concat(symbols[i], " / USD"));
            d.market.addAsset(d.feeds[i], symbols[i]);
        }
        d.market.setStrikes(strikes);
        d.market.setKeeper(keeper);
        vm.stopBroadcast();

        _check(d);
    }

    /// @notice An empty `raw` means the deployer is also the keeper.
    function resolveKeeper(string memory raw, address deployer) public pure returns (address) {
        return bytes(raw).length == 0 ? deployer : vm.parseAddress(raw);
    }

    /// @notice The contents of `deployments.json`, read by the web app.
    function toJson(Deployment memory d) public returns (string memory) {
        string[3] memory symbols = _symbols();
        string memory feeds;
        for (uint256 i; i < 3; ++i) {
            feeds = vm.serializeAddress("feeds", symbols[i], address(d.feeds[i]));
        }

        string memory root = "deployment";
        vm.serializeUint(root, "chainId", block.chainid);
        vm.serializeAddress(root, "deployer", d.deployer);
        vm.serializeAddress(root, "keeper", d.keeper);
        vm.serializeAddress(root, "collateral", address(d.usdg));
        vm.serializeAddress(root, "gapMarket", address(d.market));
        return vm.serializeString(root, "feeds", feeds);
    }

    /// @dev Prices are pUSDG base units per whole outcome token, so `UNIT` must be one pUSDG.
    function _check(Deployment memory d) private view {
        require(d.market.UNIT() == 10 ** d.usdg.decimals(), "UNIT does not match pUSDG decimals");
        require(d.market.owner() == d.deployer, "wrong owner");
        require(d.market.treasury() == d.deployer, "wrong treasury");
        require(d.market.keeper() == d.keeper, "wrong keeper");
        require(d.market.assetCount() == 3, "expected three assets");
    }

    function _report(Deployment memory d) private view {
        string[3] memory symbols = _symbols();
        console.log("Chain ID    ", block.chainid);
        console.log("Deployer    ", d.deployer);
        console.log("Keeper      ", d.keeper);
        console.log("pUSDG       ", address(d.usdg));
        console.log("GapMarket   ", address(d.market));
        for (uint256 i; i < 3; ++i) {
            console.log(string.concat(symbols[i], " feed  "), address(d.feeds[i]));
        }
    }

    function _symbols() private pure returns (string[3] memory) {
        return ["NVDA", "AAPL", "SPY"];
    }
}
