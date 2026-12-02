import type { Metadata } from 'next';
import { HomeView } from '@/components/HomeView';

export const metadata: Metadata = { title: 'Markets' };

export default function HomePage() {
  return <HomeView />;
}
