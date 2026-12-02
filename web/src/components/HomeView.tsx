'use client';

import Link from 'next/link';
import { Status } from '@/config/abi';
import { useChainNow } from '@/hooks/useDeployment';
import { useGapData, type AssetInfo, type WeekendInfo } from '@/hooks/useGapData';
import { formatPrice, strikeLabel, strikeShort } from '@/lib/format';
import { DeploymentGate } from './DeploymentGate';
import { Faucet } from './Faucet';
import { SettleAction } from './SettleAction';
import { CardSkeletons, Countdown, CountdownPill, EmptyState, OddsBadge, OddsBar, PageHeader } from './ui';

function WeekendCard({ asset, weekend, now }: { asset: AssetInfo; weekend: WeekendInfo | undefined; now: number }) {
  if (!weekend) {
    return (
      <article className="card p-4 sm:p-5" aria-labelledby={`asset-${asset.id}`}>
        <h2 id={`asset-${asset.id}`} className="text-xl font-semibold">
          {asset.symbol}
        </h2>
        <p className="hint mt-2">No weekend is open for {asset.symbol}. One opens after Friday&apos;s close.</p>
      </article>
    );
  }
  const closed = now !== 0 && now >= Number(weekend.closeTime);
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);
  return (
    <article className="card flex flex-col p-4 sm:p-5" aria-labelledby={`asset-${asset.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`asset-${asset.id}`} className="text-xl font-semibold">
            {asset.symbol}
          </h2>
          <p className="hint mt-0.5">
            Friday price <span className="num font-semibold text-ink">{formatPrice(weekend.refPrice)}</span>
          </p>
        </div>
        <CountdownPill closeTime={weekend.closeTime} now={now} />
      </div>

      <ul className="-mx-2 mt-4 space-y-0.5" aria-label={`${asset.symbol} strikes`}>
        {markets.map((m) => {
          const down = m.strikeBps < 0;
          return (
            <li key={m.marketId}>
              <Link
                href={`/market/${m.marketId}`}
                className="grid min-h-[52px] grid-cols-[4.25rem_1fr_6.5rem] items-center gap-3 rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-elevated"
                aria-label={`${asset.symbol}: ${strikeLabel(m.strikeBps)}, ${m.oddsBps === 0 ? 'no odds yet' : `${m.oddsBps / 100} percent chance`}`}
              >
                <span className="leading-tight">
                  <span className={`num block text-sm font-semibold ${down ? 'text-no' : 'text-yes'}`}>{strikeShort(m.strikeBps)}</span>
                  <span className="block text-[11px] text-muted">{down ? 'or lower' : 'or higher'}</span>
                </span>
                <OddsBar bps={m.oddsBps} tone={down ? 'no' : 'yes'} />
                <span className="text-right">
                  <OddsBadge bps={m.oddsBps} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {closed ? <SettleAction weekend={weekend} /> : null}
    </article>
  );
}

function Summary({ weekends, now }: { weekends: WeekendInfo[]; now: number }) {
  const open = weekends.filter((w) => w.status === Status.Open);
  const live = open.filter((w) => now === 0 || now < Number(w.closeTime));
  const waiting = open.length - live.length;
  const markets = open.reduce((n, w) => n + w.markets.length, 0);
  const next = live.reduce<WeekendInfo | null>((a, w) => (a === null || w.closeTime < a.closeTime ? w : a), null);
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Live status">
      <li className="pill pill-yes">
        <span className="h-1.5 w-1.5 rounded-full bg-yes" aria-hidden="true" />
        <span className="num">{live.length}</span> open {live.length === 1 ? 'weekend' : 'weekends'}
      </li>
      <li className="pill">
        <span className="num">{markets}</span> markets
      </li>
      {next ? (
        <li className="pill">
          Next close <Countdown closeTime={next.closeTime} now={now} />
        </li>
      ) : null}
      {waiting > 0 ? (
        <li className="pill pill-warn">
          <span className="num">{waiting}</span> waiting to settle
        </li>
      ) : null}
    </ul>
  );
}

function Body() {
  const { data, isLoading, error } = useGapData();
  const now = useChainNow();

  if (isLoading) return <CardSkeletons count={3} label="Loading markets" />;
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
    <div className="space-y-5">
      <Summary weekends={data.weekends} now={now} />
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.assets
          .filter((a) => a.active)
          .map((asset) => (
            <WeekendCard
              key={asset.id}
              asset={asset}
              weekend={data.weekends.find((w) => w.assetId === asset.id && w.status === Status.Open)}
              now={now}
            />
          ))}
      </div>
    </div>
  );
}

export function HomeView() {
  return (
    <div className="space-y-6">
      <PageHeader title="Weekend gap markets">
        Each weekend, every stock has markets on the gap between its Friday price and Monday&apos;s first price. Pick a strike,
        read the odds the crowd gives it, and trade.
      </PageHeader>
      <DeploymentGate>
        <Faucet />
        <Body />
      </DeploymentGate>
    </div>
  );
}
