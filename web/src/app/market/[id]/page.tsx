import type { Metadata } from 'next';
import { MarketView } from '@/components/MarketView';

export const metadata: Metadata = { title: 'Market' };

export default function MarketPage({ params }: { params: { id: string } }) {
  // Digits only and at most nine of them, so a long id never becomes Infinity or loses precision.
  const marketId = /^\d{1,9}$/.test(params.id) ? Number(params.id) : 0;
  return <MarketView marketId={marketId} />;
}
