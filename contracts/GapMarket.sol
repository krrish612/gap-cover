// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";

/// @title GapMarket
/// @notice Weekend gap markets for tokenized stocks. Test-network prototype, play money only.
/// @dev One whole outcome token pays `UNIT` of collateral if it wins. For each market,
///      the YES token ID is `marketId * 2` and the NO token ID is `marketId * 2 + 1`.
///      Asset, weekend, market and offer IDs start at 1, so 0 always means "none".
contract GapMarket is ERC1155, Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for int256;
    using SafeCast for uint256;

    enum Status {
        Open,
        Settled,
        Voided
    }

    struct Asset {
        AggregatorV3Interface feed;
        string symbol;
        bool active;
    }

    struct Weekend {
        uint256 assetId;
        int256 refPrice; // Friday's last price
        uint80 refRoundId;
        uint64 refUpdatedAt;
        uint64 closeTime; // refUpdatedAt + minPause; trading stops here
        int256 settlePrice;
        uint80 settleRoundId;
        int32 gapBps; // (settle - ref) * 10000 / ref
        Status status;
    }

    struct Market {
        uint256 weekendId;
        int32 strikeBps; // -500: "opens 5% or more lower"; +500: "5% or more higher"
        bool yesWon; // set at settlement
    }

    struct Offer {
        address maker;
        uint256 tokenId;
        uint256 amount; // tokens left
        uint256 price; // collateral per token, 0 < price < UNIT
        bool active;
        uint16 feeBps; // fee that applies to this offer, fixed when it was posted
    }

    struct MarketSummary {
        uint256 marketId;
        int32 strikeBps;
        uint256 oddsBps;
        bool yesWon;
    }

    struct WeekendSummary {
        uint256 assetId;
        string symbol;
        int256 refPrice;
        int256 settlePrice;
        uint64 closeTime;
        Status status;
        int32 gapBps;
        MarketSummary[] markets;
    }

    event AssetAdded(uint256 indexed assetId, address feed, string symbol);
    event WeekendOpened(uint256 indexed weekendId, uint256 indexed assetId, int256 refPrice, uint64 closeTime);
    event SetMinted(uint256 indexed marketId, address indexed account, uint256 amount);
    event SetBurned(uint256 indexed marketId, address indexed account, uint256 amount);
    event OfferPosted(
        uint256 indexed offerId, address indexed maker, uint256 indexed tokenId, uint256 amount, uint256 price
    );
    event OfferCancelled(uint256 indexed offerId, uint256 amountReturned);
    event OfferFilled(uint256 indexed offerId, address indexed buyer, uint256 amount, uint256 price, uint256 fee);
    event CoverLinked(address indexed holder, uint256 indexed marketId, bytes32 loanRef);
    event WeekendSettled(uint256 indexed weekendId, int256 settlePrice, int32 gapBps);
    event WeekendVoided(uint256 indexed weekendId);
    event Redeemed(address indexed account, uint256 indexed tokenId, uint256 amount, uint256 payout);
    event KeeperSet(address indexed keeper);

    error WeekendNotOpen();
    error TradingClosed();
    error AlreadyOpen();
    error BadPrice();
    error BadRound();
    error NotFirstRoundAfterClose();
    error TooEarlyToVoid();
    error NotSettled();
    error BadStrikes();
    error NotMaker();
    error InsufficientAmount();
    // Not in the spec's list: cases none of the errors above describes.
    error BadAsset();
    error BadFeed();
    error BadFee();
    error BadMarket();
    error OfferNotActive();
    error NotKeeper();

    /// @notice Collateral paid by one winning token.
    uint256 public constant UNIT = 1e6;
    /// @notice A fill must pay at least this much to move the odds: 10 pUSDG.
    uint256 public constant minOddsValue = 10e6;
    /// @notice A settlement price must be at least this long after Friday's price.
    uint32 public constant minPause = 40 hours;
    /// @notice After the close, an unsettled weekend can be voided once this has passed.
    uint32 public constant voidAfter = 7 days;
    /// @notice After the close, any unsettled weekend can be voided once this has passed.
    uint32 public constant forceVoidAfter = 14 days;

    uint256 private constant BPS = 10_000;
    int256 private constant SIGNED_BPS = 10_000;
    uint16 private constant MAX_FEE_BPS = 300;
    uint256 private constant MAX_STRIKES = 8;
    uint8 private constant FEED_DECIMALS = 8;
    /// @dev Chainlink proxy round IDs are `(phaseId << 64) | aggregatorRoundId`.
    uint256 private constant PHASE_OFFSET = 64;

    /// @notice What contracts are paid in.
    IERC20 public immutable collateral;
    /// @notice Receives fees.
    address public immutable treasury;
    /// @notice Fee on filled orders, paid out of the maker's proceeds.
    uint16 public feeBps = 100;
    /// @notice May open weekends, alongside the owner. Zero means no keeper.
    address public keeper;

    uint256 public assetCount;
    uint256 public weekendCount;
    uint256 public marketCount;
    uint256 public offerCount;

    /// @notice The asset's open weekend, or 0.
    mapping(uint256 assetId => uint256 weekendId) public openWeekendOf;
    /// @notice Price of the token's most recent fill worth at least `minOddsValue`, or 0.
    mapping(uint256 tokenId => uint256 price) public lastPrice;

    mapping(uint256 assetId => Asset) private _assets;
    mapping(uint256 weekendId => Weekend) private _weekends;
    mapping(uint256 marketId => Market) private _markets;
    mapping(uint256 offerId => Offer) private _offers;
    mapping(uint256 weekendId => uint256[] marketIds) private _weekendMarkets;
    int32[] private _strikes;

    constructor(IERC20 collateral_) ERC1155("") Ownable(msg.sender) {
        collateral = collateral_;
        treasury = msg.sender;
    }

    // ---------------------------------------------------------------- settings

    function addAsset(AggregatorV3Interface feed, string calldata symbol)
        external
        onlyOwner
        returns (uint256 assetId)
    {
        if (feed.decimals() != FEED_DECIMALS) revert BadFeed();
        assetId = ++assetCount;
        _assets[assetId] = Asset({feed: feed, symbol: symbol, active: true});
        emit AssetAdded(assetId, address(feed), symbol);
    }

    /// @notice Sets the strikes used for weekends opened from now on.
    function setStrikes(int32[] calldata strikes) external onlyOwner {
        uint256 length = strikes.length;
        if (length == 0 || length > MAX_STRIKES) revert BadStrikes();
        // One bad entry rejects the whole list, and the list has at most 8 entries.
        for (uint256 i; i < length; ++i) {
            // forge-lint: disable-next-line(require-revert-in-loop)
            if (strikes[i] == 0) revert BadStrikes();
            for (uint256 j; j < i; ++j) {
                // forge-lint: disable-next-line(require-revert-in-loop)
                if (strikes[i] == strikes[j]) revert BadStrikes();
            }
        }
        _strikes = strikes;
    }

    function setFeeBps(uint16 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert BadFee();
        // The spec lists no fee event; each `OfferFilled` reports the fee charged.
        // forge-lint: disable-next-line(missing-events-arithmetic)
        feeBps = newFeeBps;
    }

    /// @notice Replaces the keeper. The zero address removes it.
    // Zero is a valid value: it means only the owner can open weekends.
    // forge-lint: disable-next-line(missing-zero-check)
    function setKeeper(address newKeeper) external onlyOwner {
        keeper = newKeeper;
        emit KeeperSet(newKeeper);
    }

    // ---------------------------------------------------------------- weekends

    /// @notice Records the feed's latest price as Friday's price and creates the markets.
    /// @dev The caller is trusted to call this only after Friday's close.
    function openWeekend(uint256 assetId) external nonReentrant returns (uint256 weekendId) {
        if (msg.sender != keeper && msg.sender != owner()) revert NotKeeper();
        Asset storage asset = _assets[assetId];
        if (!asset.active) revert BadAsset();
        if (openWeekendOf[assetId] != 0) revert AlreadyOpen();
        uint256 length = _strikes.length;
        if (length == 0) revert BadStrikes();

        // `startedAt` and `answeredInRound` are not needed.
        // forge-lint: disable-next-line(unused-return)
        (uint80 roundId, int256 answer,, uint256 updatedAt,) = asset.feed.latestRoundData();
        if (answer <= 0) revert BadPrice();
        if (updatedAt == 0) revert BadRound();
        // A price this old would open a weekend nobody can trade.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp >= updatedAt + minPause) revert TradingClosed();

        weekendId = ++weekendCount;
        uint64 closeTime = (updatedAt + minPause).toUint64();
        _weekends[weekendId] = Weekend({
            assetId: assetId,
            refPrice: answer,
            refRoundId: roundId,
            refUpdatedAt: updatedAt.toUint64(),
            closeTime: closeTime,
            settlePrice: 0,
            settleRoundId: 0,
            gapBps: 0,
            status: Status.Open
        });
        openWeekendOf[assetId] = weekendId;

        for (uint256 i; i < length; ++i) {
            uint256 marketId = ++marketCount;
            _markets[marketId] = Market({weekendId: weekendId, strikeBps: _strikes[i], yesWon: false});
            _weekendMarkets[weekendId].push(marketId);
        }

        emit WeekendOpened(weekendId, assetId, answer, closeTime);
    }

    /// @notice Settles with `roundId`, which must be the first feed update at or after `closeTime`.
    ///         Anyone can call it.
    function settle(uint256 weekendId, uint80 roundId) external nonReentrant {
        Weekend storage weekend = _requireOpen(weekendId);
        uint80 refRoundId = weekend.refRoundId;
        // A new phase's aggregator can hold rounds from before it was switched in, so it has
        // its own "first round after close". Only the reference round's phase counts.
        if (roundId <= refRoundId || !_samePhase(roundId, refRoundId)) revert BadRound();
        AggregatorV3Interface feed = _assets[weekend.assetId].feed;
        uint256 closeTime = weekend.closeTime;

        (int256 answer, uint256 updatedAt) = _readRound(feed, roundId);
        if (updatedAt < closeTime) revert NotFirstRoundAfterClose();
        (, uint256 previousUpdatedAt) = _readRound(feed, roundId - 1);
        if (previousUpdatedAt >= closeTime) revert NotFirstRoundAfterClose();
        // No round after the reference can be older than it; such data proves nothing.
        if (previousUpdatedAt < weekend.refUpdatedAt) revert BadRound();
        if (answer <= 0) revert BadPrice();

        // Signed division rounds toward zero.
        int256 refPrice = weekend.refPrice;
        int32 gapBps = ((answer - refPrice) * SIGNED_BPS / refPrice).toInt32();

        weekend.settlePrice = answer;
        weekend.settleRoundId = roundId;
        weekend.gapBps = gapBps;
        weekend.status = Status.Settled;
        delete openWeekendOf[weekend.assetId];

        uint256[] storage marketIds = _weekendMarkets[weekendId];
        uint256 length = marketIds.length;
        for (uint256 i; i < length; ++i) {
            Market storage market = _markets[marketIds[i]];
            int32 strike = market.strikeBps;
            market.yesWon = strike < 0 ? gapBps <= strike : gapBps >= strike;
        }

        emit WeekendSettled(weekendId, answer, gapBps);
    }

    /// @notice Voids a weekend that was not settled in time. Every token then pays half.
    ///         Anyone can call it: after `voidAfter` if the feed has published nothing since
    ///         the close, and after `forceVoidAfter` regardless.
    function voidWeekend(uint256 weekendId) external nonReentrant {
        Weekend storage weekend = _requireOpen(weekendId);
        uint256 closeTime = weekend.closeTime;
        // A few seconds of timestamp drift do not matter against deadlines of days.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp <= closeTime + voidAfter) revert TooEarlyToVoid();
        // The forced path must not read the feed, so a broken feed cannot lock funds.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp <= closeTime + forceVoidAfter) {
            // Only the latest round ID and update time are needed.
            // forge-lint: disable-next-line(unused-return)
            (uint80 latestId,,, uint256 latestUpdatedAt,) = _assets[weekend.assetId].feed.latestRoundData();
            // "Quiet" must be shown by the feed phase that can settle this weekend. A zero or
            // older timestamp, or another phase, says nothing about it.
            bool quiet = _samePhase(latestId, weekend.refRoundId) && latestUpdatedAt >= weekend.refUpdatedAt
                && latestUpdatedAt < closeTime;
            if (!quiet) revert TooEarlyToVoid();
        }

        weekend.status = Status.Voided;
        delete openWeekendOf[weekend.assetId];

        emit WeekendVoided(weekendId);
    }

    // ---------------------------------------------------------------- sets

    /// @notice Deposits `amount * UNIT` collateral for `amount` YES and `amount` NO tokens.
    function mintSet(uint256 marketId, uint256 amount) external nonReentrant {
        _requireTradable(_requireMarket(marketId).weekendId);

        emit SetMinted(marketId, msg.sender, amount);
        collateral.safeTransferFrom(msg.sender, address(this), amount * UNIT);
        (uint256[] memory ids, uint256[] memory amounts) = _pair(marketId, amount);
        _mintBatch(msg.sender, ids, amounts, "");
    }

    /// @notice Returns `amount` YES and `amount` NO tokens for `amount * UNIT` collateral.
    function burnSet(uint256 marketId, uint256 amount) external nonReentrant {
        _requireOpen(_requireMarket(marketId).weekendId);

        emit SetBurned(marketId, msg.sender, amount);
        (uint256[] memory ids, uint256[] memory amounts) = _pair(marketId, amount);
        _burnBatch(msg.sender, ids, amounts);
        collateral.safeTransfer(msg.sender, amount * UNIT);
    }

    // ---------------------------------------------------------------- order book

    /// @notice Moves tokens into the contract and offers them for sale.
    function postOffer(uint256 tokenId, uint256 amount, uint256 price)
        external
        nonReentrant
        returns (uint256 offerId)
    {
        _requireTradable(_requireMarket(tokenId / 2).weekendId);
        if (price == 0 || price >= UNIT) revert BadPrice();
        if (amount == 0) revert InsufficientAmount();

        offerId = ++offerCount;
        _offers[offerId] =
            Offer({maker: msg.sender, tokenId: tokenId, amount: amount, price: price, active: true, feeBps: feeBps});
        emit OfferPosted(offerId, msg.sender, tokenId, amount, price);

        // `_update` skips the receiver check, so this contract needs no receive hook and
        // plain transfers to it are rejected.
        uint256[] memory ids = new uint256[](1);
        uint256[] memory amounts = new uint256[](1);
        ids[0] = tokenId;
        amounts[0] = amount;
        _update(msg.sender, address(this), ids, amounts);
    }

    /// @notice Returns an offer's remaining tokens to its maker. Allowed at any time.
    function cancelOffer(uint256 offerId) external nonReentrant {
        Offer storage offer = _requireActiveOffer(offerId);
        if (offer.maker != msg.sender) revert NotMaker();

        uint256 amount = offer.amount;
        offer.amount = 0;
        offer.active = false;
        emit OfferCancelled(offerId, amount);

        _safeTransferFrom(address(this), msg.sender, offer.tokenId, amount, "");
    }

    /// @notice Buys `amount` tokens from an offer. The buyer pays `amount * price`;
    ///         the fee (rounded down) goes to the treasury and the rest to the maker.
    function fillOffer(uint256 offerId, uint256 amount) external nonReentrant {
        Offer storage offer = _requireActiveOffer(offerId);
        uint256 tokenId = offer.tokenId;
        _requireTradable(_markets[tokenId / 2].weekendId);
        // A zero fill would set the odds for free.
        if (amount == 0 || amount > offer.amount) revert InsufficientAmount();

        address maker = offer.maker;
        uint256 price = offer.price;
        uint256 cost = amount * price;
        uint256 fee = cost * offer.feeBps / BPS;

        offer.amount -= amount;
        if (offer.amount == 0) offer.active = false;
        // Small fills trade as normal but do not set the odds.
        if (cost >= minOddsValue) lastPrice[tokenId] = price;
        emit OfferFilled(offerId, msg.sender, amount, price, fee);

        if (fee != 0) collateral.safeTransferFrom(msg.sender, treasury, fee);
        collateral.safeTransferFrom(msg.sender, maker, cost - fee);
        _safeTransferFrom(address(this), msg.sender, tokenId, amount, "");
    }

    // ---------------------------------------------------------------- cover and redemption

    /// @notice Records that the caller's cover relates to a loan. It only emits an event.
    ///         The caller must hold the market's YES token at the time of the call.
    function linkCover(uint256 marketId, bytes32 loanRef) external {
        _requireMarket(marketId);
        if (balanceOf(msg.sender, marketId * 2) == 0) revert InsufficientAmount();
        emit CoverLinked(msg.sender, marketId, loanRef);
    }

    /// @notice Burns tokens of a settled or voided weekend and pays what they are worth.
    function redeem(uint256 tokenId, uint256 amount) external nonReentrant {
        Market storage market = _requireMarket(tokenId / 2);
        Status status = _weekends[market.weekendId].status;
        if (status == Status.Open) revert NotSettled();

        uint256 payout = 0;
        if (status == Status.Voided) {
            payout = amount * UNIT / 2;
        } else {
            bool isYes = tokenId % 2 == 0;
            if (isYes == market.yesWon) payout = amount * UNIT;
        }

        emit Redeemed(msg.sender, tokenId, amount, payout);
        _burn(msg.sender, tokenId, amount);
        if (payout != 0) collateral.safeTransfer(msg.sender, payout);
    }

    // ---------------------------------------------------------------- reads

    /// @notice The last qualifying YES trade price as a chance in basis points (1200 = 12%).
    ///         0 means no YES fill has reached `minOddsValue`, or its price rounds to 0.
    function impliedOdds(uint256 marketId) external view returns (uint256) {
        _requireMarket(marketId);
        return _odds(marketId);
    }

    function weekendSummary(uint256 weekendId) external view returns (WeekendSummary memory summary) {
        _requireWeekend(weekendId);
        Weekend storage weekend = _weekends[weekendId];
        uint256[] storage marketIds = _weekendMarkets[weekendId];
        uint256 length = marketIds.length;

        MarketSummary[] memory markets = new MarketSummary[](length);
        for (uint256 i; i < length; ++i) {
            uint256 marketId = marketIds[i];
            Market storage market = _markets[marketId];
            markets[i] = MarketSummary({
                marketId: marketId,
                strikeBps: market.strikeBps,
                oddsBps: _odds(marketId),
                yesWon: market.yesWon
            });
        }

        summary = WeekendSummary({
            assetId: weekend.assetId,
            symbol: _assets[weekend.assetId].symbol,
            refPrice: weekend.refPrice,
            settlePrice: weekend.settlePrice,
            closeTime: weekend.closeTime,
            status: weekend.status,
            gapBps: weekend.gapBps,
            markets: markets
        });
    }

    function getAsset(uint256 assetId) external view returns (Asset memory) {
        return _assets[assetId];
    }

    function getWeekend(uint256 weekendId) external view returns (Weekend memory) {
        return _weekends[weekendId];
    }

    function getMarket(uint256 marketId) external view returns (Market memory) {
        return _markets[marketId];
    }

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        return _offers[offerId];
    }

    // ---------------------------------------------------------------- internal

    /// @dev A weekend that does not exist would read as `Open`, so check the ID first.
    function _requireWeekend(uint256 weekendId) private view {
        if (weekendId == 0 || weekendId > weekendCount) revert WeekendNotOpen();
    }

    function _requireOpen(uint256 weekendId) private view returns (Weekend storage weekend) {
        _requireWeekend(weekendId);
        weekend = _weekends[weekendId];
        if (weekend.status != Status.Open) revert WeekendNotOpen();
    }

    /// @dev Trading needs an open weekend and a time before `closeTime`.
    function _requireTradable(uint256 weekendId) private view {
        // The close is set hours before the feed restarts, so timestamp drift does not matter.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp >= _requireOpen(weekendId).closeTime) revert TradingClosed();
    }

    function _odds(uint256 marketId) private view returns (uint256) {
        return lastPrice[marketId * 2] * BPS / UNIT;
    }

    function _requireMarket(uint256 marketId) private view returns (Market storage market) {
        market = _markets[marketId];
        if (market.weekendId == 0) revert BadMarket();
    }

    function _requireActiveOffer(uint256 offerId) private view returns (Offer storage offer) {
        offer = _offers[offerId];
        if (!offer.active) revert OfferNotActive();
    }

    /// @dev Reverts `BadRound` if the round is missing, whether the feed reverts or returns zeros.
    ///      A zero timestamp must never pass as "before the close".
    function _readRound(AggregatorV3Interface feed, uint80 roundId)
        private
        view
        returns (int256 answer, uint256 updatedAt)
    {
        try feed.getRoundData(roundId) returns (uint80, int256 price, uint256, uint256 time, uint80) {
            if (time == 0) revert BadRound();
            return (price, time);
        } catch {
            revert BadRound();
        }
    }

    function _samePhase(uint80 a, uint80 b) private pure returns (bool) {
        return uint256(a) >> PHASE_OFFSET == uint256(b) >> PHASE_OFFSET;
    }

    /// @dev The YES and NO token IDs of a market, each with `amount`.
    function _pair(uint256 marketId, uint256 amount)
        private
        pure
        returns (uint256[] memory ids, uint256[] memory amounts)
    {
        ids = new uint256[](2);
        amounts = new uint256[](2);
        ids[0] = marketId * 2;
        ids[1] = marketId * 2 + 1;
        amounts[0] = amount;
        amounts[1] = amount;
    }
}
