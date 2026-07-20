import { entityTypeIdToSourceRef, projectBasePath, sourceHref } from "@web/lib/source-links";

/**
 * Resolve deep links for ProjectActivity rows and similar (entityType + entityId).
 * Returns null when the type is unknown or ids are missing — caller renders plain text.
 */
export function projectActivityEntityHref(
  spaceId: string,
  projectId: string,
  entityType: string | null | undefined,
  entityId: string | null | undefined
): string | null {
  if (!entityType?.trim() || !entityId?.trim()) return null;
  const t = entityType.trim().toLowerCase();
  const id = entityId.trim();
  const base = projectBasePath(spaceId, projectId);

  switch (t) {
    case "roadmap-item":
    case "roadmapitem":
      return `${base}/outcomes/recommendations`;
    case "code":
      return `${base}/processing/codebook`;
    default: {
      const ref = entityTypeIdToSourceRef(entityType, entityId);
      if (!ref) return null;
      return sourceHref(spaceId, projectId, ref);
    }
  }
}

/** Compact navigation targets for README “where we are in the app” (project-scoped). */
export function projectReadmeHubLinks(spaceId: string, projectId: string): {
  href: string;
  label: string;
}[] {
  const base = `/spaces/${spaceId}/projects/${projectId}`;
  return [
    { href: base, label: "Overview" },
    { href: `${base}/interviews`, label: "Interviews" },
    { href: `${base}/processing/coding`, label: "Coding" },
    { href: `${base}/processing/codebook`, label: "Codebook" },
    { href: `${base}/project-map`, label: "Project map" },
    { href: `${base}/outcomes/synthesis`, label: "Synthesis" }
  ];
}
