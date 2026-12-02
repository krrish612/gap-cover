'use client';

import { chainName } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';
import { IconAlert } from './icons';

/** Shown on every page. Nothing here is worth anything. */
export function PlayMoneyBanner() {
  const { deployedOn, chainId } = useDeployment();
  const network = deployedOn !== null ? chainName(deployedOn) : chainName(chainId);
  return (
    <div role="note" aria-label="Play money notice" className="border-b border-warn/25 bg-warn/10 text-warn">
      <div className="mx-auto flex min-h-[36px] max-w-6xl items-center gap-2 px-4 py-1.5 text-[13px] font-medium sm:px-6">
        <IconAlert size={15} />
        <p className="min-w-0 flex-1 leading-snug">
          Play money. Testnet only. These tokens are for practice and are worth nothing.
        </p>
        <span className="pill pill-warn hidden sm:inline-flex">{network}</span>
      </div>
    </div>
  );
}
