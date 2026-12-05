import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEASURED, ORACLE_FINDING, SYMBOLS, statsFor, type Symbol } from '../src/lib/historical-gaps';

function readCsv(symbol: Symbol) {
  const text = readFileSync(join(__dirname, '..', '..', 'data', `gaps-${symbol}.csv`), 'utf8').trim().split(/\r?\n/);
  const head = (text[0] as string).split(',');
  return text.slice(1).map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])) as Record<string, string>;
  });
}

describe('historical gaps', () => {
  for (const symbol of SYMBOLS) {
    it(`${symbol}: every weekend matches data/gaps-${symbol}.csv`, () => {
      const rows = readCsv(symbol);
      const mine = MEASURED[symbol];
      expect(mine).toHaveLength(rows.length);
      rows.forEach((row, i) => {
        expect(row.excluded_reason).toBe('');
        expect(mine[i]?.weekEnd).toBe(row.week_last_day);
        expect(mine[i]?.gapPercent).toBe(Number(row.gap_percent));
        expect(mine[i]?.pauseHours).toBeCloseTo(Number(row.pause_hours), 2);
      });
    });

    it(`${symbol}: summary figures agree with the CSV`, () => {
      const abs = readCsv(symbol).map((r) => Math.abs(Number(r.gap_percent))).sort((a, b) => a - b);
      const mid = abs.length >> 1;
      const median = abs.length % 2 ? (abs[mid] as number) : ((abs[mid - 1] as number) + (abs[mid] as number)) / 2;
      const s = statsFor(symbol);
      expect(s.weekends).toBe(abs.length);
      expect(s.medianAbs).toBeCloseTo(median, 10);
      expect(s.maxAbs).toBe(abs[abs.length - 1]);
      expect(s.reached(2)).toBe(abs.filter((g) => g >= 2).length);
    });
  }

  it('measured 23 quiet weekends per stock, the spec 4.3 finding', () => {
    expect(SYMBOLS.map((s) => statsFor(s).weekends)).toEqual([23, 23, 23]);
    expect(ORACLE_FINDING.quiet).toEqual({ weekends: 23, withMidWeekendUpdate: 0 });
    expect(ORACLE_FINDING.heartbeat).toEqual({ weekends: 4, withMidWeekendUpdate: 4 });
  });

  it('no measured pause is shorter than the 40 hour minimum', () => {
    for (const s of SYMBOLS) expect(statsFor(s).minPauseHours).toBeGreaterThanOrEqual(40);
  });
});
