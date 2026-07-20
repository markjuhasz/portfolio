import type { PrismaModelDelegate } from "@db/chunk-evidence";
import { rowsFromSurveyStored } from "@ux-platform/csv-tabular";
import { surveyEvidenceResponseSourceKey } from "@web/lib/survey-evidence-source-key";

/** Matches workflow survey evidence anchors such as `[survey_row:instanceId:rowIndex]`. */
export function parseSurveyRowRefsFromEvidenceStrings(raw: string[]): {
  instanceId: string;
  rowIndex: number;
}[] {
  const seen = new Set<string>();
  const out: { instanceId: string; rowIndex: number }[] = [];
  const tryAdd = (instanceId: string, rowIdx: number) => {
    const id = instanceId.trim();
    if (!id || rowIdx < 0 || !Number.isInteger(rowIdx)) return;
    const k = `${id}:${rowIdx}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ instanceId: id, rowIndex: rowIdx });
  };

  for (const s0 of raw) {
    const s = s0.trim();
    let m = /^\[survey_row:([^:]+):(\d+)\]$/.exec(s);
    if (m) {
      tryAdd(m[1]!, parseInt(m[2]!, 10));
      continue;
    }
    m = /^survey_row:([^:]+):(\d+)$/.exec(s);
    if (m) {
      tryAdd(m[1]!, parseInt(m[2]!, 10));
      continue;
    }
    const embedded = [...s.matchAll(/\[survey_row:([^:]+):(\d+)\]/g)];
    for (const em of embedded) tryAdd(em[1]!, parseInt(em[2]!, 10));
  }
  return out;
}

export function surveyEvidenceLinkEntityType(kind: string): "survey-aggregate" | "survey-response" {
  return kind === "aggregate" ? "survey-aggregate" : "survey-response";
}

/**
 * Upserts one SurveyEvidence ("response") per populated column for each cited row,
 * mirroring manual promote from the survey overview.
 */
export async function promoteSurveyRowRefsToResponseEvidence(
  db: PrismaModelDelegate,
  projectId: string,
  refs: { instanceId: string; rowIndex: number }[]
): Promise<{ id: string; kind: string }[]> {
  const dedup = new Map<string, { instanceId: string; rowIndex: number }>();
  for (const r of refs) dedup.set(`${r.instanceId}:${r.rowIndex}`, r);

  const out: { id: string; kind: string }[] = [];
  for (const { instanceId, rowIndex } of dedup.values()) {
    const inst = await db.surveyInstance.findFirst({
      where: { id: instanceId, projectId },
      select: { id: true, responses: true, csvData: true }
    });
    if (!inst) continue;
    const rows = rowsFromSurveyStored(inst);
    const row = rows[rowIndex];
    if (!row) continue;

    for (const [questionKeyRaw, cellVal] of Object.entries(row)) {
      const questionKey = questionKeyRaw.trim();
      if (!questionKey) continue;
      const answerText = typeof cellVal === "string" ? cellVal : String(cellVal ?? "");
      const sourceKey = surveyEvidenceResponseSourceKey(instanceId, questionKey, rowIndex);
      const rowEv = await db.surveyEvidence.upsert({
        where: { sourceKey },
        create: {
          projectId,
          surveyInstanceId: instanceId,
          kind: "response",
          questionKey,
          answerText,
          bucketCount: null,
          totalCount: null,
          pct: null,
          responseRowIndex: rowIndex,
          sourceKey
        },
        update: {
          answerText,
          updatedAt: new Date()
        },
        select: { id: true, kind: true }
      });
      out.push({ id: rowEv.id, kind: rowEv.kind });
    }
  }
  return out;
}
