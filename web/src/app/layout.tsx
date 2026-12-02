import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { Header } from '@/components/Header';
import { PlayMoneyBanner } from '@/components/PlayMoneyBanner';
import { Providers } from './providers';
import './globals.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const body = Public_Sans({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Gap Cover', template: '%s | Gap Cover' },
  description: 'Practice markets on how far a stock opens from its Friday price. Play money, test network only.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffd166' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <PlayMoneyBanner />
        <Providers>
          <Header />
          <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
