import { connectorsForWallets } from '@rainbow-me/rainbowkit';
import { injectedWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { createConfig, http } from 'wagmi';
import { orderChains } from './chains';
import { deploymentChainId } from './deployments';

/** Optional. Without it only browser wallets (injected) are offered, and nothing crashes. */
const projectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? '';
export const walletConnectEnabled = projectId.length > 0;

const connectors = connectorsForWallets(
  [
    {
      groupName: 'Wallets',
      wallets: walletConnectEnabled ? [injectedWallet, walletConnectWallet] : [injectedWallet],
    },
  ],
  { appName: 'Gap Cover', projectId: walletConnectEnabled ? projectId : 'not-set' },
);

export const wagmiConfig = createConfig({
  chains: orderChains(deploymentChainId),
  connectors,
  // Batching puts a page's many small reads into one request, and needs no multicall contract.
  transports: {
    46630: http(undefined, { batch: true }),
    421614: http(undefined, { batch: true }),
    31337: http(undefined, { batch: true }),
  },
  ssr: true,
});
