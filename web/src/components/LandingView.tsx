'use client';

import { ArrowRight } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRef } from 'react';
import { Status } from '@/config/abi';
import { chainName } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import { useGapData } from '@/hooks/useGapData';
import { gsap, useGSAP } from '@/lib/motion';
import { AboutBand } from './AboutBand';
import { CapabilitiesBand } from './CapabilitiesBand';
import { FaqBand } from './FaqBand';

const HERO_FALLBACK =
  'radial-gradient(ellipse 60% 50% at 70% 45%, rgba(59,130,246,0.2), transparent 70%), radial-gradient(ellipse 40% 30% at 85% 70%, rgba(244,63,94,0.12), transparent 70%), #07090e';

// Raw three, client only: no server render, no hydration to mismatch.
const GapCinema3D = dynamic(() => import('./GapCinema3D'), {
  ssr: false,
  loading: () => <div className="absolute inset-0" style={{ background: HERO_FALLBACK }} aria-hidden="true" />,
});

/** The live chain, as one line: where the contracts are and how many weekends are open. */
function ChainPill() {
  const { chainId, deployment, deployedOn } = useDeployment();
  const { data } = useGapData();
  const open = data ? data.weekends.filter((w) => w.status === Status.Open).length : null;
  const text = deployment
    ? `${chainName(chainId)} · ${open === null ? 'reading weekends' : `${open} ${open === 1 ? 'weekend' : 'weekends'} open`}`
    : deployedOn === null
      ? 'No deployment configured yet'
      : `Switch to ${chainName(deployedOn)} to trade`;
  return (
    <p className="inline-flex min-h-[32px] items-center gap-2 rounded-sm border border-line-strong bg-bg/60 px-3 text-[13px] font-semibold text-ink">
      <span className={`h-1.5 w-1.5 rounded-full ${deployment ? 'bg-yes' : 'bg-muted'}`} aria-hidden="true" />
      <span className="num">{text}</span>
    </p>
  );
}

export function LandingView() {
  const hero = useRef<HTMLElement>(null);
  const copy = useRef<HTMLDivElement>(null);

  // One entrance per container: the copy rises as a short wave. The 3D scene runs its own opening shot.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-enter]', { autoAlpha: 0, y: 16, duration: 0.8, ease: 'power3.out', stagger: { each: 0.09, from: 'start' }, delay: 0.1 });
      });
      return () => mm.revert();
    },
    { scope: copy },
  );

  return (
    <div className="relative">
      {/* Full-bleed hero: breaks out of the page column and up under the header, so there is no dead band above it. */}
      <section
        ref={hero}
        aria-labelledby="hero-title"
        className="relative -mt-8 ml-[calc(50%-50vw)] min-h-[calc(100vh-96px)] w-screen overflow-hidden bg-[#07090e] md:-mt-12"
      >
        <GapCinema3D heroRef={hero} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] hidden lg:block"
          style={{ background: 'linear-gradient(90deg, #07090e 0%, rgba(7,9,14,0.92) 26%, rgba(7,9,14,0.5) 44%, rgba(7,9,14,0) 64%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] lg:hidden"
          style={{ background: 'linear-gradient(180deg, rgba(7,9,14,0.95) 0%, rgba(7,9,14,0.88) 58%, rgba(7,9,14,0.2) 82%, rgba(7,9,14,0) 100%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-24"
          style={{ background: 'linear-gradient(180deg, rgba(8,10,15,0), #080a0f)' }}
        />

        <div className="pointer-events-none relative z-10 mx-auto flex min-h-[inherit] w-full max-w-[1160px] items-center px-4 pb-52 pt-12 sm:px-6 lg:pb-12">
          <div ref={copy} className="pointer-events-auto max-w-[34rem]">
            <p
              data-enter
              className="inline-flex min-h-[32px] items-center gap-2 rounded-full border border-line-strong bg-bg/60 px-3.5 text-[12px] font-semibold tracking-[0.02em] text-muted"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
              24/5 Tokenized Equity Protection · Testnet Prototype
            </p>
            <h1 data-enter id="hero-title" className="mt-5 text-[40px] leading-[1.02] tracking-[-0.035em] text-balance sm:text-5xl md:text-[60px]">
              Price the weekend gap before Monday opens.
            </h1>
            <p data-enter className="mt-5 max-w-[46ch] text-base leading-relaxed text-muted text-pretty sm:text-lg">
              Stock oracles go dark from Friday&apos;s close to Sunday night while the news does not. Trade YES and NO cover on the size of that gap,
              settled on-chain from the first Chainlink round after the close.
            </p>
            <div data-enter className="mt-8 flex flex-row items-center gap-3">
              <Link href="/markets" className="btn flex-1 px-6 sm:min-w-[170px] sm:flex-none">
                Get Started <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#how" className="btn btn-quiet px-5">
                How it works
              </a>
            </div>
          </div>
        </div>
      </section>

      <div className="space-y-24 pt-20 md:space-y-36 md:pt-32">
        <AboutBand />
        <CapabilitiesBand />
        <FaqBand />

        <section
          aria-labelledby="close-title"
          className="relative overflow-hidden rounded-lg border border-line bg-[#07090e] px-6 py-16 sm:px-12 sm:py-24"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(ellipse 60% 80% at 50% 110%, rgba(59,130,246,0.16), transparent 70%)' }}
          />
          <div className="relative flex flex-col items-start gap-8 md:items-center md:text-center">
            <ChainPill />
            <h2 id="close-title" className="max-w-[16ch] text-4xl leading-[1.04] tracking-[-0.03em] text-balance sm:text-5xl md:text-[56px]">
              Ready to price the weekend?
            </h2>
            <p className="max-w-[44ch] text-muted">Play pUSDG on a test network. Nothing here is worth anything, and nothing is real money.</p>
            <Link href="/markets" className="btn px-8 sm:min-w-[190px]">
              Get Started <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold">
              <Link href="/protect" className="btn-link inline-flex min-h-[44px] items-center">
                Protect a Loan
              </Link>
              <Link href="/settled" className="btn-link inline-flex min-h-[44px] items-center">
                Settled Ledger
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
