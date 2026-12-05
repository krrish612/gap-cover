'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import { Status } from '@/config/abi';
import { chainName } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import { useGapData } from '@/hooks/useGapData';
import { gsap, useGSAP } from '@/lib/motion';
import { ActionsBand } from './ActionsBand';
import { FaqBand } from './FaqBand';
import { GapStage } from './GapStage';
import { ProofBand } from './ProofBand';

/** The live chain, as one plain line: where the contracts are and how many weekends are open. */
function ChainLine() {
  const { chainId, deployment, deployedOn } = useDeployment();
  const { data } = useGapData();
  const open = data ? data.weekends.filter((w) => w.status === Status.Open).length : null;
  const text = deployment
    ? `${chainName(chainId)}: ${open === null ? 'reading weekends' : `${open} ${open === 1 ? 'weekend' : 'weekends'} open now`}`
    : deployedOn === null
      ? 'No deployment configured yet'
      : `Switch to ${chainName(deployedOn)} to trade`;
  return <p className="num text-sm text-muted">{text}</p>;
}

export function LandingView() {
  const copy = useRef<HTMLDivElement>(null);

  // One finite entrance for the hero copy. Everything below the fold stays still until you use it.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-enter]', { autoAlpha: 0, y: 12, duration: 0.6, ease: 'power3.out', stagger: 0.08, delay: 0.05 });
      });
      return () => mm.revert();
    },
    { scope: copy },
  );

  return (
    <div>
      {/* 1. Hero. The page's own top padding is cancelled, so the headline starts right under the header. */}
      <section
        aria-labelledby="hero-title"
        className="-mt-8 grid min-h-[calc(100svh-100px)] items-center gap-8 py-8 md:-mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:py-12"
      >
        <div ref={copy}>
          <h1 data-enter id="hero-title" className="max-w-[14ch] text-[36px] leading-[1.04] tracking-[-0.03em] text-balance sm:text-5xl lg:text-[44px] xl:text-[56px]">
            Price the weekend gap before Monday opens.
          </h1>
          <p data-enter className="mt-4 max-w-[44ch] text-base leading-relaxed text-muted sm:mt-6 sm:text-lg">
            Tokenized stocks trade 24/5, and their price feeds go dark all weekend. Gap Cover lets you trade cover on how far a stock reopens from
            Friday&apos;s close.
          </p>
          <div data-enter className="mt-6 flex flex-row items-center gap-4 sm:mt-8">
            <Link href="/markets" className="btn flex-1 px-6 sm:min-w-[176px] sm:flex-none">
              Get Started <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <a href="#how" className="btn btn-quiet px-6">
              How it works
            </a>
          </div>
        </div>
        <GapStage />
      </section>

      <div className="space-y-24 pt-16 md:space-y-32 md:pt-24">
        <ProofBand />
        <ActionsBand />
        <FaqBand />

        {/* 5. Close: left aligned, one main action. */}
        <section aria-labelledby="close-title" className="border-t border-line pt-16 md:pt-24">
          <div className="grid gap-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-end md:gap-16">
            <div>
              <h2 id="close-title" className="max-w-[16ch] text-4xl leading-[1.04] text-balance sm:text-5xl md:text-[56px]">
                Ready to price the weekend?
              </h2>
              <p className="mt-6 max-w-[44ch] text-muted">Play pUSDG on a test network. Nothing here is worth anything, and nothing is real money.</p>
            </div>
            <div className="flex flex-col items-start gap-6">
              <Link href="/markets" className="btn w-full px-8 sm:w-auto sm:min-w-[192px]">
                Get Started <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <p className="flex flex-wrap gap-x-6 text-sm font-semibold">
                <Link href="/protect" className="btn-link inline-flex min-h-[44px] items-center underline decoration-line-strong hover:decoration-ink">
                  Protect a loan
                </Link>
                <Link href="/settled" className="btn-link inline-flex min-h-[44px] items-center underline decoration-line-strong hover:decoration-ink">
                  Settled weekends
                </Link>
              </p>
              <ChainLine />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
