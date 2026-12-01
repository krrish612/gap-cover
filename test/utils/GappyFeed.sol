// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {AggregatorV3Interface} from "../../contracts/interfaces/AggregatorV3Interface.sol";

/// @dev Test feed with arbitrary round IDs. A round that was never set reads as zeros,
///      or reverts if `revertWhenMissing` is on. Real feeds can do either.
contract GappyFeed is AggregatorV3Interface {
    struct Round {
        int256 answer;
        uint256 updatedAt;
    }

    mapping(uint80 => Round) private _rounds;
    uint80 private _latest;
    uint8 private _decimals = 8;
    bool private _revertWhenMissing;

    function setRound(uint80 id, int256 answer, uint256 updatedAt) external {
        _rounds[id] = Round(answer, updatedAt);
        if (id > _latest) _latest = id;
    }

    function setDecimals(uint8 value) external {
        _decimals = value;
    }

    function setRevertWhenMissing(bool value) external {
        _revertWhenMissing = value;
    }

    function decimals() external view returns (uint8) {
        return _decimals;
    }

    function description() external pure returns (string memory) {
        return "GAP / USD";
    }

    function version() external pure returns (uint256) {
        return 1;
    }

    function getRoundData(uint80 id) public view returns (uint80, int256, uint256, uint256, uint80) {
        Round memory r = _rounds[id];
        require(!_revertWhenMissing || r.updatedAt != 0, "No data present");
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return getRoundData(_latest);
    }
}
