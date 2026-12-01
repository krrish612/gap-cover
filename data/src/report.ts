import { formatUnits } from 'viem';
import { formatNewYork } from './calendar.ts';
import { MIN_PAUSE_SECONDS, type Analysis, type WeekendRow } from './weekends.ts';

export type Verdict = 'OBSERVED' | 'SPLIT ONLY' | 'NOT OBSERVED' | 'NO DATA';

const LEVELS = [2, 5, 10];

export interface Summary {
  measured: number;
  excluded: number;
  medianAbsGapPercent: number | null;
  /** Weekends whose absolute gap is strictly over each level. */
  over: { percent: number; count: number }[];
  /** No update while closed, and a pause over 40 hours. */
  uninterrupted: number;
  split: number;
  early: number;
  verdict: Verdict;
}

function median(sorted: readonly number[]): number | null {
  const middle = (sorted.length - 1) / 2;
  const low = sorted[Math.floor(middle)];
  const high = sorted[Math.ceil(middle)];
  return low === undefined || high === undefined ? null : (low + high) / 2;
}

export function summarise(analysis: Analysis): Summary {
  const { rows } = analysis;
  const gaps = rows
    .filter((row) => row.excluded === null)
    .map((row) => Math.abs(row.gapPercent))
    .sort((a, b) => a - b);
  // O-01 looks at every weekend, including those whose gap cannot be measured.
  const split = rows.filter((row) => row.midUpdates.length > 0).length;
  const early = rows.filter((row) => row.earlyUpdates.length > 0).length;
  let verdict: Verdict = 'NOT OBSERVED';
  if (rows.length === 0) verdict = 'NO DATA';
  else if (early > 0) verdict = 'OBSERVED';
  else if (split > 0) verdict = 'SPLIT ONLY';
  return {
    measured: gaps.length,
    excluded: rows.length - gaps.length,
    medianAbsGapPercent: median(gaps),
    over: LEVELS.map((percent) => ({ percent, count: gaps.filter((g) => g > percent).length })),
    uninterrupted: rows.filter(
      (row) => row.midUpdates.length === 0 && row.pauseSeconds > MIN_PAUSE_SECONDS,
    ).length,
    split,
    early,
    verdict,
  };
}

const utc = (timestamp: bigint): string =>
  new Date(Number(timestamp) * 1000).toISOString().replace('.000Z', 'Z');
const hours = (seconds: bigint): string => (Number(seconds) / 3600).toFixed(2);

export function toCsv(rows: readonly WeekendRow[], decimals: number): string {
  const lines = rows.map((row) => {
    const firstEarly = row.earlyUpdates[0];
    return Object.entries({
      week_last_day: row.lastDay,
      friday_utc: utc(row.friday.updatedAt),
      friday_new_york: formatNewYork(row.friday.updatedAt),
      friday_price: formatUnits(row.friday.answer, decimals),
      reopen_utc: utc(row.reopen.updatedAt),
      reopen_new_york: formatNewYork(row.reopen.updatedAt),
      reopen_price: formatUnits(row.reopen.answer, decimals),
      pause_hours: hours(row.pauseSeconds),
      longest_quiet_hours: hours(row.longestQuietSeconds),
      gap_percent: row.excluded === null ? row.gapPercent.toFixed(4) : '',
      mid_weekend_update: row.midUpdates.length > 0 ? 'yes' : 'no',
      mid_weekend_count: String(row.midUpdates.length),
      early_settlement_count: String(row.earlyUpdates.length),
      first_early_update_utc: firstEarly ? utc(firstEarly.updatedAt) : '',
      excluded_reason: row.excluded ?? '',
    });
  });
  const header = lines[0]?.map(([name]) => name).join(',') ?? 'week_last_day';
  const body = lines.map((line) => line.map(([, value]) => value).join(','));
  return `${[header, ...body].join('\n')}\n`;
}

function verdictText(summary: Summary, weekends: number): string {
  switch (summary.verdict) {
    case 'OBSERVED':
      return `MID-WEEKEND HEARTBEATS OBSERVED. ${summary.early} of ${weekends} weekend(s) had an update at or after Friday + 40 h before the reopening: a market opened on Friday's price could settle early.`;
    case 'SPLIT ONLY':
      return `HEARTBEATS OBSERVED, NONE AFTER FRIDAY + 40 h. ${summary.split} of ${weekends} weekend(s) were split by an update; none would have settled a market early.`;
    case 'NOT OBSERVED':
      return `SAFE IN THIS SAMPLE. No update while closed in ${weekends} weekend(s). This is history, not a guarantee.`;
    case 'NO DATA':
      return 'NO DATA. No complete weekend to judge.';
  }
}

export function renderSummary(
  symbol: string,
  analysis: Analysis,
  history: { truncated: boolean; missing: number },
  decimals = 8,
): string {
  const summary = summarise(analysis);
  const { measured, excluded, medianAbsGapPercent: middle } = summary;
  const share = (count: number): string =>
    measured === 0 ? 'n/a' : `${count} of ${measured} (${((100 * count) / measured).toFixed(1)}%)`;
  return [
    `${symbol}: ${measured} weekend(s) measured, ${excluded} excluded, ${analysis.unmeasured.length} not measured`,
    `Median absolute gap: ${middle === null ? 'n/a' : `${middle.toFixed(2)}%`}`,
    ...summary.over.map(({ percent, count }) => `Absolute gap over ${percent}%: ${share(count)}`),
    `Pauses: ${summary.uninterrupted} uninterrupted over 40 h, ${summary.split} split by updates`,
    `O-01 verdict: ${verdictText(summary, analysis.rows.length)}`,
    ...analysis.rows.flatMap((row) => {
      const first = row.midUpdates[0];
      if (!first) return [];
      return [
        `  ${row.lastDay}: ${row.midUpdates.length} update(s) while closed, first ${formatNewYork(first.updatedAt)}, ${row.earlyUpdates.length} at or after Friday + 40 h`,
      ];
    }),
    ...analysis.rows.flatMap((row) =>
      row.excluded === null ? [] : [`Excluded ${row.lastDay}: ${row.excluded}`],
    ),
    ...analysis.unmeasured.map(({ lastDay, reason }) => `Not measured ${lastDay}: ${reason}`),
    ...analysis.otherPauses.map(
      ({ from, to }) =>
        `Other pause over 40 h: ${formatNewYork(from.updatedAt)} to ${formatNewYork(to.updatedAt)}`,
    ),
    ...analysis.scaleJumps.map(
      ({ from, to }) =>
        `WARNING price scale changed at ${formatNewYork(to.updatedAt)}: ${formatUnits(from.answer, decimals)} -> ${formatUnits(to.answer, decimals)}`,
    ),
    ...(history.missing > 0 ? [`History: ${history.missing} missing round(s) skipped`] : []),
    ...(history.truncated ? ['History: cut short by --max-rounds; older weekends not read'] : []),
  ].join('\n');
}
