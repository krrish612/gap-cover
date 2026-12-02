import { defineChain, type Chain } from 'viem';
import { arbitrumSepolia } from 'viem/chains';

/** Robinhood Chain Testnet: play tokens only. */
export const robinhoodTestnet = defineChain({
  id: 46630,
  name: 'Robinhood Chain Testnet',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com'] } },
  blockExplorers: {
    default: { name: 'Robinhood Chain Explorer', url: 'https://explorer.testnet.chain.robinhood.com' },
  },
  testnet: true,
});

/** A local `anvil` node. `NEXT_PUBLIC_ANVIL_RPC` changes its address. */
export const anvil = defineChain({
  id: 31337,
  name: 'Local Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [process.env.NEXT_PUBLIC_ANVIL_RPC ?? 'http://127.0.0.1:8545'] } },
  testnet: true,
});

/** The only networks the app knows. They are the networks the deploy scripts accept. */
export const supportedChains: readonly [Chain, ...Chain[]] = [robinhoodTestnet, arbitrumSepolia, anvil];

/** Puts `first` at the front, so reads before a wallet connects go to the deployment's chain. */
export function orderChains(first: number | null): readonly [Chain, ...Chain[]] {
  const head = supportedChains.find((chain) => chain.id === first);
  if (!head) return supportedChains;
  return [head, ...supportedChains.filter((chain) => chain.id !== first)];
}

export function chainName(chainId: number): string {
  return supportedChains.find((chain) => chain.id === chainId)?.name ?? `chain ${chainId}`;
}
