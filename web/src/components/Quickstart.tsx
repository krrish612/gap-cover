'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import Link from 'next/link';
import { useState } from 'react';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useFaucet } from '@/hooks/useFaucet';
import { useWalletData } from '@/hooks/useWallet';
import { IconCheck, IconPlus, IconSpinner } from './icons';

/**
 * Three steps for a visitor with no wallet or no pUSDG. Open until they are funded, then one line
 * they can reopen. Hidden when nothing is deployed, because there is nothing to start.
 */
export function Quickstart() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const wallet = useWalletData([]);
  const { tx, ready, drip } = useFaucet();
  const [override, setOverride] = useState<boolean | null>(null);

  if (!deployment) return null;

  const funded = write.connected && wallet.data != null && wallet.data.pusdg > 0n;
  const open = override ?? !funded;
  const busy = tx.state.status === 'wallet' || tx.state.status === 'pending';
  const step = !write.connected ? 1 : funded ? 3 : 2;

  const steps = [
    { n: 1, title: 'Connect a wallet', done: write.connected },
    { n: 2, title: 'Mint 1,000 play pUSDG', done: funded },
    { n: 3, title: 'Pick a strike or hedge a loan', done: false },
  ];

  return (
    <section aria-labelledby="quickstart-title" className="rounded-lg border border-line bg-surface">
      <div className="flex min-h-[56px] items-center justify-between gap-4 px-4 sm:px-5">
        <h2 id="quickstart-title" className="text-sm font-bold tracking-[-0.01em]">
          {funded ? 'You are funded. Pick a strike below.' : 'Start in three steps'}
        </h2>
        <button
          type="button"
          className="btn-link min-h-[44px] px-2 text-sm font-semibold"
          aria-expanded={open}
          aria-controls="quickstart-body"
          onClick={() => setOverride(!open)}
        >
          {open ? 'Hide' : 'Show steps'}
        </button>
      </div>

      <div id="quickstart-body" className="collapse-grid" data-open={open}>
        <div className="min-h-0 overflow-hidden">
          <ol className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="bg-surface p-4 sm:p-5" aria-current={step === s.n ? 'step' : undefined}>
                <p className="flex items-center gap-2">
                  <span
                    className={`num inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      s.done ? 'bg-yes-soft text-yes-ink' : step === s.n ? 'bg-ink text-brand-ink' : 'bg-elevated text-muted'
                    }`}
                  >
                    {s.done ? <IconCheck /> : s.n}
                  </span>
                  <span className={`text-sm font-semibold ${step === s.n || s.done ? 'text-ink' : 'text-muted'}`}>{s.title}</span>
                </p>
                <div className="mt-3">
                  {s.n === 1 && !write.connected ? (
                    <ConnectButton.Custom>
                      {({ openConnectModal, mounted }) => (
                        <button type="button" className="btn w-full sm:w-auto" disabled={!mounted} onClick={openConnectModal}>
                          Connect wallet
                        </button>
                      )}
                    </ConnectButton.Custom>
                  ) : null}
                  {s.n === 2 && write.connected && !funded ? (
                    <button type="button" className="btn w-full sm:w-auto" disabled={!ready} onClick={() => void drip()}>
                      {busy ? <IconSpinner /> : <IconPlus />}
                      Mint 1,000 pUSDG
                    </button>
                  ) : null}
                  {s.n === 3 && funded ? (
                    <Link href="/protect" className="btn btn-quiet w-full sm:w-auto">
                      Hedge a loan
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {write.wrongChain ? <p className="hint border-t border-line px-4 py-3 sm:px-5">Switch your wallet to the network shown at the top right.</p> : null}
        </div>
      </div>
    </section>
  );
}
