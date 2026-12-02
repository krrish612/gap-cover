import { describe, expect, it } from 'vitest';
import { fillBreakdown } from '@/lib/fees';

describe('fillBreakdown', () => {
  it('splits the cost between treasury and maker at the offer fee rate', () => {
    // 100 tokens at 0.12 pUSDG, 1% fee
    const b = fillBreakdown(100n, 120_000n, 100);
    expect(b.cost).toBe(12_000_000n);
    expect(b.fee).toBe(120_000n);
    expect(b.makerReceives).toBe(11_880_000n);
  });
  it('rounds the fee down, as the contract does', () => {
    // cost 9_999 * 1% = 99.99 -> 99
    const b = fillBreakdown(1n, 9_999n, 100);
    expect(b.fee).toBe(99n);
    expect(b.makerReceives).toBe(9_900n);
  });
  it('charges no fee on a tiny fill', () => {
    const b = fillBreakdown(1n, 50n, 100);
    expect(b.fee).toBe(0n);
    expect(b.makerReceives).toBe(50n);
  });
  it('uses the offer rate, not the current one', () => {
    expect(fillBreakdown(10n, 500_000n, 0).fee).toBe(0n);
    expect(fillBreakdown(10n, 500_000n, 300).fee).toBe(150_000n);
  });
  it('always adds up to the cost', () => {
    for (const [amount, price, bps] of [[7n, 333_333n, 100], [1000n, 999_999n, 300], [3n, 1n, 100]] as const) {
      const b = fillBreakdown(amount, price, bps);
      expect(b.fee + b.makerReceives).toBe(b.cost);
    }
  });
  it('can say whether a fill sets the odds (cost at least 10 pUSDG)', () => {
    expect(fillBreakdown(100n, 100_000n, 100).setsOdds).toBe(true);
    expect(fillBreakdown(99n, 100_000n, 100).setsOdds).toBe(false);
  });
});
