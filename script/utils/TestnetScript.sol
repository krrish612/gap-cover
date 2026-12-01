// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";

/// @dev Shared guards for the deploy and simulation scripts.
abstract contract TestnetScript is Script {
    uint256 internal constant ANVIL = 31337;
    uint256 internal constant ROBINHOOD_TESTNET = 46630;
    uint256 internal constant ARBITRUM_SEPOLIA = 421614;

    /// @dev This prototype is play money only, so the scripts refuse every other network.
    function _requireTestNetwork() internal view {
        require(
            block.chainid == ANVIL || block.chainid == ROBINHOOD_TESTNET || block.chainid == ARBITRUM_SEPOLIA,
            "test networks only: chain id must be 31337, 46630 or 421614"
        );
    }

    /// @dev If `CHAIN_ID` is set, the RPC must serve that chain.
    function _requireConfiguredChain() internal view {
        string memory expected = vm.envOr("CHAIN_ID", string(""));
        if (bytes(expected).length == 0) return;
        require(
            vm.parseUint(expected) == block.chainid,
            string.concat("CHAIN_ID is ", expected, " but the RPC serves chain ", vm.toString(block.chainid))
        );
    }

    /// @dev Reads a private key. The value is checked before parsing, so that no error
    ///      message can contain it. It is then read with `envUint`, because a `parseUint`
    ///      call would put the key into `-vvvv` traces.
    function _envKey(string memory name) internal view returns (uint256) {
        string memory raw = vm.envOr(name, string(""));
        require(_isHexKey(bytes(raw)), string.concat(name, " must be set to a 0x-prefixed 32-byte hex key"));
        return vm.envUint(name);
    }

    function _isHexKey(bytes memory text) private pure returns (bool) {
        if (text.length != 66 || text[0] != "0" || text[1] != "x") return false;
        for (uint256 i = 2; i < text.length; ++i) {
            bytes1 c = text[i];
            bool hexDigit = (c >= "0" && c <= "9") || (c >= "a" && c <= "f") || (c >= "A" && c <= "F");
            if (!hexDigit) return false;
        }
        return true;
    }
}
