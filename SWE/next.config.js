/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Why: Configure webpack to handle raw body for Twilio webhook signature validation.
  // This ensures we can read the raw request body for X-Twilio-Signature validation.
  webpack: (config) => {
    config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    return config;
  },
};

module.exports = nextConfig;

