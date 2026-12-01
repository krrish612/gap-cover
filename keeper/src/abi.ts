import { parseAbi } from 'viem';

/** The parts of `GapMarket` the keeper uses, and all its errors. `test/abi.test.ts` checks them. */
export const marketAbi = parseAbi([
  'struct Asset { address feed; string symbol; bool active; }',
  'struct Weekend { uint256 assetId; int256 refPrice; uint80 refRoundId; uint64 refUpdatedAt; uint64 closeTime; int256 settlePrice; uint80 settleRoundId; int32 gapBps; uint8 status; }',

  'function assetCount() view returns (uint256)',
  'function getAsset(uint256 assetId) view returns (Asset)',
  'function getWeekend(uint256 weekendId) view returns (Weekend)',
  'function openWeekendOf(uint256 assetId) view returns (uint256)',
  'function owner() view returns (address)',
  'function keeper() view returns (address)',
  'function minPause() view returns (uint32)',
  'function voidAfter() view returns (uint32)',
  'function forceVoidAfter() view returns (uint32)',

  'function openWeekend(uint256 assetId) returns (uint256)',
  'function settle(uint256 weekendId, uint80 roundId)',
  'function voidWeekend(uint256 weekendId)',

  'error AlreadyOpen()',
  'error BadAsset()',
  'error BadFee()',
  'error BadFeed()',
  'error BadMarket()',
  'error BadPrice()',
  'error BadRound()',
  'error BadStrikes()',
  'error InsufficientAmount()',
  'error NotFirstRoundAfterClose()',
  'error NotKeeper()',
  'error NotMaker()',
  'error NotSettled()',
  'error OfferNotActive()',
  'error TooEarlyToVoid()',
  'error TradingClosed()',
  'error WeekendNotOpen()',

  // From OpenZeppelin.
  'error ERC1155InsufficientBalance(address sender, uint256 balance, uint256 needed, uint256 tokenId)',
  'error ERC1155InvalidApprover(address approver)',
  'error ERC1155InvalidArrayLength(uint256 idsLength, uint256 valuesLength)',
  'error ERC1155InvalidOperator(address operator)',
  'error ERC1155InvalidReceiver(address receiver)',
  'error ERC1155InvalidSender(address sender)',
  'error ERC1155MissingApprovalForAll(address operator, address owner)',
  'error OwnableInvalidOwner(address owner)',
  'error OwnableUnauthorizedAccount(address account)',
  'error ReentrancyGuardReentrantCall()',
  'error SafeCastOverflowedIntDowncast(uint8 bits, int256 value)',
  'error SafeCastOverflowedUintDowncast(uint8 bits, uint256 value)',
  'error SafeERC20FailedOperation(address token)',
]);

export const feedAbi = parseAbi([
  'function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)',
  'function getRoundData(uint80 _roundId) view returns (uint80, int256, uint256, uint256, uint80)',
  'error NoDataPresent()',
]);
