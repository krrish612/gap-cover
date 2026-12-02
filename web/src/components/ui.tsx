'use client';

import type { ReactNode } from 'react';
import { supportedChains } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import type { TxState } from '@/hooks/useTx';
import { formatOdds } from '@/lib/format';
import { formatCountdown } from '@/lib/time';

export function OddsBadge({ bps }: { bps: number }) {
  const none = bps === 0;
  return (
    <span className={`font-semibold ${none ? 'text-muted' : 'text-ink'}`} title={none ? 'Odds appear after a trade worth at least 10 pUSDG.' : undefined}>
      {formatOdds(bps)}
    </span>
  );
}

export function Countdown({ closeTime, now }: { closeTime: bigint; now: number }) {
  if (now === 0) return <span className="text-muted">...</span>;
  return <span>{formatCountdown(Number(closeTime) - now)}</span>;
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="hint">{label}</dt>
      <dd className="text-lg font-semibold">{children}</dd>
    </div>
  );
}

/** Announces what the last transaction is doing, with an explorer link once it exists. */
export function TxStatus({ state }: { state: TxState }) {
  const { chainId } = useDeployment();
  const explorer = supportedChains.find((c) => c.id === chainId)?.blockExplorers?.default.url;
  let text = '';
  let tone = 'text-muted';
  switch (state.status) {
    case 'wallet':
      text = `${state.label}: confirm in your wallet...`;
      break;
    case 'pending':
      text = `${state.label}: waiting for the chain...`;
      break;
    case 'done':
      text = `${state.label}: done.`;
      tone = 'text-yes';
      break;
    case 'error':
      text = `${state.label} failed. ${state.message}`;
      tone = 'text-no';
      break;
    case 'idle':
      break;
  }
  const hash = state.status === 'pending' || state.status === 'done' ? state.hash : null;
  return (
    <p role={state.status === 'error' ? 'alert' : 'status'} aria-live="polite" className={`min-h-[1.5rem] text-sm font-semibold ${tone}`}>
      {text}{' '}
      {hash && explorer ? (
        <a className="underline" href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer">
          View
        </a>
      ) : null}
    </p>
  );
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
