import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(root, '..');
const monorepoRoot = path.join(webRoot, '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/demos/ux-research-repository',
  images: { unoptimized: true },
  typescript: {
    ignoreBuildErrors: true,
  },
  transpilePackages: [
    '@ux-platform/synthesis-workflow',
    '@ux-platform/csv-tabular',
    '@ux-platform/transcript-parse',
    '@ux-platform/ai',
  ],
  turbopack: {
    root: monorepoRoot,
  },
};

export default nextConfig;
