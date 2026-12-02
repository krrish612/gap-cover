/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Optional wallet packages that RainbowKit and wagmi try to load; not needed in the browser.
  webpack: (config) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    config.resolve.fallback = { ...config.resolve.fallback, '@react-native-async-storage/async-storage': false };
    return config;
  },
};

export default nextConfig;
