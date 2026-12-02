import { UNIT } from './format';

export type Liquidation =
  | { kind: 'ok'; dropBps: number }
  | { kind: 'already' }
  | { kind: 'invalid'; reason: string };

/**
 * The fall in collateral value, in basis points, that reaches the liquidation limit:
 * liquidated when `collateral * (1 - drop) * limit <= loan`. Rounded down, so cover
 * never starts later than liquidation. `limitBps` is the limit as a share of value (8000 = 80%).
 */
export function liquidationDrop(loan: bigint, collateral: bigint, limitBps: number): Liquidation {
  if (loan <= 0n) return { kind: 'invalid', reason: 'Enter a loan size above zero.' };
  if (collateral <= 0n) return { kind: 'invalid', reason: 'Enter a collateral value above zero.' };
  if (!Number.isInteger(limitBps) || limitBps <= 0 || limitBps > 10_000) {
    return { kind: 'invalid', reason: 'The liquidation limit must be above 0% and at most 100%.' };
  }
  const limit = BigInt(limitBps);
  // loan / (collateral * limit), in basis points, rounded up
  const num = loan * 10_000n * 10_000n;
  const den = collateral * limit;
  const ratio = (num + den - 1n) / den;
  const drop = 10_000n - ratio;
  return drop <= 0n ? { kind: 'already' } : { kind: 'ok', dropBps: Number(drop) };
}

/**
 * The downside strike (negative bps) closest to the liquidating drop without going past it:
 * a market that pays at a smaller drop than liquidation also pays at liquidation.
 */
export function chooseStrike(dropBps: number, strikes: readonly number[]): number | null {
  let best: number | null = null;
  for (const strike of strikes) {
    if (strike >= 0 || -strike > dropBps) continue;
    if (best === null || strike < best) best = strike;
  }
  return best;
}

/**
 * Contracts to buy so a win pays what the collateral loses at the strike
 * (`collateral * |strike|`), one pUSDG per contract, rounded up.
 */
export function contractsFor(collateral: bigint, strikeBps: number): bigint {
  if (strikeBps >= 0 || collateral <= 0n) return 0n;
  const loss = collateral * BigInt(-strikeBps);
  const per = 10_000n * UNIT;
  return (loss + per - 1n) / per;
}
