import { describe, expect, it } from 'vitest';
import type { Round } from '../src/history.ts';
import { analyseWeekends } from '../src/weekends.ts';

const at = (iso: string): bigint => BigInt(Date.parse(iso) / 1000);
let next = 0n;
/** A round at a UTC time, priced in dollars. */
const price = (iso: string, dollars: number): Round => ({
  roundId: ++next,
  updatedAt: at(iso),
  answer: BigInt(Math.round(dollars * 1e8)),
});

// Weekend of Friday 4 December 2026: closes 5 Dec 01:00Z, reopens 7 Dec 01:00Z (both 20:00 EST).
const thursday = price('2026-12-04T01:00:00Z', 178);
const friday = price('2026-12-05T00:59:00Z', 180);
const sunday = price('2026-12-07T01:00:12Z', 165.6);
const monday = price('2026-12-07T15:00:00Z', 167);
const quiet = [thursday, friday, sunday, monday];

const only = (rounds: Round[]) => {
  const { rows } = analyseWeekends(rounds);
  expect(rows).toHaveLength(1);
  const row = rows[0];
  if (!row) throw new Error('no weekend');
  return row;
};

describe('analyseWeekends: a standard weekend', () => {
  it("measures the pause from Friday's last price to the reopening price", () => {
    const row = only(quiet);
    expect(row).toMatchObject({
      lastDay: '2026-12-04',
      friday,
      reopen: sunday,
      pauseSeconds: sunday.updatedAt - friday.updatedAt,
      longestQuietSeconds: sunday.updatedAt - friday.updatedAt,
      midUpdates: [],
      excluded: null,
    });
    expect(row.pauseSeconds).toBeGreaterThan(40n * 3600n);
    expect(row.gapPercent).toBeCloseTo(-8, 6);
  });

  it('counts a closing print just after 20:00 as Friday, not as a weekend update', () => {
    const late = price('2026-12-05T01:04:59Z', 181);
    const row = only([friday, late, sunday]);
    expect(row.friday).toBe(late);
    expect(row.midUpdates).toEqual([]);
  });

  it('counts a print just before 20:00 on Sunday as the reopening', () => {
    const early = price('2026-12-07T00:55:00Z', 170);
    const row = only([friday, early, sunday]);
    expect(row.reopen).toBe(early);
    expect(row.midUpdates).toEqual([]);
  });

  it('measures a holiday weekend to Monday evening', () => {
    // Monday 7 September 2026 is Labor Day.
    const before = price('2026-09-04T23:59:00Z', 100);
    const after = price('2026-09-08T00:00:20Z', 103);
    const row = only([before, after]);
    expect(row.reopen).toBe(after);
    expect(row.midUpdates).toEqual([]);
    expect(row.gapPercent).toBeCloseTo(3, 6);
  });

  it('does not measure a weekend still in progress', () => {
    const result = analyseWeekends([thursday, friday, price('2026-12-06T12:00:00Z', 181)]);
    expect(result.rows).toEqual([]);
    expect(result.unmeasured).toEqual([{ lastDay: '2026-12-04', reason: 'no price since the reopening' }]);
  });

  it('does not measure a weekend with no price in the days before it', () => {
    const old = price('2026-11-25T12:00:00Z', 170);
    const result = analyseWeekends([old, sunday]);
    expect(result.unmeasured).toContainEqual({
      lastDay: '2026-12-04',
      reason: 'no price in the days before the close',
    });
  });

  it('measures consecutive weekends separately', () => {
    const second = [price('2026-12-12T00:59:00Z', 170), price('2026-12-14T01:00:10Z', 171)];
    expect(analyseWeekends([...quiet, ...second]).rows.map((r) => r.lastDay)).toEqual([
      '2026-12-04',
      '2026-12-11',
    ]);
  });
});
