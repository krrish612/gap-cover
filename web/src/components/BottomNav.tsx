'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, ReceiptText, ShieldCheck } from 'lucide-react';
import { useGo } from './CommandMenu';
import { isCurrent, NAV_LINKS } from './nav';

const ICONS = { '/markets': BarChart3, '/protect': ShieldCheck, '/settled': ReceiptText } as const;

/** The same three destinations as the top tabs, in thumb reach on phones. */
export function BottomNav() {
  const pathname = usePathname();
  const go = useGo();
  return (
    <nav aria-label="Main (mobile)" className="bottom-nav md:hidden">
      {NAV_LINKS.map((link) => {
        const Icon = ICONS[link.href as keyof typeof ICONS];
        const current = isCurrent(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? 'page' : undefined}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              event.preventDefault();
              go(link.href, true);
            }}
            className="gap-2"
          >
            <Icon size={18} aria-hidden="true" />
            {link.short}
          </Link>
        );
      })}
    </nav>
  );
}
