'use client';

import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '@/lib/motion';
import { ORACLE_FINDING, SYMBOLS, pct, statsFor } from '@/lib/historical-gaps';

const AXIS_MAX = 3; // percent
const stats = SYMBOLS.map((s) => ({ symbol: s, ...statsFor(s) }));
const TOTAL = stats.reduce((n, s) => n + s.weekends, 0);
const REACHED_2 = stats.reduce((n, s) => n + s.reached(2), 0);
const REACHED_5 = stats.reduce((n, s) => n + s.reached(5), 0);

function Dots({ total, marked, tone }: { total: number; marked: number; tone: 'quiet' | 'beat' }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <li
          key={i}
          data-dot
          className={`h-3.5 w-3.5 rounded-full ${
            i < marked ? (tone === 'beat' ? 'bg-no' : 'bg-ink') : 'border border-line-strong bg-surface'
          }`}
        />
      ))}
    </ul>
  );
}

export function ResearchBand() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // Bars grow from the axis. Medians settle first and maxima after, so the two never move as one block.
        gsap.set('[data-bar]', { scaleX: 0, transformOrigin: 'left center' });
        ScrollTrigger.batch('[data-bar]', {
          start: 'top 88%',
          once: true,
          onEnter: (els) => {
            gsap.to(els, {
              scaleX: 1,
              duration: (i) => 0.7 + i * 0.12,
              ease: 'power4.out',
              stagger: { each: 0.09, from: 'start' },
            });
          },
        });
        gsap.set('[data-dot]', { opacity: 0, scale: 0.6 });
        ScrollTrigger.batch('[data-dots]', {
          start: 'top 85%',
          once: true,
          onEnter: (groups) => {
            groups.forEach((g, gi) => {
              gsap.to(g.querySelectorAll('[data-dot]'), {
                opacity: 1,
                scale: 1,
                duration: 0.3,
                ease: 'back.out(1.8)',
                stagger: { each: gi === 0 ? 0.025 : 0.07 },
                delay: gi * 0.15,
              });
            });
          },
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} aria-labelledby="research-title">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <h2 id="research-title" className="max-w-[18ch] text-3xl sm:text-4xl">
            What {TOTAL} real weekends did
          </h2>
          <p className="mt-4 max-w-[46ch] text-muted">
            We measured every weekend from Friday&apos;s last Chainlink price to the first price at Sunday&apos;s reopening, on Arbitrum One
            mainnet. {REACHED_2} of {TOTAL} reached 2%. {REACHED_5} reached 5%.
          </p>
          <p className="mt-3 max-w-[46ch] text-muted">
            That is a short history, not a promise. It is the context the odds on each strike are traded against.
          </p>
        </div>

        <div>
          <div className="flex items-baseline justify-between border-b border-line pb-2">
            <p className="micro">Absolute weekend gap</p>
            <p className="micro flex gap-4">
              <span className="flex items-center gap-1.5">
                <i className="inline-block h-2 w-2 rounded-sm bg-ink" /> Median
              </span>
              <span className="flex items-center gap-1.5">
                <i className="inline-block h-2 w-2 rounded-sm bg-no" /> Largest
              </span>
            </p>
          </div>
          <ul className="divide-y divide-line">
            {stats.map((s) => (
              <li key={s.symbol} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-4 py-5">
                <span className="text-lg font-bold tracking-[-0.025em]">{s.symbol}</span>
                <div className="space-y-2.5">
                  {[
                    { v: s.medianAbs, tone: 'bg-ink', label: 'Median' },
                    { v: s.maxAbs, tone: 'bg-no', label: 'Largest' },
                  ].map((b) => (
                    <div key={b.label} className="grid grid-cols-[minmax(0,1fr)_3.75rem] items-center gap-3">
                      <div className="relative h-2.5 rounded-sm bg-elevated" role="img" aria-label={`${s.symbol} ${b.label.toLowerCase()} gap ${pct(b.v)}`}>
                        <i data-bar className={`absolute inset-y-0 left-0 block rounded-sm ${b.tone}`} style={{ width: `${(b.v / AXIS_MAX) * 100}%` }} />
                        <i className="absolute inset-y-[-3px] block w-px bg-ink/40" style={{ left: `${(2 / AXIS_MAX) * 100}%` }} aria-hidden="true" />
                      </div>
                      <span className="num text-right text-sm font-semibold">{pct(b.v)}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="num mt-1 text-right text-xs text-muted">Hairline marks the smallest strike, 2%. Axis 0 to {AXIS_MAX}%.</p>
        </div>
      </div>

      <div className="mt-16 grid gap-10 border-t border-line pt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <div>
          <h3 className="max-w-[20ch] text-2xl sm:text-3xl">The oracle stayed silent</h3>
          <p className="mt-3 max-w-[46ch] text-muted">
            A market that settles on the first round after the close needs a feed that does not publish in the middle of the weekend. The 24/5 feeds
            did not, in every weekend we checked. A 24/7 feed did, in every one.
          </p>
        </div>
        <div className="space-y-6">
          <div data-dots>
            <p className="flex items-baseline justify-between text-sm">
              <span className="font-semibold">24/5 feeds</span>
              <span className="num text-muted">
                {ORACLE_FINDING.quiet.weekends - ORACLE_FINDING.quiet.withMidWeekendUpdate} of {ORACLE_FINDING.quiet.weekends} weekends silent
              </span>
            </p>
            <div className="mt-3">
              <Dots total={ORACLE_FINDING.quiet.weekends} marked={ORACLE_FINDING.quiet.weekends - ORACLE_FINDING.quiet.withMidWeekendUpdate} tone="quiet" />
            </div>
          </div>
          <div data-dots>
            <p className="flex items-baseline justify-between text-sm">
              <span className="font-semibold">24/7 feed</span>
              <span className="num text-muted">
                {ORACLE_FINDING.heartbeat.withMidWeekendUpdate} of {ORACLE_FINDING.heartbeat.weekends} weekends published mid-weekend
              </span>
            </p>
            <div className="mt-3">
              <Dots total={ORACLE_FINDING.heartbeat.weekends} marked={ORACLE_FINDING.heartbeat.withMidWeekendUpdate} tone="beat" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
