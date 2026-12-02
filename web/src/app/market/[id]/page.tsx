import type { Metadata } from 'next';
import { MarketView } from '@/components/MarketView';

export const metadata: Metadata = { title: 'Market' };

export default function MarketPage({ params }: { params: { id: string } }) {
  const marketId = /^\d+$/.test(params.id) ? Number(params.id) : 0;
  return <MarketView marketId={marketId} />;
}
