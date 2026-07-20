/**
 * Shared helpers for stripping fences and parsing JSON from model output.
 */

export function stripJsonFences(raw: string): string {
  return raw
    .replace(/^```json?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export function parseJsonLoose<T>(raw: string): { ok: true; value: T } | { ok: false; error: string } {
  const cleaned = stripJsonFences(raw);
  try {
    return { ok: true, value: JSON.parse(cleaned) as T };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const brace = cleaned.indexOf("{");
    const bracket = cleaned.indexOf("[");
    const start =
      brace >= 0 && bracket >= 0
        ? Math.min(brace, bracket)
        : brace >= 0
          ? brace
          : bracket;
    if (start >= 0) {
      try {
        return { ok: true, value: JSON.parse(cleaned.slice(start)) as T };
      } catch {
        /* fall through */
      }
    }
    return { ok: false, error: msg };
  }
}

/** Same as `parseJsonLoose`, but logs a warning when parsing fails (task label for telemetry). */
export function parseJsonLooseLogged<T>(
  raw: string,
  taskLabel: string
): { ok: true; value: T } | { ok: false; error: string } {
  const r = parseJsonLoose<T>(raw);
  if (!r.ok) {
    console.warn(`[json-llm] parse_failed task=${taskLabel}`, r.error);
  }
  return r;
}
