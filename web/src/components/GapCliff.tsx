'use client';

import { useRef, useState } from 'react';
import { gsap, reducedMotion, useGSAP } from '@/lib/motion';
import { SYMBOLS, statsFor } from '@/lib/historical-gaps';
import { openPrice, yesWins } from '@/lib/payoff';

const REF = 180;
const STRIKES = [-200, -500, -1000] as const;
const SCENARIOS = [
  { id: 'calm', label: 'Calm open', note: '+0.5%', gapBps: 50 },
  { id: 'shock', label: 'Earnings shock', note: '−8.0%', gapBps: -800 },
] as const;

// Chart geometry, in viewBox units. One percent of price is 12 units of height.
const W = 560;
const X0 = 36;
const X_LOCK = 232;
const X_OPEN = 420;
const X_END = 536;
const Y_REF = 150;
const yOf = (price: number) => Y_REF - ((price / REF - 1) * 100) * 12;

/** Friday's path: a quiet climb that ends exactly on the locked reference price. */
const FRIDAY = `M${X0},176 C54,168 66,184 86,176 S118,150 140,158 S176,128 198,142 S222,152 ${X_LOCK},${Y_REF}`;

function mondayPath(openY: number): string {
  return `M${X_OPEN},${openY} C${X_OPEN + 18},${openY - 6} ${X_OPEN + 30},${openY + 8} ${X_OPEN + 52},${openY + 2} S${X_END - 20},${openY - 8} ${X_END},${openY - 3}`;
}

