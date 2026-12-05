'use client';

import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '@/lib/motion';

const STAGES = [
  {
    n: '01',
    title: 'Friday close lock',
    body: 'The weekend opens on the last price the 24/5 feed published before it went quiet. That price and its round are written on-chain, so nobody can move the line afterwards.',
  },
  {
    n: '02',
    title: 'Weekend order book',
    body: 'Borrowers buy binary downside cover. Makers mint YES and NO sets and sell the side they do not want. Each offer keeps the fee it was posted with, 1% by default.',
  },
  {
    n: '03',
    title: 'First-round settlement proof',
    body: 'Settlement accepts one round only: the first Chainlink round at or after the close. If the feed stays quiet, anyone can void after 7 days, and the contract forces a void at 14.',
  },
] as const;

function LockVisual() {
  const rows: [string, string][] = [
    ['Reference price', '180.00'],
    ['Captured from', 'last feed round before the pause'],
    ['Trading closes', '40 h after the reference'],
  ];
  return (
    <dl className="divide-y divide-line border-y border-line">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 py-3">
          <dt className="micro">{k}</dt>
          <dd className="num text-right text-sm font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function BookVisual() {
  const yes = [
    ['0.12', '12%', '400'],
    ['0.15', '15%', '250'],
  ];
  const no = [
    ['0.86', '86%', '300'],
    ['0.90', '90%', '150'],
  ];
  const side = (label: string, rows: string[][], tone: string) => (
    <div className="min-w-0">
      <p className={`micro ${tone}`}>{label}</p>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {rows.map((r) => (
          <li key={r[0]} className="num grid grid-cols-3 gap-2 py-2 text-sm">
            <span className="font-semibold">{r[0]}</span>
            <span className="text-right text-muted">{r[1]}</span>
            <span className="text-right">{r[2]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-6">
      {side('YES for sale', yes, '!text-yes-ink')}
      {side('NO for sale', no, '!text-no-ink')}
      <p className="hint col-span-2">Example prices. One YES plus one NO always redeems for exactly 1.00 pUSDG.</p>
    </div>
  );
}

function SettleVisual() {
  const marks = [
    { at: 0, label: 'Close', sub: 'closeTime' },
    { at: 0.3, label: 'Settle', sub: '1st round' },
    { at: 0.58, label: '7 d', sub: 'void if quiet' },
    { at: 1, label: '14 d', sub: 'forced void' },
  ];
  return (
    <div>
      <div className="relative h-1.5 rounded-sm bg-elevated" aria-hidden="true">
        <i data-settle-bar className="absolute inset-0 block origin-left rounded-sm bg-ink" />
      </div>
      <ol className="relative mt-3 h-[52px]">
        {marks.map((m) => (
          <li
            key={m.label}
            className="absolute top-0 text-xs"
            style={{ left: `${m.at * 100}%`, transform: m.at === 1 ? 'translateX(-100%)' : m.at === 0 ? 'none' : 'translateX(-50%)' }}
          >
            <span className="num block font-semibold">{m.label}</span>
            <span className="block whitespace-nowrap text-muted">{m.sub}</span>
          </li>
        ))}
      </ol>
      <p className="hint mt-2">A voided weekend pays 0.50 pUSDG per token, YES or NO.</p>
    </div>
  );
}

const VISUALS = [<LockVisual key="a" />, <BookVisual key="b" />, <SettleVisual key="c" />];

export function MechanismBand() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        { motion: '(prefers-reduced-motion: no-preference)', still: '(prefers-reduced-motion: reduce)' },
        (ctx) => {
          const { motion } = ctx.conditions as { motion: boolean };
          const rows = gsap.utils.toArray<HTMLElement>('[data-stage]');
          const line = root.current?.querySelector('[data-rail-fill]');
          const bar = root.current?.querySelector('[data-settle-bar]');

          if (!motion) {
            gsap.set(rows, { opacity: 1 });
            if (line) gsap.set(line, { scaleY: 1 });
            if (bar) gsap.set(bar, { scaleX: 1 });
            return;
          }

          // The rail fills with scroll; stages light up as their top crosses the reading line.
          if (line) {
            gsap.fromTo(
              line,
              { scaleY: 0 },
              {
                scaleY: 1,
                ease: 'none',
                scrollTrigger: { trigger: root.current, start: 'top 65%', end: 'bottom 70%', scrub: 0.4 },
              },
            );
          }
          rows.forEach((row, i) => {
            gsap.set(row, { opacity: i === 0 ? 1 : 0.38 });
            ScrollTrigger.create({
              trigger: row,
              start: 'top 62%',
              onEnter: () => gsap.to(row, { opacity: 1, duration: 0.3, ease: 'power2.out', overwrite: 'auto' }),
              onLeaveBack: () => gsap.to(row, { opacity: i === 0 ? 1 : 0.38, duration: 0.3, ease: 'power2.out', overwrite: 'auto' }),
            });
          });
          if (bar) {
            gsap.fromTo(
              bar,
              { scaleX: 0 },
              { scaleX: 1, ease: 'none', scrollTrigger: { trigger: bar, start: 'top 85%', end: 'top 45%', scrub: 0.4 } },
            );
          }
        },
      );
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} aria-labelledby="mech-title" className="relative">
      <h2 id="mech-title" className="max-w-[22ch] text-3xl sm:text-4xl">
        One weekend, three proofs
      </h2>
      <div className="relative mt-10 grid gap-x-10 md:grid-cols-[2px_minmax(0,1fr)]">
        <div className="relative hidden bg-line md:block" aria-hidden="true">
          <i data-rail-fill className="absolute inset-0 block origin-top bg-ink" />
        </div>
        <ol className="divide-y divide-line border-y border-line md:border-y-0">
          {STAGES.map((s, i) => (
            <li key={s.n} data-stage className="grid gap-6 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-14 md:py-14">
              <div>
                <p className="num text-sm font-semibold text-muted">{s.n}</p>
                <h3 className="mt-2 text-2xl sm:text-[28px]">{s.title}</h3>
                <p className="mt-3 max-w-[46ch] text-muted">{s.body}</p>
              </div>
              <div className="min-w-0 md:pt-8">{VISUALS[i]}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
