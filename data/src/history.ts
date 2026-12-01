import { formatNewYork } from './calendar.ts';

export interface Round {
  roundId: bigint;
  answer: bigint;
  updatedAt: bigint;
}

/** `null` means the feed has no such round. A failed request throws. */
export interface RoundSource {
  latest(): Promise<Round | null>;
  round(roundId: bigint): Promise<Round | null>;
}

export interface HistoryOptions {
  /** The most round IDs to read, newest first. */
  maxRounds: number;
  batch: number;
  /** Awaited between batches. */
  pause: () => Promise<void>;
  log: (line: string) => void;
}

export interface History {
  /** Oldest first. */
  rounds: Round[];
  missing: number;
  /** True when `maxRounds` stopped the walk before the start of the history. */
  truncated: boolean;
}

/** Chainlink proxy round IDs are `(phaseId << 64) | aggregatorRoundId`. */
const PHASE_BITS = 64n;
const AGGREGATOR_MASK = (1n << PHASE_BITS) - 1n;
/** How far a search for the end of a phase will look, and how wide a gap it steps over. */
const SEARCH_CEILING = 1n << 40n;
const GAP_TOLERANCE = 2n;
const PROGRESS_EVERY = 25;

const idOf = (phase: bigint, aggregatorRound: bigint): bigint =>
  (phase << PHASE_BITS) | aggregatorRound;

/** A round with a zero timestamp holds no data, whatever else it says. */
async function read(source: RoundSource, roundId: bigint): Promise<Round | null> {
  const round = await source.round(roundId);
  return round && round.updatedAt !== 0n ? round : null;
}

/**
 * The last aggregator round of an earlier phase, using only `getRoundData`: double until
 * nothing is there, then bisect. Null if the phase has no round 1.
 */
async function lastRoundOf(source: RoundSource, phase: bigint): Promise<bigint | null> {
  const present = async (n: bigint): Promise<boolean> => {
    for (let k = n; k <= n + GAP_TOLERANCE; k += 1n) {
      if (await read(source, idOf(phase, k))) return true;
    }
    return false;
  };
  if (!(await present(1n))) return null;
  let low = 1n;
  let high = 2n;
  while (high < SEARCH_CEILING && (await present(high))) {
    low = high;
    high *= 2n;
  }
  while (high - low > 1n) {
    const middle = (low + high) / 2n;
    if (await present(middle)) low = middle;
    else high = middle;
  }
  for (let n = low + GAP_TOLERANCE; n > low; n -= 1n) {
    if (await read(source, idOf(phase, n))) return n;
  }
  return low;
}

/** Walks back from the latest round, through earlier phases, to the start of the history. */
export async function collectRounds(
  source: RoundSource,
  options: HistoryOptions,
): Promise<History> {
  const { batch, pause, log } = options;
  const latest = await source.latest();
  if (!latest || latest.updatedAt === 0n) throw new Error('the latest round cannot be read');

  const latestPhase = latest.roundId >> PHASE_BITS;
  // A plain aggregator, such as the mock, has only "phase 0".
  const firstPhase = latestPhase === 0n ? 0n : 1n;
  const rounds: Round[] = [latest];
  let budget = options.maxRounds - 1;
  let missing = 0;
  let batches = 0;
  let truncated = false;
  /** The phase most recently added, which is newer than the one being read. */
  let newerPhase = latestPhase;
  let earliestNewer: Round = latest;

  for (let phase = latestPhase; phase >= firstPhase; phase -= 1n) {
    const isLatest = phase === latestPhase;
    if (!isLatest && budget <= 0) {
      truncated = true;
      break;
    }
    let next = isLatest
      ? (latest.roundId & AGGREGATOR_MASK) - 1n
      : await lastRoundOf(source, phase);
    if (next === null) {
      log(`phase ${phase} has no round 1: skipped`);
      continue;
    }
    const found: Round[] = [];
    while (next >= 1n && budget > 0) {
      if (batches > 0) await pause();
      batches += 1;
      const size = Math.min(batch, budget, Number(next < BigInt(batch) ? next : BigInt(batch)));
      const first: bigint = next;
      const ids = Array.from({ length: size }, (_, i) => idOf(phase, first - BigInt(i)));
      for (const round of await Promise.all(ids.map((roundId) => read(source, roundId)))) {
        if (round) found.push(round);
        else missing += 1;
      }
      budget -= size;
      next -= BigInt(size);
      if (batches % PROGRESS_EVERY === 0) {
        log(`read down to round ${next + 1n} of phase ${phase}`);
      }
    }

    // Where phases overlap, the newer one is what the proxy has been serving.
    const cutoff = isLatest ? undefined : earliestNewer.updatedAt;
    const usable = cutoff === undefined ? found : found.filter((r) => r.updatedAt < cutoff);
    const last = usable[0];
    if (!isLatest && last) {
      const dropped = found.length - usable.length;
      log(
        `phase ${phase} -> ${newerPhase}: phase ${phase} used up to ${formatNewYork(last.updatedAt)}, ` +
          `phase ${newerPhase} from ${formatNewYork(earliestNewer.updatedAt)}` +
          (dropped > 0 ? `, dropped ${dropped} overlapping round(s)` : ''),
      );
    }
    rounds.push(...usable);
    for (const round of usable) {
      if (round.updatedAt < earliestNewer.updatedAt) earliestNewer = round;
    }
    newerPhase = phase;
    if (next >= 1n) {
      truncated = true;
      break;
    }
  }

  if (missing > 0) log(`${missing} missing round(s) skipped`);
  rounds.sort((a, b) => Number(a.updatedAt - b.updatedAt) || Number(a.roundId - b.roundId));
  return { rounds, missing, truncated };
}
