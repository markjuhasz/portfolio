import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const parent = path.join(root, '..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/demos/recipe-app',
  images: { unoptimized: true },
  turbopack: {
    root: parent,
  },
};

export default nextConfig;
