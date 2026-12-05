'use client';

import Link from 'next/link';
import { useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Status, gapMarketAbi } from '@/config/abi';
import { useChainNow, useDeployment, useWriteState } from '@/hooks/useDeployment';
import { useGapData, useOffers, type OfferInfo, type WeekendInfo } from '@/hooks/useGapData';
import { useTx } from '@/hooks/useTx';
import { useWalletData } from '@/hooks/useWallet';
import { fillBreakdown } from '@/lib/fees';
import { useSlideIndicator } from '@/lib/useSlideIndicator';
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
import { IconCheck } from './icons';
import { HistoricalGap } from './HistoricalGap';
import { PayButton } from './PayButton';
import { PayoffSimulator } from './PayoffSimulator';
import { useToasts } from './Toasts';
import { CardSkeletons, CountdownPill, OddsBar, TxStatus, shortAddress } from './ui';

type Side = 'YES' | 'NO';
type Tab = 'buy' | 'sell' | 'mint' | 'offers';

const TABS: { id: Tab; label: string }[] = [
  { id: 'buy', label: 'Buy' },
  { id: 'sell', label: 'Sell' },
  { id: 'mint', label: 'Mint / Burn' },
];

const percentText = (price: bigint): string => `${Number(oddsFromPrice(price)) / 100}%`;

