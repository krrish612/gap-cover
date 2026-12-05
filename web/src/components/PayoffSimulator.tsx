'use client';

import { useId, useState } from 'react';
import { FEED_DECIMALS, UNIT } from '@/lib/format';
import { openPrice, payoffAt, type Side } from '@/lib/payoff';
import { AnimatedNumber } from './AnimatedNumber';

const MIN = -15;
const MAX = 10;

const toPusdg = (units: bigint) => Number(units) / Number(UNIT);
const money = (v: number) => v.toFixed(2);
const signedMoney = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;
const percent = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v)).toLocaleString('en-US')}%`;
const gapText = (v: number) => (v === 0 ? '0.0%' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}%`);

/** What the tokens being bought would be worth at a chosen Monday open. Pure arithmetic, no chain reads. */
export function PayoffSimulator({
  side,
  strikeBps,
  refPrice,
  contracts,
  price,
}: {
  side: Side;
  strikeBps: number;
  refPrice: bigint;
  contracts: bigint;
  /** pUSDG base units per token. */
  price: bigint;
}) {
  const id = useId();
  const [gapPct, setGapPct] = useState(() => Math.min(MAX, Math.max(MIN, strikeBps / 100)));
  const gapBps = Math.round(gapPct * 100);
  const result = payoffAt({ side, strikeBps, gapBps, contracts, price });
  const monday = openPrice(Number(refPrice) / 10 ** FEED_DECIMALS, gapBps);
  const strikePos = ((strikeBps / 100 - MIN) / (MAX - MIN)) * 100;
  const net = toPusdg(result.net);

  return (
    <section aria-labelledby={`${id}-title`} className="well space-y-4 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`${id}-title`} className="text-sm font-bold tracking-[-0.01em]">
          Simulate Monday open
        </h3>
        <p className="num text-sm font-semibold">
          {gapText(gapPct)} <span className="text-muted">·</span> ${monday.toFixed(2)}
        </p>
      </div>

      <div>
        <div className="range-wrap">
          <input
            id={`${id}-gap`}
            type="range"
            className="range"
            min={MIN}
            max={MAX}
            step={0.5}
            value={gapPct}
            onChange={(e) => setGapPct(Number(e.target.value))}
            aria-label="Weekend gap to simulate, percent"
            aria-valuetext={`${gapText(gapPct)}, open at ${monday.toFixed(2)} dollars`}
          />
          <i className="range-mark" style={{ insetInlineStart: `${strikePos}%` }} aria-hidden="true" />
        </div>
        <p className="num mt-1 flex justify-between text-xs text-muted">
          <span>{MIN}%</span>
          <span>strike {strikeBps / 100}%</span>
          <span>+{MAX}%</span>
        </p>
      </div>

      <dl className="grid grid-cols-3 divide-x divide-line border-y border-line text-sm" aria-live="polite">
        <div className="min-w-0 py-2.5 pr-2">
          <dt className="micro">Result</dt>
          <dd className={`mt-0.5 font-semibold ${result.won ? 'text-yes-ink' : 'text-no-ink'}`}>
            {side} {result.won ? 'wins' : 'loses'}
          </dd>
        </div>
        <div className="min-w-0 px-2 py-2.5">
          <dt className="micro">Payout</dt>
          <dd className="num mt-0.5 font-semibold">
            <AnimatedNumber value={toPusdg(result.payout)} format={money} />
          </dd>
        </div>
        <div className="min-w-0 py-2.5 pl-2">
          <dt className="micro">Net</dt>
          <dd className={`num mt-0.5 font-semibold ${net < 0 ? 'text-no-ink' : 'text-yes-ink'}`}>
            <AnimatedNumber value={net} format={signedMoney} />
          </dd>
        </div>
      </dl>

      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted">Return on {money(toPusdg(result.cost))} pUSDG</span>
        <span className={`num text-lg font-semibold tracking-[-0.02em] ${result.returnPct !== null && result.returnPct < 0 ? 'text-no-ink' : 'text-yes-ink'}`}>
          {result.returnPct === null ? '—' : <AnimatedNumber value={result.returnPct} format={percent} />}
        </span>
      </p>
      <p className="hint">Before network fees. A what-if on the Friday price, not a forecast.</p>
    </section>
  );
}
