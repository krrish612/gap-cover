import { weekendsBetween, type Weekend } from './calendar.ts';
import type { Round } from './history.ts';

/** Leeway either side of the 20:00 boundaries for the last and first prints. */
export const GRACE_SECONDS = 300n;
/** A price this far from a boundary says nothing about that weekend. */
const STALE_SECONDS = 4n * 86_400n;

export interface WeekendRow {
  lastDay: string;
  /** The last price of the trading week. */
  friday: Round;
  /** The first price once the market is open again. */
  reopen: Round;
  pauseSeconds: bigint;
  /** The longest stretch without an update between those two. */
  longestQuietSeconds: bigint;
  gapPercent: number;
  /** Updates published while the market was closed. */
  midUpdates: Round[];
  /** Why the gap is left out of the statistics, or null. */
  excluded: string | null;
}

export interface Analysis {
  rows: WeekendRow[];
  unmeasured: { lastDay: string; reason: string }[];
}

const percentChange = (from: bigint, to: bigint): number =>
  Number(((to - from) * 100_000_000n) / from) / 1_000_000;

function longestStep(rounds: readonly Round[]): bigint {
  return rounds.reduce((longest, round, index) => {
    const step = index === 0 ? 0n : round.updatedAt - (rounds[index - 1]?.updatedAt ?? 0n);
    return step > longest ? step : longest;
  }, 0n);
}

/** One calendar weekend against the rounds, oldest first: a row, or why there is none. */
function measure(weekend: Weekend, rounds: readonly Round[]): WeekendRow | string {
  const { closesAt, reopensAt, lastDay } = weekend;
  const start = rounds.findLastIndex((r) => r.updatedAt < closesAt + GRACE_SECONDS);
  const friday = rounds[start];
  if (!friday || friday.updatedAt < closesAt - STALE_SECONDS) {
    return 'no price in the days before the close';
  }
  const end = rounds.findIndex((r) => r.updatedAt >= reopensAt - GRACE_SECONDS);
  const reopen = rounds[end];
  if (!reopen) return 'no price since the reopening';
  if (reopen.updatedAt > reopensAt + STALE_SECONDS) return 'no price for days after the reopening';

  const span = rounds.slice(start, end + 1);
  const priced = friday.answer > 0n && reopen.answer > 0n;
  return {
    lastDay,
    friday,
    reopen,
    pauseSeconds: reopen.updatedAt - friday.updatedAt,
    longestQuietSeconds: longestStep(span),
    gapPercent: priced ? percentChange(friday.answer, reopen.answer) : Number.NaN,
    midUpdates: span.slice(1, -1),
    excluded: priced ? null : 'a price is not positive',
  };
}

/** Measures every calendar weekend covered by `rounds`, which must be oldest first. */
export function analyseWeekends(rounds: readonly Round[]): Analysis {
  const analysis: Analysis = { rows: [], unmeasured: [] };
  const first = rounds[0];
  const last = rounds.at(-1);
  if (!first || !last) return analysis;
  for (const weekend of weekendsBetween(first.updatedAt, last.updatedAt)) {
    const result = measure(weekend, rounds);
    if (typeof result === 'string') {
      analysis.unmeasured.push({ lastDay: weekend.lastDay, reason: result });
    } else {
      analysis.rows.push(result);
    }
  }
  return analysis;
}
