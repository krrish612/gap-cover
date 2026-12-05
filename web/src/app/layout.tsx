import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/BottomNav';
import { Header } from '@/components/Header';
import { PlayMoneyBanner } from '@/components/PlayMoneyBanner';
import { Providers } from './providers';
import './globals.css';

const body = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-body', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Gap Cover', template: '%s | Gap Cover' },
  description: 'Practice markets on how far a stock opens from its Friday price. Play money, test network only.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f7f7f5' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Providers>
          <PlayMoneyBanner />
          <Header />
          <main id="main" className="mx-auto w-full max-w-[1160px] px-4 pb-28 pt-8 sm:px-6 md:pb-20 md:pt-12">
            {children}
          </main>
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}
