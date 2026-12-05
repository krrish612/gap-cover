import type { Metadata } from 'next';
import { MarketsView } from '@/components/MarketsView';

// The root layout's title template does not apply to the page in the same segment.
export const metadata: Metadata = { title: { absolute: 'Markets | Gap Cover' } };

export default function MarketsPage() {
  return <MarketsView />;
}
