import { stripBracketRegistryRefMarkers } from "@web/lib/chat-markdown-registry-refs";

/** Remove assistant citation markers: numeric [1][2], and registry echoes like [chunk:…]. */
export function stripNumericCitationMarkers(text: string): string {
  return stripBracketRegistryRefMarkers(text)
    .replace(/\s*(?:\[\d+\])+\s*/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
