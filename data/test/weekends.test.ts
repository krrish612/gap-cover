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

// Audit finding O-01. Friday's price is from 5 Dec 00:59Z, so a market opened on it closes
// 40 hours later, on 6 Dec 16:59Z, and any update from then on can settle it.
describe('analyseWeekends: updates during the weekend', () => {
  const closeTime = friday.updatedAt + 40n * 3600n;
  const around = (...mid: Round[]) => only([friday, ...mid, sunday]);

  it('notes a heartbeat that splits the pause but comes before the close', () => {
    const heartbeat = price('2026-12-05T18:00:00Z', 180);
    const row = around(heartbeat);
    expect(row.midUpdates).toEqual([heartbeat]);
    expect(row.earlyUpdates).toEqual([]);
    expect(row.longestQuietSeconds).toBe(sunday.updatedAt - heartbeat.updatedAt);
    expect(row.longestQuietSeconds).toBeLessThan(40n * 3600n);
    // The weekend is still measured from Friday to the real reopening.
    expect(row.pauseSeconds).toBe(sunday.updatedAt - friday.updatedAt);
    expect(row.gapPercent).toBeCloseTo(-8, 6);
  });

  it.each([
    ['one second before Friday + 40 h', -1n, 0],
    ['exactly at Friday + 40 h', 0n, 1],
    ['after Friday + 40 h', 1800n, 1],
  ])('classes an update %s', (_label, offset, early) => {
    const update = { roundId: 900n, answer: friday.answer, updatedAt: closeTime + offset };
    expect(around(update).earlyUpdates).toHaveLength(early);
  });

  it('flags an early update even after a quiet stretch longer than 40 hours', () => {
    const update = price('2026-12-06T18:00:00Z', 180);
    const row = around(update);
    expect(row.longestQuietSeconds).toBeGreaterThan(40n * 3600n);
    expect(row.earlyUpdates).toEqual([update]);
  });

  it('keeps every chunk of a pause split by several heartbeats', () => {
    const beats = [
      price('2026-12-05T13:00:00Z', 180),
      price('2026-12-06T01:00:00Z', 179),
      price('2026-12-06T17:00:00Z', 178),
    ];
    const row = around(...beats);
    expect(row.midUpdates).toEqual(beats);
    expect(row.earlyUpdates).toEqual([beats[2]]);
    expect(row.longestQuietSeconds).toBe((beats[2]?.updatedAt ?? 0n) - (beats[1]?.updatedAt ?? 0n));
  });
});

describe('analyseWeekends: bad data', () => {
  it.each([
    [1.8, 'price scale changed'],
    [18_000, 'price scale changed'],
    [0, 'a price is not positive'],
    [-1, 'a price is not positive'],
  ])('leaves a reopening price of %s out of the statistics', (dollars, reason) => {
    const row = only([friday, price('2026-12-07T01:00:12Z', dollars)]);
    expect(row.excluded).toBe(reason);
    expect(row.gapPercent).toBeNaN();
  });

  it('keeps a large but believable gap', () => {
    expect(only([friday, price('2026-12-07T01:00:12Z', 90)]).excluded).toBeNull();
  });

  it('lists every change of price scale between rounds, weekend or not', () => {
    const odd = price('2026-12-08T12:00:00Z', 1_700_000);
    const back = price('2026-12-08T13:00:00Z', 168);
    const result = analyseWeekends([...quiet, odd, back]);
    expect(result.scaleJumps).toEqual([
      { from: monday, to: odd },
      { from: odd, to: back },
    ]);
    expect(analyseWeekends(quiet).scaleJumps).toEqual([]);
  });

  it('lists pauses over 40 hours that are not weekends', () => {
    const tuesday = price('2026-12-08T12:00:00Z', 168);
    const thursdayLate = price('2026-12-10T12:00:00Z', 169);
    const result = analyseWeekends([...quiet, tuesday, thursdayLate]);
    expect(result.otherPauses).toEqual([{ from: tuesday, to: thursdayLate }]);
  });
});
