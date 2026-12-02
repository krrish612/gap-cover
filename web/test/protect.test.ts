import { describe, expect, it } from 'vitest';
import { chooseStrike, contractsFor, liquidationDrop } from '@/lib/protect';

const P = 1_000_000n; // 1 pUSDG

describe('liquidationDrop', () => {
  it('finds the collateral drop that reaches the liquidation limit', () => {
    // loan 6,000 on 10,000 collateral with an 80% limit: liquidated when value < 7,500, a 25% drop
    const r = liquidationDrop(6_000n * P, 10_000n * P, 8000);
    expect(r).toEqual({ kind: 'ok', dropBps: 2500 });
  });
  it('rounds down, so cover starts no later than liquidation', () => {
    // 1 - 5000/(10000*0.8) = 37.5% exactly; 1 - 5001/8000 = 37.4875% -> 3748
    expect(liquidationDrop(5_001n * P, 10_000n * P, 8000)).toEqual({ kind: 'ok', dropBps: 3748 });
  });
  it('says so when the position is already at or past the limit', () => {
    expect(liquidationDrop(8_000n * P, 10_000n * P, 8000).kind).toBe('already');
    expect(liquidationDrop(9_000n * P, 10_000n * P, 8000).kind).toBe('already');
  });
  it('rejects missing or impossible inputs', () => {
    expect(liquidationDrop(0n, 10_000n * P, 8000).kind).toBe('invalid');
    expect(liquidationDrop(100n * P, 0n, 8000).kind).toBe('invalid');
    expect(liquidationDrop(100n * P, 1_000n * P, 0).kind).toBe('invalid');
    expect(liquidationDrop(100n * P, 1_000n * P, 10_001).kind).toBe('invalid');
  });
});

describe('chooseStrike', () => {
  const strikes = [-1000, -500, -200, 200, 500];
  it('takes the largest drop strike that still pays before liquidation', () => {
    expect(chooseStrike(2500, strikes)).toBe(-1000);
    expect(chooseStrike(700, strikes)).toBe(-500);
    expect(chooseStrike(500, strikes)).toBe(-500);
    expect(chooseStrike(499, strikes)).toBe(-200);
  });
  it('returns null when every strike is further away than liquidation', () => {
    expect(chooseStrike(150, strikes)).toBeNull();
  });
  it('ignores upside strikes and handles an empty list', () => {
    expect(chooseStrike(900, [200, 500])).toBeNull();
    expect(chooseStrike(900, [])).toBeNull();
  });
});

describe('contractsFor', () => {
  it('covers the collateral lost at the strike, one pUSDG per contract, rounded up', () => {
    expect(contractsFor(10_000n * P, -500)).toBe(500n); // 5% of 10,000
    expect(contractsFor(10_001n * P, -500)).toBe(501n); // 500.05 -> 501
    expect(contractsFor(10_000n * P, -1000)).toBe(1000n);
  });
  it('is at least one contract for any positive collateral', () => {
    expect(contractsFor(1n, -200)).toBe(1n);
  });
  it('is zero for no collateral or an upside strike', () => {
    expect(contractsFor(0n, -500)).toBe(0n);
    expect(contractsFor(10_000n * P, 500)).toBe(0n);
  });
});
