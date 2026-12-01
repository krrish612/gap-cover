// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";

/// @notice Chainlink-style price feed with round history, for test networks.
/// @dev Round IDs start at 1. Timestamps are whatever the owner pushes and are not
///      checked for order, so tests can build any history.
contract MockPriceFeed is AggregatorV3Interface, Ownable {
    struct Round {
        int256 answer;
        uint256 startedAt;
        uint256 updatedAt;
    }

    /// @notice Reverts for a round that was never pushed, as Chainlink aggregators do.
    error NoDataPresent();

    uint80 public latestRoundId;
    mapping(uint80 roundId => Round) private _rounds;
    string private _description;

    constructor(string memory description_) Ownable(msg.sender) {
        _description = description_;
    }

    /// @notice Creates round `latestRoundId + 1` with the price (8 decimals) and time.
    function pushPrice(int256 answer, uint256 timestamp) external onlyOwner {
        uint80 roundId = ++latestRoundId;
        _rounds[roundId] = Round({answer: answer, startedAt: timestamp, updatedAt: timestamp});
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function description() external view returns (string memory) {
        return _description;
    }

    function version() external pure returns (uint256) {
        return 1;
    }

    function getRoundData(uint80 _roundId) public view returns (uint80, int256, uint256, uint256, uint80) {
        if (_roundId == 0 || _roundId > latestRoundId) revert NoDataPresent();
        Round storage round = _rounds[_roundId];
        return (_roundId, round.answer, round.startedAt, round.updatedAt, _roundId);
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return getRoundData(latestRoundId);
    }
}
