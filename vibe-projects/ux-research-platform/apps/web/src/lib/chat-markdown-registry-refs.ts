import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { chatSourceStableKey } from "@web/lib/chat-source-stable-key";

/**
 * Maps grounding-style ref keys (`chunk:…`, `observation:…`, …) to 1-based positions in
 * `citationSources` so prose like `[chunk:cuid]` can become the same `uxcite:` links as `[n]`.
 */
export function buildRefKeyToCitationIndex1Based(
  sources: ProjectChatSource[]
): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i]!;
    const idx = i + 1;
    const keys = new Set<string>();
    keys.add(chatSourceStableKey(s.uri, s.fetchUri));
    const gr = s.uri.match(/^grounding:\/\/([^/]+)\/(.+)$/);
    if (gr?.[1] && gr[2]) {
      const t = gr[1].toLowerCase();
      const id = gr[2];
      keys.add(`${t}:${id}`);
      if (t === "chunk") keys.add(`chunk:${id}`);
    }
    for (const k of keys) {
      if (!m.has(k)) m.set(k, idx);
    }
  }
  return m;
}

const BRACKET_REF_RE =
  /\[(chunk|observation|recommendation|code|report):([a-zA-Z0-9_-]+)\]/gi;

/**
 * Turns `[chunk:cuid]` / `[observation:…]` (registry echoes) into invisible `uxcite:` anchors.
 * Unknown refs become empty strings so raw ids do not leak into the rendered answer.
 */
export function replaceBracketRegistryRefsWithCitations(
  segment: string,
  refToCitation1Based: Map<string, number>
): string {
  return segment.replace(BRACKET_REF_RE, (_full, typeRaw: string, idRaw: string) => {
    const type = String(typeRaw).toLowerCase();
    const id = String(idRaw);
    const key = `${type}:${id}`;
    const n = refToCitation1Based.get(key);
    if (n === undefined) return "";
    return `[\u200B](uxcite:${n})`;
  });
}

/** Remove registry-style `[chunk:…]` markers (e.g. for clipboard export). */
export function stripBracketRegistryRefMarkers(text: string): string {
  return text.replace(BRACKET_REF_RE, "");
}
