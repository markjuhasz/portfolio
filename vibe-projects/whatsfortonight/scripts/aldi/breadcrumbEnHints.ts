/**
 * Script-local breadcrumb → English hints (same TSV as lib/ingestion/retailer-product-match-text).
 * Uses process.cwd() so tsx on Windows does not rely on import.meta.url / path aliases.
 * Run scripts from repo root.
 *
 * (File name avoids hyphens: tsx + path aliases on Windows.)
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

let mapCache: Record<string, string> | null = null;

function loadMap(): Record<string, string> {
  if (mapCache) return mapCache;
  const path = resolve(process.cwd(), 'data', 'retailer-breadcrumb-en.tsv');
  const raw = readFileSync(path, 'utf8');
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const tab = line.indexOf('\t');
    if (tab === -1) continue;
    const hu = line.slice(0, tab).trimEnd();
    const en = line.slice(tab + 1).trim();
    if (hu) map[hu] = en;
  }
  mapCache = map;
  return map;
}

function labelsFromJson(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.map((x) => String(x).trim()).filter(Boolean);
}

export function englishHintsFromBreadcrumbsJson(
  breadcrumbsJson: unknown
): string[] {
  const map = loadMap();
  const labels = labelsFromJson(breadcrumbsJson);
  const out: string[] = [];
  for (const lab of labels) {
    const en = map[lab];
    if (en?.trim()) out.push(en.trim());
  }
  return out;
}
