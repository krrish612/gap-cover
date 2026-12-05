import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/BottomNav';
import { Header } from '@/components/Header';
import { PlayMoneyBanner } from '@/components/PlayMoneyBanner';
import { Providers } from './providers';
import './globals.css';

// Space Grotesk for headings, Instrument Sans for reading, JetBrains Mono for every figure. Not Inter.
const body = Instrument_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' });
const display = Space_Grotesk({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Gap Cover', template: '%s | Gap Cover' },
  description: 'Practice markets on how far a stock opens from its Friday price. Play money, test network only.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#080a0f' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${mono.variable}`}>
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
