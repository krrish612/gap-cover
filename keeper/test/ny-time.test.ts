import { describe, expect, it } from 'vitest';
import { formatNewYork, isOpenWindow } from '../src/ny-time.ts';

const at = (iso: string): bigint => BigInt(Date.parse(iso) / 1000);

describe('isOpenWindow', () => {
  // Standard time is UTC-5, daylight time UTC-4.
  it.each([
    ['Friday 19:59:59 EST', '2026-12-05T00:59:59Z', false],
    ['Friday 20:00:00 EST', '2026-12-05T01:00:00Z', true],
    ['Saturday noon EST', '2026-12-05T17:00:00Z', true],
    ['Sunday 19:59:59 EST', '2026-12-07T00:59:59Z', true],
    ['Sunday 20:00:00 EST', '2026-12-07T01:00:00Z', false],
    ['Friday 19:59:59 EDT', '2026-07-10T23:59:59Z', false],
    ['Friday 20:00:00 EDT', '2026-07-11T00:00:00Z', true],
    ['Sunday 19:59:59 EDT', '2026-07-12T23:59:59Z', true],
    ['Sunday 20:00:00 EDT', '2026-07-13T00:00:00Z', false],
  ])('%s -> %s', (_label, iso, open) => {
    expect(isOpenWindow(at(iso))).toBe(open);
  });

  // The same UTC hour falls on either side of the boundary depending on the season.
  it('treats 00:30 UTC on Saturday by the offset in force', () => {
    expect(isOpenWindow(at('2026-07-11T00:30:00Z'))).toBe(true);
    expect(isOpenWindow(at('2026-12-05T00:30:00Z'))).toBe(false);
  });

  it.each([
    // Clocks go forward on Sunday 8 March 2026.
    ['spring: Friday opens in EST', '2026-03-07T00:59:59Z', false],
    ['spring: Friday 20:00 EST', '2026-03-07T01:00:00Z', true],
    ['spring: Sunday 19:59:59 EDT', '2026-03-08T23:59:59Z', true],
    ['spring: Sunday 20:00 EDT', '2026-03-09T00:00:00Z', false],
    // Clocks go back on Sunday 1 November 2026.
    ['autumn: Friday 19:59:59 EDT', '2026-10-30T23:59:59Z', false],
    ['autumn: Friday 20:00 EDT', '2026-10-31T00:00:00Z', true],
    ['autumn: Sunday 19:59:59 EST', '2026-11-02T00:59:59Z', true],
    ['autumn: Sunday 20:00 EST', '2026-11-02T01:00:00Z', false],
  ])('%s', (_label, iso, open) => {
    expect(isOpenWindow(at(iso))).toBe(open);
  });

  it.each(['2026-12-01T12:00:00Z', '2026-12-04T05:30:00Z', '2026-12-07T15:00:00Z'])(
    'is closed on weekdays (%s)',
    (iso) => {
      expect(isOpenWindow(at(iso))).toBe(false);
    },
  );
});

describe('formatNewYork', () => {
  it('shows the day, time and offset', () => {
    expect(formatNewYork(at('2026-12-05T01:00:00Z'))).toBe('Fri 2026-12-04 20:00:00 EST');
    expect(formatNewYork(at('2026-07-11T00:00:00Z'))).toBe('Fri 2026-07-10 20:00:00 EDT');
  });
});
