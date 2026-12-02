'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Markets' },
  { href: '/protect', label: 'Protect my loan' },
  { href: '/settled', label: 'Settled' },
];

export function Header() {
  const pathname = usePathname();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-display)] text-xl font-bold text-brand">
          Gap Cover
        </Link>
        <nav aria-label="Main" className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {LINKS.map((link) => {
            const current = link.href === '/' ? pathname === '/' || pathname.startsWith('/market') : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-[44px] items-center whitespace-nowrap rounded-md px-3 text-sm font-semibold ${
                  current ? 'bg-brand text-white' : 'text-ink hover:bg-bg'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <ConnectButton showBalance={false} chainStatus={{ smallScreen: 'none', largeScreen: 'name' }} accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }} />
        </div>
      </div>
    </header>
  );
}
