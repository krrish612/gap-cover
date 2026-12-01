import type { FeedReader, RoundData, WeekendState } from '../src/types.ts';

/** Friday's reference price time and the close, 40 hours later. */
export const REF_TIME = 1_000_000n;
export const CLOSE = REF_TIME + 144_000n;
export const PRICE = 180_00000000n;

export const roundId = (aggregatorRound: bigint, phase = 0n): bigint =>
  (phase << 64n) | aggregatorRound;

export interface FakeFeed extends FeedReader {
  /** Round IDs read, in order. */
  reads: bigint[];
  latestReads: number;
}

/**
 * A feed holding exactly the given rounds, as `[id, updatedAt, answer?]`.
 * The last one listed is the latest. Anything else reverts (`null`).
 */
export function fakeFeed(rounds: readonly (readonly [bigint, bigint, bigint?])[]): FakeFeed {
  const stored = new Map<bigint, RoundData>(
    rounds.map(([id, updatedAt, answer]) => [id, { roundId: id, updatedAt, answer: answer ?? PRICE }]),
  );
  const last = rounds.at(-1)?.[0];
  const feed: FakeFeed = {
    reads: [],
    latestReads: 0,
    latestRound() {
      feed.latestReads += 1;
      return Promise.resolve(last === undefined ? null : (stored.get(last) ?? null));
    },
    round(id) {
      feed.reads.push(id);
      return Promise.resolve(stored.get(id) ?? null);
    },
  };
  return feed;
}

export function weekend(overrides: Partial<WeekendState> = {}): WeekendState {
  return {
    weekendId: 1n,
    assetId: 1n,
    refRoundId: roundId(10n),
    refUpdatedAt: REF_TIME,
    closeTime: CLOSE,
    status: 0,
    ...overrides,
  };
}
