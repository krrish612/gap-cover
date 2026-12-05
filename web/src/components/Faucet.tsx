'use client';

import { useWriteState } from '@/hooks/useDeployment';
import { useFaucet } from '@/hooks/useFaucet';
import { WalletNotice } from './DeploymentGate';
import { IconPlus, IconSpinner } from './icons';
import { TxStatus } from './ui';

/** The masthead action: one button to mint practice tokens once a wallet is connected. */
export function Faucet() {
  const write = useWriteState();
  const { tx, ready, drip } = useFaucet();
  const busy = tx.state.status === 'wallet' || tx.state.status === 'pending';

  return (
    <div className="space-y-3">
      {write.connected ? (
        <button type="button" className="btn w-full sm:w-auto" disabled={!ready} onClick={() => void drip()}>
          {busy ? <IconSpinner /> : <IconPlus />}
          Mint 1,000 Play pUSDG
        </button>
      ) : null}
      <WalletNotice />
      <TxStatus state={tx.state} />
    </div>
  );
}
