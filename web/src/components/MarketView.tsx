'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Status, gapMarketAbi } from '@/config/abi';
import { useChainNow, useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, useOffers, type OfferInfo, type WeekendInfo } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { fillBreakdown } from '@/lib/fees';
import {
  UNIT,
  formatGap,
  formatOdds,
  formatPrice,
  formatPusdg,
  formatTokens,
  oddsFromPrice,
  parseOfferPrice,
  parsePositiveInt,
  strikeLabel,
} from '@/lib/format';
import { DeploymentGate, WalletNotice } from './DeploymentGate';
import { PayButton } from './PayButton';
import { Countdown, TxStatus, shortAddress } from './ui';

type Tx = ReturnType<typeof useTx>;

interface OfferRowProps {
  offer: OfferInfo;
  marketId: number;
  side: 'YES' | 'NO';
  tradable: boolean;
  allowance: bigint | undefined;
  me: string | undefined;
  tx: Tx;
}

function OfferRow({ offer, marketId, side, tradable, allowance, me, tx }: OfferRowProps) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const [text, setText] = useState('1');
  const amount = parsePositiveInt(text);
  const valid = amount !== null && amount <= offer.amount;
  const split = valid ? fillBreakdown(amount, offer.price, offer.feeBps) : null;
  const mine = me !== undefined && offer.maker.toLowerCase() === me.toLowerCase();
  const inputId = `fill-${offer.id}`;

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <strong>{formatTokens(offer.amount)}</strong> {side} left at <strong>{formatPusdg(offer.price)} pUSDG</strong>{' '}
          each
          {side === 'YES' ? <span className="hint"> ({formatOdds(oddsFromPrice(offer.price))})</span> : null}
        </p>
        <p className="hint">{mine ? 'Your offer' : `From ${shortAddress(offer.maker)}`}</p>
      </div>
      {mine ? (
        <div className="mt-2">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!write.ready || tx.busy}
            onClick={() =>
              deployment &&
              tx.run(`Cancel offer ${offer.id}`, (send) =>
                send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'cancelOffer', args: [BigInt(offer.id)] }),
              )
            }
          >
            Cancel offer and take {side} tokens back
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="w-28">
            <label htmlFor={inputId} className="label">
              Tokens to buy
            </label>
            <input
              id={inputId}
              name={inputId}
              autoComplete="off"
              spellCheck={false}
              className="field"
              inputMode="numeric"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-invalid={!valid}
              aria-describedby={`${inputId}-split`}
            />
          </div>
          <PayButton
            label={`Buy ${side}`}
            required={split?.cost ?? 0n}
            allowance={allowance}
            disabled={!write.ready || !tradable || !valid}
            tx={tx}
            onAction={() =>
              deployment &&
              amount !== null &&
              tx.run(`Buy ${amount} ${side} (market ${marketId})`, (send) =>
                send({
                  address: deployment.gapMarket,
                  abi: gapMarketAbi,
                  functionName: 'fillOffer',
                  args: [BigInt(offer.id), amount],
                }),
              )
            }
          />
        </div>
      )}
      {!mine ? (
        <p id={`${inputId}-split`} className="hint mt-2">
          {split ? (
            <>
              You pay <strong className="text-ink">{formatPusdg(split.cost)} pUSDG</strong>. Of that, the seller gets{' '}
              {formatPusdg(split.makerReceives)} and the fee of {formatPusdg(split.fee)} ({offer.feeBps / 100}%, fixed when the
              offer was posted) goes to the treasury.
              {!split.setsOdds ? ' Under 10 pUSDG, so this trade will not change the odds.' : ''}
            </>
          ) : (
            `Enter a whole number from 1 to ${formatTokens(offer.amount)}.`
          )}
        </p>
      ) : null}
    </li>
  );
}