const dollars = (v: number) => `$${v.toFixed(2)}`;
const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}%`;

const pauses = SYMBOLS.map((s) => statsFor(s));
const PAUSE_MIN = Math.floor(Math.min(...pauses.map((p) => p.minPauseHours)));
const PAUSE_MAX = Math.ceil(Math.max(...pauses.map((p) => p.maxPauseHours)));

export function GapCliff() {
  const root = useRef<HTMLDivElement>(null);
  const [scenarioId, setScenarioId] = useState<(typeof SCENARIOS)[number]['id']>('shock');
  const [strike, setStrike] = useState<(typeof STRIKES)[number]>(-500);
  const last = useRef<{ scenarioId: string; strike: number } | null>(null);

  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[1];
  const gapBps = scenario.gapBps;
  const open = openPrice(REF, gapBps);
  const hit = yesWins(strike, gapBps);
  const openY = yOf(open);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const one = (sel: string) => q(sel)[0] as SVGGeometryElement | HTMLElement | undefined;
      const friday = one('[data-friday]') as SVGGeometryElement | undefined;
      const stale = one('[data-stale]') as SVGGeometryElement | undefined;
      const snap = one('[data-snap]') as SVGGeometryElement | undefined;
      const monday = one('[data-monday]') as SVGGeometryElement | undefined;
      const zone = one('[data-zone]');
      const labels = q('[data-label]');
      const strikeLine = q('[data-strike-hit]');
      const trigger = q('[data-trigger]');
      const openOut = one('[data-out-open]');
      const gapOut = one('[data-out-gap]');
      const payOut = one('[data-out-pay]');
      const noOut = q('[data-out-no]');
      if (!friday || !stale || !snap || !monday || !zone) return;

      const proxy = { open: REF, gap: 0, pay: 0 };
      const paint = () => {
        if (openOut) openOut.textContent = dollars(proxy.open);
        if (gapOut) gapOut.textContent = signed(proxy.gap);
        if (payOut) payOut.textContent = proxy.pay.toFixed(2);
      };

      const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.out' }, onUpdate: paint });
      const hide = (path: SVGGeometryElement) => {
        const len = path.getTotalLength();
        gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
      };

      // Hidden at build time, so a replay seeked past the start still begins from the right state.
      [friday, stale, snap, monday].forEach(hide);

      // 1 · Friday: the path draws up to the 20:00 lock-in.
      tl.addLabel('friday')
        .set(zone, { scaleX: 0, svgOrigin: `${X_LOCK} 0` })
        .set(labels, { autoAlpha: 0, y: 4 })
        .set(strikeLine, { opacity: 0 })
        .set(trigger, { autoAlpha: 0, scale: 0.9 })
        .set(noOut, { autoAlpha: 0 })
        .set(proxy, { open: REF, gap: 0, pay: 0 })
        .to(friday, { strokeDashoffset: 0, duration: 1.1, ease: 'power1.inOut' })
        .to(q('[data-label="lock"]'), { autoAlpha: 1, y: 0, duration: 0.3 }, '-=0.15');

      // 2 · Blackout: the feed goes quiet and the stale price holds.
      tl.addLabel('blackout')
        .to(zone, { scaleX: 1, duration: 0.8, ease: 'power3.inOut' })
        .to(stale, { strokeDashoffset: 0, duration: 0.8, ease: 'none' }, '<')
        .to(q('[data-label="zone"]'), { autoAlpha: 1, y: 0, duration: 0.35 }, '-=0.35');

      // 3 · The snap: Sunday 20:00 ET, the first new price lands a gap away.
      tl.addLabel('snap')
        .to(snap, { strokeDashoffset: 0, duration: 0.22, ease: 'expo.out' })
        .to(proxy, { open, gap: gapBps / 100, duration: 0.7, ease: 'power3.out' }, '<')
        .to(monday, { strokeDashoffset: 0, duration: 0.5, ease: 'power1.out' }, '-=0.35')
        .to(q('[data-label="open"]'), { autoAlpha: 1, y: 0, duration: 0.3 }, '-=0.45');

      // 4 · The trigger: a strike that was crossed pays YES, one that was not pays NO.
      tl.addLabel('trigger');
      if (hit) {
        tl.to(strikeLine, { opacity: 1, duration: 0.25 })
          .to(trigger, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)' }, '<')
          .to(proxy, { pay: 1, duration: 0.6, ease: 'power3.out' }, '<0.05');
      } else {
        tl.to(noOut, { autoAlpha: 1, duration: 0.3 });
      }

      // Reduced motion renders the finished frame. Otherwise the first visit plays everything,
      // a scenario change replays from the blackout, and a strike change from the snap.
      const prev = last.current;
      last.current = { scenarioId, strike };
      if (reducedMotion()) {
        tl.progress(1);
      } else if (!prev) {
        tl.play(0);
      } else if (prev.scenarioId !== scenarioId) {
        tl.seek('blackout', false).play();
      } else {
        tl.seek('snap', false).play();
      }
      paint();
      return () => {
        tl.kill();
      };
    },
    { dependencies: [scenarioId, strike], scope: root, revertOnUpdate: true },
  );

  const yStrike = (bps: number) => yOf(REF * (1 + bps / 10_000));

  return (
    <div ref={root} className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
        <div>
          <p className="micro">Scenario (illustrative, not a forecast)</p>
          <div role="radiogroup" aria-label="Monday open scenario" className="seg mt-2">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={scenarioId === s.id}
                className="seg-tab"
                onClick={() => setScenarioId(s.id)}
              >
                {s.label} <span className="num ml-1 text-xs">{s.note}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="micro" id="cliff-strike">
            Strike
          </p>
          <div role="radiogroup" aria-labelledby="cliff-strike" className="mt-2 flex gap-2">
            {STRIKES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={strike === s}
                onClick={() => setStrike(s)}
                className={`num inline-flex min-h-[44px] min-w-[60px] items-center justify-center rounded-md border px-3 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
                  strike === s ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong bg-surface text-muted hover:text-ink'
                }`}
              >
                −{Math.abs(s) / 100}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 28 ${W} 344`}
        role="img"
        aria-label={`Friday ${dollars(REF)} lock-in, a ${PAUSE_MIN} to ${PAUSE_MAX} hour oracle blackout, then a Sunday open at ${dollars(open)}, ${signed(gapBps / 100)}. ${
          hit ? 'The strike is crossed and YES pays 1.00 pUSDG.' : 'The strike is not crossed and NO pays 1.00 pUSDG.'
        }`}
        className="block h-auto w-full overflow-visible"
      >
        <defs>
          <pattern id="hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="9" stroke="var(--line-strong)" strokeWidth="1.4" />
          </pattern>
        </defs>

        {STRIKES.map((s) => (
          <g key={s}>
            <line
              x1={X0}
              x2={X_END}
              y1={yStrike(s)}
              y2={yStrike(s)}
              stroke={s === strike ? 'var(--no)' : 'var(--line-strong)'}
              strokeWidth={s === strike ? 1.4 : 1}
              strokeDasharray="5 5"
              opacity={s === strike ? 0.9 : 0.7}
            />
            <text x={X_LOCK + 10} y={yStrike(s) - 6} fontSize="15" fontWeight="600" className="num" fill={s === strike ? 'var(--no-ink)' : 'var(--muted)'} stroke="var(--bg)" strokeWidth="5" paintOrder="stroke">
              {`−${Math.abs(s) / 100}% strike`}
            </text>
          </g>
        ))}
        <line data-strike-hit x1={X_OPEN} x2={X_END} y1={yStrike(strike)} y2={yStrike(strike)} stroke="var(--no)" strokeWidth="3" opacity="0" />

        <g data-zone>
          <rect x={X_LOCK} y="46" width={X_OPEN - X_LOCK} height="262" fill="url(#hatch)" opacity="0.55" />
          <line x1={X_LOCK} x2={X_LOCK} y1="46" y2="308" stroke="var(--ink)" strokeWidth="1" />
          <line x1={X_OPEN} x2={X_OPEN} y1="46" y2="308" stroke="var(--ink)" strokeWidth="1" />
        </g>

        <path data-friday d={FRIDAY} fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
        <path data-stale d={`M${X_LOCK},${Y_REF} L${X_OPEN},${Y_REF}`} fill="none" stroke="var(--muted)" strokeWidth="1.6" strokeDasharray="2 5" strokeLinecap="round" />
        <path data-snap d={`M${X_OPEN},${Y_REF} L${X_OPEN},${openY}`} fill="none" stroke={hit ? 'var(--no)' : 'var(--yes)'} strokeWidth="3" strokeLinecap="round" />
        <path data-monday d={mondayPath(openY)} fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />

        <g data-label="lock">
          <circle cx={X_LOCK} cy={Y_REF} r="5" fill="var(--ink)" />
          <text x={X_LOCK - 8} y={Y_REF - 14} textAnchor="end" fontSize="15" fontWeight="700" className="num" fill="var(--ink)" stroke="var(--bg)" strokeWidth="5" paintOrder="stroke">
            {dollars(REF)} lock-in
          </text>
        </g>
        <g data-label="zone">
          <text x={(X_LOCK + X_OPEN) / 2} y="330" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--ink)">
            Feed silent {PAUSE_MIN}–{PAUSE_MAX}h
          </text>
        </g>
        <g data-label="open">
          <circle cx={X_OPEN} cy={openY} r="5" fill={hit ? 'var(--no)' : 'var(--yes)'} />
          <text x={X_OPEN + 10} y={openY + (openY > Y_REF ? 28 : -14)} fontSize="15" fontWeight="700" className="num" fill={hit ? 'var(--no-ink)' : 'var(--yes-ink)'} stroke="var(--bg)" strokeWidth="5" paintOrder="stroke">
            {dollars(open)}
          </text>
        </g>

        <line x1={X0} x2={X_END} y1="348" y2="348" stroke="var(--line-strong)" />
        <text x={X0} y="366" fontSize="14" fill="var(--muted)" className="num">
          Fri 20:00 ET
        </text>
        <text x={X_END} y="366" textAnchor="end" fontSize="14" fill="var(--muted)" className="num">
          Sun 20:00 ET
        </text>
      </svg>

      <dl className="mt-5 grid grid-cols-3 divide-x divide-line border-y border-line" aria-live="polite">
        <div className="min-w-0 py-3 pr-3">
          <dt className="micro">Friday lock</dt>
          <dd className="num mt-1 text-lg font-semibold tracking-[-0.02em] sm:text-xl">{dollars(REF)}</dd>
        </div>
        <div className="min-w-0 px-3 py-3">
          <dt className="micro">Sunday open</dt>
          <dd className="mt-1 text-lg font-semibold tracking-[-0.02em] sm:text-xl">
            <span data-out-open className="num">
              {dollars(REF)}
            </span>
            <span data-out-gap className={`num block text-sm ${gapBps < 0 ? 'text-no-ink' : 'text-yes-ink'}`}>
              +0.00%
            </span>
          </dd>
        </div>
        <div className="min-w-0 py-3 pl-3">
          <dt className="micro">{hit ? `YES at −${Math.abs(strike) / 100}%` : 'YES pays'}</dt>
          <dd className="mt-1 text-lg font-semibold tracking-[-0.02em] sm:text-xl">
            <span data-out-pay className={`num ${hit ? 'text-yes-ink' : ''}`}>
              0.00
            </span>{' '}
            <span className="text-xs font-medium text-muted">pUSDG</span>
            <span data-trigger className="pill pill-yes mt-1 block w-fit" style={{ opacity: 0, visibility: 'hidden' }}>
              Payout triggered
            </span>
            <span data-out-no className="pill mt-1 block w-fit" style={{ opacity: 0, visibility: 'hidden' }}>
              NO pays 1.00
            </span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
