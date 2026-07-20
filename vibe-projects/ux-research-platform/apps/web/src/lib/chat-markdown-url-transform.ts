import { defaultUrlTransform } from "react-markdown";

const UX_CITE_PREFIX = "uxcite:";

/**
 * Pass-through for inline citation pseudo-URLs; otherwise react-markdown's safe default.
 */
export function transformChatMarkdownUrl(url: string): string {
  const u = url.trim();
  if (u.startsWith(UX_CITE_PREFIX)) return u;
  return defaultUrlTransform(url);
}
