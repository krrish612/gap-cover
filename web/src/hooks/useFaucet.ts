'use client';

import { erc20Abi } from '@/config/abi';
import { useDeployment, useWriteState } from './useDeployment';
import { useTx } from './useTx';

/** 1,000 pUSDG per press; `MockUSDG.faucet` allows up to 10,000. */
export const DRIP = 1_000_000_000n;

/** The one-click play-money faucet, shared by the header pill and the home page. */
export function useFaucet() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const tx = useTx();
  const ready = write.ready && !tx.busy && Boolean(deployment);
  const drip = () =>
    deployment &&
    tx.run('Get 1,000 pUSDG', (send) =>
      send({ address: deployment.collateral, abi: erc20Abi, functionName: 'faucet', args: [DRIP] }),
    );
  return { tx, ready, drip };
}
