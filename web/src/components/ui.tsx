'use client';

import type { ReactNode } from 'react';
import { supportedChains } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import type { TxState } from '@/hooks/useTx';
import { formatOdds } from '@/lib/format';
import { formatCountdown } from '@/lib/time';
import { IconAlert, IconCheck, IconClock, IconSpinner } from './icons';

/** Text for a chance: "12% chance", or a muted "No odds yet". */
export function OddsBadge({ bps }: { bps: number }) {
  const none = bps === 0;
  return (
    <span
      className={`whitespace-nowrap text-[13px] font-semibold ${none ? 'text-muted' : 'num text-ink'}`}
      title={none ? 'Odds appear after a trade worth at least 10 pUSDG.' : undefined}
    >
      {none ? 'No odds yet' : formatOdds(bps)}
    </span>
  );
}

/** A bar that fills to `bps` of 100%. Empty (no trade yet) draws only the track. */
export function OddsBar({ bps, tone }: { bps: number; tone: 'yes' | 'no' | 'brand' }) {
  const fill = tone === 'yes' ? 'bg-yes' : tone === 'no' ? 'bg-no' : 'bg-brand';
  return (
    <div className="bar h-1.5 w-full" aria-hidden="true">
      <i className={fill} style={{ transform: `scaleX(${Math.min(10_000, Math.max(0, bps)) / 10_000})` }} />
    </div>
  );
}

export function Countdown({ closeTime, now }: { closeTime: bigint; now: number }) {
  if (now === 0) return <span className="num text-muted">…</span>;
  return <span className="num">{formatCountdown(Number(closeTime) - now)}</span>;
}

/** The countdown as a pill. Turns amber in the last hour. */
export function CountdownPill({ closeTime, now }: { closeTime: bigint; now: number }) {
  const left = now === 0 ? Infinity : Number(closeTime) - now;
  const closed = left <= 0;
  const tone = closed ? 'pill-no' : left < 3_600 ? 'pill-warn' : '';
  return (
    <span className={`pill ${tone}`}>
      <IconClock size={13} />
      {closed ? 'Closed' : <><span className="sr-only">Closes in </span><Countdown closeTime={closeTime} now={now} /></>}
    </span>
  );
}

/** Placeholder cards shaped like the real ones, so the page does not jump when data lands. */
export function CardSkeletons({ count = 2, label }: { count?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card space-y-3 p-5" aria-hidden="true">
          <div className="flex items-center justify-between">
            <div className="skeleton h-6 w-20" />
            <div className="skeleton h-6 w-24 rounded-full" />
          </div>
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
        </div>
      ))}
    </div>
  );
}

/** A heading block shared by every page. */
export function PageHeader({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {children ? <p className="mt-2 max-w-xl text-muted">{children}</p> : null}
      </div>
      {aside}
    </div>
  );
}

/** What to show when a list has nothing in it, with the next step. */
export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-start gap-2 p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-md text-muted">{children}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="hint">{label}</dt>
      <dd className="num mt-0.5 text-base font-semibold">{children}</dd>
    </div>
  );
}

/** Announces what the last transaction is doing, with an explorer link once it exists. */
export function TxStatus({ state }: { state: TxState }) {
  const { chainId } = useDeployment();
  const explorer = supportedChains.find((c) => c.id === chainId)?.blockExplorers?.default.url;
  let text = '';
  let tone: 'yes' | 'no' | 'busy' = 'busy';
  switch (state.status) {
    case 'wallet':
      text = `${state.label}: confirm in your wallet…`;
      break;
    case 'pending':
      text = `${state.label}: waiting for the chain…`;
      break;
    case 'done':
      text = `${state.label}: confirmed.`;
      tone = 'yes';
      break;
    case 'error':
      text = `${state.label} failed. ${state.message}`;
      tone = 'no';
      break;
    case 'idle':
      break;
  }
  const hash = state.status === 'pending' || state.status === 'done' ? state.hash : null;
  if (!text) return <div role="status" aria-live="polite" />;
  return (
    <div role={state.status === 'error' ? 'alert' : 'status'} aria-live="polite" className="tx-banner" data-tone={tone}>
      <span className="mt-0.5">
        {tone === 'yes' ? <IconCheck /> : tone === 'no' ? <IconAlert /> : <IconSpinner />}
      </span>
      <span className="min-w-0">
        {text}{' '}
        {hash && explorer ? (
          <a className="underline" href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer">
            View transaction
          </a>
        ) : null}
      </span>
    </div>
  );
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
