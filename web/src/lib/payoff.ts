import { UNIT } from './format';

export type Side = 'YES' | 'NO';

/** Mirrors GapMarket.settle: a strike below zero is hit by a gap at or below it, above zero at or above it. */
export function yesWins(strikeBps: number, gapBps: number): boolean {
  return strikeBps < 0 ? gapBps <= strikeBps : gapBps >= strikeBps;
}

export interface PayoffInput {
  side: Side;
  strikeBps: number;
  /** The weekend gap to simulate, in basis points. */
  gapBps: number;
  contracts: bigint;
  /** Price per token in pUSDG base units (6 decimals). */
  price: bigint;
}

export interface Payoff {
  won: boolean;
  /** pUSDG base units paid for the tokens. */
  cost: bigint;
  /** pUSDG base units the tokens redeem for: 1.00 each when they win, nothing when they lose. */
  payout: bigint;
  net: bigint;
  /** Net return on cost, in percent, or null when nothing was paid. */
  returnPct: number | null;
}

export function payoffAt({ side, strikeBps, gapBps, contracts, price }: PayoffInput): Payoff {
  const yes = yesWins(strikeBps, gapBps);
  const won = side === 'YES' ? yes : !yes;
  const cost = contracts * price;
  const payout = won ? contracts * UNIT : 0n;
  const net = payout - cost;
  const returnPct = cost > 0n ? Number((net * 10_000n) / cost) / 100 : null;
  return { won, cost, payout, net, returnPct };
}

/** Friday price moved by a gap, both as plain numbers for display. */
export function openPrice(refPrice: number, gapBps: number): number {
  return refPrice * (1 + gapBps / 10_000);
}
