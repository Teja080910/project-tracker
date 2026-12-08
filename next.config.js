/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: { unoptimized: true },
  async rewrites() {
    // The Android TWA verifier requests /.well-known/assetlinks.json.
    // Keep the file in the app router and rewrite the dotted path to it.
    return [
      {
        source: '/.well-known/assetlinks.json',
        destination: '/well-known/assetlinks.json',
      },
    ];
  },
};

module.exports = nextConfig;
