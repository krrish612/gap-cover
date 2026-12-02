import { describe, expect, it } from 'vitest';
import { formatCountdown, voidWindow } from '@/lib/time';

describe('formatCountdown', () => {
  it('uses the two largest units', () => {
    expect(formatCountdown(90_000)).toBe('1d 1h');
    expect(formatCountdown(3 * 3600 + 20 * 60)).toBe('3h 20m');
    expect(formatCountdown(5 * 60 + 10)).toBe('5m 10s');
    expect(formatCountdown(42)).toBe('42s');
  });
  it('says closed at or below zero', () => {
    expect(formatCountdown(0)).toBe('closed');
    expect(formatCountdown(-5)).toBe('closed');
  });
});

describe('voidWindow', () => {
  const close = 1_000_000;
  const day = 86_400;
  it('counts whole days left, rounding up', () => {
    const w = voidWindow(close + 1, close);
    expect(w.daysToQuietVoid).toBe(7);
    expect(w.daysToForceVoid).toBe(14);
    expect(voidWindow(close + 3 * day + 10, close).daysToQuietVoid).toBe(4);
  });
  it('reaches zero once each point has passed', () => {
    const w = voidWindow(close + 7 * day + 1, close);
    expect(w.daysToQuietVoid).toBe(0);
    expect(w.daysToForceVoid).toBe(7);
    expect(voidWindow(close + 14 * day + 1, close).daysToForceVoid).toBe(0);
  });
});
