'use client';

import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { Status } from '@/config/abi';
import { useChainNow } from '@/hooks/useDeployment';
import { useGapData, type AssetInfo, type WeekendInfo } from '@/hooks/useGapData';
import { formatPrice, strikeLabel, strikeShort } from '@/lib/format';
import { gsap, useGSAP } from '@/lib/motion';
import { DeploymentGate } from './DeploymentGate';
import { Faucet } from './Faucet';
import { HistoricalGap } from './HistoricalGap';
import { Quickstart } from './Quickstart';
import { SettleAction } from './SettleAction';
import { CardSkeletons, Countdown, CountdownPill, EmptyState, OddsBadge, OddsBar } from './ui';

/** Friday-close to Monday-open facts of this build. */
const PROOF: { title: string; value: string }[] = [
  { title: '24/5 feeds verified', value: '23/23 quiet weekends' },
  { title: 'Settlement proof', value: '1st round after close' },
  { title: 'Fallback safety', value: '7d quiet / 14d forced void' },
];

function ProofStrip() {
  return (
    <ul className="grid divide-y divide-line border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0" aria-label="How a weekend settles">
      {PROOF.map((p) => (
        <li key={p.title} className="px-0 py-4 sm:px-6 sm:first:pl-0 sm:last:pr-0">
          <p className="micro">{p.title}</p>
          <p className="num mt-1 text-sm font-semibold">{p.value}</p>
        </li>
      ))}
    </ul>
  );
}

/** The next close across open weekends, as a countdown. */
function NextClose() {
  const { data } = useGapData();
  const now = useChainNow();
  const live = (data?.weekends ?? []).filter((w) => w.status === Status.Open && (now === 0 || now < Number(w.closeTime)));
  const next = live.reduce<WeekendInfo | null>((a, w) => (a === null || w.closeTime < a.closeTime ? w : a), null);
  return (
    <div>
      <p className="micro">Next trading close</p>
      <p className="num mt-1 text-3xl font-semibold tracking-[-0.03em]">
        {next ? <Countdown closeTime={next.closeTime} now={now} /> : <span className="text-muted">None open</span>}
      </p>
    </div>
  );
}

/** One asset: ticker, Friday price and countdown on the left, the strike ribbon on the right. */
function MatrixRow({ asset, weekend, now }: { asset: AssetInfo; weekend: WeekendInfo | undefined; now: number }) {
  if (!weekend) {
    return (
      <article className="py-8" aria-labelledby={`asset-${asset.id}`}>
        <h3 id={`asset-${asset.id}`} className="text-3xl">
          {asset.symbol}
        </h3>
        <p className="hint mt-2">No weekend is open for {asset.symbol}. One opens after Friday&apos;s close.</p>
      </article>
    );
  }
  const closed = now !== 0 && now >= Number(weekend.closeTime);
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);
  return (
    <article data-row className="grid gap-5 py-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-10" aria-labelledby={`asset-${asset.id}`}>
      <div className="flex items-end justify-between gap-4 lg:block">
        <div>
          <h3 id={`asset-${asset.id}`} className="text-3xl sm:text-4xl">
            {asset.symbol}
          </h3>
          <HistoricalGap symbol={asset.symbol} className="mt-2" />
          <p className="mt-3">
            <span className="micro">Friday close</span>
            <span className="num mt-0.5 block text-2xl font-semibold tracking-[-0.03em]">{formatPrice(weekend.refPrice)}</span>
          </p>
        </div>
        <div className="lg:mt-4">
          <CountdownPill closeTime={weekend.closeTime} now={now} />
        </div>
      </div>

      <div className="min-w-0">
        <ul className="grid grid-cols-5 divide-x divide-line overflow-hidden rounded-lg border border-line bg-surface" aria-label={`${asset.symbol} strikes`}>
          {markets.map((m) => {
            const down = m.strikeBps < 0;
            return (
              <li key={m.marketId} className="min-w-0">
                <Link
                  href={`/market/${m.marketId}`}
                  className="ribbon-cell flex h-full min-h-[84px] flex-col justify-between gap-2.5 px-2 py-3 sm:px-3.5"
                  aria-label={`${asset.symbol}: ${strikeLabel(m.strikeBps)}, ${m.oddsBps === 0 ? 'no odds yet' : `${m.oddsBps / 100} percent chance`}`}
                >
                  <span className={`num text-sm font-semibold sm:text-base ${down ? 'text-no-ink' : 'text-yes-ink'}`}>{strikeShort(m.strikeBps)}</span>
                  <OddsBar bps={m.oddsBps} tone={down ? 'no' : 'yes'} />
                  <span className="num text-xs sm:hidden" aria-hidden="true">
                    {m.oddsBps === 0 ? '—' : `${m.oddsBps / 100}%`}
                  </span>
                  <span className="hidden text-xs leading-tight sm:inline">
                    <OddsBadge bps={m.oddsBps} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {closed ? <SettleAction weekend={weekend} /> : null}
      </div>
    </article>
  );
}

/** The rows rise into place once, when the market data first arrives. The first row leads and travels furthest. */
function Rows({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-row]', {
          autoAlpha: 0,
          y: (i: number) => (i === 0 ? 12 : 7),
          duration: (i: number) => (i === 0 ? 0.34 : 0.28),
          ease: 'power3.out',
          stagger: 0.06,
          clearProps: 'transform,opacity,visibility',
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <div ref={ref} className="divide-y divide-line border-y border-line">
      {children}
    </div>
  );
}

function Matrix() {
  const { data, isLoading, error } = useGapData();
  const now = useChainNow();

  if (isLoading) return <CardSkeletons count={2} label="Loading markets" />;
  if (error || !data) {
    return (
      <div role="alert" className="tx-banner" data-tone="no">
        The markets could not be read from the chain. Try again in a moment.
      </div>
    );
  }
  if (data.assets.length === 0) {
    return <EmptyState title="No assets listed yet">Assets appear here once the owner adds them.</EmptyState>;
  }

  return (
    <Rows>
      {data.assets
        .filter((a) => a.active)
        .map((asset) => (
          <MatrixRow
            key={asset.id}
            asset={asset}
            weekend={data.weekends.find((w) => w.assetId === asset.id && w.status === Status.Open)}
            now={now}
          />
        ))}
    </Rows>
  );
}

export function MarketsView() {
  return (
    <div className="space-y-10 md:space-y-12">
      <section aria-labelledby="masthead" className="grid gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:gap-16">
        <div>
          <h1 id="masthead" className="max-w-[22ch] text-3xl sm:text-4xl md:text-[44px] md:leading-[1.06]">
            Weekend Gap Cover for 24/5 Tokenized Equities
          </h1>
          <p className="mt-5 max-w-xl text-base text-muted">
            Stocks trade from Friday&apos;s close to Monday&apos;s open without you. Trade the size of that gap, or cover a loan against it. Every
            weekend settles from the first price after the close.
          </p>
        </div>
        <div className="space-y-6">
          <NextClose />
          <Faucet />
        </div>
      </section>

      <Quickstart />

      <ProofStrip />

      <section aria-labelledby="matrix-title" className="space-y-5">
        <h2 id="matrix-title" className="text-2xl">
          Open markets
        </h2>
        <DeploymentGate>
          <Matrix />
        </DeploymentGate>
      </section>
    </div>
  );
}
