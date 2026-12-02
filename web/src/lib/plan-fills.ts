import { fillBreakdown } from './fees';

export interface PlannableOffer {
  id: number;
  maker: string;
  amount: bigint;
  price: bigint;
  feeBps: number;
}

/** The cheapest offers (not the account's own) that add up to `want` tokens. */
export function planFills<T extends PlannableOffer>(offers: readonly T[], want: bigint, me: string | undefined) {
  const sorted = offers
    .filter((o) => !me || o.maker.toLowerCase() !== me.toLowerCase())
    .slice()
    .sort((a, b) => (a.price < b.price ? -1 : a.price > b.price ? 1 : 0));
  const fills: { offer: T; amount: bigint }[] = [];
  let left = want;
  let cost = 0n;
  for (const offer of sorted) {
    if (left === 0n) break;
    const amount = offer.amount < left ? offer.amount : left;
    fills.push({ offer, amount });
    cost += fillBreakdown(amount, offer.price, offer.feeBps).cost;
    left -= amount;
  }
  return { fills, cost, bought: want - left };
}
