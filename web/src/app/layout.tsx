import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/BottomNav';
import { Header } from '@/components/Header';
import { PlayMoneyBanner } from '@/components/PlayMoneyBanner';
import { Providers } from './providers';
import './globals.css';

const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Gap Cover', template: '%s | Gap Cover' },
  description: 'Practice markets on how far a stock opens from its Friday price. Play money, test network only.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0a0d12' };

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
          <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-16 md:pt-8">
            {children}
          </main>
          <BottomNav />
        </Providers>
      </body>
    </html>
  );
}
