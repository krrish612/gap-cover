import { UNIT } from './format';

/** `GapMarket.minOddsValue`: a fill must pay at least this much to change the odds. */
export const MIN_ODDS_VALUE = 10n * UNIT;

export interface FillBreakdown {
  /** What the buyer pays: `amount * price`. */
  cost: bigint;
  /** Goes to the treasury; taken out of the maker's side, so the buyer pays only `cost`. */
  fee: bigint;
  makerReceives: bigint;
  setsOdds: boolean;
}

/** The split `fillOffer` makes, using the fee rate fixed when the offer was posted. */
export function fillBreakdown(amount: bigint, price: bigint, feeBps: bigint | number): FillBreakdown {
  const cost = amount * price;
  const fee = (cost * BigInt(feeBps)) / 10_000n;
  return { cost, fee, makerReceives: cost - fee, setsOdds: cost >= MIN_ODDS_VALUE };
}
