import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standard Next.js runtime (NOT output: 'export') so middleware and runtime [id] routes work on refresh/deep-link.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
