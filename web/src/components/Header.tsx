'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BalancePill } from './BalancePill';
import { CommandMenu, OPEN_MENU_EVENT, useGo } from './CommandMenu';
import { IconSearch } from './icons';
import { NAV_LINKS, isCurrent } from './nav';

export function Header() {
  const pathname = usePathname();
  const go = useGo();
  return (
    <header className="site-header sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="-ml-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg pr-2 font-semibold tracking-tight">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-brand-ink" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 16h5V8h6v8h5" />
            </svg>
          </span>
          <span className="wordmark text-[17px]">Gap Cover</span>
        </Link>

        <nav aria-label="Main" className="ml-4 hidden gap-1 md:flex">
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
                className={`flex min-h-[44px] items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors duration-150 ${
                  current ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className="btn btn-quiet hit-slop w-11 px-0 lg:w-auto lg:px-3"
            aria-label="Search pages and markets"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
          >
            <IconSearch />
            <span className="hidden text-muted lg:inline" aria-hidden="true">
              Search
            </span>
            <span className="kbd hidden lg:inline-flex" aria-hidden="true">
              Ctrl K
            </span>
          </button>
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
