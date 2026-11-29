/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        port: '',
      },
    ],
  },
  // experimental: {
  //   largePageDataBytes: 128 * 1000000
  // }
  // webpack5: true,
  // Node-only modules resolve to an empty stub in browser bundles.
  turbopack: {
    resolveAlias: {
      fs: { browser: './src/lib/shims/empty.js' },
      child_process: { browser: './src/lib/shims/empty.js' },
    },
  },
  webpack: (config) => {
    config.resolve.fallback = { fs: false, child_process: false };

    return config;
  },
};

module.exports = nextConfig;
