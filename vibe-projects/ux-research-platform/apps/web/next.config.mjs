import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function isValidEnvKeyName(key) {
  if (key.length === 0) return false;
  const a = key.charCodeAt(0);
  const firstOk =
    (a >= 65 && a <= 90) || (a >= 97 && a <= 122) || a === 95;
  if (!firstOk) return false;
  for (let i = 1; i < key.length; i++) {
    const c = key.charCodeAt(i);
    if (
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 95
    ) {
      continue;
    }
    return false;
  }
  return true;
}

/**
 * Next only loads `apps/web/.env*` by default. This repo keeps `LM_SERVER_*`, DB, etc. in the
 * monorepo root `.env` (same file `env-cmd` uses for the worker). Without this, server routes
 * like `GET /api/v1/llm/models` never see `LM_SERVER_BASE_URL` and Ollama discovery is skipped.
 * Does not override variables already set (CI / `env-cmd` / `apps/web/.env`).
 */
function mergeMonorepoRootEnvFiles() {
  for (const name of [".env", ".env.local"]) {
    const abs = resolve(__dirname, "..", "..", name);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, "utf8");
    for (let line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const unexported = trimmed.startsWith("export ")
        ? trimmed.slice(7).trim()
        : trimmed;
      const eq = unexported.indexOf("=");
      if (eq <= 0) continue;
      const key = unexported.slice(0, eq).trim();
      if (!isValidEnvKeyName(key)) continue;
      if (key in process.env) continue;
      let val = unexported.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

mergeMonorepoRootEnvFiles();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@ux-platform/synthesis-workflow",
    "@ux-platform/csv-tabular",
    "@ux-platform/transcript-parse"
  ],
  async redirects() {
    return [
      {
        source: "/spaces/:spaceId/projects/:projectId/workbench/pro",
        destination:
          "/spaces/:spaceId/projects/:projectId/synthesis/workbench-pro",
        permanent: false
      },
      {
        source:
          "/spaces/:spaceId/projects/:projectId/insights/journey-steps",
        destination:
          "/spaces/:spaceId/projects/:projectId/library/journey-maps",
        permanent: false
      },
      {
        source: "/spaces/:spaceId/projects/:projectId/insights/:path*",
        destination:
          "/spaces/:spaceId/projects/:projectId/observations",
        permanent: false
      }
    ];
  }
};

export default nextConfig;