/** The ticket's Buy / Sell / Mint tabs, with one highlight that glides to the active tab. */
function TicketTabs({
  active,
  tradable,
  offerCount,
  onSelect,
  onKeyDown,
}: {
  active: Tab;
  tradable: boolean;
  offerCount: number;
  onSelect: (tab: Tab) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) {
  const { container, indicator } = useSlideIndicator<HTMLDivElement>(active);
  return (
    <div ref={container} role="tablist" aria-label="Trade type" className="seg" data-slide onKeyDown={onKeyDown}>
      <i ref={indicator as RefObject<HTMLElement>} className="slide-bar" aria-hidden="true" />
      {TABS.map((t) => (
        <button
          key={t.id}
          id={`tab-${t.id}`}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={active === t.id ? 0 : -1}
          disabled={!tradable && t.id !== 'offers'}
          className="seg-tab disabled:opacity-40"
          onClick={() => onSelect(t.id)}
        >
          {t.id === 'offers' && offerCount > 0 ? `${t.label} (${offerCount})` : t.label}
        </button>
      ))}
    </div>
  );
}


/** One side of the book: cheapest first, each row a button that selects the offer to buy. */
function BookTable({
  side,
  offers,
  selectedId,
  onSelect,
  me,
  tradable,
}: {
  side: Side;
  offers: OfferInfo[];
  selectedId: number | null;
  onSelect: (offer: OfferInfo) => void;
  me: string | undefined;
  tradable: boolean;
}) {
  const biggest = offers.reduce((m, o) => (o.amount > m ? o.amount : m), 1n);
  const tone = side === 'YES' ? 'bg-yes/10' : 'bg-no/10';
  return (
    <section className="min-w-0" aria-labelledby={`book-${side}`}>
      <div className="flex items-center justify-between px-4 pt-4">
        <h2 id={`book-${side}`} className="text-base font-semibold">
          {side} for sale
        </h2>
        <span className={`pill ${side === 'YES' ? 'pill-yes' : 'pill-no'}`}>{side}</span>
      </div>
      <div className="micro mt-3 grid grid-cols-[1fr_4rem_4rem] gap-2 border-b border-line px-4 pb-2" aria-hidden="true">
        <span>Price (pUSDG)</span>
        <span className="text-right">Chance</span>
        <span className="text-right">Size</span>
      </div>
      {offers.length === 0 ? (
        <p className="hint px-4 py-6">No {side} tokens are for sale.</p>
      ) : (
        <ul>
          {offers.map((offer) => {
            const mine = me !== undefined && offer.maker.toLowerCase() === me.toLowerCase();
            const row = (
              <>
                <span className={`depth ${tone}`} style={{ transform: `scaleX(${Number(offer.amount) / Number(biggest)})` }} aria-hidden="true" />
                <span className="num relative font-semibold">{formatPusdg(offer.price)}</span>
                <span className="num relative text-right text-muted">{percentText(offer.price)}</span>
                <span className="num relative text-right">{mine ? <span className="pill">You</span> : formatTokens(offer.amount)}</span>
              </>
            );
            const rowClass = 'relative grid min-h-[44px] w-full grid-cols-[1fr_4rem_4rem] items-center gap-2 overflow-hidden px-4 text-sm';
            return (
              <li key={offer.id} className="border-b border-line last:border-b-0">
                {mine ? (
                  <div className={rowClass}>{row}</div>
                ) : (
                  <button
                    type="button"
                    className={`${rowClass} text-left transition-colors duration-150 hover:bg-elevated ${selectedId === offer.id ? 'bg-elevated' : ''}`}
                    disabled={!tradable}
                    aria-pressed={selectedId === offer.id}
                    aria-label={`Select ${formatTokens(offer.amount)} ${side} at ${formatPusdg(offer.price)} pUSDG from ${shortAddress(offer.maker)}`}
                    onClick={() => onSelect(offer)}
                  >
                    {row}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Steps({ approved, needed }: { approved: boolean; needed: boolean }) {
  const step = (done: boolean, active: boolean, n: number, label: string) => (
    <li className={`flex items-center gap-2 ${active ? 'text-ink' : done ? 'text-yes-ink' : 'text-muted'}`}>
      <span
        className={`grid h-5 w-5 place-items-center rounded-sm border text-[11px] font-semibold ${
          done ? 'border-yes/50 bg-yes/15' : active ? 'border-brand bg-brand/15' : 'border-line-strong'
        }`}
      >
        {done ? <IconCheck size={12} /> : n}
      </span>
      {label}
    </li>
  );
  return (
    <ol className="flex items-center gap-4 text-xs font-semibold" aria-label="Steps">
      {needed ? step(approved, !approved, 1, 'Approve') : null}
      {step(false, !needed || approved, needed ? 2 : 1, 'Confirm')}
    </ol>
  );
}

function Row({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-muted">{label}</dt>
      <dd className={`num text-right ${strong ? 'font-semibold' : ''}`}>{children}</dd>
    </div>
  );
}

function QuickChips({ values, onPick, label }: { values: string[]; onPick: (v: string) => void; label: string }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={label}>
      {values.map((v) => (
        <button
          key={v}
          type="button"
          className="num inline-flex min-h-[44px] min-w-[56px] items-center justify-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium transition-[background-color,transform] duration-150 hover:bg-elevated active:scale-[0.97] sm:min-h-[36px]"
          onClick={() => onPick(v)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

function Body({ marketId }: { marketId: number }) {
  const { deployment } = useDeployment();
  const write = useWriteState();
  const now = useChainNow();
  const tx = useTx();
  const toasts = useToasts();
  const gap = useGapData();
  const offers = useOffers(marketId);
  const wallet = useWalletData([marketId]);
  const [tab, setTab] = useState<Tab>('buy');
  const [pick, setPick] = useState<number | null>(null);
  const [buyText, setBuyText] = useState('1');
  const [setText, setSetText] = useState('10');
  const [setMode, setSetMode] = useState<'make' | 'return'>('make');
  const [side, setSide] = useState<Side>('YES');
  const [offerAmount, setOfferAmount] = useState('10');
  const [offerPrice, setOfferPrice] = useState('0.12');
  const [sending, setSending] = useState<ReadonlySet<number>>(new Set());

  if (gap.isLoading) return <CardSkeletons count={1} label="Loading market" />;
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
        <h1 className="text-2xl font-semibold">Market not found</h1>
        <p className="mt-2 text-muted">There is no market {marketId} on this network.</p>
        <Link href="/markets" className="btn mt-4">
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
  const me = write.address;

  // An offer leaves the book the moment its owner asks to cancel, and returns on Undo or failure.
  const cancelKey = (id: number) => `cancel:${id}`;
  const hidden = (id: number) => toasts.pending(cancelKey(id)) || sending.has(id);
  const sorted = (offers.data ?? [])
    .filter((o) => !hidden(o.id))
    .sort((a, b) => (a.price < b.price ? -1 : a.price > b.price ? 1 : 0));
  const yesOffers = sorted.filter((o) => o.tokenId === yesId);
  const noOffers = sorted.filter((o) => o.tokenId === yesId + 1n);
  const isMine = (o: OfferInfo) => me !== undefined && o.maker.toLowerCase() === me.toLowerCase();
  const myOffers = sorted.filter(isMine);

  const cancel = (offer: OfferInfo, label: Side) => {
    toasts.later(cancelKey(offer.id), `Offer ${offer.id} cancelled. Your wallet asks next.`, () => {
      setSending((s) => new Set(s).add(offer.id));
      void tx
        .run(`Cancel offer ${offer.id} (${label})`, (send) =>
          send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'cancelOffer', args: [BigInt(offer.id)] }),
        )
        .then((ok) => {
          if (!ok) setSending((s) => new Set([...s].filter((x) => x !== offer.id)));
        });
    });
  };

  // What the buy panel shows: the picked offer, else the cheapest one that is not the wallet's own.
  const buyable = (list: OfferInfo[]) => list.filter((o) => !isMine(o));
  const best = buyable(yesOffers)[0] ?? buyable(noOffers)[0];
  const chosen = sorted.find((o) => o.id === pick && !isMine(o)) ?? best;
  const chosenSide: Side = chosen && chosen.tokenId === yesId ? 'YES' : 'NO';
  const buyQty = parsePositiveInt(buyText);
  const buyValid = chosen !== undefined && buyQty !== null && buyQty <= chosen.amount;
  const split = chosen && buyValid ? fillBreakdown(buyQty, chosen.price, chosen.feeBps) : null;
  const needsApproval = split !== null && allowance !== undefined && allowance < split.cost;

  const setAmount = parsePositiveInt(setText);
  const offerQty = parsePositiveInt(offerAmount);
  const price = parseOfferPrice(offerPrice);
  const held = side === 'YES' ? yesBal : noBal;
  const offerOk = offerQty !== null && price !== null && offerQty <= held;

  const active: Tab = tradable ? tab : 'offers';
  const onTabKey = (event: KeyboardEvent) => {
    if (!tradable || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    const i = TABS.findIndex((t) => t.id === active);
    const next = TABS[(i + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    if (next) {
      setTab(next.id);
      document.getElementById(`tab-${next.id}`)?.focus();
    }
  };

  const status = open ? (tradable ? null : 'Trading closed') : weekend.status === Status.Settled ? 'Settled' : 'Voided';

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="hint flex items-center gap-2">
        <Link href="/markets" className="inline-flex min-h-[44px] items-center underline">
          Markets
        </Link>
        <span aria-hidden="true">/</span>
        <span>{weekend.symbol}</span>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-ink">
          {strikeBps < 0 ? 'Down' : 'Up'} {Math.abs(strikeBps) / 100}% or more
        </span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-8">
          <header>
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill">{weekend.symbol}</span>
              {open && tradable ? <CountdownPill closeTime={weekend.closeTime} now={now} /> : null}
              {status ? <span className={`pill ${weekend.status === Status.Voided ? 'pill-warn' : ''}`}>{status}</span> : null}
            </div>
            <h1 className="mt-4 text-3xl sm:text-4xl">{strikeLabel(strikeBps)}</h1>
            <p className="mt-2 max-w-xl text-muted">
              Friday price <span className="num text-ink">{formatPrice(weekend.refPrice)}</span>. YES pays 1 pUSDG if the first price after
              the weekend is {Math.abs(strikeBps) / 100}% or more {strikeBps < 0 ? 'below' : 'above'} it. Otherwise NO pays 1.
            </p>
            <HistoricalGap symbol={weekend.symbol} strikeBps={strikeBps} className="mt-3" />
            <div className="mt-5">
              <div className="flex items-end justify-between gap-3">
                <p className="micro">Chance of YES (last trade)</p>
                <p className="num text-5xl font-semibold tracking-[-0.03em]">{oddsBps === 0 ? <span className="text-lg text-muted">No odds yet</span> : `${oddsBps / 100}%`}</p>
              </div>
              <div className="mt-2">
                <OddsBar bps={oddsBps} tone={strikeBps < 0 ? 'no' : 'yes'} />
              </div>
            </div>
            {!open ? (
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="font-semibold">
                  {weekend.status === Status.Voided
                    ? 'Every token pays 0.50 pUSDG'
                    : `${formatGap(weekend.gapBps)}: ${yesWon ? 'YES' : 'NO'} paid`}
                </span>
                <Link href="/settled" className="inline-flex min-h-[44px] items-center font-semibold text-brand underline">
                  Go to Settled to redeem
                </Link>
              </p>
            ) : null}
            {open && !tradable && now !== 0 ? (
              <p className="hint mt-4">
                Trading has closed. You can still cancel your offers and take your tokens back.{' '}
                <Link href="/markets" className="inline-flex min-h-[44px] items-center underline">
                  Settle it from Markets.
                </Link>
              </p>
            ) : null}
          </header>

          <div className="card grid divide-y divide-line overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
            <BookTable
              side="YES"
              offers={yesOffers}
              selectedId={chosen && chosenSide === 'YES' ? chosen.id : null}
              onSelect={(o) => {
                setPick(o.id);
                setTab('buy');
              }}
              me={me}
              tradable={tradable}
            />
            <BookTable
              side="NO"
              offers={noOffers}
              selectedId={chosen && chosenSide === 'NO' ? chosen.id : null}
              onSelect={(o) => {
                setPick(o.id);
                setTab('buy');
              }}
              me={me}
              tradable={tradable}
            />
          </div>

          <section className="card" aria-labelledby="position-title">
            <div className="border-b border-line px-4 py-3 sm:px-5">
              <h2 id="position-title" className="text-base">
                Your position and open offers
              </h2>
            </div>
            {write.connected ? (
              <div className="space-y-5 p-4 sm:p-5">
                <dl className="grid grid-cols-3 gap-4">
                  {[
                    ['pUSDG', formatPusdg(wallet.data?.pusdg ?? 0n)],
                    ['YES held', formatTokens(yesBal)],
                    ['NO held', formatTokens(noBal)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="micro">{label}</dt>
                      <dd className="num mt-1 truncate text-lg font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {myOffers.length === 0 ? (
                  <p className="hint">You have no open offers in this market.</p>
                ) : (
                  <ul className="divide-y divide-line border-t border-line">
                    {myOffers.map((offer) => {
                      const offerSide: Side = offer.tokenId === yesId ? 'YES' : 'NO';
                      return (
                        <li key={offer.id} className="flex items-center justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="text-sm">
                              <span className={`font-semibold ${offerSide === 'YES' ? 'text-yes-ink' : 'text-no-ink'}`}>{offerSide}</span>{' '}
                              <span className="num">{formatTokens(offer.amount)}</span> left
                            </p>
                            <p className="hint num">at {formatPusdg(offer.price)} each</p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-quiet shrink-0"
                            disabled={!write.ready}
                            aria-label={`Cancel offer of ${formatTokens(offer.amount)} ${offerSide} and take the tokens back`}
                            onClick={() => cancel(offer, offerSide)}
                          >
                            Cancel
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <p className="hint p-4 sm:p-5">Connect a wallet to see your position and offers.</p>
            )}
          </section>
        </div>

        <aside className="card p-4 sm:p-5 lg:sticky lg:top-24" aria-label="Trade">
          <TicketTabs active={active} tradable={tradable} offerCount={myOffers.length} onSelect={setTab} onKeyDown={onTabKey} />

          <div id={`panel-${active}`} role="tabpanel" aria-labelledby={`tab-${active}`} className="mt-4">
            {active === 'buy' ? (
              chosen ? (
                <div className="space-y-4">
                  <div className="well flex items-center justify-between gap-3 p-3">
                    <div>
                      <p className="hint">Buying</p>
                      <p className="mt-0.5 font-semibold">
                        <span className={chosenSide === 'YES' ? 'text-yes-ink' : 'text-no-ink'}>{chosenSide}</span> at{' '}
                        <span className="num">{formatPusdg(chosen.price)}</span>
                      </p>
                    </div>
                    <p className="hint text-right">
                      <span className="num text-ink">{formatTokens(chosen.amount)}</span> left
                      <br />
                      from <span className="num">{shortAddress(chosen.maker)}</span>
                    </p>
                  </div>
                  <div>
                    <label htmlFor="buy-qty" className="label">
                      Tokens to buy
                    </label>
                    <input
                      id="buy-qty"
                      name="buy-qty"
                      autoComplete="off"
                      spellCheck={false}
                      className="field-big num"
                      inputMode="numeric"
                      value={buyText}
                      onChange={(e) => setBuyText(e.target.value)}
                      aria-invalid={!buyValid}
                      aria-describedby="buy-split"
                    />
                    <QuickChips
                      label="Quick amounts"
                      values={['10', '50', '100', 'Max']}
                      onPick={(v) => setBuyText(v === 'Max' ? chosen.amount.toString() : v)}
                    />
                  </div>
                  <dl id="buy-split" className="divide-y divide-line text-sm">
                    {split ? (
                      <>
                        <Row label="You pay" strong>
                          {formatPusdg(split.cost)} pUSDG
                        </Row>
                        <Row label="Seller gets">{formatPusdg(split.makerReceives)}</Row>
                        <Row label={`${chosen.feeBps / 100}% locked fee (from the seller)`}>{formatPusdg(split.fee)}</Row>
                        {buyQty !== null ? <Row label={`Payout if ${chosenSide}`}>{formatPusdg(buyQty * UNIT)} pUSDG</Row> : null}
                      </>
                    ) : (
                      <p className="hint py-2">Enter a whole number from 1 to {formatTokens(chosen.amount)}.</p>
                    )}
                  </dl>
                  {split && buyQty !== null ? (
                    <PayoffSimulator side={chosenSide} strikeBps={strikeBps} refPrice={weekend.refPrice} contracts={buyQty} price={chosen.price} />
                  ) : null}
                  {split && !split.setsOdds ? <p className="hint">Under 10 pUSDG, so this trade will not change the odds.</p> : null}
                  <Steps needed={needsApproval || (split !== null && allowance === undefined)} approved={!needsApproval} />
                  <PayButton
                    className={`btn btn-block ${chosenSide === 'YES' ? 'btn-yes' : 'btn-no'}`}
                    label={`Buy ${chosenSide}`}
                    required={split?.cost ?? 0n}
                    allowance={allowance}
                    disabled={!write.ready || !tradable || !buyValid}
                    tx={tx}
                    onAction={() =>
                      buyQty !== null &&
                      tx.run(`Buy ${buyQty} ${chosenSide} (market ${marketId})`, (send) =>
                        send({ address: deployment.gapMarket, abi: gapMarketAbi, functionName: 'fillOffer', args: [BigInt(chosen.id), buyQty] }),
                      )
                    }
                  />
                </div>
              ) : (
                <p className="hint py-4">Nothing is for sale yet. Post an offer from Sell, or make a set from Mint / Burn.</p>
              )
            ) : null}

            {active === 'sell' ? (
              <div className="space-y-4">
                <div role="radiogroup" aria-label="Token to sell" className="seg">
                  {(['YES', 'NO'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={side === s}
                      className="seg-tab"
                      onClick={() => setSide(s)}
                    >
                      {s} <span className="num text-xs">({formatTokens(s === 'YES' ? yesBal : noBal)})</span>
                    </button>
                  ))}
                </div>
                <div>
                  <label htmlFor="sell-amount" className="label">
                    Tokens
                  </label>
                  <input
                    id="sell-amount"
                    name="sell-amount"
                    autoComplete="off"
                    spellCheck={false}
                    className="field-big num"
                    inputMode="numeric"
                    value={offerAmount}
                    onChange={(e) => setOfferAmount(e.target.value)}
                    aria-invalid={offerQty === null}
                  />
                  <QuickChips label="Quick amounts" values={['1', '10', '50']} onPick={setOfferAmount} />
                </div>
                <div>
                  <label htmlFor="sell-price" className="label">
                    Price each (pUSDG, above 0 and below 1)
                  </label>
                  <input
                    id="sell-price"
                    name="sell-price"
                    autoComplete="off"
                    spellCheck={false}
                    className="field num"
                    inputMode="decimal"
                    value={offerPrice}
                    onChange={(e) => setOfferPrice(e.target.value)}
                    aria-invalid={price === null}
                  />
                  <QuickChips label="Quick prices" values={['0.05', '0.10', '0.25', '0.50']} onPick={setOfferPrice} />
                </div>
                <dl className="divide-y divide-line text-sm">
                  <Row label="If it all sells">{offerQty !== null && price !== null ? `${formatPusdg(offerQty * price)} pUSDG` : '—'}</Row>
                  {price !== null && side === 'YES' ? <Row label="Shows odds of">{formatOdds(oddsFromPrice(price))}</Row> : null}
                </dl>
                <p className="hint">Your tokens move into the market until someone buys them or you cancel. A fee comes out of the proceeds.</p>
                {offerQty !== null && offerQty > held ? (
                  <p className="hint text-no-ink" role="status">
                    You hold only {formatTokens(held)} {side} tokens.
                  </p>
                ) : null}
                <button
                  type="button"
                  className="btn btn-block"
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
            ) : null}

            {active === 'mint' ? (
              <div className="space-y-4">
                <div role="radiogroup" aria-label="Make or return" className="seg">
                  {(
                    [
                      ['make', 'Make set'],
                      ['return', 'Return set'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={setMode === id}
                      className="seg-tab"
                      onClick={() => setSetMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="hint">One set is one YES and one NO token, and costs 1 pUSDG. Returning a set gives the 1 pUSDG back.</p>
                <div>
                  <label htmlFor="set-amount" className="label">
                    Sets
                  </label>
                  <input
                    id="set-amount"
                    name="set-amount"
                    autoComplete="off"
                    spellCheck={false}
                    className="field-big num"
                    inputMode="numeric"
                    value={setText}
                    onChange={(e) => setSetText(e.target.value)}
                    aria-invalid={setAmount === null}
                  />
                  <QuickChips label="Quick amounts" values={['1', '10', '100']} onPick={setSetText} />
                </div>
                <dl className="divide-y divide-line text-sm">
                  <Row label={setMode === 'make' ? 'Costs' : 'You get back'} strong>
                    {setAmount !== null ? `${formatPusdg(setAmount * UNIT)} pUSDG` : '—'}
                  </Row>
                </dl>
                {setMode === 'make' ? (
                  <>
                    <Steps
                      needed={setAmount !== null && allowance !== undefined && allowance < setAmount * UNIT}
                      approved={!(setAmount !== null && allowance !== undefined && allowance < setAmount * UNIT)}
                    />
                    <PayButton
                      className="btn btn-block"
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
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-block"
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
                )}
              </div>
            ) : null}

            {active === 'offers' ? (
              <p className="hint py-4">
                Trading is closed. Your open offers are under Your position, and Cancel stays on until you have your tokens back.
              </p>
            ) : null}
          </div>

          <div className="mt-4 space-y-2">
            <WalletNotice />
            <TxStatus state={tx.state} />
          </div>
        </aside>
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
