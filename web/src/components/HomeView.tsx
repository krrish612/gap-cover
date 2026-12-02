'use client';

import Link from 'next/link';
import { Status } from '@/config/abi';
import { useChainNow } from '@/hooks/useDeployment';
import { useGapData, type AssetInfo, type WeekendInfo } from '@/hooks/useGapData';
import { formatPrice, strikeLabel } from '@/lib/format';
import { DeploymentGate } from './DeploymentGate';
import { Faucet } from './Faucet';
import { GapRuler } from './GapRuler';
import { SettleAction } from './SettleAction';
import { Countdown, OddsBadge } from './ui';

function WeekendCard({ asset, weekend, now }: { asset: AssetInfo; weekend: WeekendInfo | undefined; now: number }) {
  if (!weekend) {
    return (
      <article className="card p-4 sm:p-5" aria-labelledby={`asset-${asset.id}`}>
        <h2 id={`asset-${asset.id}`} className="text-xl font-bold">
          {asset.symbol}
        </h2>
        <p className="hint mt-2">No weekend is open for {asset.symbol}. One opens after Friday&apos;s close.</p>
      </article>
    );
  }
  const closed = now !== 0 && now >= Number(weekend.closeTime);
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);
  return (
    <article className="card p-4 sm:p-5" aria-labelledby={`asset-${asset.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`asset-${asset.id}`} className="text-xl font-bold">
          {asset.symbol}
        </h2>
        <p className="hint">
          Friday price <strong className="text-ink">{formatPrice(weekend.refPrice)}</strong>
        </p>
      </div>
      <p className="mt-1 text-sm">
        {closed ? (
          <span className="font-semibold text-no">Trading has closed</span>
        ) : (
          <>
            Trading closes in <strong><Countdown closeTime={weekend.closeTime} now={now} /></strong>
          </>
        )}
      </p>
      <GapRuler strikes={markets} />
      <ul className="mt-2 divide-y divide-line">
        {markets.map((m) => (
          <li key={m.marketId}>
            <Link
              href={`/market/${m.marketId}`}
              className="flex min-h-[48px] items-center justify-between gap-3 py-2 hover:bg-bg"
              aria-label={`${asset.symbol}: ${strikeLabel(m.strikeBps)}, ${m.oddsBps === 0 ? 'no odds yet' : ''}`}
            >
              <span>{strikeLabel(m.strikeBps)}</span>
              <OddsBadge bps={m.oddsBps} />
            </Link>
          </li>
        ))}
      </ul>
      {closed ? <SettleAction weekend={weekend} /> : null}
    </article>
  );
}

function Body() {
  const { data, isLoading, error } = useGapData();
  const now = useChainNow();

  if (isLoading) return <p role="status">Loading markets...</p>;
  if (error || !data) return <p role="alert">The markets could not be read from the chain. Try again in a moment.</p>;
  if (data.assets.length === 0) return <p>No assets are listed yet.</p>;

  return (
    <div className="grid gap-4 md:grid-cols-2">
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
  );
}

export function HomeView() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="max-w-2xl text-3xl font-bold sm:text-4xl">How far will it open from Friday&apos;s price?</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Each weekend, every stock has markets on the gap between its Friday price and Monday&apos;s first price. Pick
          a strike, see the chance the crowd gives it, and practise covering a loan against a drop. Everything here
          uses play tokens on a test network.
        </p>
      </section>
      <DeploymentGate>
        <Faucet />
        <Body />
      </DeploymentGate>
    </div>
  );
}
