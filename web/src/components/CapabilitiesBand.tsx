'use client';

import { ArrowRight, Scale, ShieldCheck, Gavel } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '@/lib/motion';

const PILLARS = [
  {
    n: '01',
    Icon: ShieldCheck,
    title: 'Protect a stock-backed loan',
    body: 'Enter your collateral, your loan and your liquidation limit. Gap Cover works out the exact weekend drop that liquidates you, picks the strike that covers it, buys matching cover from the order book and links it to your loan on-chain with linkCover.',
    foot: 'Protect a loan',
    href: '/protect',
  },
  {
    n: '02',
    Icon: Scale,
    title: 'Trade weekend gap odds',
    body: 'Buy or sell YES and NO on the −10%, −5%, −2%, +2% and +5% strikes, on a transparent order book. The fee is locked when an offer is posted, 1% by default, and a payoff simulator shows what each side pays at any Monday open.',
    foot: 'Open the markets',
    href: '/markets',
  },
  {
    n: '03',
    Icon: Gavel,
    title: 'Settle trustlessly on Monday',
    body: 'Anyone can settle, using the first Chainlink round at or after the 40 hour close. If a feed goes quiet, anyone can void after 7 days and the contract forces a void at 14, paying 0.50 pUSDG per token on either side.',
    foot: 'See settled weekends',
    href: '/settled',
  },
] as const;

/** Section 3: what the protocol lets a visitor do, as three pillars. */
export function CapabilitiesBand() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.set('[data-pillar]', { autoAlpha: 0, y: 36 });
        gsap.set('[data-rule]', { scaleX: 0, transformOrigin: 'left center' });
        ScrollTrigger.create({
          trigger: root.current,
          start: 'top 72%',
          once: true,
          onEnter: () => {
            const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
            tl.to('[data-pillar]', { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.14 }, 0);
            tl.to('[data-rule]', { scaleX: 1, duration: 0.9, stagger: 0.14 }, 0.15);
          },
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="how" aria-labelledby="how-title" className="scroll-mt-24">
      <p className="micro">Core capabilities</p>
      <h2 id="how-title" className="mt-3 max-w-[20ch] text-3xl text-balance sm:text-4xl md:text-[44px]">
        What does it do?
      </h2>
      <ol className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-3">
        {PILLARS.map(({ n, Icon, title, body, foot, href }) => (
          <li key={n} data-pillar className="relative flex flex-col bg-surface p-6 sm:p-8">
            <i data-rule className="absolute inset-x-0 top-0 block h-px bg-brand" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <span className="num text-sm font-semibold text-muted">{n}</span>
              <Icon size={20} className="text-brand" aria-hidden="true" />
            </div>
            <h3 className="mt-8 text-2xl text-balance">{title}</h3>
            <p className="mt-3 flex-1 leading-relaxed text-muted">{body}</p>
            <Link href={href} className="btn-link mt-8 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink">
              {foot} <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
