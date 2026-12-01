// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import {GapMarket} from "../../contracts/GapMarket.sol";
import {MockUSDG} from "../../contracts/mocks/MockUSDG.sol";

/// @dev Calls `mintSet` again from inside the ERC-1155 receive hook.
contract ReentrantMinter is ERC1155Holder {
    GapMarket private immutable _gap;
    MockUSDG private immutable _usdg;
    uint256 private _marketId;

    constructor(GapMarket gap, MockUSDG usdg) {
        _gap = gap;
        _usdg = usdg;
    }

    function attack(uint256 marketId) external {
        _marketId = marketId;
        _usdg.faucet(10e6);
        _usdg.approve(address(_gap), type(uint256).max);
        _gap.mintSet(marketId, 1);
    }

    function onERC1155BatchReceived(address, address, uint256[] memory, uint256[] memory, bytes memory)
        public
        override
        returns (bytes4)
    {
        _gap.mintSet(_marketId, 1);
        return this.onERC1155BatchReceived.selector;
    }
}
