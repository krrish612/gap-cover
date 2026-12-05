'use client';

import '@rainbow-me/rainbowkit/styles.css';
import { RainbowKitProvider, lightTheme } from '@rainbow-me/rainbowkit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { ToastProvider } from '@/components/Toasts';
import { wagmiConfig } from '@/config/wagmi';

export function Providers({ children }: { children: ReactNode }) {
  // Stale-while-revalidate: show what we have at once, refresh behind it, keep it for 10 minutes.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 2_000, gcTime: 600_000, retry: 1, refetchOnWindowFocus: true } },
      }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          theme={lightTheme({ accentColor: '#0e0f12', accentColorForeground: '#ffffff', borderRadius: 'small', overlayBlur: 'none' })}
          modalSize="compact"
        >
          <ToastProvider>{children}</ToastProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
