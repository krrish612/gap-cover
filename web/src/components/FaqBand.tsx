'use client';

import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { ORACLE_FINDING } from '@/lib/historical-gaps';

const quiet = ORACLE_FINDING.quiet;
const beat = ORACLE_FINDING.heartbeat;

const ITEMS: { q: string; a: string }[] = [
  {
    q: 'What is Gap Cover and who is it for?',
    a: 'Gap Cover is a binary weekend-gap market for tokenized stocks. Borrowers whose loans are backed by a stock use it to hedge a Monday-morning liquidation. Makers use it to earn a premium for underwriting that tail risk. Anyone curious about weekend risk can trade the odds.',
  },
  {
    q: 'Is this real money?',
    a: 'No. This is a testnet prototype. Everything is play-money pUSDG on a test network (Robinhood Chain Testnet or Arbitrum Sepolia). No real funds are used, and nothing here has value.',
  },
  {
    q: 'Why does Gap Cover only support 24/5 price feeds?',
    a: `Settlement needs a feed that stays silent through the weekend. We measured it on Arbitrum One mainnet: the 24/5 feeds were silent in ${quiet.weekends - quiet.withMidWeekendUpdate} of ${quiet.weekends} weekends, while a 24/7 feed published mid-weekend in ${beat.withMidWeekendUpdate} of ${beat.weekends}. A feed that keeps publishing would make the “first round after the close” ambiguous.`,
  },
  {
    q: 'How does settlement work without trusting a centralized operator?',
    a: 'Anyone can settle. The contract accepts exactly one round: the first Chainlink round at or after the close, proven by checking that the round before it came earlier. The gap is computed on-chain from that round and the Friday reference price. No operator picks the price.',
  },
  {
    q: 'What happens if a price feed stops updating or changes phase?',
    a: 'If the feed publishes nothing after the close, anyone can void the weekend after 7 days, and the contract forces a void after 14 days. A voided weekend pays 0.50 pUSDG per token, YES or NO. Makers can always cancel their unsold offers.',
  },
  {
    q: 'What are the fees and minimum odds rules?',
    a: 'The fee is locked into each offer when it is posted, 1% by default and never more than 3%. A trade must be worth at least 10 pUSDG to move the implied odds, so a tiny fill cannot distort the chance shown on a strike.',
  },
];

/** Section 4: six answers, one open at a time. A button and a panel, no library. */
export function FaqBand() {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();

  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-20">
        <div>
          <p className="micro">Questions</p>
          <h2 id="faq-title" className="mt-3 max-w-[14ch] text-3xl text-balance sm:text-4xl md:text-[44px]">
            Straight answers.
          </h2>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {ITEMS.map((item, i) => {
            const isOpen = open === i;
            const panel = `${base}-panel-${i}`;
            const button = `${base}-button-${i}`;
            return (
              <li key={item.q}>
                <h3>
                  <button
                    id={button}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panel}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="group flex min-h-[64px] w-full items-center justify-between gap-6 py-4 text-left text-lg font-semibold tracking-[-0.01em] transition-colors duration-150 hover:text-brand"
                  >
                    <span className="text-balance">{item.q}</span>
                    <Plus
                      size={20}
                      aria-hidden="true"
                      className={`shrink-0 text-muted transition-transform duration-200 ease-out group-hover:text-brand ${isOpen ? 'rotate-45' : ''}`}
                    />
                  </button>
                </h3>
                <div id={panel} role="region" aria-labelledby={button} className="collapse-grid" data-open={isOpen}>
                  <div className="min-h-0 overflow-hidden">
                    <p className="max-w-[62ch] pb-6 leading-relaxed text-muted text-pretty">{item.a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
