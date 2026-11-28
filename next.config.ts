import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standard Next.js runtime (NOT output: 'export') so middleware and runtime [id] routes work on refresh/deep-link.
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
