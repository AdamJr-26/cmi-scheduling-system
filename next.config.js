/**
 * Offline (PWA) build: a static site with no server. The data-access code
 * that used to talk to MongoDB runs in the browser instead: 'mongoose' and
 * its paginate plugins are swapped for an IndexedDB + mingo stand-in
 * (src/offline/), and fetch('/api/...') is answered by src/offline/api-router.js.
 */
const OFFLINE_ALIASES = {
  mongoose: './src/offline/mongoose-shim.js',
  'mongoose-paginate-v2': './src/offline/paginate-shim.js',
  'mongoose-aggregate-paginate-v2': './src/offline/paginate-shim.js',
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // the release number, shown in the app and written into backup files
  env: { APP_VERSION: require('./package.json').version },
  output: 'export',
  images: { unoptimized: true },
  turbopack: {
    resolveAlias: {
      ...OFFLINE_ALIASES,
      fs: { browser: './src/lib/shims/empty.js' },
      child_process: { browser: './src/lib/shims/empty.js' },
    },
  },
  webpack: (config) => {
    const path = require('path');
    config.resolve.alias = {
      ...config.resolve.alias,
      ...Object.fromEntries(Object.entries(OFFLINE_ALIASES).map(([k, v]) => [k, path.resolve(__dirname, v)])),
    };
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, child_process: false };
    return config;
  },
};

module.exports = nextConfig;
