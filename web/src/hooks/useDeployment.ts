'use client';

import { useEffect, useState } from 'react';
import { useAccount, useBlock, useChainId } from 'wagmi';
import { getDeployment, deploymentChainId, type Deployment } from '@/config/deployments';

export interface DeploymentState {
  /** The chain the app is reading: the wallet's, or the deployment's before one connects. */
  chainId: number;
  /** The deployment on `chainId`, or null (not deployed there). */
  deployment: Deployment | null;
  /** The chain the contracts were deployed to, if any. */
  deployedOn: number | null;
}

export function useDeployment(): DeploymentState {
  const chainId = useChainId();
  return { chainId, deployment: getDeployment(chainId), deployedOn: deploymentChainId };
}

export interface WriteState {
  ready: boolean;
  connected: boolean;
  /** Connected, but on a chain other than the deployment's. */
  wrongChain: boolean;
  address: `0x${string}` | undefined;
}

/** Whether a transaction can be sent now. Reads never need a wallet. */
export function useWriteState(): WriteState {
  const { address, isConnected, chainId } = useAccount();
  const { deployedOn } = useDeployment();
  const wrongChain = isConnected && deployedOn !== null && chainId !== deployedOn;
  return { ready: isConnected && !wrongChain && deployedOn !== null, connected: isConnected, wrongChain, address };
}

/**
 * The chain's time in seconds, or 0 until the page has loaded. It is the later of the latest
 * block and this computer's clock, because a quiet chain's latest block can be old.
 */
export function useChainNow(): number {
  const { data } = useBlock({ query: { refetchInterval: 5_000 } });
  const [wall, setWall] = useState(0);
  useEffect(() => {
    const tick = () => setWall(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 1_000);
    return () => clearInterval(id);
  }, []);
  if (wall === 0) return 0;
  return Math.max(Number(data?.timestamp ?? 0n), wall);
}
