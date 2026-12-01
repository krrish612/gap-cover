import type { Address } from 'viem';

export interface RoundData {
  roundId: bigint;
  answer: bigint;
  updatedAt: bigint;
}

/**
 * Reads one price feed. `null` means the feed contract reverted: it has no such data.
 * A failed request throws instead, so an outage is never mistaken for a missing round.
 */
export interface FeedReader {
  latestRound(): Promise<RoundData | null>;
  round(roundId: bigint): Promise<RoundData | null>;
}

/** `GapMarket.Status`, in the contract's order. */
export const STATUS = { open: 0, settled: 1, voided: 2 } as const;

export interface WeekendState {
  weekendId: bigint;
  assetId: bigint;
  refRoundId: bigint;
  refUpdatedAt: bigint;
  closeTime: bigint;
  status: number;
}

export interface AssetState {
  assetId: bigint;
  symbol: string;
  feed: Address;
  active: boolean;
  /** 0 when the asset has no open weekend. */
  openWeekendId: bigint;
}

/** The contract's timing constants, read from it. */
export interface Rules {
  minPause: bigint;
  voidAfter: bigint;
  forceVoidAfter: bigint;
}

/** Chainlink proxy round IDs are `(phaseId << 64) | aggregatorRoundId`. */
export function phaseOf(roundId: bigint): bigint {
  return roundId >> 64n;
}
