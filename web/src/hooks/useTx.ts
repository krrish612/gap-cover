'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { describeError } from '@/lib/errors';
import { useDeployment } from './useDeployment';

export type TxState =
  | { status: 'idle' }
  | { status: 'wallet'; label: string }
  | { status: 'pending'; label: string; hash: Hash }
  | { status: 'done'; label: string; hash: Hash }
  | { status: 'error'; label: string; message: string };

/**
 * Sends one transaction at a time: asks the wallet, waits for the receipt, refreshes every
 * read. `send` receives `writeContractAsync` so a page can pass any contract call.
 */
export function useTx() {
  const { chainId } = useDeployment();
  const client = usePublicClient({ chainId });
  const queryClient = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState>({ status: 'idle' });

  const run = useCallback(
    async (label: string, send: (write: typeof writeContractAsync) => Promise<Hash>): Promise<boolean> => {
      setState({ status: 'wallet', label });
      try {
        const hash = await send(writeContractAsync);
        setState({ status: 'pending', label, hash });
        const receipt = await client?.waitForTransactionReceipt({ hash });
        if (receipt?.status === 'reverted') throw new Error('The transaction was rejected by the chain.');
        setState({ status: 'done', label, hash });
        await queryClient.invalidateQueries();
        return true;
      } catch (error) {
        setState({ status: 'error', label, message: describeError(error) });
        return false;
      }
    },
    [client, queryClient, writeContractAsync],
  );

  const reset = useCallback(() => setState({ status: 'idle' }), []);
  const busy = state.status === 'wallet' || state.status === 'pending';
  return { state, run, reset, busy };
}
