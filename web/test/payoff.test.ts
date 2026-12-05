import { describe, expect, it } from 'vitest';
import { openPrice, payoffAt, yesWins } from '../src/lib/payoff';

const UNIT = 1_000_000n;

describe('yesWins', () => {
  it('hits a downside strike at or below it, inclusive', () => {
    expect(yesWins(-500, -500)).toBe(true);
    expect(yesWins(-500, -800)).toBe(true);
    expect(yesWins(-500, -499)).toBe(false);
    expect(yesWins(-500, 300)).toBe(false);
  });
  it('hits an upside strike at or above it, inclusive', () => {
    expect(yesWins(200, 200)).toBe(true);
    expect(yesWins(200, 199)).toBe(false);
    expect(yesWins(200, -900)).toBe(false);
  });
});

describe('payoffAt', () => {
  const base = { strikeBps: -500, contracts: 100n, price: 120_000n }; // 0.12 each
  it('pays 1.00 per YES token when the strike is hit', () => {
    const p = payoffAt({ ...base, side: 'YES', gapBps: -800 });
    expect(p.won).toBe(true);
    expect(p.cost).toBe(12n * UNIT);
    expect(p.payout).toBe(100n * UNIT);
    expect(p.net).toBe(88n * UNIT);
    expect(p.returnPct).toBeCloseTo(733.33, 1);
  });
  it('loses the whole cost when the strike is missed', () => {
    const p = payoffAt({ ...base, side: 'YES', gapBps: 50 });
    expect(p.won).toBe(false);
    expect(p.payout).toBe(0n);
    expect(p.net).toBe(-12n * UNIT);
    expect(p.returnPct).toBe(-100);
  });
  it('NO wins exactly when YES loses', () => {
    expect(payoffAt({ ...base, side: 'NO', gapBps: 50 }).won).toBe(true);
    expect(payoffAt({ ...base, side: 'NO', gapBps: -800 }).won).toBe(false);
  });
  it('has no return multiple when nothing was paid', () => {
    expect(payoffAt({ ...base, side: 'YES', gapBps: -800, contracts: 0n }).returnPct).toBeNull();
  });
});

describe('openPrice', () => {
  it('moves the Friday price by the gap', () => {
    expect(openPrice(180, -800)).toBeCloseTo(165.6, 6);
    expect(openPrice(180, 50)).toBeCloseTo(180.9, 6);
  });
});
