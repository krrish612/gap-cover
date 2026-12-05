'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useId, useState, type KeyboardEvent } from 'react';
import { SYMBOLS, statsFor } from '@/lib/historical-gaps';

const ACTIONS = [
  { id: 'protect', name: 'Protect a stock-backed loan', short: 'Hedge the Monday liquidation on a loan backed by a tokenized stock.', href: '/protect', cta: 'Protect a loan' },
  { id: 'trade', name: 'Trade weekend gap odds', short: 'Buy or sell YES and NO on five strikes: −10%, −5%, −2%, +2% and +5%.', href: '/markets', cta: 'Open the markets' },
  { id: 'settle', name: 'Settle without trusting anyone', short: 'The first oracle round after the close decides. Anyone can settle it.', href: '/settled', cta: 'See settled weekends' },
] as const;

const PROTECT_STEPS = [
  'You enter your collateral, your loan and your liquidation limit.',
  'Gap Cover works out the weekend drop that would liquidate you and picks the strike that covers it.',
  'It buys matching cover from the order book.',
  'It links that cover to your loan on-chain, with linkCover.',
];

const SETTLE_STEPS = [
  { when: 'After the close', what: 'Anyone settles with the first Chainlink round at or after the close. The contract checks the round before it came earlier.' },
  { when: 'After 7 days with no price', what: 'Anyone can void the weekend.' },
  { when: 'After 14 days', what: 'The contract forces a void. A voided weekend pays 0.50 pUSDG per token, YES or NO.' },
];

/** Section 3: the three things you can do, one panel at a time, each leading straight into the app. */
export function ActionsBand() {
  const [active, setActive] = useState(0);
  const base = useId();

  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (active + step + ACTIONS.length) % ACTIONS.length;
    setActive(next);
    document.getElementById(`${base}-tab-${next}`)?.focus();
  };

  const current = ACTIONS[active] ?? ACTIONS[0];

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-24">
      <h2 id="how-title" className="max-w-[16ch] text-3xl text-balance sm:text-4xl md:text-[44px]">
        What it does
      </h2>

      <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20">
        <div role="tablist" aria-label="What you can do" aria-orientation="vertical" className="divide-y divide-line border-y border-line">
          {ACTIONS.map((a, i) => {
            const selected = i === active;
            return (
              <button
                key={a.id}
                id={`${base}-tab-${i}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${base}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(i)}
                onKeyDown={onKey}
                className="group grid min-h-[88px] w-full grid-cols-[32px_minmax(0,1fr)] items-start gap-4 py-6 text-left transition-colors duration-150"
              >
                <span className={`num pt-1 text-sm ${selected ? 'text-ink' : 'text-faint'}`}>{`0${i + 1}`}</span>
                <span>
                  <span className={`block text-lg font-semibold tracking-[-0.01em] transition-colors duration-150 ${selected ? 'text-ink' : 'text-muted group-hover:text-ink'}`}>
                    {a.name}
                  </span>
                  <span className={`mt-1 block text-sm leading-relaxed ${selected ? 'text-muted' : 'text-faint'}`}>{a.short}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${active}`} className="rounded-lg border border-line bg-surface p-6 sm:p-8">
          {active === 0 && (
            <ol className="space-y-4">
              {PROTECT_STEPS.map((s, i) => (
                <li key={s} className="grid grid-cols-[24px_minmax(0,1fr)] gap-4 leading-relaxed">
                  <span className="num text-sm text-faint">{i + 1}</span>
                  <span className="text-ink">{s}</span>
                </li>
              ))}
            </ol>
          )}

          {active === 1 && (
            <div>
              <p className="text-sm text-muted">Measured weekends that moved at least this far, in either direction.</p>
              <table className="mt-4 w-full text-left">
                <thead>
                  <tr className="border-b border-line text-sm text-muted">
                    <th scope="col" className="py-2 font-medium">
                      Stock
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      2% or more
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      5% or more
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {SYMBOLS.map((s) => {
                    const st = statsFor(s);
                    return (
                      <tr key={s} className="min-h-[44px]">
                        <th scope="row" className="num py-3 font-semibold">
                          {s}
                        </th>
                        <td className="num py-3 text-right">
                          {st.reached(2)} of {st.weekends}
                        </td>
                        <td className="num py-3 text-right">
                          {st.reached(5)} of {st.weekends}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-4 text-sm leading-relaxed text-muted">The odds on each strike are what other traders think. This history is the context.</p>
            </div>
          )}

          {active === 2 && (
            <ol className="space-y-6">
              {SETTLE_STEPS.map((s) => (
                <li key={s.when} className="border-l border-line-strong pl-4">
                  <p className="font-semibold text-ink">{s.when}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.what}</p>
                </li>
              ))}
            </ol>
          )}

          <Link href={current.href} className="btn-link mt-8 inline-flex min-h-[44px] items-center gap-2 font-semibold text-ink underline decoration-line-strong transition-colors duration-150 hover:decoration-ink">
            {current.cta} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
