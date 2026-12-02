'use client';

import { Status, gapMarketAbi } from '@/config/abi';
import { useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, type WeekendInfo } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { redeemables } from '@/lib/redeem';
import { formatGap, formatPrice, formatPusdg, formatTokens, strikeLabel, strikeShort } from '@/lib/format';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { IconCheck } from './icons';
import { CardSkeletons, EmptyState, PageHeader, TxStatus } from './ui';

type Tx = ReturnType<typeof useTx>;

interface Claim {
  weekendSymbol: string;
  marketId: number;
  label: 'YES' | 'NO';
  tokenId: bigint;
  balance: bigint;
  payout: bigint;
}

function GapBadge({ weekend }: { weekend: WeekendInfo }) {
  if (weekend.status === Status.Voided) return <span className="pill pill-warn">Voided: pays 0.50</span>;
  const tone = weekend.gapBps < 0 ? 'pill-no' : weekend.gapBps > 0 ? 'pill-yes' : '';
  return (
    <span className={`pill num ${tone}`}>
      <span className="font-sans text-[11px] opacity-80">Gap</span> {formatGap(weekend.gapBps)}
    </span>
  );
}

function WeekendCard({ weekend, tokens, tx }: { weekend: WeekendInfo; tokens: ReadonlyMap<bigint, bigint>; tx: Tx }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const voided = weekend.status === Status.Voided;
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);

  return (
    <article className="card overflow-hidden" aria-labelledby={`w-${weekend.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0">
          <h2 id={`w-${weekend.id}`} className="text-lg font-semibold">
            {weekend.symbol}, weekend {weekend.id}
          </h2>
          <p className="hint mt-0.5">
            Friday <span className="num text-ink">{formatPrice(weekend.refPrice)}</span>
            {voided ? '' : <> to first price after <span className="num text-ink">{formatPrice(weekend.settlePrice)}</span></>}
          </p>
        </div>
        <GapBadge weekend={weekend} />
      </div>

      <div className="border-t border-line">
        <div className="hidden grid-cols-[5rem_1fr_auto] gap-3 px-5 py-2 text-xs text-muted sm:grid" aria-hidden="true">
          <span>Strike</span>
          <span>Paid</span>
          <span className="text-right">Your tokens</span>
        </div>
        <ul>
          {markets.map((m) => {
            const mine = redeemables(weekend, m, tokens);
            const paid = voided ? 'Both sides 0.50' : m.yesWon ? 'YES paid 1.00' : 'NO paid 1.00';
            return (
              <li key={m.marketId} className="border-t border-line px-4 py-3 first:border-t-0 sm:px-5">
                <div className="grid grid-cols-[5rem_1fr] items-center gap-3 sm:grid-cols-[5rem_1fr_auto]">
                  <span className={`num text-sm font-semibold ${m.strikeBps < 0 ? 'text-no' : 'text-yes'}`}>{strikeShort(m.strikeBps)}</span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] text-muted">{strikeLabel(m.strikeBps)}</p>
                    <p className="mt-1">
                      <span className={`pill ${voided ? 'pill-warn' : m.yesWon ? 'pill-yes' : 'pill-no'}`}>{paid}</span>
                    </p>
                  </div>
                  {mine.length === 0 ? <span className="hint col-span-2 sm:col-span-1 sm:text-right">No tokens</span> : null}
                </div>
                {mine.map((r) => (
                  <div key={r.tokenId.toString()} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-elevated p-3">
                    <p className="text-sm">
                      <span className="num font-semibold">{formatTokens(r.balance)}</span> {r.label}{' '}
                      <span className="text-muted">pays</span> <span className="num font-semibold">{formatPusdg(r.payout)}</span> pUSDG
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
      </div>
    </article>
  );
}

/** Everything the wallet can cash in, with one button that walks through it. */
function ClaimBanner({ claims, tx }: { claims: Claim[]; tx: Tx }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  if (claims.length === 0) return null;
  const total = claims.reduce((sum, c) => sum + c.payout, 0n);

  async function claimAll() {
    if (!deployment) return;
    for (const c of claims) {
      const ok = await tx.run(`Redeem ${c.label} (market ${c.marketId})`, (send) =>
        send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'redeem', args: [c.tokenId, c.balance] }),
      );
      if (!ok) return;
    }
  }

  return (
    <section className="rounded-2xl border border-yes/40 bg-yes/10 p-4 sm:p-5" aria-labelledby="claim-title">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-yes/20 text-yes">
            <IconCheck />
          </span>
          <div>
            <h2 id="claim-title" className="text-lg font-semibold">
              You have <span className="num text-yes">{formatPusdg(total)} pUSDG</span> to claim
            </h2>
            <p className="hint mt-0.5">
              {claims.length} {claims.length === 1 ? 'payout' : 'payouts'} from winning or voided tokens.
            </p>
          </div>
        </div>
        <button type="button" className="btn btn-yes w-full sm:w-auto" disabled={!write.ready || tx.busy} onClick={() => void claimAll()}>
          Claim {formatPusdg(total)} pUSDG
        </button>
      </div>
    </section>
  );
}

function Body() {
  const gap = useGapData();
  const tx = useTx();
  const past = (gap.data?.weekends ?? []).filter((w) => w.status !== Status.Open);
  const marketIds = past.flatMap((w) => w.markets.map((m) => m.marketId));
  const wallet = useWalletData(marketIds);
  const tokens = wallet.data?.tokens ?? new Map<bigint, bigint>();

  if (gap.isLoading) return <CardSkeletons label="Loading weekends" />;
  if (past.length === 0) {
    return <EmptyState title="Nothing settled yet">A weekend appears here once it is settled or voided. Open weekends are on Markets.</EmptyState>;
  }

  const claims: Claim[] = past.flatMap((w) =>
    w.markets.flatMap((m) => redeemables(w, m, tokens).map((r) => ({ weekendSymbol: w.symbol, marketId: m.marketId, ...r }))),
  );

  return (
    <div className="space-y-4">
      <ClaimBanner claims={claims} tx={tx} />
      <div className="grid gap-4 lg:grid-cols-2">
        {past.map((w) => (
          <WeekendCard key={w.id} weekend={w} tokens={tokens} tx={tx} />
        ))}
      </div>
      <div className="space-y-2">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </div>
  );
}

export function SettledView() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settled weekends">
        Past weekends, the gap they ended at, and which side paid. Winning tokens pay 1 pUSDG each. Tokens on the losing side pay nothing.
      </PageHeader>
      <DeploymentGate>
        <Body />
      </DeploymentGate>
    </div>
  );
}
