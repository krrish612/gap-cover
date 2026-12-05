'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import Link from 'next/link';
import type { RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { BalancePill } from './BalancePill';
import { CommandMenu, useGo } from './CommandMenu';
import { useSlideIndicator } from '@/lib/useSlideIndicator';
import { NAV_LINKS, isCurrent } from './nav';

export function Header() {
  const pathname = usePathname();
  const go = useGo();
  const activeHref = NAV_LINKS.find((l) => isCurrent(pathname, l.href))?.href ?? null;
  const { container: navRef, indicator: navBar } = useSlideIndicator<HTMLElement>(activeHref, 14);
  return (
    <header className="site-header sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto grid h-16 max-w-[1160px] grid-cols-[auto_1fr_auto] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="-ml-1 inline-flex min-h-[44px] items-center gap-2.5 pr-2 text-ink">
          <svg width="26" height="18" viewBox="0 0 26 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
            <path d="M1 1v16M1 9h7M18 9h7M25 1v16" />
          </svg>
          <span className="wordmark text-[17px] font-extrabold tracking-[-0.03em]">Gap Cover</span>
        </Link>

        <nav ref={navRef} aria-label="Main" data-slide className="relative hidden justify-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const current = isCurrent(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={(event) => {
                  // Plain clicks cross-fade; modified clicks keep the browser's own behaviour.
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  go(link.href, true);
                }}
                aria-current={current ? 'page' : undefined}
                className={`relative flex min-h-[44px] items-center whitespace-nowrap px-3.5 text-sm font-semibold transition-colors duration-150 ${
                  current ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <i ref={navBar as RefObject<HTMLElement>} className="slide-bar" aria-hidden="true" />
        </nav>

        <div className="col-start-3 ml-auto flex items-center gap-2 md:col-start-auto">
          <BalancePill />
          <div className="connect">
            <ConnectButton
              label="Connect"
              showBalance={false}
              chainStatus={{ smallScreen: 'none', largeScreen: 'name' }}
              accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
            />
          </div>
        </div>
      </div>
      <CommandMenu />
    </header>
  );
}
