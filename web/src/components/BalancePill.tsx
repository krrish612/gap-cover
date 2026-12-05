'use client';

import { useEffect, useRef } from 'react';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useFaucet } from '@/hooks/useFaucet';
import { useWalletData } from '@/hooks/useWallet';
import { formatPusdg } from '@/lib/format';
import { IconPlus, IconSpinner } from './icons';
import { useToasts } from './Toasts';

/** The connected wallet's pUSDG, with a one-tap faucet beside it. Hidden until there is a wallet. */
export function BalancePill() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const wallet = useWalletData([]);
  const { tx, ready, drip } = useFaucet();
  const toasts = useToasts();
  const last = useRef(tx.state.status);

  // Results show as a toast, because the header has no room for a banner.
  useEffect(() => {
    if (last.current === tx.state.status) return;
    last.current = tx.state.status;
    if (tx.state.status === 'done') toasts.notify('Added 1,000 play pUSDG.');
    if (tx.state.status === 'error') toasts.notify(`Faucet failed. ${tx.state.message}`);
  }, [tx.state, toasts]);

  if (!deployment || !write.connected) return null;
  const busy = tx.state.status === 'wallet' || tx.state.status === 'pending';
  return (
    <div className="balance flex items-stretch overflow-hidden rounded-md border border-line-strong bg-surface" aria-label="Wallet balance">
      <span className="flex min-h-[44px] items-center gap-2 px-3 text-sm" title="Your play pUSDG">
        <span className="num font-semibold">{wallet.data ? formatPusdg((wallet.data.pusdg / 10_000n) * 10_000n) : '…'}</span>
        <span className="hidden text-xs text-muted sm:inline">pUSDG</span>
      </span>
      <span className="sr-only" aria-live="polite">
        {wallet.data ? `Balance ${formatPusdg(wallet.data.pusdg)} pUSDG` : ''}
      </span>
      <button
        type="button"
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 border-l border-line-strong px-3 text-sm font-semibold transition-colors duration-150 hover:bg-elevated active:scale-[0.97] disabled:text-muted"
        disabled={!ready}
        aria-label="Get 1,000 free play pUSDG"
        title="Get 1,000 free play pUSDG"
        onClick={() => void drip()}
      >
        {busy ? <IconSpinner /> : <IconPlus />}
        <span className="hidden sm:inline">Faucet</span>
      </button>
    </div>
  );
}
