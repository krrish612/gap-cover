import type { Address } from 'viem';
import raw from './deployments.json';

export interface Deployment {
  chainId: number;
  gapMarket: Address;
  collateral: Address;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function address(value: unknown): Address | null {
  return typeof value === 'string' && ADDRESS.test(value) ? (value as Address) : null;
}

/**
 * Reads the file `Deploy.s.sol` writes on `--broadcast`. The committed placeholder
 * (`{"chainId": 0}`) and anything malformed give null, which the app shows as "not deployed".
 */
export function parseDeployment(value: unknown): Deployment | null {
  if (typeof value !== 'object' || value === null) return null;
  const file = value as Record<string, unknown>;
  const gapMarket = address(file.gapMarket);
  const collateral = address(file.collateral);
  const chainId = file.chainId;
  if (typeof chainId !== 'number' || !Number.isInteger(chainId) || chainId <= 0) return null;
  if (!gapMarket || !collateral) return null;
  return { chainId, gapMarket, collateral };
}

const deployed = parseDeployment(raw);

/** The deployment, only if it is on `chainId`. */
export function getDeployment(chainId: number): Deployment | null {
  return deployed && deployed.chainId === chainId ? deployed : null;
}

/** The chain the file was deployed to, or null before the first deployment. */
export const deploymentChainId: number | null = deployed?.chainId ?? null;
