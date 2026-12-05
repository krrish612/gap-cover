'use client';

import { useRef, useState } from 'react';
import { gsap, useGSAP } from '@/lib/motion';
import { MEASURED, ORACLE_FINDING, SYMBOLS, pct, statsFor, type Symbol } from '@/lib/historical-gaps';

const AXIS_MAX = 3; // percent, the tallest bar's ceiling
const TOTAL = SYMBOLS.reduce((n, s) => n + statsFor(s).weekends, 0);
const quiet = ORACLE_FINDING.quiet;
const beat = ORACLE_FINDING.heartbeat;

const half = (v: number) => `${(Math.min(Math.abs(v), AXIS_MAX) / AXIS_MAX) * 50}%`;

function Squares({ total, filled }: { total: number; filled: number }) {
  return (
    <ul className="flex flex-wrap gap-1" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <li key={i} className={`h-3 w-3 rounded-sm border ${i < filled ? 'border-ink bg-ink' : 'border-line-strong'}`} />
      ))}
    </ul>
  );
}

/** Section 2: what Gap Cover is in plain words, then the measured weekends and the oracle test behind it. */
export function ProofBand() {
  const [symbol, setSymbol] = useState<Symbol>('NVDA');
  const root = useRef<HTMLElement>(null);
  const rows = MEASURED[symbol];
  const stats = statsFor(symbol);

  // Bars grow out of the zero line once when they scroll into view, and again, quickly, when the stock changes.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-bar]', {
          scaleY: 0,
          duration: 0.5,
          ease: 'power3.out',
          stagger: { each: 0.012, from: 'start' },
          scrollTrigger: { trigger: '[data-plot]', start: 'top 88%', once: true },
        });
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [symbol], revertOnUpdate: true },
  );

  return (
    <section ref={root} id="about" aria-labelledby="about-title" className="scroll-mt-24">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20">
        <div>
          <h2 id="about-title" className="max-w-[14ch] text-3xl text-balance sm:text-4xl md:text-[44px]">
            What is Gap Cover?
          </h2>
          <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-ink">
            Tokenized stocks such as NVDA, AAPL and SPY trade 24 hours a day, 5 days a week. Their price feeds go silent from Friday evening to Sunday
            night, but the news does not stop.
          </p>
          <p className="mt-4 max-w-[52ch] leading-relaxed text-muted">
            Gap Cover is a market on how far Monday&apos;s first price lands from Friday&apos;s close. You trade YES and NO tokens on fixed strikes, such
            as &ldquo;opens 5% or more lower&rdquo;. If you borrow against a stock, you can buy that cover against a Monday-morning liquidation.
          </p>
        </div>

        <div>
          <h3 className="text-xl">What {TOTAL} real weekends did</h3>
          <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted">
            Friday&apos;s last Chainlink price to the first price at the reopening, measured on Arbitrum One. A short history, not a promise.
          </p>

          <div role="radiogroup" aria-label="Stock" className="seg mt-6 max-w-[320px]">
            {SYMBOLS.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={symbol === s} className="seg-tab num" onClick={() => setSymbol(s)}>
                {s}
              </button>
            ))}
          </div>

          <div data-plot className="relative mt-6 h-40" role="img" aria-label={`${symbol}: ${stats.weekends} weekend gaps, ${stats.reached(2)} reached 2 percent, the largest was ${pct(stats.maxAbs)}`}>
            <div className="absolute inset-x-0 top-1/2 border-t border-line-strong" aria-hidden="true" />
            {[2, -2].map((v) => (
              <div
                key={v}
                className="absolute inset-x-0 border-t border-dashed border-line"
                style={{ top: `calc(50% - ${(v / AXIS_MAX) * 50}%)` }}
                aria-hidden="true"
              >
                <span className="num absolute -top-6 right-0 text-xs text-faint">{v > 0 ? '+2%' : '−2%'}</span>
              </div>
            ))}
            <ul className="absolute inset-0 flex gap-1" aria-hidden="true">
              {rows.map((r) => (
                <li key={r.weekEnd} className="relative flex-1">
                  <i
                    data-bar
                    className="absolute inset-x-0 block rounded-sm bg-ink"
                    style={
                      r.gapPercent >= 0
                        ? { bottom: '50%', height: half(r.gapPercent), transformOrigin: 'bottom' }
                        : { top: '50%', height: half(r.gapPercent), transformOrigin: 'top' }
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-4 text-sm text-muted">
            <span className="num text-ink">{stats.weekends}</span> weekends. <span className="num text-ink">{stats.reached(2)}</span> reached 2%,{' '}
            <span className="num text-ink">{stats.reached(5)}</span> reached 5%. The largest move was <span className="num text-ink">{pct(stats.maxAbs)}</span>.
          </p>
        </div>
      </div>

      <div className="mt-16 grid gap-8 border-t border-line pt-12 md:mt-24 md:grid-cols-2 md:gap-12 md:pt-16">
        <div>
          <h3 className="text-xl">24/5 feeds stay silent. 24/7 feeds do not.</h3>
          <p className="mt-2 max-w-[48ch] text-sm leading-relaxed text-muted">
            Settlement needs one clear first price after the close. We checked every weekend for an oracle update inside the pause.
          </p>
        </div>
        <dl className="space-y-6">
          <div>
            <dt className="text-sm text-muted">24/5 feeds, the ones Gap Cover lists</dt>
            <dd className="mt-2">
              <p className="num text-lg font-semibold">
                {quiet.weekends - quiet.withMidWeekendUpdate} of {quiet.weekends} weekends silent
              </p>
              <div className="mt-2">
                <Squares total={quiet.weekends} filled={quiet.withMidWeekendUpdate} />
              </div>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted">24/7 feed we checked</dt>
            <dd className="mt-2">
              <p className="num text-lg font-semibold">
                {beat.withMidWeekendUpdate} of {beat.weekends} weekends updated mid-weekend
              </p>
              <div className="mt-2">
                <Squares total={beat.weekends} filled={beat.withMidWeekendUpdate} />
              </div>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
