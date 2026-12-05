import type { Metadata } from 'next';
import { LandingView } from '@/components/LandingView';

export const metadata: Metadata = {
  title: { absolute: 'Gap Cover | Price the weekend gap before Monday opens' },
  description:
    'Practice markets on how far a tokenized stock opens from its Friday price. Settled from the first Chainlink round after the close. Play money, test network only.',
};

export default function LandingPage() {
  return <LandingView />;
}
