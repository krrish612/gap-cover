/** @type {import('next').NextConfig} */
// Safe response headers. No Content-Security-Policy: wallet libraries load scripts and frames
// from several origins, and Next's inline scripts need a nonce setup this prototype does not have.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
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
