/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    // Optional packages that wallet libraries probe for and this app does not use.
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    config.resolve.alias = {
      ...config.resolve.alias,
      // Optional peers of @coinbase/cdp-sdk (x402 payments), pulled in by wagmi's connector
      // bundle through RainbowKit. The app uses only injected and WalletConnect wallets.
      '@x402/core': false,
      '@x402/evm': false,
      '@x402/svm': false,
      '@x402/extensions': false,
      '@react-native-async-storage/async-storage': false,
    };
    return config;
  },
};

export default nextConfig;
