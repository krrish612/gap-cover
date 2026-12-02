import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from 'viem';

const CONTRACT_ERRORS: Record<string, string> = {
  WeekendNotOpen: 'This weekend is not open.',
  TradingClosed: 'Trading for this weekend has closed.',
  AlreadyOpen: 'This asset already has an open weekend.',
  BadPrice: 'The price must be above 0 and below 1 pUSDG.',
  BadRound: 'That price-feed round cannot settle this weekend.',
  NotFirstRoundAfterClose: 'That is not the first price-feed round after the close.',
  TooEarlyToVoid: 'It is too early to void this weekend.',
  NotSettled: 'This weekend is not settled yet.',
  NotMaker: 'Only the person who posted the offer can cancel it.',
  InsufficientAmount: 'You do not have enough, or the amount is too large.',
  BadMarket: 'That market does not exist.',
  OfferNotActive: 'That offer is no longer available.',
  NotKeeper: 'Only the owner or keeper can do that.',
  FaucetLimitExceeded: 'The faucet gives at most 10,000 pUSDG at a time.',
  ERC20InsufficientBalance: 'You do not have enough pUSDG.',
  ERC20InsufficientAllowance: 'Approve pUSDG first.',
  ERC1155InsufficientBalance: 'You do not hold enough of those tokens.',
};

/** A short, readable reason for a failed request. Never returns a stack trace. */
export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) {
      return 'You cancelled the request in your wallet.';
    }
    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name) return CONTRACT_ERRORS[name] ?? `The contract rejected this (${name}).`;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message.split('\n')[0]?.trim() || 'Something went wrong.';
  }
  return 'Something went wrong.';
}
