'use client';

import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { usePublicClient } from 'wagmi';
import { gapMarketAbi } from '@/config/abi';
import { useDeployment } from './useDeployment';

export interface AssetInfo {
  id: number;
  symbol: string;
  feed: Address;
  active: boolean;
}

export interface MarketInfo {
  marketId: number;
  strikeBps: number;
  oddsBps: number;
  yesWon: boolean;
}

export interface WeekendInfo {
  id: number;
  assetId: number;
  symbol: string;
  feed: Address;
  refPrice: bigint;
  refRoundId: bigint;
  refUpdatedAt: bigint;
  closeTime: bigint;
  settlePrice: bigint;
  gapBps: number;
  /** 0 Open, 1 Settled, 2 Voided. */
  status: number;
  markets: MarketInfo[];
}

export interface OfferInfo {
  id: number;
  maker: Address;
  tokenId: bigint;
  amount: bigint;
  price: bigint;
  feeBps: number;
}

/** Only this many of the latest weekends and offers are read, to keep a page light. */
const LATEST = 60;
const OFFER_WINDOW = 300;
const REFRESH = 6_000;

const range = (count: number, limit: number): number[] => {
  const from = Math.max(1, count - limit + 1);
  return Array.from({ length: Math.max(0, count - from + 1) }, (_, i) => from + i);
};

export interface GapData {
  assets: AssetInfo[];
  /** Newest first. */
  weekends: WeekendInfo[];
}

export function useGapData() {
  const { chainId, deployment } = useDeployment();
  const client = usePublicClient({ chainId });
  const market = deployment?.gapMarket;
  return useQuery<GapData>({
    queryKey: ['gap-data', chainId, market],
    enabled: Boolean(client && market),
    refetchInterval: REFRESH,
    queryFn: async () => {
      if (!client || !market) return { assets: [], weekends: [] };
      const read = <T extends 'assetCount' | 'weekendCount'>(functionName: T) =>
        client.readContract({ address: market, abi: gapMarketAbi, functionName });
      const [assetCount, weekendCount] = await Promise.all([read('assetCount'), read('weekendCount')]);

      const assets = await Promise.all(
        range(Number(assetCount), Number(assetCount)).map(async (id): Promise<AssetInfo> => {
          const a = await client.readContract({ address: market, abi: gapMarketAbi, functionName: 'getAsset', args: [BigInt(id)] });
          return { id, symbol: a.symbol, feed: a.feed, active: a.active };
        }),
      );
      const bySymbol = new Map(assets.map((a) => [a.id, a]));

      const weekends = await Promise.all(
        range(Number(weekendCount), LATEST).map(async (id): Promise<WeekendInfo> => {
          const [s, w] = await Promise.all([
            client.readContract({ address: market, abi: gapMarketAbi, functionName: 'weekendSummary', args: [BigInt(id)] }),
            client.readContract({ address: market, abi: gapMarketAbi, functionName: 'getWeekend', args: [BigInt(id)] }),
          ]);
          return {
            id,
            assetId: Number(w.assetId),
            symbol: s.symbol,
            feed: bySymbol.get(Number(w.assetId))?.feed ?? ('0x0000000000000000000000000000000000000000' as Address),
            refPrice: w.refPrice,
            refRoundId: w.refRoundId,
            refUpdatedAt: BigInt(w.refUpdatedAt),
            closeTime: BigInt(w.closeTime),
            settlePrice: w.settlePrice,
            gapBps: Number(w.gapBps),
            status: Number(w.status),
            markets: s.markets.map((m) => ({
              marketId: Number(m.marketId),
              strikeBps: Number(m.strikeBps),
              oddsBps: Number(m.oddsBps),
              yesWon: m.yesWon,
            })),
          };
        }),
      );
      return { assets, weekends: weekends.sort((a, b) => b.id - a.id) };
    },
  });
}

/** Active sell offers, optionally only those of one market. */
export function useOffers(marketId?: number) {
  const { chainId, deployment } = useDeployment();
  const client = usePublicClient({ chainId });
  const market = deployment?.gapMarket;
  return useQuery<OfferInfo[]>({
    queryKey: ['offers', chainId, market, marketId ?? 'all'],
    enabled: Boolean(client && market),
    refetchInterval: REFRESH,
    queryFn: async () => {
      if (!client || !market) return [];
      const count = await client.readContract({ address: market, abi: gapMarketAbi, functionName: 'offerCount' });
      const offers = await Promise.all(
        range(Number(count), OFFER_WINDOW).map(async (id): Promise<OfferInfo & { active: boolean }> => {
          const o = await client.readContract({ address: market, abi: gapMarketAbi, functionName: 'getOffer', args: [BigInt(id)] });
          return { id, maker: o.maker, tokenId: o.tokenId, amount: o.amount, price: o.price, feeBps: Number(o.feeBps), active: o.active };
        }),
      );
      return offers
        .filter((o) => o.active && o.amount > 0n && (marketId === undefined || o.tokenId >> 1n === BigInt(marketId)))
        .map(({ active: _active, ...offer }) => offer);
    },
  });
}
