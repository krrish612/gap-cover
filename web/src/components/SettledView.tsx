'use client';

import { Status, gapMarketAbi } from '@/config/abi';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, type WeekendInfo } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { redeemables } from '@/lib/redeem';
import { formatGap, formatPrice, formatPusdg, formatTokens, strikeLabel } from '@/lib/format';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { TxStatus } from './ui';

type Tx = ReturnType<typeof useTx>;

function WeekendCard({ weekend, tokens, tx }: { weekend: WeekendInfo; tokens: ReadonlyMap<bigint, bigint>; tx: Tx }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const voided = weekend.status === Status.Voided;
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);

  return (
    <article className="card p-4 sm:p-5" aria-labelledby={`w-${weekend.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`w-${weekend.id}`} className="text-xl font-bold">
          {weekend.symbol}, weekend {weekend.id}
        </h2>
        <p className="font-semibold">{voided ? 'Voided: every token pays half' : `Gap ${formatGap(weekend.gapBps)}`}</p>
      </div>
      <p className="hint mt-1">
        Friday price {formatPrice(weekend.refPrice)}
        {voided ? '' : `, first price after ${formatPrice(weekend.settlePrice)}`}
      </p>
      <ul className="mt-2 divide-y divide-line">
        {markets.map((m) => {
          const mine = redeemables(weekend, m, tokens);
          return (
            <li key={m.marketId} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>{strikeLabel(m.strikeBps)}</span>
                <span className={`font-semibold ${voided ? 'text-muted' : m.yesWon ? 'text-yes' : 'text-no'}`}>
                  {voided ? 'Paid 0.50 each' : m.yesWon ? 'YES paid' : 'NO paid'}
                </span>
              </div>
              {mine.map((r) => (
                <div key={r.tokenId.toString()} className="mt-2 flex flex-wrap items-center gap-3">
                  <p>
                    You hold {formatTokens(r.balance)} {r.label}: {formatPusdg(r.payout)} pUSDG
                  </p>
                  <button
                    type="button"
                    className="btn"
                    disabled={!write.ready || tx.busy}
                    onClick={() =>
                      deployment &&
                      tx.run(`Redeem ${r.label} (market ${m.marketId})`, (send) =>
                        send({
                          address: deployment.gapMarket,
                          abi: gapMarketAbi,
                          functionName: 'redeem',
                          args: [r.tokenId, r.balance],
                        }),
                      )
                    }
                  >
                    Redeem {formatPusdg(r.payout)} pUSDG
                  </button>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function Body() {
  const gap = useGapData();
  const tx = useTx();
  const past = (gap.data?.weekends ?? []).filter((w) => w.status !== Status.Open);
  const marketIds = past.flatMap((w) => w.markets.map((m) => m.marketId));
  const wallet = useWalletData(marketIds);
  const tokens = wallet.data?.tokens ?? new Map<bigint, bigint>();

  if (gap.isLoading) return <p role="status">Loading weekends...</p>;
  if (past.length === 0) return <p>No weekend has been settled or voided yet.</p>;
  return (
    <div className="space-y-4">
      {past.map((w) => (
        <WeekendCard key={w.id} weekend={w} tokens={tokens} tx={tx} />
      ))}
      <div className="space-y-1">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </div>
  );
}

export function SettledView() {
  return (
    <div className="space-y-5">
      <section>
        <h1 className="text-3xl font-bold">Settled weekends</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Past weekends, the gap they ended at, and which side paid. Winning tokens pay 1 pUSDG each. Tokens on the losing
          side pay nothing.
        </p>
      </section>
      <DeploymentGate>
        <Body />
      </DeploymentGate>
    </div>
  );
}
