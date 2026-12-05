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
  if (weekend.status === Status.Voided) {
    return (
      <p className="text-right">
        <span className="micro">Outcome</span>
        <span className="num block text-4xl font-semibold tracking-[-0.03em] text-warn">0.50</span>
      </p>
    );
  }
  const tone = weekend.gapBps < 0 ? 'text-no-ink' : weekend.gapBps > 0 ? 'text-yes-ink' : 'text-ink';
  return (
    <p className="text-right">
      <span className="micro">Weekend gap</span>
      <span className={`num block text-4xl font-semibold tracking-[-0.03em] ${tone}`}>{formatGap(weekend.gapBps)}</span>
    </p>
  );
}

function WeekendCard({ weekend, tokens, tx }: { weekend: WeekendInfo; tokens: ReadonlyMap<bigint, bigint>; tx: Tx }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const voided = weekend.status === Status.Voided;
  const markets = [...weekend.markets].sort((a, b) => a.strikeBps - b.strikeBps);

  return (
    <article className="py-8" aria-labelledby={`w-${weekend.id}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={`w-${weekend.id}`} className="text-2xl">
            {weekend.symbol}, weekend {weekend.id}
          </h2>
          <p className="hint mt-0.5">
            Friday <span className="num text-ink">{formatPrice(weekend.refPrice)}</span>
            {voided ? '' : <> to first price after <span className="num text-ink">{formatPrice(weekend.settlePrice)}</span></>}
          </p>
        </div>
        <GapBadge weekend={weekend} />
      </div>

      <div className="mt-5">
        <div className="micro hidden grid-cols-[5rem_1fr_auto] gap-3 border-b border-line pb-2 sm:grid" aria-hidden="true">
          <span>Strike</span>
          <span>Paid</span>
          <span className="text-right">Your tokens</span>
        </div>
        <ul>
          {markets.map((m) => {
            const mine = redeemables(weekend, m, tokens);
            const paid = voided ? 'Both sides 0.50' : m.yesWon ? 'YES paid 1.00' : 'NO paid 1.00';
            return (
              <li key={m.marketId} className="border-t border-line py-3 first:border-t-0">
                <div className="grid grid-cols-[5rem_1fr] items-center gap-3 sm:grid-cols-[5rem_1fr_auto]">
                  <span className={`num text-sm font-semibold ${m.strikeBps < 0 ? 'text-no-ink' : 'text-yes-ink'}`}>{strikeShort(m.strikeBps)}</span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] text-muted">{strikeLabel(m.strikeBps)}</p>
                    <p className="mt-1">
                      <span className={`pill ${voided ? 'pill-warn' : m.yesWon ? 'pill-yes' : 'pill-no'}`}>{paid}</span>
                    </p>
                  </div>
                  {mine.length === 0 ? <span className="hint col-span-2 sm:col-span-1 sm:text-right">No tokens</span> : null}
                </div>
                {mine.map((r) => (
                  <div key={r.tokenId.toString()} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md bg-elevated p-3">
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
    <section className="rounded-lg bg-ink p-5 text-brand-ink sm:p-6" aria-labelledby="claim-title">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-start gap-3">
          <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-yes text-white">
            <IconCheck size={14} />
          </span>
          <div>
            <h2 id="claim-title" className="micro !text-white/70">
              Claimable payouts
            </h2>
            <p className="num mt-1 text-3xl font-semibold tracking-[-0.03em]">{formatPusdg(total)} pUSDG</p>
            <p className="mt-1 text-[13px] text-white/70">
              {claims.length} {claims.length === 1 ? 'payout' : 'payouts'} from winning or voided tokens.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn w-full !border-white !bg-white !text-ink hover:!bg-elevated sm:w-auto"
          disabled={!write.ready || tx.busy}
          onClick={() => void claimAll()}
        >
          Claim all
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
    <div className="space-y-6">
      <ClaimBanner claims={claims} tx={tx} />
      <div className="divide-y divide-line border-y border-line">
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
    <div className="space-y-8">
      <PageHeader title="Settlement ledger">
        Past weekends, the gap they ended at, and which side paid. Winning tokens pay 1 pUSDG each. Tokens on the losing side pay nothing.
      </PageHeader>
      <DeploymentGate>
        <Body />
      </DeploymentGate>
    </div>
  );
}
