'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Status } from '@/config/abi';
import { chainName } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import { useGapData } from '@/hooks/useGapData';
import { GapCliff } from './GapCliff';
import { MechanismBand } from './MechanismBand';
import { ResearchBand } from './ResearchBand';

/** The live chain, as one line: where the contracts are and how many weekends are open. */
function ChainPill({ onDark }: { onDark?: boolean }) {
  const { chainId, deployment, deployedOn } = useDeployment();
  const { data } = useGapData();
  const open = data ? data.weekends.filter((w) => w.status === Status.Open).length : null;
  const text = deployment
    ? `${chainName(chainId)} · ${open === null ? 'reading weekends' : `${open} ${open === 1 ? 'weekend' : 'weekends'} open`}`
    : deployedOn === null
      ? 'No deployment configured yet'
      : `Switch to ${chainName(deployedOn)} to trade`;
  return (
    <p
      className={`inline-flex min-h-[32px] items-center gap-2 rounded-sm px-3 text-[13px] font-semibold ${
        onDark ? 'border border-line-strong bg-bg text-ink' : 'bg-elevated text-ink'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${deployment ? 'bg-yes' : 'bg-muted'}`} aria-hidden="true" />
      <span className="num">{text}</span>
    </p>
  );
}

export function LandingView() {
  return (
    <div className="relative space-y-24 md:space-y-32">
      {/* The one atmospheric light on the site: a faint cobalt spotlight behind the hero. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[560px]"
        style={{ background: 'radial-gradient(ellipse 70% 60% at 50% 0%, rgba(59,130,246,0.08), transparent 70%)' }}
      />
      <section aria-labelledby="hero-title" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-14">
        <div>
          <h1 id="hero-title" className="text-[40px] leading-[1.04] sm:text-5xl md:text-[52px]">
            Price the weekend gap before Monday opens.
          </h1>
          <p className="mt-6 max-w-[48ch] text-base text-muted sm:text-lg">
            Tokenized stocks trade 24/5, so their oracle goes quiet from Friday&apos;s close to Sunday night while the news does not. Buy or sell
            YES and NO cover on the size of that gap, settled from the first Chainlink round after the close, on an Arbitrum Orbit chain.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/markets" className="btn px-6 sm:min-w-[160px]">
              Start Now <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href="/protect" className="btn btn-quiet px-6">
              Protect a Loan
            </Link>
          </div>
        </div>
        <GapCliff />
      </section>

      <MechanismBand />

      <ResearchBand />

      <section aria-labelledby="close-title" className="rounded-lg border border-line bg-surface px-6 py-12 sm:px-12 sm:py-16">
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="close-title" className="max-w-[18ch] text-3xl sm:text-4xl">
              Open this weekend&apos;s markets.
            </h2>
            <p className="mt-3 max-w-[44ch] text-muted">Play pUSDG on a test network. Nothing here is worth anything, and nothing is real money.</p>
            <div className="mt-6">
              <ChainPill onDark />
            </div>
          </div>
          <Link href="/markets" className="btn w-full md:w-auto md:min-w-[180px]">
            Start Now <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
