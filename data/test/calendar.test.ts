import { describe, expect, it } from 'vitest';
import { formatNewYork, weekendsBetween } from '../src/calendar.ts';

const at = (iso: string): bigint => BigInt(Date.parse(iso) / 1000);
/** The weekend that closes on the given Friday-week. */
const one = (from: string, to: string) => weekendsBetween(at(from), at(to));

describe('weekendsBetween', () => {
  it.each([
    ['standard time', '2026-12-04', '2026-12-05T01:00:00Z', '2026-12-07T01:00:00Z'],
    ['daylight time', '2026-07-10', '2026-07-11T00:00:00Z', '2026-07-13T00:00:00Z'],
    ['clocks go forward (47 h)', '2026-03-06', '2026-03-07T01:00:00Z', '2026-03-09T00:00:00Z'],
    ['clocks go back (49 h)', '2026-10-30', '2026-10-31T00:00:00Z', '2026-11-02T01:00:00Z'],
  ])('closes Friday and reopens Sunday at 20:00 New York time: %s', (_label, day, closes, reopens) => {
    expect(one(`${day}T00:00:00Z`, `${day}T23:59:59Z`)).toEqual([]);
    expect(one(`${day}T00:00:00Z`, closes)).toEqual([
      { lastDay: day, closesAt: at(closes), reopensAt: at(reopens), holidaysKnown: true },
    ]);
  });

  it('closes on Thursday before a Friday holiday', () => {
    expect(one('2026-07-01T00:00:00Z', '2026-07-04T00:00:00Z')).toMatchObject([
      { lastDay: '2026-07-02', closesAt: at('2026-07-03T00:00:00Z'), reopensAt: at('2026-07-06T00:00:00Z') },
    ]);
  });

  it('reopens on Monday evening after a Monday holiday', () => {
    expect(one('2026-09-04T00:00:00Z', '2026-09-05T00:00:00Z')).toMatchObject([
      { lastDay: '2026-09-04', closesAt: at('2026-09-05T00:00:00Z'), reopensAt: at('2026-09-08T00:00:00Z') },
    ]);
  });

  it('lists every weekend that closes inside the range, in order', () => {
    const days = one('2026-06-20T00:00:00Z', '2026-07-12T00:00:00Z').map((w) => w.lastDay);
    expect(days).toEqual(['2026-06-26', '2026-07-02', '2026-07-10']);
  });

  it('says when the holiday list does not cover a year', () => {
    expect(one('2028-03-01T00:00:00Z', '2028-03-05T00:00:00Z')).toMatchObject([{ holidaysKnown: false }]);
  });
});

describe('formatNewYork', () => {
  it('shows the weekday, local time and offset', () => {
    expect(formatNewYork(at('2026-12-05T01:00:00Z'))).toBe('Fri 2026-12-04 20:00:00 EST');
  });
});
