'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { usePublicClient } from 'wagmi';
import { feedAbi, gapMarketAbi } from '@/config/abi';
import { useChainNow, useDeployment, useWriteState } from '@/hooks/useDeployment';
import type { WeekendInfo } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { formatPrice } from '@/lib/format';
import { findSettleRound, type RoundReader } from '@/lib/settle-round';
import { voidWindow } from '@/lib/time';
import { WalletNotice } from './DeploymentGate';
import { IconClock } from './icons';
import { TxStatus } from './ui';

/** For an open weekend past its close: settle it, or see how long until it can be voided. */
export function SettleAction({ weekend }: { weekend: WeekendInfo }) {
  const { chainId, deployment } = useDeployment();
  const client = usePublicClient({ chainId });
  const write = useWriteState();
  const now = useChainNow();
  const tx = useTx();
  const [confirmVoid, setConfirmVoid] = useState(false);

  const found = useQuery({
    queryKey: ['settle-round', chainId, weekend.id, weekend.feed],
    enabled: Boolean(client),
    refetchInterval: 10_000,
    queryFn: async () => {
      if (!client) return null;
      const reader: RoundReader = {
        async round(roundId) {
          try {
            const [, answer, , updatedAt] = await client.readContract({
              address: weekend.feed,
              abi: feedAbi,
              functionName: 'getRoundData',
              args: [roundId],
            });
            return { answer, updatedAt };
          } catch {
            return null; // a round that reverts is a missing round
          }
        },
      };
      return findSettleRound(reader, {
        refRoundId: weekend.refRoundId,
        refUpdatedAt: weekend.refUpdatedAt,
        closeTime: weekend.closeTime,
      });
    },
  });

  const window = voidWindow(now, Number(weekend.closeTime));
  const result = found.data;

  return (
    <div className="mt-4 rounded-xl border border-warn/30 bg-warn/10 p-3.5" aria-label={`Settle ${weekend.symbol}`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-warn">
        <IconClock size={15} />
        Trading has closed. This weekend can be settled.
      </p>
      {result?.kind === 'found' ? (
        <>
          <p className="hint mt-1.5">
            The first price after the close is <span className="num text-ink">{formatPrice(result.answer)}</span>. Anyone can settle with it.
          </p>
          <button
            type="button"
            className="btn btn-block mt-3"
            disabled={!write.ready || tx.busy || !deployment}
            onClick={() =>
              deployment &&
              tx.run(`Settle ${weekend.symbol}`, (send) =>
                send({
                  address: deployment.gapMarket,
                  abi: gapMarketAbi,
                  functionName: 'settle',
                  args: [BigInt(weekend.id), result.roundId],
                }),
              )
            }
          >
            Settle {weekend.symbol}
          </button>
        </>
      ) : (
        <p className="hint mt-1.5">{result?.reason ?? 'Looking for the first price after the close…'}</p>
      )}
      <p className="hint mt-2">
        {window.daysToQuietVoid > 0
          ? `Nobody can void it for ${window.daysToQuietVoid} more day${window.daysToQuietVoid === 1 ? '' : 's'}.`
          : `It can now be voided if the feed stayed quiet. Anyone can void it in ${window.daysToForceVoid} day${window.daysToForceVoid === 1 ? '' : 's'}${window.daysToForceVoid === 0 ? ' (now)' : ''}.`}{' '}
        A voided weekend pays half for every token.
      </p>
      {window.daysToQuietVoid === 0 && result?.kind !== 'found' ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {confirmVoid ? (
            <>
              <p className="w-full text-sm font-semibold">Void it? This cannot be undone. Every token will pay 0.50 pUSDG.</p>
              <button
                type="button"
                className="btn btn-no"
                disabled={!write.ready || tx.busy || !deployment}
                onClick={() =>
                  deployment &&
                  tx.run(`Void ${weekend.symbol}`, (send) =>
                    send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'voidWeekend', args: [BigInt(weekend.id)] }),
                  )
                }
              >
                Yes, void {weekend.symbol}
              </button>
              <button type="button" className="btn btn-quiet" disabled={tx.busy} onClick={() => setConfirmVoid(false)}>
                Keep it open
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-quiet" disabled={!write.ready || tx.busy || !deployment} onClick={() => setConfirmVoid(true)}>
              Void this weekend
            </button>
          )}
        </div>
      ) : null}
      <div className="mt-2 space-y-2">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </div>
  );
}
