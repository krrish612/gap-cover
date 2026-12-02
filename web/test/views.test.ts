import { describe, expect, it } from 'vitest';
import { planFills } from '@/lib/plan-fills';
import { redeemables } from '@/lib/redeem';

const maker = '0x1111111111111111111111111111111111111111' as const;
const me = '0x2222222222222222222222222222222222222222' as const;
const offer = (id: number, amount: bigint, price: bigint, who: `0x${string}` = maker) => ({
  id,
  maker: who,
  tokenId: 2n,
  amount,
  price,
  feeBps: 100,
});

describe('planFills', () => {
  it('buys from the cheapest offer first and stops at the wanted amount', () => {
    const plan = planFills([offer(1, 50n, 300_000n), offer(2, 30n, 100_000n)], 40n, undefined);
    expect(plan.fills.map((f) => [f.offer.id, f.amount])).toEqual([
      [2, 30n],
      [1, 10n],
    ]);
    expect(plan.cost).toBe(30n * 100_000n + 10n * 300_000n);
    expect(plan.bought).toBe(40n);
  });
  it('reports what is available when there is not enough', () => {
    const plan = planFills([offer(1, 5n, 200_000n)], 40n, undefined);
    expect(plan.bought).toBe(5n);
    expect(plan.cost).toBe(1_000_000n);
  });
  it('skips the buyer’s own offers', () => {
    const plan = planFills([offer(1, 50n, 100_000n, me), offer(2, 50n, 200_000n)], 10n, me);
    expect(plan.fills.map((f) => f.offer.id)).toEqual([2]);
  });
  it('plans nothing for an empty book', () => {
    expect(planFills([], 10n, undefined)).toEqual({ fills: [], cost: 0n, bought: 0n });
  });
});

describe('redeemables', () => {
  const market = { marketId: 1, strikeBps: -500, oddsBps: 0, yesWon: true };
  const tokens = new Map<bigint, bigint>([
    [2n, 7n],
    [3n, 4n],
  ]);
  it('pays only the winning side of a settled market', () => {
    const out = redeemables({ status: 1 }, market, tokens);
    expect(out).toEqual([{ label: 'YES', tokenId: 2n, balance: 7n, payout: 7_000_000n }]);
  });
  it('pays NO when NO won', () => {
    const out = redeemables({ status: 1 }, { ...market, yesWon: false }, tokens);
    expect(out).toEqual([{ label: 'NO', tokenId: 3n, balance: 4n, payout: 4_000_000n }]);
  });
  it('pays half for both sides when voided', () => {
    const out = redeemables({ status: 2 }, market, tokens);
    expect(out.map((r) => r.payout)).toEqual([3_500_000n, 2_000_000n]);
  });
  it('lists nothing for tokens that are not held', () => {
    expect(redeemables({ status: 1 }, market, new Map())).toEqual([]);
  });
});
