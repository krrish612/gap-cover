import { phaseOf, type FeedReader, type RoundData, type WeekendState } from './types.ts';

export type FindResult = { warnings: string[] } & (
  | { kind: 'found'; roundId: bigint; answer: bigint; updatedAt: bigint }
  | { kind: 'waiting'; reason: string }
  | { kind: 'blocked'; reason: string }
);

/** This many missing rounds in a row means a forward search has run off the end of the phase. */
const END_OF_PHASE = 3;

/** A round with a zero timestamp holds no data, whatever else it says. */
async function readRound(feed: FeedReader, roundId: bigint): Promise<RoundData | null> {
  const round = await feed.round(roundId);
  return round && round.updatedAt !== 0n ? round : null;
}

function blocked(reason: string, warnings: string[]): FindResult {
  return { kind: 'blocked', reason, warnings };
}

function missingBefore(candidate: bigint, warnings: string[]): FindResult {
  return blocked(
    `round ${candidate - 1n} is missing, so round ${candidate} cannot be proved to be the first after the close`,
    warnings,
  );
}

/** Applies the contract's remaining conditions to the pair found either side of the close. */
function judge(
  candidate: RoundData,
  previous: RoundData,
  weekend: WeekendState,
  warnings: string[],
): FindResult {
  if (previous.updatedAt < weekend.refUpdatedAt) {
    return blocked(
      `round ${previous.roundId} is older than the reference price, so round ${candidate.roundId} cannot settle`,
      warnings,
    );
  }
  if (candidate.answer <= 0n) {
    return blocked(
      `the first price after the close (round ${candidate.roundId}) is not positive; this weekend can only be voided`,
      warnings,
    );
  }
  const { roundId, answer, updatedAt } = candidate;
  return { kind: 'found', roundId, answer, updatedAt, warnings };
}

/** Walks back from `latest`, which is at or after the close. Null when `maxSteps` is not enough. */
async function searchBackward(
  feed: FeedReader,
  weekend: WeekendState,
  latest: RoundData,
  maxSteps: number,
  warnings: string[],
): Promise<FindResult | null> {
  // The earliest round seen so far that is at or after the close.
  let candidate = latest;
  let gapSeen = false;
  let steps = 0;
  for (let id = latest.roundId - 1n; id >= weekend.refRoundId; id -= 1n) {
    if (steps === maxSteps) return null;
    steps += 1;
    const round = await readRound(feed, id);
    if (!round) {
      if (!gapSeen) warnings.push(`round ${id} is missing from the feed`);
      gapSeen = true;
    } else if (round.updatedAt >= weekend.closeTime) {
      candidate = round;
    } else {
      // Only the round directly before the candidate proves it came first.
      return round.roundId === candidate.roundId - 1n
        ? judge(candidate, round, weekend, warnings)
        : missingBefore(candidate.roundId, warnings);
    }
  }
  return blocked('no round before the close exists back to the reference round', warnings);
}

/** Walks forward from the reference round, staying in its phase. */
async function searchForward(
  feed: FeedReader,
  weekend: WeekendState,
  maxSteps: number,
  warnings: string[],
): Promise<FindResult> {
  const phase = phaseOf(weekend.refRoundId);
  const noRound = `phase ${phase} has no round after the close; if none appears, the weekend can only be voided`;
  let previous = await readRound(feed, weekend.refRoundId);
  let missingInARow = 0;
  for (let step = 1n; step <= BigInt(maxSteps); step += 1n) {
    const id = weekend.refRoundId + step;
    if (phaseOf(id) !== phase) return blocked(noRound, warnings);
    const round = await readRound(feed, id);
    if (round && round.updatedAt >= weekend.closeTime) {
      return previous ? judge(round, previous, weekend, warnings) : missingBefore(id, warnings);
    }
    missingInARow = round ? 0 : missingInARow + 1;
    if (missingInARow === END_OF_PHASE) return blocked(noRound, warnings);
    previous = round;
  }
  return blocked(
    `no settleable round within MAX_ROUND_WALK=${maxSteps} rounds of either end; raise it and run again`,
    warnings,
  );
}

/**
 * Finds the only round `settle` accepts: in the reference round's phase, the first one updated
 * at or after the close, with the round before it present, before the close and not older than
 * the reference. The contract checks all of this again.
 */
export async function findSettlementRound(
  feed: FeedReader,
  weekend: WeekendState,
  maxSteps: number,
): Promise<FindResult> {
  const warnings: string[] = [];
  const latest = await feed.latestRound();
  if (!latest || latest.updatedAt === 0n) return blocked('the latest round cannot be read', warnings);

  const refPhase = phaseOf(weekend.refRoundId);
  const latestPhase = phaseOf(latest.roundId);
  if (latestPhase < refPhase) {
    return blocked(
      `the latest round is in phase ${latestPhase}, before the reference round's phase ${refPhase}`,
      warnings,
    );
  }
  if (latestPhase > refPhase) {
    warnings.push(
      `the feed moved to phase ${latestPhase}; only phase ${refPhase} can settle, searching it forward from the reference round`,
    );
    return searchForward(feed, weekend, maxSteps, warnings);
  }
  if (latest.updatedAt < weekend.closeTime) {
    return { kind: 'waiting', reason: 'no price since the close yet', warnings };
  }

  const result = await searchBackward(feed, weekend, latest, maxSteps, warnings);
  if (result) return result;
  warnings.push(
    `walked back ${maxSteps} rounds without reaching the close, searching forward from the reference round`,
  );
  return searchForward(feed, weekend, maxSteps, warnings);
}
