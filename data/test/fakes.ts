import type { Round, RoundSource } from '../src/history.ts';

export const id = (aggregatorRound: bigint, phase = 1n): bigint => (phase << 64n) | aggregatorRound;
export const PRICE = 180_00000000n;

export interface FakeFeed extends RoundSource {
  /** Round IDs asked for, in order. */
  reads: bigint[];
}

/** A feed holding `[roundId, updatedAt, answer?]`; the last listed is the latest. */
export function fakeFeed(rounds: readonly (readonly [bigint, bigint, bigint?])[]): FakeFeed {
  const stored = new Map<bigint, Round>(
    rounds.map(([roundId, updatedAt, answer]) => [
      roundId,
      { roundId, updatedAt, answer: answer ?? PRICE },
    ]),
  );
  const last = rounds.at(-1)?.[0];
  const feed: FakeFeed = {
    reads: [],
    latest: () => Promise.resolve(last === undefined ? null : (stored.get(last) ?? null)),
    round: (roundId) => {
      feed.reads.push(roundId);
      return Promise.resolve(stored.get(roundId) ?? null);
    },
  };
  return feed;
}
