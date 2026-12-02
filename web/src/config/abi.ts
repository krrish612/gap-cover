import { parseAbi } from 'viem';

/**
 * The parts of `GapMarket` the app uses. `test/abi.test.ts` compares every entry with
 * `out/` after `forge build`. `Status`: 0 Open, 1 Settled, 2 Voided.
 */
export const gapMarketAbi = parseAbi([
  'struct Asset { address feed; string symbol; bool active; }',
  'struct Weekend { uint256 assetId; int256 refPrice; uint80 refRoundId; uint64 refUpdatedAt; uint64 closeTime; int256 settlePrice; uint80 settleRoundId; int32 gapBps; uint8 status; }',
  'struct Offer { address maker; uint256 tokenId; uint256 amount; uint256 price; bool active; uint16 feeBps; }',
  'struct MarketSummary { uint256 marketId; int32 strikeBps; uint256 oddsBps; bool yesWon; }',
  'struct WeekendSummary { uint256 assetId; string symbol; int256 refPrice; int256 settlePrice; uint64 closeTime; uint8 status; int32 gapBps; MarketSummary[] markets; }',
  'function assetCount() view returns (uint256)',
  'function weekendCount() view returns (uint256)',
  'function offerCount() view returns (uint256)',
  'function getAsset(uint256) view returns (Asset)',
  'function getWeekend(uint256) view returns (Weekend)',
  'function getOffer(uint256) view returns (Offer)',
  'function getMarket(uint256) view returns (uint256 weekendId, int32 strikeBps, bool yesWon)',
  'function weekendSummary(uint256) view returns (WeekendSummary)',
  'function impliedOdds(uint256) view returns (uint256)',
  'function openWeekendOf(uint256) view returns (uint256)',
  'function balanceOf(address account, uint256 id) view returns (uint256)',
  'function isApprovedForAll(address account, address operator) view returns (bool)',
  'function mintSet(uint256 marketId, uint256 amount)',
  'function burnSet(uint256 marketId, uint256 amount)',
  'function postOffer(uint256 tokenId, uint256 amount, uint256 price) returns (uint256)',
  'function cancelOffer(uint256 offerId)',
  'function fillOffer(uint256 offerId, uint256 amount)',
  'function linkCover(uint256 marketId, bytes32 loanRef)',
  'function settle(uint256 weekendId, uint80 roundId)',
  'function voidWeekend(uint256 weekendId)',
  'function redeem(uint256 tokenId, uint256 amount)',
  'error WeekendNotOpen()',
  'error TradingClosed()',
  'error AlreadyOpen()',
  'error BadPrice()',
  'error BadRound()',
  'error NotFirstRoundAfterClose()',
  'error TooEarlyToVoid()',
  'error NotSettled()',
  'error BadStrikes()',
  'error NotMaker()',
  'error InsufficientAmount()',
  'error BadAsset()',
  'error BadFeed()',
  'error BadFee()',
  'error BadMarket()',
  'error OfferNotActive()',
  'error NotKeeper()',
]);

export const erc20Abi = parseAbi([
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function faucet(uint256 amount)',
  'error FaucetLimitExceeded(uint256 requested, uint256 max)',
]);

/** Chainlink's `AggregatorV3Interface`, as the contract reads it. */
export const feedAbi = parseAbi([
  'function getRoundData(uint80 roundId) view returns (uint80, int256 answer, uint256 startedAt, uint256 updatedAt, uint80)',
]);

export const Status = { Open: 0, Settled: 1, Voided: 2 } as const;
/** `MockUSDG.FAUCET_LIMIT`: 10,000 pUSDG per call. */
export const FAUCET_LIMIT = 10_000_000_000n;
