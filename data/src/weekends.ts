import { weekendsBetween, type Weekend } from './calendar.ts';
import type { Round } from './history.ts';

/** Leeway either side of the 20:00 boundaries for the last and first prints. */
export const GRACE_SECONDS = 300n;
/** A price this far from a boundary says nothing about that weekend. */
const STALE_SECONDS = 4n * 86_400n;
/** `GapMarket.minPause`: a market's `closeTime` is Friday's update time plus this. */
export const MIN_PAUSE_SECONDS = 40n * 3600n;
/** A price that differs more than this many times is on another scale, not a market move. */
const MAX_PRICE_RATIO = 5n;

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
  /** Those at or after Friday + 40 h: each could settle a market on a stale price (O-01). */
  earlyUpdates: Round[];
  /** Why the gap is left out of the statistics, or null. */
  excluded: string | null;
}

export interface Analysis {
  rows: WeekendRow[];
  unmeasured: { lastDay: string; reason: string }[];
  /** Pauses over 40 hours that overlap no calendar weekend. */
  otherPauses: { from: Round; to: Round }[];
  /** Neighbouring rounds whose prices are on different scales: bad data in the feed. */
  scaleJumps: { from: Round; to: Round }[];
}

const percentChange = (from: bigint, to: bigint): number =>
  Number(((to - from) * 100_000_000n) / from) / 1_000_000;

function exclusion(from: bigint, to: bigint): string | null {
  if (from <= 0n || to <= 0n) return 'a price is not positive';
  const jumped = to > from * MAX_PRICE_RATIO || from > to * MAX_PRICE_RATIO;
  return jumped ? 'price scale changed' : null;
}

function jumpsOfScale(rounds: readonly Round[]): Analysis['scaleJumps'] {
  return rounds.slice(1).flatMap((to, index) => {
    const from = rounds[index];
    return from && exclusion(from.answer, to.answer) ? [{ from, to }] : [];
  });
}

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
  const midUpdates = span.slice(1, -1);
  const closeTime = friday.updatedAt + MIN_PAUSE_SECONDS;
  const excluded = exclusion(friday.answer, reopen.answer);
  return {
    lastDay,
    friday,
    reopen,
    pauseSeconds: reopen.updatedAt - friday.updatedAt,
    longestQuietSeconds: longestStep(span),
    gapPercent: excluded ? Number.NaN : percentChange(friday.answer, reopen.answer),
    midUpdates,
    earlyUpdates: midUpdates.filter((r) => r.updatedAt >= closeTime),
    excluded,
  };
}

function pausesOutside(rounds: readonly Round[], weekends: readonly Weekend[]): Analysis['otherPauses'] {
  return rounds.slice(1).flatMap((to, index) => {
    const from = rounds[index];
    if (!from || to.updatedAt - from.updatedAt <= MIN_PAUSE_SECONDS) return [];
    const weekend = weekends.some((w) => from.updatedAt < w.reopensAt && to.updatedAt > w.closesAt);
    return weekend ? [] : [{ from, to }];
  });
}

/** Measures every calendar weekend covered by `rounds`, which must be oldest first. */
export function analyseWeekends(rounds: readonly Round[]): Analysis {
  const analysis: Analysis = { rows: [], unmeasured: [], otherPauses: [], scaleJumps: [] };
  const first = rounds[0];
  const last = rounds.at(-1);
  if (!first || !last) return analysis;
  const weekends = weekendsBetween(first.updatedAt, last.updatedAt);
  analysis.otherPauses = pausesOutside(rounds, weekends);
  analysis.scaleJumps = jumpsOfScale(rounds);
  for (const weekend of weekends) {
    const result = measure(weekend, rounds);
    if (typeof result === 'string') {
      analysis.unmeasured.push({ lastDay: weekend.lastDay, reason: result });
    } else {
      analysis.rows.push(result);
    }
  }
  return analysis;
}
