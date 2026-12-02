import type { Metadata } from 'next';
import { HomeView } from '@/components/HomeView';

// The root layout's title template does not apply to the page in the same segment.
export const metadata: Metadata = { title: { absolute: 'Markets | Gap Cover' } };

export default function HomePage() {
  return <HomeView />;
}
