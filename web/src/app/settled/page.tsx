import type { Metadata } from 'next';
import { SettledView } from '@/components/SettledView';

export const metadata: Metadata = { title: 'Settled' };

export default function SettledPage() {
  return <SettledView />;
}
