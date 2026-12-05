'use client';

import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '@/lib/motion';
import { ResearchBand } from './ResearchBand';

const POINTS = [
  { k: 'The gap', v: 'Friday 20:00 ET to Sunday 20:00 ET, the oracle publishes nothing. News keeps moving prices.' },
  { k: 'The cliff', v: 'Monday’s first price can land far below a stock-backed loan’s liquidation line.' },
  { k: 'The market', v: 'Binary YES and NO cover on how far Monday opens from Friday, on fixed strikes, settled on-chain.' },
] as const;

/** Section 2: what Gap Cover is, in plain words, then the measured weekends behind it. */
export function AboutBand() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.set('[data-reveal]', { autoAlpha: 0, y: 18 });
        ScrollTrigger.batch('[data-reveal]', {
          start: 'top 86%',
          once: true,
          onEnter: (els) => gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', stagger: { each: 0.09, from: 'start' } }),
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="about" aria-labelledby="about-title" className="scroll-mt-24">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20">
        <div>
          <p data-reveal className="micro">
            About the product
          </p>
          <h2 data-reveal id="about-title" className="mt-3 max-w-[16ch] text-3xl text-balance sm:text-4xl md:text-[44px]">
            What is Gap Cover?
          </h2>
        </div>
        <div className="space-y-6">
          <p data-reveal className="max-w-[56ch] text-lg leading-relaxed text-ink">
            Tokenized stocks on Arbitrum Orbit chains are priced by 24/5 oracles. From Friday 20:00 ET to Sunday 20:00 ET those oracles go completely
            dark, while the news that moves a stock does not.
          </p>
          <p data-reveal className="max-w-[56ch] leading-relaxed text-muted">
            Gap Cover is an on-chain binary weekend-gap market. Borrowers hedge the Monday-morning liquidation cliff on a stock-backed loan.
            Makers earn a premium for underwriting that tail risk. Every contract settles from the first oracle round after the close.
          </p>
          <dl className="divide-y divide-line border-y border-line">
            {POINTS.map((p) => (
              <div key={p.k} data-reveal className="grid gap-1 py-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-6">
                <dt className="micro pt-0.5">{p.k}</dt>
                <dd className="text-sm leading-relaxed text-muted sm:text-base">{p.v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-20 border-t border-line pt-16 md:mt-28 md:pt-20">
        <ResearchBand />
      </div>
    </section>
  );
}
