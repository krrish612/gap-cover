'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { Clock, Droplets, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { Status } from '@/config/abi';
import { useChainNow, useWriteState } from '@/hooks/useDeployment';
import { useFaucet } from '@/hooks/useFaucet';
import { useGapData, useOffers, type AssetInfo, type OfferInfo, type WeekendInfo } from '@/hooks/useGapData';
import { formatPrice, formatTokens, strikeLabel, strikeShort } from '@/lib/format';
import { gsap, useGSAP } from '@/lib/motion';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { HistoricalGap } from './HistoricalGap';
import { Quickstart } from './Quickstart';
import { SettleAction } from './SettleAction';
import { IconSpinner } from './icons';
import { TickerBadge } from './TickerBadge';
import { CardSkeletons, Countdown, CountdownPill, EmptyState, OddsBar, TxStatus } from './ui';

/** The closest trading close across open weekends, as a pill. */
function ClosePill() {
  const { data } = useGapData();
  const now = useChainNow();
  const live = (data?.weekends ?? []).filter((w) => w.status === Status.Open && (now === 0 || now < Number(w.closeTime)));
  const next = live.reduce<WeekendInfo | null>((a, w) => (a === null || w.closeTime < a.closeTime ? w : a), null);
  return (
    <p className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm">
      <Clock size={15} className="text-muted" aria-hidden="true" />
      {next ? (
        <>
          <span className="text-muted">Closes in</span>
          <span className="num font-semibold">
            <Countdown closeTime={next.closeTime} now={now} />
          </span>
        </>
      ) : (
        <span className="text-muted">No open weekend</span>
      )}
    </p>
  );
}

/** One primary action: connect when there is no wallet, else the play-money faucet. */
function TerminalAction() {
  const write = useWriteState();
  const { tx, ready, drip } = useFaucet();
  const busy = tx.state.status === 'wallet' || tx.state.status === 'pending';
  if (!write.connected) {
    return (
      <ConnectButton.Custom>
        {({ openConnectModal, mounted }) => (
          <button type="button" className="btn" disabled={!mounted} onClick={openConnectModal}>
            <Wallet size={16} aria-hidden="true" /> Connect Wallet
          </button>
        )}
      </ConnectButton.Custom>
    );
  }
  return (
    <button type="button" className="btn" disabled={!ready} onClick={() => void drip()}>
      {busy ? <IconSpinner /> : <Droplets size={16} aria-hidden="true" />}
      Mint 1,000 Play pUSDG
    </button>
  );
}

/** Contracts for sale in a market, both sides. */
function depthByMarket(offers: OfferInfo[] | undefined): Map<number, bigint> {
  const depth = new Map<number, bigint>();
  for (const o of offers ?? []) {
    const id = Number(o.tokenId >> 1n);
    depth.set(id, (depth.get(id) ?? 0n) + o.amount);
  }
  return depth;
}

/** One asset: ticker and Friday price on the left, the five strikes on the right. */
function MatrixRow({
  asset,
  weekend,
  now,
  depth,
}: {
  asset: AssetInfo;
  weekend: WeekendInfo | undefined;
  now: number;
  depth: Map<number, bigint>;
}) {
  if (!weekend) {
    return (
      <article className="flex items-center gap-3 py-5" aria-labelledby={`asset-${asset.id}`}>
        <TickerBadge symbol={asset.symbol} />
        <div>
          <h3 id={`asset-${asset.id}`} className="text-lg">
            {asset.symbol}
          </h3>
          <p className="hint">No weekend is open. One opens after Friday&apos;s close.</p>
        </div>
      </article>
    );
  }
  const closed = now !== 0 && now >= Number(weekend.closeTime);
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);
  return (
    <article data-row className="grid gap-3 py-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:items-center lg:gap-8" aria-labelledby={`asset-${asset.id}`}>
      <div className="flex items-center gap-3">
        <TickerBadge symbol={asset.symbol} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <h3 id={`asset-${asset.id}`} className="text-xl">
              {asset.symbol}
            </h3>
            <span className="num text-lg font-semibold tracking-[-0.03em]">{formatPrice(weekend.refPrice)}</span>
            <span className="micro !text-faint">Fri close</span>
          </div>
          <HistoricalGap symbol={asset.symbol} className="mt-0.5 truncate" />
        </div>
        <div className="shrink-0 lg:hidden">
          <CountdownPill closeTime={weekend.closeTime} now={now} />
        </div>
      </div>

      <div className="min-w-0">
        <ul className="grid grid-cols-5 gap-1.5 sm:gap-2" aria-label={`${asset.symbol} strikes`}>
          {markets.map((m) => {
            const down = m.strikeBps < 0;
            const room = depth.get(m.marketId) ?? 0n;
            return (
              <li key={m.marketId} className="min-w-0">
                <Link
                  href={`/market/${m.marketId}`}
                  className="ribbon-cell flex h-full flex-col gap-2 rounded-md border border-line bg-surface px-2 py-2.5 sm:px-3"
                  aria-label={`${asset.symbol}: ${strikeLabel(m.strikeBps)}, ${m.oddsBps === 0 ? 'no odds yet' : `${m.oddsBps / 100} percent chance`}, ${
                    room > 0n ? `${room} contracts for sale` : 'nothing for sale yet'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-1">
                    <span className={`num text-[13px] font-semibold sm:text-sm ${down ? 'text-no-ink' : 'text-yes-ink'}`}>{strikeShort(m.strikeBps)}</span>
                    <span className={`num text-sm font-semibold sm:text-base ${m.oddsBps === 0 ? 'text-faint' : 'text-ink'}`}>
                      {m.oddsBps === 0 ? '—' : `${m.oddsBps / 100}%`}
                    </span>
                  </span>
                  <OddsBar bps={m.oddsBps} tone={down ? 'no' : 'yes'} />
                  <span className="hidden items-center gap-1.5 text-[11px] leading-none text-muted sm:flex">
                    <i className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${room > 0n ? 'bg-yes' : 'bg-faint'}`} aria-hidden="true" />
                    <span className={`truncate ${room > 0n ? 'num' : ''}`}>{room > 0n ? `${formatTokens(room)} for sale` : 'Post first offer'}</span>
                  </span>
                  <i className={`mx-auto inline-block h-1.5 w-1.5 rounded-full sm:hidden ${room > 0n ? 'bg-yes' : 'bg-faint'}`} aria-hidden="true" />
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
  const offers = useOffers();
  const now = useChainNow();
  const depth = depthByMarket(offers.data);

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
            depth={depth}
          />
        ))}
    </Rows>
  );
}

export function MarketsView() {
  const { tx } = useFaucet();
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-1 md:min-h-[90px]">
        <div className="min-w-0">
          <h1 id="masthead" className="text-2xl sm:text-[28px]">
            Live Weekend Markets
          </h1>
          <p className="mt-1 text-sm text-muted">Trade the size of the weekend gap. Settles from the first price after the close.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ClosePill />
          <TerminalAction />
        </div>
      </header>
      <TxStatus state={tx.state} />
      <WalletNotice />

      <Quickstart />

      <section aria-labelledby="matrix-title">
        <div className="flex items-baseline justify-between gap-4 pb-1 pt-3">
          <h2 id="matrix-title" className="micro">
            Open markets
          </h2>
          <p className="micro hidden !text-faint sm:block">Chance of YES · contracts for sale</p>
        </div>
        <DeploymentGate>
          <Matrix />
        </DeploymentGate>
      </section>
    </div>
  );
}
