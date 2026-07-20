/**
 * Split README markdown into a condensed "above the fold" block and optional remainder.
 * Prefer splitting at `## Notes`; otherwise keep preamble + first two `##` sections condensed.
 */
export function splitReadmeForCondensedView(markdown: string): {
  condensed: string;
  rest: string;
} {
  const text = markdown.trim();
  if (!text) return { condensed: "", rest: "" };

  const lower = text.toLowerCase();
  const needle = "\n## notes";
  const notesIdx = lower.indexOf(needle);
  if (notesIdx >= 0) {
    const condensed = text.slice(0, notesIdx).trim();
    const rest = text.slice(notesIdx + 1).trim();
    if (!condensed) {
      return { condensed: rest, rest: "" };
    }
    return { condensed, rest };
  }

  const blocks = text.split(/\n(?=## )/);
  if (blocks.length <= 3) {
    return { condensed: text, rest: "" };
  }

  const condensed = blocks.slice(0, 3).join("\n").trim();
  const rest = blocks.slice(3).join("\n").trim();
  return { condensed, rest };
}
