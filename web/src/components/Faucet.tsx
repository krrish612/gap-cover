'use client';

import { useFaucet } from '@/hooks/useFaucet';
import { useWalletData } from '@/hooks/useWallet';
import { formatPusdg } from '@/lib/format';
import { WalletNotice } from './DeploymentGate';
import { IconPlus } from './icons';
import { TxStatus } from './ui';

/** The home page faucet: balance and a single button. */
export function Faucet() {
  const wallet = useWalletData([]);
  const { tx, ready, drip } = useFaucet();

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="faucet-title">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 id="faucet-title" className="text-base font-semibold">
            Play pUSDG
          </h2>
          <p className="hint mt-1">Free practice tokens. Press as often as you like.</p>
        </div>
        <div className="flex items-center gap-4">
          {wallet.data ? (
            <p className="text-right">
              <span className="hint block">Your balance</span>
              <span className="num text-lg font-semibold">{formatPusdg(wallet.data.pusdg)}</span>
            </p>
          ) : null}
          <button type="button" className="btn" disabled={!ready} onClick={() => void drip()}>
            <IconPlus />
            Get 1,000 pUSDG
          </button>
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </section>
  );
}
