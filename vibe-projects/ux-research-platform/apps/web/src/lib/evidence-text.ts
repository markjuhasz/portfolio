/**
 * Remove internal evidence markers like `[cmn3abc…]` (cuid-style ids) from text shown in the UI.
 * Repeats until stable so multi-line blobs with several markers are cleaned.
 */
const BRACKETED_INTERNAL_ID = /\[[A-Za-z][A-Za-z0-9]{9,}\]\s*/g;

export function cleanEvidenceSurfaceText(input: string): string {
  let text = (input ?? "").replace(/\r\n/g, "\n").trim();
  let prev = "";
  while (prev !== text) {
    prev = text;
    text = text.replace(BRACKETED_INTERNAL_ID, "");
  }
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  // Unwrap full-string quotes after removing id tokens.
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("“") && text.endsWith("”"))
  ) {
    text = text.slice(1, -1).trim();
  }
  return text;
}
