'use client';

import { chainName } from '@/config/chains';
import { useDeployment } from '@/hooks/useDeployment';

/** A 32px utility strip on every page. Nothing here is worth anything. */
export function PlayMoneyBanner() {
  const { deployedOn, chainId } = useDeployment();
  const network = deployedOn !== null ? chainName(deployedOn) : chainName(chainId);
  return (
    <div role="note" aria-label="Play money notice" className="border-b border-t-2 border-b-warn/20 border-t-warn bg-warn-soft text-warn">
      <div className="mx-auto flex h-8 max-w-[1160px] items-center justify-between gap-3 px-4 text-[12px] font-medium sm:px-6">
        <p className="min-w-0 truncate">
          Testnet Prototype <span aria-hidden="true">·</span> Play pUSDG only <span aria-hidden="true">·</span> Not real money
        </p>
        <p className="flex shrink-0 items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
          <span className="num hidden sm:inline">{network}</span>
          <span className="sr-only sm:hidden">{network}</span>
        </p>
      </div>
    </div>
  );
}
