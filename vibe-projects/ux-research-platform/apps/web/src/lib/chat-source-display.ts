import type { ProjectChatSource } from "@web/components/project-chat-sources-context";

export function extractSessionTitleFromSourceLabel(
  label: string,
  titleFallback: string | null | undefined,
  _sourceType?: string
): string {
  const trimmed = label.trim();
  const m = trimmed.match(/^(.+?),\s*(?:Chunk|Quote)\s/i);
  if (m?.[1]) return m[1].trim();
  const comma = trimmed.indexOf(", ");
  if (comma > 0) {
    const rest = trimmed.slice(comma + 2);
    if (/^(?:Chunk|Quote)\s/i.test(rest)) return trimmed.slice(0, comma).trim();
  }
  if (titleFallback?.trim()) return titleFallback.trim();
  return trimmed;
}

/** Inline pill: max 8 characters, no ellipsis (matches reference UI). */
export function truncateSessionTitleForPill(title: string, maxChars = 8): string {
  const t = title.trim();
  if (t.length <= maxChars) return t;
  return t.slice(0, maxChars);
}

function formatIsoDateOnly(iso: string): string | null {
  const s = iso.trim();
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    const day = s.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * First line in list / hover: date and/or participant (minimal meta).
 */
export function formatSourceMetaLine(s: ProjectChatSource): string {
  const parts: string[] = [];
  const cap = s.sourceMeta?.capturedAt?.trim();
  if (cap) {
    const d = formatIsoDateOnly(cap);
    if (d) parts.push(d);
  }
  const pid = s.sourceMeta?.participantId?.trim();
  if (pid) parts.push(pid.length > 24 ? `${pid.slice(0, 21)}…` : pid);
  if (parts.length > 0) return parts.join(" — ");
  return "Evidence";
}

/** Session title for bold second line in list / hover. */
export function formatSourceSessionTitleLine(s: ProjectChatSource): string {
  return extractSessionTitleFromSourceLabel(s.label, s.title, undefined).trim() || s.label.trim();
}

/** Primary pill text: truncated session title + optional ` +n` for additional cited sources. */
export function formatInlineCitationPillLabel(
  primary: ProjectChatSource,
  additionalCount: number
): string {
  const session = formatSourceSessionTitleLine(primary);
  const head = truncateSessionTitleForPill(session, 8);
  if (additionalCount > 0) return `${head} +${additionalCount}`;
  return head;
}
