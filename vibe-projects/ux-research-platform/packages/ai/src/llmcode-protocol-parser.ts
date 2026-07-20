/**
 * Deterministic line protocol for LLMCode batch assignments (fallback when JSON is flaky).
 *
 * Format:
 * BEGIN_ASSIGNMENTS
 * chunk=0|Usability issue|0.82
 * chunk=0|Navigation confusion|0.74
 * chunk=1|Pricing concern|null
 * END_ASSIGNMENTS
 *
 * Pipe `|` in code text is forbidden; labels come from an allowed list in the prompt.
 */

export type LlmcodeProtocolRow = {
  chunkIndex: number;
  label: string;
  confidence: number | null;
};

export function parseLlmcodeAssignmentsProtocol(raw: string): LlmcodeProtocolRow[] | null {
  const start = raw.indexOf("BEGIN_ASSIGNMENTS");
  const end = raw.indexOf("END_ASSIGNMENTS");
  if (start === -1 || end === -1 || end <= start) return null;
  const block = raw.slice(start + "BEGIN_ASSIGNMENTS".length, end);
  const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows: LlmcodeProtocolRow[] = [];
  const lineRe = /^chunk=(\d+)\|([^|]*)\|(null|[\d.]+)$/i;
  for (const line of lines) {
    if (/^BEGIN_|^END_/.test(line)) continue;
    const m = lineRe.exec(line);
    if (!m) return null;
    const ci = parseInt(m[1]!, 10);
    const label = m[2]!.trim();
    const confRaw = m[3]!.toLowerCase();
    const confidence = confRaw === "null" ? null : Number(confRaw);
    if (!Number.isFinite(ci) || !label) return null;
    if (confidence != null && !Number.isFinite(confidence)) return null;
    rows.push({ chunkIndex: ci, label, confidence });
  }
  return rows;
}

export type LlmcodeLineProtocolAdherence = "strict" | "hybrid" | "free";

export function buildLlmcodeLineProtocolInstructions(
  allowedLabels: string[],
  adherence: LlmcodeLineProtocolAdherence = "strict"
): string {
  const list = allowedLabels.map(l => l.replace(/\|/g, " ")).join(", ");
  const n = allowedLabels.length;
  /** Keep aligned with `LLMCODE_MANY_CODES_THRESHOLD` in apps/worker llmcode-processor.ts */
  const manyCodesThreshold = 15;
  /** Keep aligned with `LLMCODE_SMALL_SEED_THRESHOLD` in apps/worker llmcode-processor.ts */
  const smallSeedThreshold = 3;

  const modeRules: string[] =
    adherence === "strict"
      ? [
          `- <code label> must be one of the allowed labels (character-for-character), with NO pipe character | inside the label.`,
          `- Allowed labels: ${list}`
        ]
      : adherence === "hybrid"
        ? [
            `- <code label> must NOT contain the pipe character |.`,
            ...(n < manyCodesThreshold
              ? [
                  `- Small vocabulary (${n} codes): output a new concise label when no allowed label fits the theme; reuse only when clearly applicable (exact string).`,
                  `- Growing the codebook is expected — do not force ill-fitting allowed labels.`,
                  ...(n <= smallSeedThreshold
                    ? [
                        `- Seed mode: do not collapse every chunk into the same seed label; create new labels when themes differ.`
                      ]
                    : [])
                ]
              : [
                  `- Large vocabulary (${n} codes): use an allowed label when it reasonably fits (exact string); new labels only for genuinely distinct themes.`
                ]),
            `- Good labels: short thematic phrases (about 2–6 words), one main idea per label.`,
            `- Reference labels: ${list}`
          ]
        : [
            `- <code label> must NOT contain the pipe character |.`,
            ...(n < manyCodesThreshold
              ? [
                  `- Few codes (${n}): proactively use new labels when themes are missing from the list; reuse when clearly best (exact match).`,
                  ...(n <= smallSeedThreshold
                    ? [
                        `- Seed mode: do not collapse every chunk into the same seed label; create new labels when themes differ.`
                      ]
                    : [])
                ]
              : [
                  `- Many codes (${n}): prefer reference labels when any reasonably fits (exact match); new labels allowed when no reference fits.`
                ]),
            `- Good labels: short thematic phrases, analyst-facing; avoid synonyms when a reference label already applies.`,
            `- Reference labels: ${list}`
          ];

  return [
    "OUTPUT FORMAT (machine-readable, no JSON):",
    "Emit ONLY a block between these two lines:",
    "BEGIN_ASSIGNMENTS",
    "END_ASSIGNMENTS",
    "",
    "Each assignment is exactly one line:",
    "chunk=<integer>|<code label>|<confidence>",
    "",
    "Rules:",
    ...modeRules,
    "- <confidence> is a number between 0 and 1, or the literal null.",
    "- You may emit multiple lines for the same chunk.",
    "",
    "Example:",
    "BEGIN_ASSIGNMENTS",
    "chunk=0|Usability issue|0.82",
    "chunk=1|Pricing concern|null",
    "END_ASSIGNMENTS"
  ].join("\n");
}
