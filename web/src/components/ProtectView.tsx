'use client';

import { useState, type ReactNode } from 'react';
import { isHex, keccak256, toBytes, type Hex } from 'viem';
import { Status, gapMarketAbi } from '@/config/abi';
import { useChainNow, useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, useOffers } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { UNIT, formatOdds, formatPusdg, formatTokens, oddsFromPrice, parsePusdg, strikeLabel, strikeShort } from '@/lib/format';
import { planFills } from '@/lib/plan-fills';
import { chooseStrike, contractsFor, liquidationDrop } from '@/lib/protect';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { IconCheck } from './icons';
import { PayButton } from './PayButton';
import { CardSkeletons, EmptyState, PageHeader, TxStatus } from './ui';

function loanReference(text: string): Hex | null {
  const clean = text.trim();
  if (!clean) return null;
  return isHex(clean) && clean.length === 66 ? clean : keccak256(toBytes(clean));
}

/** A whole-pUSDG amount as plain input text: "6000", or "6000.5". */
function plain(units: number): string {
  return (units / Number(UNIT)).toFixed(2).replace(/\.?0+$/, '');
}

function Chips({ label, items, onPick }: { label: string; items: { text: string; value: string }[]; onPick: (value: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.text}
          type="button"
          className="num inline-flex min-h-[44px] items-center justify-center rounded-md border border-line-strong bg-bg px-3 text-sm font-medium transition-[background-color,border-color,transform] duration-150 hover:border-brand/60 hover:bg-elevated active:scale-[0.97] sm:min-h-[36px]"
          onClick={() => onPick(item.value)}
        >
          {item.text}
        </button>
      ))}
    </div>
  );
}

function Field({
  id,
  label,
  unit,
  value,
  onChange,
  invalid,
  hint,
  children,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          autoComplete="off"
          spellCheck={false}
          className="field num pr-16"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">{unit}</span>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="hint mt-1.5">
          {hint}
        </p>
      ) : null}
      {children}
    </div>
  );
}

/**
 * Where a fall liquidates the loan, against the strikes that could cover it. Left is today's price;
 * the track runs down to the right. Green is safe, red is past liquidation, and the blue band is
 * where the chosen strike pays YES.
 */
function Gauge({ dropBps, strikes, chosen }: { dropBps: number; strikes: readonly number[]; chosen: number | null }) {
  const downs = strikes.filter((s) => s < 0);
  const max = Math.max(dropBps, ...downs.map((s) => -s), 500) * 1.2;
  const pos = (bps: number) => Math.min(100, (bps / max) * 100);
  const at = (bps: number) => `${pos(bps)}%`;
  return (
    <div
      role="img"
      aria-label={`Liquidated by a ${dropBps / 100}% fall.${chosen !== null ? ` Recommended strike ${strikeShort(chosen)}, which pays from a ${-chosen / 100}% fall.` : ''}`}
      className="relative mt-4 h-[112px] select-none"
    >
      {/* Entry */}
      <span className="micro absolute left-0 top-0 !text-ink">Entry</span>
      <span className="absolute left-0 top-[58px] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-ink bg-bg" />

      {/* The cover zone, above the track */}
      {chosen !== null ? (
        <div className="absolute top-[22px] h-[26px] border-t-2 border-brand bg-brand/15" style={{ left: at(-chosen), right: 0 }}>
          <span className="num absolute left-2 top-1 whitespace-nowrap text-[11px] font-semibold text-brand">YES pays from {strikeShort(chosen)}</span>
        </div>
      ) : null}

      {/* The track: safe, then past liquidation */}
      <div className="absolute left-0 right-0 top-[60px] h-2.5 overflow-hidden rounded-sm bg-elevated">
        <div className="absolute inset-y-0 left-0 bg-yes/45" style={{ width: at(dropBps) }} />
        <div className="absolute inset-y-0 right-0 bg-no/55" style={{ left: at(dropBps) }} />
      </div>
      <span className="micro absolute left-2 top-[78px] !text-yes-ink">Safe</span>

      {/* Strikes */}
      {downs.map((s) => (
        <div key={s} className="absolute top-[56px]" style={{ left: at(-s) }}>
          <div className={`-translate-x-1/2 ${s === chosen ? 'h-[18px] w-0.5 bg-brand' : 'h-[18px] w-px bg-line-strong'}`} />
          <span className={`num absolute left-0 top-[24px] -translate-x-1/2 text-[11px] ${s === chosen ? 'font-bold text-brand' : 'text-muted'}`}>
            {strikeShort(s)}
          </span>
        </div>
      ))}

      {/* The liquidation cliff */}
      <div className="absolute top-0" style={{ left: at(dropBps) }}>
        <span className="num absolute left-0 top-0 -translate-x-1/2 whitespace-nowrap rounded-sm bg-no-soft px-1.5 py-0.5 text-[11px] font-bold text-no-ink">
          Liquidated {strikeShort(-dropBps)}
        </span>
        <div className="absolute left-0 top-[22px] h-[56px] w-[3px] -translate-x-1/2 rounded-sm bg-no" />
      </div>
    </div>
  );
}

