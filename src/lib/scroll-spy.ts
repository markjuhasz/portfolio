import {
  PRIMARY_SECTIONS,
  type SectionConfig,
  type SectionId,
} from "@/lib/navigation";

/** Small gap below viewport top — sections should sit near the top when jumped to. */
export const SCROLL_OFFSET = 32;
const VIEWPORT_MARKER_RATIO = 0.35;

export function getScrollTop(): number {
  return (
    window.scrollY ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}

export function getElementTop(el: HTMLElement): number {
  return el.getBoundingClientRect().top + getScrollTop();
}

export function getViewportMarkerY(ratio = VIEWPORT_MARKER_RATIO): number {
  return window.innerHeight * ratio;
}

export function scrollToTarget(targetId: string): boolean {
  const el = document.getElementById(targetId);
  if (!el) return false;

  const top = getElementTop(el) - SCROLL_OFFSET;
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  return true;
}

/** Element that occupies the marker line, else the nearest one above it. */
export function getActiveAtViewportMarker(
  orderedIds: string[],
  markerRatio = VIEWPORT_MARKER_RATIO,
): string | null {
  const markerY = getViewportMarkerY(markerRatio);
  let lastAbove: string | null = null;

  for (const id of orderedIds) {
    const el = document.getElementById(id);
    if (!el) continue;

    const rect = el.getBoundingClientRect();
    if (rect.top <= markerY && rect.bottom >= markerY) {
      return id;
    }
    if (rect.top <= markerY) {
      lastAbove = id;
    }
  }

  return lastAbove ?? orderedIds[0] ?? null;
}

/** Primary section occupying the viewport marker. */
export function getActivePrimarySectionId(): SectionId {
  const activeId = getActiveAtViewportMarker(PRIMARY_SECTIONS.map((s) => s.id));
  return (PRIMARY_SECTIONS.find((s) => s.id === activeId)?.id ??
    PRIMARY_SECTIONS[0].id) as SectionId;
}

/** Secondary item occupying the viewport marker within the current section. */
export function getActiveSecondaryId(section: SectionConfig): string | null {
  if (!section.secondary.length) return null;

  const orderedTargetIds = section.secondary.map((item) =>
    item.href.startsWith("#") ? item.href.slice(1) : item.href,
  );
  const activeTargetId = getActiveAtViewportMarker(orderedTargetIds);
  if (!activeTargetId) return null;

  return (
    section.secondary.find((item) => {
      const targetId = item.href.startsWith("#") ? item.href.slice(1) : item.href;
      return targetId === activeTargetId;
    })?.id ?? null
  );
}

export function getSidebarActiveState(): {
  primary: SectionId;
  secondary: string | null;
} {
  const primary = getActivePrimarySectionId();
  const section =
    PRIMARY_SECTIONS.find((s) => s.id === primary) ?? PRIMARY_SECTIONS[0];
  const secondary = getActiveSecondaryId(section);
  return { primary, secondary };
}

/** Last target in document order whose top has passed the reading line. */
export function getActiveAmongOrderedTargets(
  orderedIds: string[],
  offset = SCROLL_OFFSET,
): string | null {
  const markerRatio = Math.max(offset / Math.max(window.innerHeight, 1), VIEWPORT_MARKER_RATIO);
  return getActiveAtViewportMarker(orderedIds, markerRatio);
}

export function collectNavTargetIds(
  sections: { id: string; secondary: { href: string }[] }[],
): string[] {
  const ids: string[] = [];
  for (const section of sections) {
    ids.push(section.id);
    for (const item of section.secondary) {
      const id = item.href.startsWith("#") ? item.href.slice(1) : item.href;
      ids.push(id);
    }
  }
  return ids;
}
