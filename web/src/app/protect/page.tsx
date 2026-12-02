import type { Metadata } from 'next';
import { ProtectView } from '@/components/ProtectView';

export const metadata: Metadata = { title: 'Protect my loan' };

export default function ProtectPage() {
  return <ProtectView />;
}
