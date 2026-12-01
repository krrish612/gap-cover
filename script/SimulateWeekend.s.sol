// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console} from "forge-std/console.sol";
import {GapMarket} from "../contracts/GapMarket.sol";
import {MockUSDG} from "../contracts/mocks/MockUSDG.sol";
import {MockPriceFeed} from "../contracts/mocks/MockPriceFeed.sol";
import {TestnetScript} from "./utils/TestnetScript.sol";

/// @notice Plays one weekend on a test deployment, in two phases:
///         `friday()` opens the weekends and trades, `monday()` settles and redeems.
///         A live chain cannot skip 40 hours, so Friday's price is dated in the past:
///         trading then closes `TRADING_WINDOW_SECONDS` (default 600) after `friday()`.
/// @dev Reads `GAP_MARKET_ADDRESS`, `PRIVATE_KEY` (owner of the market and feeds, who is also
///      the borrower) and `MAKER_PRIVATE_KEY` (the underwriter).
///      Prices are 8-decimal feed units, amounts of pUSDG have 6 decimals, and outcome
///      tokens are whole units.
contract SimulateWeekend is TestnetScript {
    struct Session {
        GapMarket market;
        MockUSDG usdg;
        uint256 operatorKey;
        uint256 makerKey;
        address operator;
        address maker;
    }

    uint256 public constant DEFAULT_WINDOW = 600;
    /// @notice Sets the maker mints and offers per asset.
    uint256 public constant SETS = 100;
    /// @notice Offer price: 0.12 pUSDG per YES token, so a full fill is worth 12 pUSDG.
    uint256 public constant PRICE = 120_000;
    int32 private constant DOWN_FIVE = -500;
    uint256 private constant ASSETS = 3;

    function run() external pure {
        revert("choose a phase: --sig \"friday()\" or --sig \"monday()\"");
    }

    function friday() external {
        _requireConfiguredChain();
        string memory window = vm.envOr("TRADING_WINDOW_SECONDS", string(""));
        runFriday(
            _envMarket(),
            _envKey("PRIVATE_KEY"),
            _envKey("MAKER_PRIVATE_KEY"),
            bytes(window).length == 0 ? DEFAULT_WINDOW : vm.parseUint(window)
        );
    }

    function monday() external {
        _requireConfiguredChain();
        runMonday(_envMarket(), _envKey("PRIVATE_KEY"), _envKey("MAKER_PRIVATE_KEY"));
    }

    /// @notice Pushes fresh Friday prices, opens a weekend per asset, has the maker offer the
    ///         "down 5%" YES tokens, and fills the NVDA offer.
    function runFriday(GapMarket market, uint256 operatorKey, uint256 makerKey, uint256 window) public {
        Session memory s = _session(market, operatorKey, makerKey);
        require(
            window >= 60 && window < market.minPause(),
            "TRADING_WINDOW_SECONDS must be at least 60 and under 40 hours"
        );
        // Check every asset before sending anything.
        for (uint256 assetId = 1; assetId <= ASSETS; ++assetId) {
            require(market.openWeekendOf(assetId) == 0, "a weekend is already open: run monday() first");
        }

        uint256[ASSETS] memory markets = _open(s, _now() - market.minPause() + window);
        uint256[ASSETS] memory offers = _offer(s, markets);
        _fill(s, offers[0]);

        console.log("NVDA down-5% odds (bps):", market.impliedOdds(markets[0]));
        console.log("Trading is open for (seconds):", window);
        console.log("After that, run: --sig \"monday()\"");
    }

    /// @notice Settles each asset's latest weekend with the first price after the close,
    ///         cancels the maker's offers and redeems every winning token of both accounts.
    ///         Safe to run again after a partial failure.
    function runMonday(GapMarket market, uint256 operatorKey, uint256 makerKey) public {
        Session memory s = _session(market, operatorKey, makerKey);
        uint256[ASSETS] memory weekends;
        uint256 time = _now();
        // Check every asset before sending anything.
        for (uint256 i; i < ASSETS; ++i) {
            weekends[i] = _latestWeekend(market, i + 1);
            require(weekends[i] != 0, "no weekend found: run friday() first");
            GapMarket.Weekend memory w = market.getWeekend(weekends[i]);
            if (w.status == GapMarket.Status.Open && time < w.closeTime) {
                revert(
                    string.concat(
                        "trading is still open: run monday() again in ", vm.toString(w.closeTime - time), " seconds"
                    )
                );
            }
        }

        for (uint256 i; i < ASSETS; ++i) {
            if (market.getWeekend(weekends[i]).status == GapMarket.Status.Open) {
                _settle(s, weekends[i], _mondayPrice(i), time);
            }
            _cancelOffers(s, weekends[i]);
            _redeem(s, weekends[i]);
            _report(s, weekends[i]);
        }
        console.log("Borrower pUSDG (6 decimals):", s.usdg.balanceOf(s.operator));
        console.log("Maker pUSDG (6 decimals):   ", s.usdg.balanceOf(s.maker));
        console.log("Held by the market:         ", s.usdg.balanceOf(address(market)));
    }

    // ---------------------------------------------------------------- Friday

    function _open(Session memory s, uint256 updatedAt) private returns (uint256[ASSETS] memory markets) {
        vm.startBroadcast(s.operatorKey);
        for (uint256 i; i < ASSETS; ++i) {
            _feed(s.market, i + 1).pushPrice(_fridayPrice(i), updatedAt);
            markets[i] = _downFiveMarket(s.market, s.market.openWeekend(i + 1));
        }
        vm.stopBroadcast();
    }

    function _offer(Session memory s, uint256[ASSETS] memory markets)
        private
        returns (uint256[ASSETS] memory offers)
    {
        // One whole set costs one pUSDG.
        uint256 deposit = ASSETS * SETS * s.market.UNIT();
        vm.startBroadcast(s.makerKey);
        s.usdg.faucet(deposit);
        require(s.usdg.approve(address(s.market), deposit), "approve failed");
        for (uint256 i; i < ASSETS; ++i) {
            s.market.mintSet(markets[i], SETS);
            offers[i] = s.market.postOffer(markets[i] * 2, SETS, PRICE);
        }
        vm.stopBroadcast();
    }

    function _fill(Session memory s, uint256 offerId) private {
        // PRICE is pUSDG base units per whole token, so no further scaling.
        uint256 cost = SETS * PRICE;
        require(cost >= s.market.minOddsValue(), "fill too small to set the odds");
        vm.startBroadcast(s.operatorKey);
        s.usdg.faucet(cost);
        require(s.usdg.approve(address(s.market), cost), "approve failed");
        s.market.fillOffer(offerId, SETS);
        vm.stopBroadcast();
    }

    // ---------------------------------------------------------------- Monday

    /// @dev Reuses a post-close round if one exists, because only the first one can settle.
    function _settle(Session memory s, uint256 weekendId, int256 price, uint256 time) private {
        GapMarket.Weekend memory w = s.market.getWeekend(weekendId);
        MockPriceFeed feed = _feed(s.market, w.assetId);
        uint80 latest = feed.latestRoundId();
        uint80 roundId = w.refRoundId + 1;
        while (roundId <= latest) {
            // Only the update time is needed.
            // forge-lint: disable-next-line(unused-return)
            (,,, uint256 updatedAt,) = feed.getRoundData(roundId);
            if (updatedAt >= w.closeTime) break;
            ++roundId;
        }

        vm.startBroadcast(s.operatorKey);
        if (roundId > latest) feed.pushPrice(price, time);
        s.market.settle(weekendId, roundId);
        vm.stopBroadcast();
    }

    function _cancelOffers(Session memory s, uint256 weekendId) private {
        uint256 count = s.market.offerCount();
        for (uint256 offerId = 1; offerId <= count; ++offerId) {
            GapMarket.Offer memory offer = s.market.getOffer(offerId);
            if (!offer.active || offer.maker != s.maker) continue;
            if (s.market.getMarket(offer.tokenId / 2).weekendId != weekendId) continue;
            vm.broadcast(s.makerKey);
            s.market.cancelOffer(offerId);
        }
    }

    function _redeem(Session memory s, uint256 weekendId) private {
        GapMarket.MarketSummary[] memory markets = s.market.weekendSummary(weekendId).markets;
        for (uint256 i; i < markets.length; ++i) {
            uint256 winner = markets[i].marketId * 2 + (markets[i].yesWon ? 0 : 1);
            _redeemFor(s.market, s.operatorKey, s.operator, winner);
            _redeemFor(s.market, s.makerKey, s.maker, winner);
        }
    }

    function _redeemFor(GapMarket market, uint256 key, address holder, uint256 tokenId) private {
        uint256 amount = market.balanceOf(holder, tokenId);
        if (amount == 0) return;
        vm.broadcast(key);
        market.redeem(tokenId, amount);
        console.log("Redeemed winning tokens:", amount, "for", holder);
    }

    function _report(Session memory s, uint256 weekendId) private view {
        GapMarket.WeekendSummary memory summary = s.market.weekendSummary(weekendId);
        console.log(string.concat(summary.symbol, " gap (bps): ", vm.toString(int256(summary.gapBps))));
        for (uint256 i; i < summary.markets.length; ++i) {
            console.log(
                string.concat(
                    "  strike ",
                    vm.toString(int256(summary.markets[i].strikeBps)),
                    summary.markets[i].yesWon ? ": YES won" : ": NO won"
                )
            );
        }
    }

    // ---------------------------------------------------------------- helpers

    function _session(GapMarket market, uint256 operatorKey, uint256 makerKey)
        private
        view
        returns (Session memory s)
    {
        _requireTestNetwork();
        s = Session({
            market: market,
            usdg: MockUSDG(address(market.collateral())),
            operatorKey: operatorKey,
            makerKey: makerKey,
            operator: vm.addr(operatorKey),
            maker: vm.addr(makerKey)
        });
        require(s.operator != s.maker, "MAKER_PRIVATE_KEY must be a different account");
        require(market.owner() == s.operator, "PRIVATE_KEY must be the owner of the market and its feeds");
        require(market.assetCount() >= ASSETS, "expected the NVDA, AAPL and SPY assets");
    }

    function _envMarket() private view returns (GapMarket) {
        string memory raw = vm.envOr("GAP_MARKET_ADDRESS", string(""));
        require(bytes(raw).length != 0, "GAP_MARKET_ADDRESS is not set: copy it from the deploy output");
        address market = vm.parseAddress(raw);
        require(market.code.length != 0, "no contract at GAP_MARKET_ADDRESS on this chain");
        return GapMarket(market);
    }

    /// @dev The later of the chain's time and this machine's. An idle local chain reports
    ///      the time of its last block, which can be long past.
    function _now() private view returns (uint256) {
        uint256 wall = vm.unixTime() / 1000;
        // Only picks a timestamp to publish; the contract enforces its own deadlines.
        // forge-lint: disable-next-line(block-timestamp)
        return block.timestamp > wall ? block.timestamp : wall;
    }

    function _latestWeekend(GapMarket market, uint256 assetId) private view returns (uint256) {
        for (uint256 id = market.weekendCount(); id != 0; --id) {
            if (market.getWeekend(id).assetId == assetId) return id;
        }
        return 0;
    }

    function _downFiveMarket(GapMarket market, uint256 weekendId) private view returns (uint256) {
        GapMarket.MarketSummary[] memory markets = market.weekendSummary(weekendId).markets;
        for (uint256 i; i < markets.length; ++i) {
            if (markets[i].strikeBps == DOWN_FIVE) return markets[i].marketId;
        }
        revert("this weekend has no down-5% market");
    }

    function _feed(GapMarket market, uint256 assetId) private view returns (MockPriceFeed) {
        return MockPriceFeed(address(market.getAsset(assetId).feed));
    }

    function _fridayPrice(uint256 index) private pure returns (int256) {
        return [int256(180e8), 230e8, 600e8][index];
    }

    /// @dev NVDA down 8%, AAPL up 1%, SPY down 2%.
    function _mondayPrice(uint256 index) private pure returns (int256) {
        return [int256(165.6e8), 232.3e8, 588e8][index];
    }
}
