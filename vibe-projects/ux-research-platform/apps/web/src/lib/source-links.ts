/**
 * Typed deep links from research entities to dashboard routes.
 * Single source of truth for interview / feedback session / chunk / highlight / observation / theme / recommendation / participant URLs.
 */

export type SourceRef =
  | { kind: "interview"; id: string; label?: string }
  | { kind: "feedback"; id: string; label?: string }
  | { kind: "chunk"; id: string; label?: string }
  | { kind: "highlight"; id: string; interviewId?: string; feedbackItemId?: string; label?: string }
  | { kind: "observation"; id: string; label?: string }
  | { kind: "theme"; id: string; label?: string }
  | { kind: "recommendation"; id: string; label?: string }
  | { kind: "participant"; id: string; label?: string };

export function projectBasePath(spaceId: string, projectId: string): string {
  return `/spaces/${spaceId}/projects/${projectId}`;
}

/**
 * Resolve a dashboard href for a source reference.
 * Returns null when required ids are missing (e.g. highlight without interviewId or feedbackItemId).
 */
export function sourceHref(
  spaceId: string,
  projectId: string,
  ref: SourceRef
): string | null {
  const base = projectBasePath(spaceId, projectId);
  switch (ref.kind) {
    case "interview":
      return ref.id.trim() ? `${base}/interviews/${ref.id.trim()}` : null;
    case "feedback":
      return ref.id.trim() ? `${base}/evidence/feedback/${ref.id.trim()}` : null;
    case "chunk":
      return ref.id.trim() ? `${base}/processing/coding/chunks/${ref.id.trim()}` : null;
    case "highlight": {
      const hid = ref.id.trim();
      const iid = ref.interviewId?.trim();
      const fid = ref.feedbackItemId?.trim();
      if (!hid) return null;
      if (iid) return `${base}/interviews/${iid}#highlight-${hid}`;
      if (fid) return `${base}/evidence/feedback/${fid}#highlight-${hid}`;
      return null;
    }
    case "observation":
      return ref.id.trim() ? `${base}/observations/${ref.id.trim()}` : null;
    case "theme":
      return ref.id.trim() ? `${base}/themes/${ref.id.trim()}` : null;
    case "recommendation":
      return ref.id.trim() ? `${base}/outcomes/recommendations/${ref.id.trim()}` : null;
    case "participant":
      return ref.id.trim() ? `${base}/participants/${ref.id.trim()}` : null;
    default:
      return null;
  }
}

export function highlightToSourceRef(h: {
  id: string;
  interviewId?: string | null;
  feedbackItemId?: string | null;
  label?: string | null;
}): SourceRef | null {
  if (!h.id?.trim()) return null;
  return {
    kind: "highlight",
    id: h.id.trim(),
    interviewId: h.interviewId?.trim() ?? undefined,
    feedbackItemId: h.feedbackItemId?.trim() ?? undefined,
    label: h.label?.trim() ?? undefined
  };
}

export function chunkToSourceRef(c: {
  id: string;
  label?: string | null;
}): SourceRef | null {
  if (!c.id?.trim()) return null;
  return {
    kind: "chunk",
    id: c.id.trim(),
    label: c.label?.trim() ?? undefined
  };
}

/**
 * Map polymorphic EvidenceLink-style entity types to SourceRef when navigable.
 */
export function entityTypeIdToSourceRef(
  entityType: string | null | undefined,
  entityId: string | null | undefined
): SourceRef | null {
  if (!entityType?.trim() || !entityId?.trim()) return null;
  const t = entityType.trim().toLowerCase();
  const id = entityId.trim();
  switch (t) {
    case "interview":
      return { kind: "interview", id };
    case "feedback-item":
    case "feedbackitem":
    case "feedback":
      return { kind: "feedback", id };
    case "participant":
      return { kind: "participant", id };
    case "observation":
      return { kind: "observation", id };
    case "theme":
      return { kind: "theme", id };
    case "recommendation":
      return { kind: "recommendation", id };
    case "highlight":
      return { kind: "highlight", id, interviewId: undefined };
    case "analysis-chunk":
      return { kind: "chunk", id };
    default:
      return null;
  }
}

/** Default accessible label fragment for aria-label / title. */
export function sourceRefAriaLabel(ref: SourceRef): string {
  switch (ref.kind) {
    case "interview":
      return ref.label?.trim() || "Open interview";
    case "feedback":
      return ref.label?.trim() || "Open feedback session";
    case "chunk":
      return ref.label?.trim() || "Open source chunk";
    case "highlight":
      return (
        ref.label?.trim() ||
        (ref.feedbackItemId ? "Open highlight in feedback session" : "Open highlight in interview")
      );
    case "observation":
      return ref.label?.trim() || "Open observation";
    case "theme":
      return ref.label?.trim() || "Open theme";
    case "recommendation":
      return ref.label?.trim() || "Open recommendation";
    case "participant":
      return ref.label?.trim() || "Open participant";
    default:
      return "Open source";
  }
}
