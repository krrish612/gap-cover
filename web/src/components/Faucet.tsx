'use client';

import { erc20Abi } from '@/config/abi';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { formatPusdg } from '@/lib/format';
import { WalletNotice } from './DeploymentGate';
import { TxStatus } from './ui';

/** 1,000 pUSDG per press; `MockUSDG.faucet` allows up to 10,000. */
const DRIP = 1_000_000_000n;

export function Faucet() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const tx = useTx();
  const wallet = useWalletData([]);

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="faucet-title">
      <h2 id="faucet-title" className="text-lg font-bold">
        Play pUSDG
      </h2>
      <p className="hint mt-1">Free practice tokens for this test network. Press as often as you like.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn"
          disabled={!write.ready || tx.busy || !deployment}
          onClick={() =>
            deployment &&
            tx.run('Get 1,000 pUSDG', (send) =>
              send({ address: deployment.collateral, abi: erc20Abi, functionName: 'faucet', args: [DRIP] }),
            )
          }
        >
          Get 1,000 play pUSDG
        </button>
        {wallet.data ? (
          <p>
            Your balance: <strong>{formatPusdg(wallet.data.pusdg)} pUSDG</strong>
          </p>
        ) : null}
      </div>
      <div className="mt-2 space-y-1">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </section>
  );
}
