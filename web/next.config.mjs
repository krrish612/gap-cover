/** @type {import('next').NextConfig} */
// Safe response headers. The Content-Security-Policy is report-only: wallet libraries load scripts and frames
// from several origins, and Next's inline scripts need a nonce setup this prototype does not have.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Report-only: the browser logs what a policy would block and blocks nothing. Tighten it once the console is quiet.
  {
    key: 'Content-Security-Policy-Report-Only',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data: https:",
      "connect-src 'self' https: wss:",
      "img-src 'self' data: https:",
      'frame-src https:',
      "frame-ancestors 'none'",
    ].join('; '),
  },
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
