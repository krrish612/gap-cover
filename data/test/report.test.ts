import { describe, expect, it } from 'vitest';
import type { Round } from '../src/history.ts';
import { renderSummary, summarise, toCsv } from '../src/report.ts';
import { analyseWeekends } from '../src/weekends.ts';

const WEEK = 7n * 86_400n;
const at = (iso: string): bigint => BigInt(Date.parse(iso) / 1000);
let next = 0n;
const round = (updatedAt: bigint, dollars: number): Round => ({
  roundId: ++next,
  updatedAt,
  answer: BigInt(Math.round(dollars * 1e8)),
});

/**
 * Weekends from Friday 6 November 2026 (all in standard time), one per `[reopen price, extras]`.
 * Friday is always 100; extras are update times in seconds after Friday's price.
 */
function weekends(...list: [number, bigint[]?][]) {
  const rounds = list.flatMap(([reopen, extras = []], i) => {
    const friday = at('2026-11-07T00:59:00Z') + BigInt(i) * WEEK;
    return [
      round(friday, 100),
      ...extras.map((offset) => round(friday + offset, 101)),
      round(friday + 48n * 3600n + 70n, reopen),
    ];
  });
  // Weekday prices between the weekends, so that no other pause appears.
  const weekdays = list.flatMap((_, i) =>
    [3n, 4n, 5n, 6n].map((day) => round(at('2026-11-07T00:59:00Z') + BigInt(i) * WEEK + day * 86_400n, 100)),
  );
  return analyseWeekends([...rounds, ...weekdays].sort((a, b) => Number(a.updatedAt - b.updatedAt)));
}

const EARLY = 41n * 3600n;
const BEFORE_CLOSE = 20n * 3600n;

describe('summarise', () => {
  it('takes the median of absolute gaps and counts those strictly over each level', () => {
    const summary = summarise(weekends([101], [98], [105], [88]));
    expect(summary.measured).toBe(4);
    // |1|, |-2|, |5|, |-12|
    expect(summary.medianAbsGapPercent).toBeCloseTo(3.5, 6);
    expect(summary.over).toEqual([
      { percent: 2, count: 2 },
      { percent: 5, count: 1 },
      { percent: 10, count: 1 },
    ]);
  });

  it('uses the middle value for an odd number of weekends', () => {
    expect(summarise(weekends([101], [97], [110])).medianAbsGapPercent).toBeCloseTo(3, 6);
  });

  it('leaves excluded weekends out of the gap figures', () => {
    const summary = summarise(weekends([102], [1]));
    expect(summary).toMatchObject({ measured: 1, excluded: 1 });
    expect(summary.medianAbsGapPercent).toBeCloseTo(2, 6);
  });

  it.each([
    ['NOT OBSERVED', weekends([101], [102])],
    ['SPLIT ONLY', weekends([101], [102, [BEFORE_CLOSE]])],
    ['OBSERVED', weekends([101, [BEFORE_CLOSE]], [102, [EARLY]])],
    ['NO DATA', analyseWeekends([])],
  ])('gives the O-01 verdict %s', (verdict, analysis) => {
    expect(summarise(analysis).verdict).toBe(verdict);
  });

  it('counts an early update even on a weekend left out of the gap figures', () => {
    expect(summarise(weekends([1, [EARLY]])).verdict).toBe('OBSERVED');
  });

  it('counts uninterrupted, split and early weekends', () => {
    const summary = summarise(weekends([101], [101, [BEFORE_CLOSE]], [101, [BEFORE_CLOSE, EARLY]]));
    expect(summary).toMatchObject({ uninterrupted: 1, split: 2, early: 1 });
  });
});

describe('toCsv', () => {
  it('writes one line per weekend with times, prices, pause, gap and the update flag', () => {
    const [header, plain, split] = toCsv(weekends([98], [105, [EARLY]]).rows, 8).trim().split('\n');
    const columns = (line: string | undefined) =>
      Object.fromEntries(
        (line ?? '').split(',').map((v, i): [string, string] => [header?.split(',')[i] ?? '', v]),
      );
    expect(columns(plain)).toMatchObject({
      week_last_day: '2026-11-06',
      friday_utc: '2026-11-07T00:59:00Z',
      friday_price: '100',
      reopen_utc: '2026-11-09T01:00:10Z',
      reopen_price: '98',
      pause_hours: '48.02',
      gap_percent: '-2.0000',
      mid_weekend_update: 'no',
      mid_weekend_count: '0',
      excluded_reason: '',
    });
    expect(columns(split)).toMatchObject({
      mid_weekend_update: 'yes',
      early_settlement_count: '1',
      first_early_update_utc: '2026-11-15T17:59:00Z',
      longest_quiet_hours: '41.00',
    });
  });

  it('leaves the gap blank for an excluded weekend', () => {
    const [header, line] = toCsv(weekends([1]).rows, 8).trim().split('\n');
    const values = line?.split(',') ?? [];
    const names = header?.split(',') ?? [];
    expect(values[names.indexOf('gap_percent')]).toBe('');
    expect(values[names.indexOf('excluded_reason')]).toBe('price scale changed');
  });
});

describe('renderSummary', () => {
  it('states the figures, the verdict and the evidence', () => {
    const text = renderSummary('TEST', weekends([98], [105, [EARLY]]), { truncated: false, missing: 0 });
    expect(text).toContain('TEST: 2 weekend(s) measured');
    expect(text).toContain('Median absolute gap: 3.50%');
    expect(text).toContain('over 2%: 1 of 2 (50.0%)');
    expect(text).toContain('O-01 verdict: MID-WEEKEND HEARTBEATS OBSERVED');
    expect(text).toContain('2026-11-13: 1 update(s) while closed, first Sun 2026-11-15 12:59:00 EST');
  });

  it('calls a clean sample safe only for that sample', () => {
    const text = renderSummary('TEST', weekends([101]), { truncated: false, missing: 0 });
    expect(text).toContain('O-01 verdict: SAFE IN THIS SAMPLE');
    expect(text).toContain('not a guarantee');
  });

  it('warns about a change of price scale', () => {
    const analysis = weekends([101]);
    analysis.scaleJumps.push({
      from: round(at('2026-06-23T13:00:00Z'), 2_000_000),
      to: round(at('2026-06-23T13:52:00Z'), 200),
    });
    const text = renderSummary('TEST', analysis, { truncated: false, missing: 0 });
    expect(text).toContain('WARNING price scale changed at Tue 2026-06-23 09:52:00 EDT: 2000000 -> 200');
  });

  it('says when the history was cut short or had holes', () => {
    const text = renderSummary('TEST', weekends([101]), { truncated: true, missing: 3 });
    expect(text).toContain('--max-rounds');
    expect(text).toContain('3 missing round(s)');
  });
});
