'use client';

import { useState } from 'react';
import { isHex, keccak256, toBytes, type Hex } from 'viem';
import { Status, gapMarketAbi } from '@/config/abi';
import { useChainNow, useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, useOffers } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { formatOdds, formatPusdg, formatTokens, oddsFromPrice, parsePusdg, strikeLabel, strikeShort } from '@/lib/format';
import { planFills } from '@/lib/plan-fills';
import { chooseStrike, contractsFor, liquidationDrop } from '@/lib/protect';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { PayButton } from './PayButton';
import { TxStatus } from './ui';

function loanReference(text: string): Hex | null {
  const clean = text.trim();
  if (!clean) return null;
  return isHex(clean) && clean.length === 66 ? clean : keccak256(toBytes(clean));
}

function Body() {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const now = useChainNow();
  const tx = useTx();
  const gap = useGapData();
  const [assetChoice, setAssetChoice] = useState<number | null>(null);
  const [loanText, setLoanText] = useState('6000');
  const [collateralText, setCollateralText] = useState('10000');
  const [limitText, setLimitText] = useState('80');
  const [refText, setRefText] = useState('');

  const open = (gap.data?.weekends ?? []).filter((w) => w.status === Status.Open && now !== 0 && now < Number(w.closeTime));
  const weekend = open.find((w) => w.assetId === assetChoice) ?? open[0];

  const loan = parsePusdg(loanText);
  const collateral = parsePusdg(collateralText);
  const limit = /^\d+(\.\d{1,2})?$/.test(limitText.trim()) ? Math.round(Number(limitText) * 100) : 0;
  const liquidation = loan !== null && collateral !== null ? liquidationDrop(loan, collateral, limit) : null;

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

  async function buy() {
    if (!deployment) return;
    for (const { offer, amount } of plan.fills) {
      const ok = await tx.run(`Buy ${amount} YES`, (send) =>
        send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'fillOffer', args: [BigInt(offer.id), amount] }),
      );
      if (!ok) return;
    }
  }

  if (gap.isLoading) return <p role="status">Loading markets…</p>;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section className="card p-4 sm:p-5" aria-labelledby="calc">
        <h2 id="calc" className="text-xl font-bold">
          Your loan
        </h2>
        <p className="hint mt-1">Amounts are in play pUSDG. This is a practice calculator.</p>
        <div className="mt-3 space-y-3">
          <div>
            <label htmlFor="asset" className="label">
              Collateral stock
            </label>
            <select
              id="asset"
              name="asset"
              autoComplete="off"
              className="field"
              value={weekend?.assetId ?? ''}
              onChange={(e) => setAssetChoice(Number(e.target.value))}
              disabled={open.length === 0}
            >
              {open.length === 0 ? <option value="">No weekend open</option> : null}
              {open.map((w) => (
                <option key={w.assetId} value={w.assetId}>
                  {w.symbol}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="loan" className="label">
              Loan size (pUSDG)
            </label>
            <input id="loan" name="loan" autoComplete="off" spellCheck={false} className="field" inputMode="decimal" value={loanText} onChange={(e) => setLoanText(e.target.value)} aria-invalid={loan === null} />
          </div>
          <div>
            <label htmlFor="collateral" className="label">
              Collateral value (pUSDG)
            </label>
            <input id="collateral" name="collateral" autoComplete="off" spellCheck={false} className="field" inputMode="decimal" value={collateralText} onChange={(e) => setCollateralText(e.target.value)} aria-invalid={collateral === null} />
          </div>
          <div>
            <label htmlFor="limit" className="label">
              Liquidation limit (% of collateral value)
            </label>
            <input id="limit" name="limit" autoComplete="off" spellCheck={false} className="field" inputMode="decimal" value={limitText} onChange={(e) => setLimitText(e.target.value)} aria-invalid={limit === 0} aria-describedby="limit-hint" />
            <p id="limit-hint" className="hint mt-1">
              You are liquidated when the loan reaches this share of the collateral&apos;s value.
            </p>
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-5" aria-labelledby="answer" aria-live="polite">
        <h2 id="answer" className="text-xl font-bold">
          What would cover you
        </h2>
        {open.length === 0 ? (
          <p className="mt-2">No weekend is open for trading right now. Come back after the next Friday close.</p>
        ) : liquidation === null ? (
          <p className="mt-2">Enter a loan size and a collateral value, for example 6000 and 10000.</p>
        ) : liquidation.kind === 'invalid' ? (
          <p className="mt-2">{liquidation.reason}</p>
        ) : liquidation.kind === 'already' ? (
          <p className="mt-2">
            Your loan is already at or above the liquidation limit, so no weekend cover can keep it safe. Repay some of it
            or add collateral first.
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            <p>
              A fall of <strong>{(liquidation.dropBps / 100).toFixed(2)}%</strong> in {weekend?.symbol} liquidates you.
            </p>
            {strike === null ? (
              <p>
                No strike this weekend is that close: the smallest drop covered is{' '}
                {strikes.filter((s) => s < 0).length ? strikeShort(Math.max(...strikes.filter((s) => s < 0))) : 'none'}. Cover
                would pay only on a bigger fall than the one that liquidates you.
              </p>
            ) : (
              <>
                <p>
                  Buy YES in the <strong>&ldquo;{strikeLabel(strike)}&rdquo;</strong> market ({formatOdds(market?.oddsBps ?? 0)}). It pays whenever
                  the weekend gap is {strikeShort(strike)} or worse, which includes the fall that liquidates you.
                </p>
                <p>
                  Contracts to buy: <strong>{formatTokens(contracts)}</strong>. Each pays 1 pUSDG if it wins, so a win pays
                  about {formatPusdg(contracts * 1_000_000n)} pUSDG, the collateral value lost at {strikeShort(strike)}.
                </p>
                <div>
                  <h3 className="text-base font-bold">Available now</h3>
                  {plan.fills.length === 0 ? (
                    <p className="hint">No YES tokens are for sale in this market. Someone can post an offer from its market page.</p>
                  ) : (
                    <>
                      <ul className="mt-1 list-disc pl-5">
                        {plan.fills.map(({ offer, amount }) => (
                          <li key={offer.id}>
                            {formatTokens(amount)} at {formatPusdg(offer.price)} ({formatOdds(oddsFromPrice(offer.price))})
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1">
                        {formatTokens(plan.bought)} of {formatTokens(contracts)} contracts for{' '}
                        <strong>{formatPusdg(plan.cost)} pUSDG</strong>.
                        {plan.bought < contracts ? ' That is all that is for sale.' : ''}
                      </p>
                    </>
                  )}
                </div>
                <PayButton
                  label={`Buy ${formatTokens(plan.bought)} contracts`}
                  required={plan.cost}
                  allowance={allowance}
                  disabled={!write.ready || plan.bought === 0n}
                  tx={tx}
                  onAction={() => void buy()}
                />
              </>
            )}
          </div>
        )}
      </section>

      {market ? (
        <section className="card p-4 sm:p-5 md:col-span-2" aria-labelledby="link">
          <h2 id="link" className="text-xl font-bold">
            Link cover to your loan
          </h2>
          <p className="hint mt-1">
            Write a name or number for your loan. It is recorded next to your cover as a public note; nothing else changes.
            You hold {formatTokens(yesBal)} YES tokens in this market.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-80">
              <label htmlFor="ref" className="label">
                Loan reference
              </label>
              <input id="ref" className="field" value={refText} onChange={(e) => setRefText(e.target.value)} placeholder="for example my-play-loan-1…" name="loan-reference" autoComplete="off" spellCheck={false} />
            </div>
            <button
              type="button"
              className="btn"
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
          </div>
          {yesBal === 0n ? <p className="hint mt-2">Buy some YES tokens above first.</p> : null}
        </section>
      ) : null}

      <div className="space-y-1 md:col-span-2">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </div>
  );
}

export function ProtectView() {
  return (
    <div className="space-y-5">
      <section>
        <h1 className="text-3xl font-bold">Protect my loan</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Tell us about a loan backed by a stock. We work out how far it can fall over a weekend before you are
          liquidated, and which cover fits.
        </p>
      </section>
      <DeploymentGate>
        <Body />
      </DeploymentGate>
    </div>
  );
}
