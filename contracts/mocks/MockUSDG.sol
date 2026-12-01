// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Play stablecoin for test networks. It has no value.
contract MockUSDG is ERC20 {
    /// @notice Largest amount one faucet call can mint: 10,000 pUSDG.
    uint256 public constant FAUCET_LIMIT = 10_000e6;

    error FaucetLimitExceeded(uint256 requested, uint256 max);

    constructor() ERC20("Play USDG", "pUSDG") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Anyone can mint up to `FAUCET_LIMIT` per call, to themselves.
    function faucet(uint256 amount) external {
        if (amount > FAUCET_LIMIT) revert FaucetLimitExceeded(amount, FAUCET_LIMIT);
        _mint(msg.sender, amount);
    }
}
