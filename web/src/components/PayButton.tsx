'use client';

import { erc20Abi } from '@/config/abi';
import { useDeployment } from '@/hooks/useDeployment';
import type { useTx } from '@/hooks/useTx';
import { formatPusdg } from '@/lib/format';

interface Props {
  label: string;
  /** pUSDG base units the action will take; 0 for none. */
  required: bigint;
  /** The market's current allowance, if known. */
  allowance: bigint | undefined;
  disabled: boolean;
  tx: ReturnType<typeof useTx>;
  onAction: () => void;
  className?: string;
}

/** An action that spends pUSDG: asks for approval first when the allowance is too small. */
export function PayButton({ label, required, allowance, disabled, tx, onAction, className = 'btn' }: Props) {
  const { deployment } = useDeployment();
  const needsApproval = required > 0n && allowance !== undefined && allowance < required;
  if (needsApproval && deployment) {
    return (
      <button
        type="button"
        className={className}
        disabled={disabled || tx.busy}
        onClick={() =>
          tx.run(`Approve ${formatPusdg(required)} pUSDG`, (send) =>
            send({ address: deployment.collateral, abi: erc20Abi, functionName: 'approve', args: [deployment.gapMarket, required] }),
          )
        }
      >
        Approve {formatPusdg(required)} pUSDG
      </button>
    );
  }
  return (
    <button type="button" className={className} disabled={disabled || tx.busy} onClick={onAction}>
      {label}
    </button>
  );
}