function Body() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const now = useChainNow();
  const tx = useTx();
  const gap = useGapData();
  const [assetChoice, setAssetChoice] = useState<number | null>(null);
  const [loanText, setLoanText] = useState('7600');
  const [collateralText, setCollateralText] = useState('10000');
  const [limitText, setLimitText] = useState('80');
  const [refText, setRefText] = useState('');

  const open = (gap.data?.weekends ?? []).filter((w) => w.status === Status.Open && now !== 0 && now < Number(w.closeTime));
  const weekend = open.find((w) => w.assetId === assetChoice) ?? open.find((w) => w.symbol === 'NVDA') ?? open[0];

  const loan = parsePusdg(loanText);
  const collateral = parsePusdg(collateralText);
  const limit = /^\d+(\.\d{1,2})?$/.test(limitText.trim()) ? Math.round(Number(limitText) * 100) : 0;
  const liquidation = loan !== null && collateral !== null ? liquidationDrop(loan, collateral, limit) : null;
  const ltv = loan !== null && collateral !== null && collateral > 0n ? Number((loan * 10_000n) / collateral) / 100 : null;

  const strikes = weekend?.markets.map((m) => m.strikeBps) ?? [];
  const strike = liquidation?.kind === 'ok' ? chooseStrike(liquidation.dropBps, strikes) : null;
  const market = weekend?.markets.find((m) => m.strikeBps === strike);
  const contracts = collateral !== null && strike !== null ? contractsFor(collateral, strike) : 0n;

  const offers = useOffers(market?.marketId);
  const wallet = useWalletData(market ? [market.marketId] : []);
  const yesId = market ? BigInt(market.marketId) * 2n : 0n;
  const yesBal = wallet.data?.tokens.get(yesId) ?? 0n;
  const plan = planFills((offers.data ?? []).filter((o) => o.tokenId === yesId), contracts, write.address);
  const reference = loanReference(refText);
  const allowance = wallet.data?.allowance;
  const covered = contracts > 0n && yesBal >= contracts;

  async function buy() {
    if (!deployment) return;
    for (const { offer, amount } of plan.fills) {
      const ok = await tx.run(`Buy ${amount} YES`, (send) =>
        send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'fillOffer', args: [BigInt(offer.id), amount] }),
      );
      if (!ok) return;
    }
  }

  if (gap.isLoading) return <CardSkeletons count={2} label="Loading markets" />;

  const collateralUnits = collateral !== null ? Number(collateral) : 0;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-14">
      <section className="space-y-6 lg:sticky lg:top-24" aria-labelledby="calc">
        <div>
          <h2 id="calc" className="text-xl">
            Your loan
          </h2>
          <p className="hint mt-1">Amounts are in play pUSDG. This is a practice calculator.</p>
        </div>

        <div>
          <p id="asset-label" className="label">
            Collateral stock
          </p>
          {open.length === 0 ? (
            <p className="hint">No weekend is open.</p>
          ) : (
            <div role="radiogroup" aria-labelledby="asset-label" className="flex flex-wrap gap-2">
              {open.map((w) => {
                const on = w.assetId === weekend?.assetId;
                return (
                  <button
                    key={w.assetId}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`min-h-[44px] rounded-md border px-5 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
                      on ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong bg-surface text-muted hover:text-ink'
                    }`}
                    onClick={() => setAssetChoice(w.assetId)}
                  >
                    {w.symbol}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Field id="collateral" label="Collateral value" unit="pUSDG" value={collateralText} onChange={setCollateralText} invalid={collateral === null}>
          <Chips
            label="Collateral presets"
            items={[5_000, 10_000, 25_000].map((n) => ({ text: n.toLocaleString('en-US'), value: String(n) }))}
            onPick={setCollateralText}
          />
        </Field>

        <Field
          id="loan"
          label="Loan size"
          unit="pUSDG"
          value={loanText}
          onChange={setLoanText}
          invalid={loan === null}
          hint={ltv !== null ? `Loan to value ${ltv.toFixed(1)}%.` : undefined}
        >
          <Chips
            label="Loan presets, as a share of collateral"
            items={[40, 60, 75].map((p) => ({ text: `${p}% of collateral`, value: plain((collateralUnits * p) / 100) }))}
            onPick={setLoanText}
          />
        </Field>

        <Field
          id="limit"
          label="Liquidation limit"
          unit="% of value"
          value={limitText}
          onChange={setLimitText}
          invalid={limit === 0}
          hint="You are liquidated when the loan reaches this share of the collateral's value."
        >
          <Chips label="Limit presets" items={['70', '80', '90'].map((v) => ({ text: `${v}%`, value: v }))} onPick={setLimitText} />
        </Field>
      </section>

      <section className="card min-w-0 p-5 sm:p-7" aria-labelledby="answer" aria-live="polite">
        <h2 id="answer" className="text-xl">
          What would cover you
        </h2>
        {open.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No weekend is open">Cover can only be bought while a weekend is open. Come back after the next Friday close.</EmptyState>
          </div>
        ) : liquidation === null ? (
          <p className="hint mt-3">Enter a loan size and a collateral value, for example 6000 and 10000.</p>
        ) : liquidation.kind === 'invalid' ? (
          <p className="mt-3 text-no-ink">{liquidation.reason}</p>
        ) : liquidation.kind === 'already' ? (
          <div className="tx-banner mt-3" data-tone="no" role="alert">
            Your loan is already at or above the liquidation limit, so no weekend cover can keep it safe. Repay some of it or add collateral first.
          </div>
        ) : (
          <div className="mt-3 space-y-5">
            <p>
              A fall of <strong className="num text-no-ink">{(liquidation.dropBps / 100).toFixed(2)}%</strong> in {weekend?.symbol} liquidates you.
            </p>
            <Gauge dropBps={liquidation.dropBps} strikes={strikes} chosen={strike} />

            {strike === null ? (
              <p className="tx-banner" data-tone="no">
                No strike this weekend is that close: the smallest drop covered is{' '}
                {strikes.filter((s) => s < 0).length ? strikeShort(Math.max(...strikes.filter((s) => s < 0))) : 'none'}. Cover would pay only on a
                bigger fall than the one that liquidates you.
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 border-y border-line py-5 sm:grid-cols-4">
                  {[
                    ['Exact drop', `${(liquidation.dropBps / 100).toFixed(2)}%`],
                    ['Recommended strike', strikeShort(strike)],
                    ['Contracts', formatTokens(contracts)],
                    ['Pays if it wins', `${formatPusdg(contracts * UNIT)}`],
                  ].map(([label, value], i) => (
                    <div key={label} className="min-w-0">
                      <dt className="micro">{label}</dt>
                      <dd className={`num mt-1 text-xl font-semibold tracking-[-0.02em] ${i === 1 ? 'text-yes-ink' : ''}`}>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="hint">
                  Buy YES in the &ldquo;{strikeLabel(strike)}&rdquo; market ({formatOdds(market?.oddsBps ?? 0)}). It pays whenever the weekend gap is{' '}
                  {strikeShort(strike)} or worse, which includes the fall that liquidates you.
                </p>

                <div>
                  <h3 className="micro">Order book fill preview</h3>
                  {plan.fills.length === 0 ? (
                    <p className="hint mt-2">No YES tokens are for sale in this market. Someone can post an offer from its market page.</p>
                  ) : (
                    <>
                      <div className="mt-2 overflow-hidden rounded-md border border-line">
                        <div className="micro grid grid-cols-[1fr_1fr_1fr] gap-2 border-b border-line px-3 py-2" aria-hidden="true">
                          <span>Contracts</span>
                          <span className="text-right">Price</span>
                          <span className="text-right">Cost</span>
                        </div>
                        <ul>
                          {plan.fills.map(({ offer, amount }) => (
                            <li key={offer.id} className="grid min-h-[40px] grid-cols-[1fr_1fr_1fr] items-center gap-2 border-b border-line px-3 text-sm last:border-b-0">
                              <span className="num">{formatTokens(amount)}</span>
                              <span className="num text-right text-muted">
                                {formatPusdg(offer.price)} ({Number(oddsFromPrice(offer.price)) / 100}%)
                              </span>
                              <span className="num text-right">{formatPusdg(amount * offer.price)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between gap-3 text-sm">
                        <p>
                          <span className="num font-semibold">{formatTokens(plan.bought)}</span> of <span className="num">{formatTokens(contracts)}</span> contracts
                          {plan.bought < contracts ? <span className="text-muted"> (all that is for sale)</span> : null}
                        </p>
                        <p className="num font-semibold">{formatPusdg(plan.cost)} pUSDG</p>
                      </div>
                      <div className="bar mt-2 h-1.5" aria-hidden="true">
                        <i className="bg-brand" style={{ transform: `scaleX(${contracts > 0n ? Number(plan.bought) / Number(contracts) : 0})` }} />
                      </div>
                    </>
                  )}
                </div>

                <ol className="divide-y divide-line border-t border-line">
                  <li className="py-5">
                    <div className="flex items-center gap-2">
                      <span className={`grid h-6 w-6 place-items-center rounded-full border text-xs font-semibold ${covered ? 'border-yes bg-yes-soft text-yes-ink' : 'border-ink'}`}>
                        {covered ? <IconCheck size={13} /> : 1}
                      </span>
                      <h3 className="text-sm font-semibold">Buy cover</h3>
                    </div>
                    <div className="mt-3">
                      <PayButton
                        className="btn btn-block"
                        label={`Buy cover: ${formatTokens(plan.bought)} contracts`}
                        required={plan.cost}
                        allowance={allowance}
                        disabled={!write.ready || plan.bought === 0n}
                        tx={tx}
                        onAction={() => void buy()}
                      />
                    </div>
                  </li>
                  {market ? (
                    <li className="py-5" aria-labelledby="link">
                      <div className="flex items-center gap-2">
                        <span className="grid h-6 w-6 place-items-center rounded-full border border-ink text-xs font-semibold">2</span>
                        <h3 id="link" className="text-sm font-semibold">
                          Link to loan
                        </h3>
                      </div>
                      <p className="hint mt-2">
                        Write a name or number for your loan. It is recorded next to your cover as a public note; nothing else changes. You hold{' '}
                        <span className="num">{formatTokens(yesBal)}</span> YES tokens in this market.
                      </p>
                      <label htmlFor="ref" className="label mt-3">
                        Loan reference
                      </label>
                      <input
                        id="ref"
                        className="field"
                        value={refText}
                        onChange={(e) => setRefText(e.target.value)}
                        placeholder="For example, my-play-loan-1…"
                        name="loan-reference"
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="btn btn-quiet btn-block mt-3"
                        disabled={!write.ready || tx.busy || reference === null || yesBal === 0n || !deployment}
                        onClick={() =>
                          deployment &&
                          reference &&
                          tx.run('Link cover', (send) =>
                            send({
                              address: deployment.gapMarket,
                              abi: gapMarketAbi,
                              functionName: 'linkCover',
                              args: [BigInt(market.marketId), reference],
                            }),
                          )
                        }
                      >
                        Link cover
                      </button>
                      {yesBal === 0n ? <p className="hint mt-2">Buy some YES tokens first.</p> : null}
                    </li>
                  ) : null}
                </ol>
              </>
            )}
            <div className="space-y-2">
              <WalletNotice />
              <TxStatus state={tx.state} />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function ProtectView() {
  return (
    <div className="space-y-10">
      <PageHeader title="Protect my loan">
        Tell us about a loan backed by a stock. We work out how far it can fall over a weekend before you are liquidated, and which cover fits.
      </PageHeader>
      <DeploymentGate>
        <Body />
      </DeploymentGate>
    </div>
  );
}
