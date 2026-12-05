export const NAV_LINKS = [
  { href: '/markets', label: 'Markets', short: 'Markets' },
  { href: '/protect', label: 'Protect Loan', short: 'Protect' },
  { href: '/settled', label: 'Settled', short: 'Settled' },
] as const;

/** A market page belongs to the Markets tab. */
export function isCurrent(pathname: string, href: string): boolean {
  return href === '/markets' ? pathname.startsWith('/market') : pathname.startsWith(href);
}
