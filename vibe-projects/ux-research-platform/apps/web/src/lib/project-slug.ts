/**
 * Project URL slug rules (WHA-16):
 *
 * - **Scope:** Uniqueness is enforced per organization in the API layer (no DB unique index on slug today).
 * - **Input:** Name or optional override string is trimmed, Unicode **NFKC**-normalized, then **NFD** with combining marks stripped (Latin accents fold to ASCII).
 * - **Output:** Lowercase `[a-z0-9]` segments joined by single `-`; leading/trailing hyphens removed; collapse runs of hyphens.
 * - **Empty result:** After normalization (e.g. only punctuation or emoji), falls back to **`project`**.
 * - **Length:** Truncated to **80** characters, preferring a cut at a hyphen so words are not split mid-token when possible.
 * - **Collisions:** Callers use {@link allocateProjectSlug} with existing slugs for the org to append `-2`, `-3`, …
 */

const MAX_SLUG_LEN = 80;
const EMPTY_FALLBACK = "project";

/**
 * Produce a URL-safe slug segment from arbitrary user text (project name or override).
 */
export function slugFromName(raw: string): string {
  const trimmed = raw.normalize("NFKC").trim();
  const folded = trimmed
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");

  let base = folded.length > 0 ? folded : EMPTY_FALLBACK;
  base = truncateSlug(base, MAX_SLUG_LEN);
  return base.length > 0 ? base : EMPTY_FALLBACK;
}

function truncateSlug(s: string, max: number): string {
  if (s.length <= max) {
    return s;
  }
  let cut = s.slice(0, max);
  const lastHyphen = cut.lastIndexOf("-");
  if (lastHyphen > max * 0.5) {
    cut = cut.slice(0, lastHyphen);
  }
  return cut.replace(/-+$/g, "") || s.slice(0, max);
}

/**
 * Return `base` if unused, else `base-2`, `base-3`, … against `taken` (case-sensitive; stored slugs are lowercase).
 */
export function allocateProjectSlug(base: string, taken: Set<string> | Iterable<string>): string {
  const set = taken instanceof Set ? taken : new Set(taken);
  if (!set.has(base)) {
    return base;
  }
  let n = 2;
  while (n <= 10_000) {
    const suffix = `-${n}`;
    let prefix = base.replace(/-+$/g, "");
    if (prefix.length + suffix.length > MAX_SLUG_LEN) {
      prefix = prefix.slice(0, MAX_SLUG_LEN - suffix.length).replace(/-+$/g, "");
    }
    const candidate = `${prefix || EMPTY_FALLBACK}${suffix}`;
    if (!set.has(candidate)) {
      return candidate;
    }
    n += 1;
  }
  throw new Error("Could not allocate a unique project slug");
}
