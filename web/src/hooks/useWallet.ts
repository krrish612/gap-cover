'use client';

import { useQuery } from '@tanstack/react-query';
import { useAccount, usePublicClient } from 'wagmi';
import { erc20Abi, gapMarketAbi } from '@/config/abi';
import { useDeployment } from './useDeployment';

export interface WalletData {
  /** pUSDG base units (6 decimals). */
  pusdg: bigint;
  /** What the market may spend of the account's pUSDG. */
  allowance: bigint;
  /** Outcome-token balances by token id (whole tokens). */
  tokens: Map<bigint, bigint>;
}

/** The connected account's pUSDG and the outcome tokens of the given markets. */
export function useWalletData(marketIds: readonly number[]) {
  const { address } = useAccount();
  const { chainId, deployment } = useDeployment();
  const client = usePublicClient({ chainId });
  const key = marketIds.join(',');
  return useQuery<WalletData | null>({
    queryKey: ['wallet', chainId, deployment?.gapMarket, address, key],
    enabled: Boolean(client && deployment && address),
    refetchInterval: 6_000,
    queryFn: async () => {
      if (!client || !deployment || !address) return null;
      const { collateral, gapMarket } = deployment;
      const [pusdg, allowance] = await Promise.all([
        client.readContract({ address: collateral, abi: erc20Abi, functionName: 'balanceOf', args: [address] }),
        client.readContract({ address: collateral, abi: erc20Abi, functionName: 'allowance', args: [address, gapMarket] }),
      ]);
      const ids = marketIds.flatMap((m) => [BigInt(m) * 2n, BigInt(m) * 2n + 1n]);
      const balances = await Promise.all(
        ids.map((id) =>
          client.readContract({ address: gapMarket, abi: gapMarketAbi, functionName: 'balanceOf', args: [address, id] }),
        ),
      );
      return { pusdg, allowance, tokens: new Map(ids.map((id, i) => [id, balances[i] ?? 0n])) };
    },
  });
}
