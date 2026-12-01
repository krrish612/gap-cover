// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {AggregatorV3Interface} from "../../contracts/interfaces/AggregatorV3Interface.sol";

/// @dev Follows Chainlink's `AggregatorProxy`: round ID = (phase << 64) | aggregator round.
///      Every phase that has been switched to stays readable, including rounds its
///      aggregator reported before the switch. An unknown round reads as zeros, and a
///      phase never switched to reverts.
contract PhasedFeed is AggregatorV3Interface {
    struct Round {
        int256 answer;
        uint256 updatedAt;
    }

    mapping(uint16 phase => mapping(uint64 round => Round)) private _rounds;
    mapping(uint16 phase => uint64) private _latest;
    mapping(uint16 phase => bool) private _active;
    uint16 private _current;

    function setRound(uint16 phase, uint64 round, int256 answer, uint256 updatedAt) external {
        _rounds[phase][round] = Round(answer, updatedAt);
        if (round > _latest[phase]) _latest[phase] = round;
    }

    function switchTo(uint16 phase) external {
        _active[phase] = true;
        _current = phase;
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function description() external pure returns (string memory) {
        return "PHS / USD";
    }

    function version() external pure returns (uint256) {
        return 1;
    }

    function getRoundData(uint80 id) public view returns (uint80, int256, uint256, uint256, uint80) {
        uint16 phase = uint16(id >> 64);
        require(_active[phase]);
        Round memory r = _rounds[phase][uint64(id)];
        return (id, r.answer, r.updatedAt, r.updatedAt, id);
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return getRoundData(uint80((uint256(_current) << 64) | _latest[_current]));
    }
}
