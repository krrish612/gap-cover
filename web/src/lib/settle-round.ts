export interface FeedRound {
  answer: bigint;
  updatedAt: bigint;
}

/** Reads one round. Null for a round that reverts or holds no data. */
export interface RoundReader {
  round(roundId: bigint): Promise<FeedRound | null>;
}

export interface SettleTarget {
  refRoundId: bigint;
  refUpdatedAt: bigint;
  closeTime: bigint;
}

export type SettleRound =
  | { kind: 'found'; roundId: bigint; answer: bigint; updatedAt: bigint }
  | { kind: 'waiting'; reason: string }
  | { kind: 'blocked'; reason: string };

/** This many missing rounds in a row means the feed has not published anything further. */
const END_OF_DATA = 3;

const phaseOf = (roundId: bigint): bigint => roundId >> 64n;

/**
 * Finds the round `GapMarket.settle` accepts: in the reference round's phase, the first one
 * updated at or after the close, directly after a round that is before the close and not older
 * than the reference. The contract checks all of this again.
 */
export async function findSettleRound(
  feed: RoundReader,
  target: SettleTarget,
  maxSteps = 500,
): Promise<SettleRound> {
  const phase = phaseOf(target.refRoundId);
  const waiting = {
    kind: 'waiting',
    reason: 'The price feed has not published since trading closed.',
  } as const;
  let previous: FeedRound | null = { answer: 0n, updatedAt: target.refUpdatedAt };
  let missing = 0;
  for (let step = 1n; step <= BigInt(maxSteps); step += 1n) {
    const roundId = target.refRoundId + step;
    if (phaseOf(roundId) !== phase) {
      return { kind: 'blocked', reason: 'The price feed changed phase; this weekend can only be voided.' };
    }
    const raw = await feed.round(roundId);
    const round = raw && raw.updatedAt !== 0n ? raw : null;
    if (round && round.updatedAt >= target.closeTime) {
      if (!previous) {
        return { kind: 'blocked', reason: `Round ${roundId - 1n} is missing, so round ${roundId} cannot be proved first.` };
      }
      if (round.answer <= 0n) {
        return { kind: 'blocked', reason: 'The first price after the close is not positive; this weekend can only be voided.' };
      }
      return { kind: 'found', roundId, answer: round.answer, updatedAt: round.updatedAt };
    }
    missing = round ? 0 : missing + 1;
    if (missing === END_OF_DATA) return waiting;
    previous = round;
  }
  return { kind: 'blocked', reason: `No settling round within ${maxSteps} rounds of the reference price.` };
}
