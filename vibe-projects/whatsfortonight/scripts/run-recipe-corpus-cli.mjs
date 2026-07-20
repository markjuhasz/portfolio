/**
 * Runs recipe corpus scripts without `tsx` path-alias resolution (breaks on Windows with
 * ERR_INVALID_URL_SCHEME). Bundles local code with esbuild (resolves `@/` → repo root), keeps
 * node_modules external, then executes with Node.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

/** Resolve `@/…` to an existing file under repo root (TypeScript / JS). */
function resolveAtRoot(importPath) {
  const rel = importPath.startsWith('@/') ? importPath.slice(2) : importPath;
  const base = path.join(root, rel);
  const tryExtensions = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs'];
  for (const ext of tryExtensions) {
    const file = base + ext;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  try {
    if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  } catch {
    /* ignore */
  }
  if (fs.existsSync(base) && fs.statSync(base).isDirectory()) {
    for (const ext of tryExtensions) {
      const idx = path.join(base, `index${ext}`);
      if (fs.existsSync(idx)) return idx;
    }
  }
  return path.join(root, `${rel}.ts`);
}

const SCRIPTS = {
  'seed-external-facets': 'seed-external-facets.ts',
  'backfill-facet-ingredients': 'backfill-facet-ingredients.ts',
  'import-recipe-corpus': 'import-recipe-corpus.ts',
  'backfill-recipe-nutrition': 'backfill-recipe-nutrition.ts',
};

const name = process.argv[2];
if (!name || !SCRIPTS[name]) {
  console.error(
    'Usage: node scripts/run-recipe-corpus-cli.mjs <seed-external-facets|backfill-facet-ingredients|import-recipe-corpus|backfill-recipe-nutrition> [script args...]'
  );
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const depNames = [
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.peerDependencies || {}),
];

const entry = path.join(__dirname, SCRIPTS[name]);
const outDir = path.join(__dirname, '.recipe-corpus-cache');
const outfile = path.join(outDir, `${name}.mjs`);

await fs.promises.mkdir(outDir, { recursive: true });

await esbuild.build({
  absWorkingDir: root,
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: 'linked',
  logLevel: 'warning',
  packages: 'external',
  external: depNames,
  plugins: [
    {
      name: 'at-alias',
      setup(build) {
        build.onResolve({ filter: /^@\// }, (args) => ({
          path: resolveAtRoot(args.path),
        }));
      },
    },
  ],
});

const passArgs = process.argv.slice(3);
const result = spawnSync(process.execPath, [outfile, ...passArgs], {
  stdio: 'inherit',
  cwd: root,
  env: process.env,
});

process.exit(result.status ?? 1);
