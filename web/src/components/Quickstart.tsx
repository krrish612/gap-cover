'use client';

import { ConnectButton } from '@rainbow-me/rainbowkit';
import { Check, ChevronDown, Droplets, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useFaucet } from '@/hooks/useFaucet';
import { useWalletData } from '@/hooks/useWallet';
import { IconSpinner } from './icons';

/**
 * Three steps for a visitor with no wallet or no pUSDG, held to one 44px strip. The steps light up
 * as they are done; the chevron opens what each one needs. Hidden when nothing is deployed.
 */
export function Quickstart() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const wallet = useWalletData([]);
  const { tx, ready, drip } = useFaucet();
  const [open, setOpen] = useState(false);

  if (!deployment) return null;

  const funded = write.connected && wallet.data != null && wallet.data.pusdg > 0n;
  const busy = tx.state.status === 'wallet' || tx.state.status === 'pending';
  const current = !write.connected ? 1 : funded ? 3 : 2;

  const steps = [
    { n: 1, short: 'Connect', title: 'Connect a wallet', done: write.connected, note: 'Any wallet on the network shown top right. You can browse without one.' },
    { n: 2, short: 'Mint pUSDG', title: 'Mint 1,000 play pUSDG', done: funded, note: 'Play money for this test network. It has no value.' },
    { n: 3, short: 'Pick a strike', title: 'Pick a strike or hedge a loan', done: false, note: 'Open a strike below to trade it, or size cover for a loan.' },
  ];

  return (
    <section aria-labelledby="quickstart-title" className="rounded-lg border border-line bg-surface">
      <div className="flex min-h-[44px] items-center gap-3 pl-3 pr-1 sm:pl-4">
        <h2 id="quickstart-title" className="micro shrink-0">
          {funded ? 'Ready' : 'Quickstart'}
        </h2>
        <ol className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold sm:gap-3">
          {steps.map((s) => (
            <li
              key={s.n}
              aria-current={current === s.n ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-1.5 ${s.done ? 'text-yes-ink' : current === s.n ? 'text-ink' : 'text-faint'}`}
            >
              <span
                className={`num inline-grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${
                  s.done ? 'bg-yes-soft' : current === s.n ? 'bg-brand text-brand-ink' : 'bg-elevated'
                }`}
              >
                {s.done ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : s.n}
              </span>
              <span className={`truncate ${current === s.n ? '' : 'hidden sm:inline'}`}>{s.short}</span>
              {s.n < 3 ? (
                <span className="hidden text-faint sm:inline" aria-hidden="true">
                  /
                </span>
              ) : null}
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="btn-link inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 px-2 text-xs font-semibold"
          aria-expanded={open}
          aria-controls="quickstart-body"
          aria-label={open ? 'Hide quickstart steps' : 'Show quickstart steps'}
          onClick={() => setOpen(!open)}
        >
          <span className="hidden sm:inline">{open ? 'Hide' : 'Steps'}</span>
          <ChevronDown size={16} aria-hidden="true" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      <div id="quickstart-body" className="collapse-grid" data-open={open}>
        <div className="min-h-0 overflow-hidden">
          <ol className="grid gap-px border-t border-line bg-line sm:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="bg-surface p-4">
                <p className="text-sm font-semibold">{s.title}</p>
                <p className="hint mt-1">{s.note}</p>
                <div className="mt-3">
                  {s.n === 1 && !write.connected ? (
                    <ConnectButton.Custom>
                      {({ openConnectModal, mounted }) => (
                        <button type="button" className="btn w-full sm:w-auto" disabled={!mounted} onClick={openConnectModal}>
                          <Wallet size={16} aria-hidden="true" /> Connect wallet
                        </button>
                      )}
                    </ConnectButton.Custom>
                  ) : null}
                  {s.n === 2 && write.connected && !funded ? (
                    <button type="button" className="btn w-full sm:w-auto" disabled={!ready} onClick={() => void drip()}>
                      {busy ? <IconSpinner /> : <Droplets size={16} aria-hidden="true" />}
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
        </div>
      </div>
    </section>
  );
}