function Offers({ side, offers, ...rest }: { side: 'YES' | 'NO'; offers: OfferInfo[] } & Omit<OfferRowProps, 'offer' | 'side'>) {
  return (
    <section className="card p-4 sm:p-5" aria-labelledby={`book-${side}`}>
      <h3 id={`book-${side}`} className="text-lg font-bold">
        {side} tokens for sale
      </h3>
      {offers.length === 0 ? (
        <p className="hint mt-2">No {side} tokens are for sale.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {offers.map((offer) => (
            <OfferRow key={offer.id} offer={offer} side={side} {...rest} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Body({ marketId }: { marketId: number }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const now = useChainNow();
  const tx = useTx();
  const gap = useGapData();
  const offers = useOffers(marketId);
  const wallet = useWalletData([marketId]);
  const [setText, setSetText] = useState('10');
  const [side, setSide] = useState<'YES' | 'NO'>('YES');
  const [offerAmount, setOfferAmount] = useState('10');
  const [offerPrice, setOfferPrice] = useState('0.12');

  if (gap.isLoading) return <p role="status">Loading market…</p>;
  let weekend: WeekendInfo | undefined;
  let strikeBps = 0;
  let oddsBps = 0;
  let yesWon = false;
  for (const w of gap.data?.weekends ?? []) {
    const m = w.markets.find((x) => x.marketId === marketId);
    if (m) {
      weekend = w;
      strikeBps = m.strikeBps;
      oddsBps = m.oddsBps;
      yesWon = m.yesWon;
    }
  }
  if (!weekend || !deployment) {
    return (
      <section className="card p-6">
        <h1 className="text-2xl font-bold">Market not found</h1>
        <p className="mt-2">There is no market {marketId} on this network.</p>
        <Link href="/" className="btn mt-4">
          Back to markets
        </Link>
      </section>
    );
  }

  const open = weekend.status === Status.Open;
  const tradable = open && now !== 0 && now < Number(weekend.closeTime);
  const yesId = BigInt(marketId) * 2n;
  const yesBal = wallet.data?.tokens.get(yesId) ?? 0n;
  const noBal = wallet.data?.tokens.get(yesId + 1n) ?? 0n;
  const allowance = wallet.data?.allowance;

  const setAmount = parsePositiveInt(setText);
  const offerQty = parsePositiveInt(offerAmount);
  const price = parseOfferPrice(offerPrice);
  const held = side === 'YES' ? yesBal : noBal;
  const offerOk = offerQty !== null && price !== null && offerQty <= held;

  const sorted = (offers.data ?? []).slice().sort((a, b) => (a.price < b.price ? -1 : a.price > b.price ? 1 : 0));
  const yesOffers = sorted.filter((o) => o.tokenId === yesId);
  const noOffers = sorted.filter((o) => o.tokenId === yesId + 1n);
  const common = { marketId, tradable, allowance, me: write.address, tx };

  return (
    <div className="space-y-5">
      <header>
        <nav aria-label="Breadcrumb" className="hint flex items-center gap-2">
          <Link href="/" className="inline-flex min-h-[44px] items-center underline">
            Markets
          </Link>
          <span aria-hidden="true">/</span>
          <span>{weekend.symbol}</span>
        </nav>
        <h1 className="mt-1 text-3xl font-bold">
          {weekend.symbol}: {strikeLabel(strikeBps)}
        </h1>
        <p className="mt-2">
          Friday price {formatPrice(weekend.refPrice)}. YES pays 1 pUSDG if the first price after the weekend is{' '}
          {Math.abs(strikeBps) / 100}% or more {strikeBps < 0 ? 'below' : 'above'} it; otherwise NO pays 1.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <dt className="hint">Chance (last trade)</dt>
            <dd className="text-lg font-semibold">{formatOdds(oddsBps)}</dd>
          </div>
          <div>
            <dt className="hint">Status</dt>
            <dd className="text-lg font-semibold">
              {open ? (
                tradable ? (
                  <>
                    Closes in <Countdown closeTime={weekend.closeTime} now={now} />
                  </>
                ) : (
                  'Trading closed'
                )
              ) : weekend.status === Status.Settled ? (
                'Settled'
              ) : (
                'Voided'
              )}
            </dd>
          </div>
          {!open ? (
            <div>
              <dt className="hint">Result</dt>
              <dd className="text-lg font-semibold">
                {weekend.status === Status.Voided
                  ? 'Every token pays 0.50'
                  : `${formatGap(weekend.gapBps)}: ${yesWon ? 'YES' : 'NO'} paid`}
              </dd>
            </div>
          ) : null}
        </dl>
        {!open ? (
          <p className="mt-3">
            <Link href="/settled" className="inline-flex min-h-[44px] items-center font-semibold text-brand underline">
              Go to Settled to redeem
            </Link>
          </p>
        ) : null}
        {open && !tradable && now !== 0 ? (
          <p className="hint mt-2">
            Trading has closed. You can still cancel your offers and take your tokens back.{' '}
            <Link href="/" className="underline">
              Settle it from Markets.
            </Link>
          </p>
        ) : null}
      </header>

      <section className="card p-4 sm:p-5" aria-labelledby="mine">
        <h2 id="mine" className="text-lg font-bold">
          Your balances
        </h2>
        {write.connected ? (
          <dl className="mt-2 grid grid-cols-3 gap-3">
            <div>
              <dt className="hint">pUSDG</dt>
              <dd className="text-lg font-semibold">{formatPusdg(wallet.data?.pusdg ?? 0n)}</dd>
            </div>
            <div>
              <dt className="hint">YES tokens</dt>
              <dd className="text-lg font-semibold">{formatTokens(yesBal)}</dd>
            </div>
            <div>
              <dt className="hint">NO tokens</dt>
              <dd className="text-lg font-semibold">{formatTokens(noBal)}</dd>
            </div>
          </dl>
        ) : (
          <p className="hint mt-2">Connect a wallet to see your balances.</p>
        )}
      </section>

      {open ? (
<section className="card p-4 sm:p-5" aria-labelledby="sets">
        <h2 id="sets" className="text-lg font-bold">
          Make or return a set
        </h2>
        <p className="hint mt-1">One set is one YES and one NO token, and costs 1 pUSDG. Returning a set gives the 1 pUSDG back.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-32">
            <label htmlFor="set-amount" className="label">
              Sets
            </label>
            <input
              id="set-amount"
              name="set-amount"
              autoComplete="off"
              spellCheck={false}
              className="field"
              inputMode="numeric"
              value={setText}
              onChange={(e) => setSetText(e.target.value)}
              aria-invalid={setAmount === null}
            />
          </div>
          <PayButton
            label="Make set"
            required={setAmount === null ? 0n : setAmount * UNIT}
            allowance={allowance}
            disabled={!write.ready || !tradable || setAmount === null}
            tx={tx}
            onAction={() =>
              setAmount !== null &&
              tx.run(`Make ${setAmount} set(s)`, (send) =>
                send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'mintSet', args: [BigInt(marketId), setAmount] }),
              )
            }
          />
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!write.ready || !open || setAmount === null || setAmount > yesBal || setAmount > noBal || tx.busy}
            onClick={() =>
              setAmount !== null &&
              tx.run(`Return ${setAmount} set(s)`, (send) =>
                send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'burnSet', args: [BigInt(marketId), setAmount] }),
              )
            }
          >
            Return set
          </button>
        </div>
      </section>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2">
        <Offers side="YES" offers={yesOffers} {...common} />
        <Offers side="NO" offers={noOffers} {...common} />
      </div>

      {tradable ? (
<section className="card p-4 sm:p-5" aria-labelledby="sell">
        <h2 id="sell" className="text-lg font-bold">
          Sell tokens
        </h2>
        <p className="hint mt-1">
          Your tokens move into the market until someone buys them or you cancel. Price is pUSDG per token, above 0 and below 1.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="sell-side" className="label">
              Token
            </label>
            <select id="sell-side" name="sell-side" autoComplete="off" className="field" value={side} onChange={(e) => setSide(e.target.value === 'NO' ? 'NO' : 'YES')}>
              <option value="YES">YES (you hold {formatTokens(yesBal)})</option>
              <option value="NO">NO (you hold {formatTokens(noBal)})</option>
            </select>
          </div>
          <div className="w-28">
            <label htmlFor="sell-amount" className="label">
              Tokens
            </label>
            <input
              id="sell-amount"
              name="sell-amount"
              autoComplete="off"
              spellCheck={false}
              className="field"
              inputMode="numeric"
              value={offerAmount}
              onChange={(e) => setOfferAmount(e.target.value)}
              aria-invalid={offerQty === null}
            />
          </div>
          <div className="w-32">
            <label htmlFor="sell-price" className="label">
              Price each
            </label>
            <input
              id="sell-price"
              name="sell-price"
              autoComplete="off"
              spellCheck={false}
              className="field"
              inputMode="decimal"
              value={offerPrice}
              onChange={(e) => setOfferPrice(e.target.value)}
              aria-invalid={price === null}
            />
          </div>
          <button
            type="button"
            className="btn"
            disabled={!write.ready || !tradable || !offerOk || tx.busy}
            onClick={() =>
              offerQty !== null &&
              price !== null &&
              tx.run(`Offer ${offerQty} ${side}`, (send) =>
                send({
                  address: deployment.gapMarket,
                  abi: gapMarketAbi,
                  functionName: 'postOffer',
                  args: [side === 'YES' ? yesId : yesId + 1n, offerQty, price],
                }),
              )
            }
          >
            Post offer
          </button>
        </div>
        {price !== null && side === 'YES' ? (
          <p className="hint mt-2">
            At this price the market shows {formatOdds(oddsFromPrice(price))} once a trade of at least 10 pUSDG fills.
          </p>
        ) : null}
        {offerQty !== null && offerQty > held ? (
          <p className="hint mt-2" role="status">
            You hold only {formatTokens(held)} {side} tokens.
          </p>
        ) : null}
      </section>
      ) : null}

      <div className="space-y-1">
        <WalletNotice />
        <TxStatus state={tx.state} />
      </div>
    </div>
  );
}

export function MarketView({ marketId }: { marketId: number }) {
  return (
    <DeploymentGate heading="h1">
      <Body marketId={marketId} />
    </DeploymentGate>
  );
}
