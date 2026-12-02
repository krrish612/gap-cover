'use client';

import type { ReactNode } from 'react';
import { useAccount, useSwitchChain } from 'wagmi';
import { chainName } from '@/config/chains';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';

/** Shows its children only when the contracts exist on the chain being read. */
export function DeploymentGate({ children, heading: Heading = 'h2' }: { children: ReactNode; heading?: 'h1' | 'h2' }) {
  const { deployment, deployedOn, chainId } = useDeployment();
  const { isConnected } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (deployment) return <>{children}</>;

  if (deployedOn === null) {
    return (
      <section className="card p-6" aria-labelledby="not-deployed">
        <Heading id="not-deployed" className="text-2xl font-bold">
          Not deployed yet
        </Heading>
        <p className="mt-2">
          No Gap Cover contracts are set up for this app. Deploy them to a test network with{' '}
          <code>script/Deploy.s.sol</code>. The script writes <code>web/src/config/deployments.json</code>,
          and this page then shows the markets. The steps are in the README.
        </p>
      </section>
    );
  }

  return (
    <section className="card p-6" aria-labelledby="wrong-network">
      <Heading id="wrong-network" className="text-2xl font-bold">
        Switch network
      </Heading>
      <p className="mt-2">
        Gap Cover is on {chainName(deployedOn)}. {isConnected ? `Your wallet is on ${chainName(chainId)}.` : ''}
      </p>
      {isConnected ? (
        <button type="button" className="btn mt-4" disabled={isPending} onClick={() => switchChain({ chainId: deployedOn })}>
          Switch to {chainName(deployedOn)}
        </button>
      ) : null}
    </section>
  );
}

/** A short line above actions: connect, or switch network. Renders nothing when ready. */
export function WalletNotice() {
  const write = useWriteState();
  const { deployedOn } = useDeployment();
  const { switchChain, isPending } = useSwitchChain();
  if (write.ready) return null;
  if (write.wrongChain && deployedOn !== null) {
    return (
      <p className="hint" role="status">
        Your wallet is on another network.{' '}
        <button type="button" className="font-semibold text-brand underline" disabled={isPending} onClick={() => switchChain({ chainId: deployedOn })}>
          Switch to {chainName(deployedOn)}
        </button>
      </p>
    );
  }
  return (
    <p className="hint" role="status">
      Connect a wallet (top right) to make changes. You can look around without one.
    </p>
  );
}
