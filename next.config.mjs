import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Isolated test workers can set NEXT_DIST_DIR to avoid sharing .next/ while
  // two tenants are verified in parallel. Normal builds keep the default.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'placehold.co' },
    ],
  },
};

export default nextConfig;

// Lets `next dev` resolve Cloudflare bindings for local development. The app
// does not use bindings yet, but this keeps local and Worker environments in
// step and is required if R2/D1/DO caching is enabled later. Parallel tenant
// tests set SKIP_OPENNEXT_DEV_INIT because two Miniflare instances contend for
// the same local SQLite state file.
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

if (!process.env.SKIP_OPENNEXT_DEV_INIT) initOpenNextCloudflareForDev();
