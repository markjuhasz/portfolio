import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

function maxConfidence(a: number | null | undefined, b: number | null | undefined): number | null {
  const fa = typeof a === "number" && Number.isFinite(a) ? a : null;
  const fb = typeof b === "number" && Number.isFinite(b) ? b : null;
  if (fa == null) return fb;
  if (fb == null) return fa;
  return Math.max(fa, fb);
}

/**
 * When codes merge, observation themes that were created from old labels should fold into the target label.
 */
export async function mergeObservationThemesForCodeLabels(
  tx: Tx,
  projectId: string,
  fromLabel: string,
  toLabel: string
): Promise<void> {
  const from = fromLabel.trim();
  const to = toLabel.trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return;

  const sourceThemes = await tx.theme.findMany({
    where: { projectId, name: { equals: from, mode: "insensitive" } }
  });
  if (sourceThemes.length === 0) return;

  let targetTheme =
    (await tx.theme.findFirst({
      where: { projectId, name: { equals: to, mode: "insensitive" } }
    })) ??
    (await tx.theme.create({
      data: { projectId, name: to, status: "active" }
    }));

  for (const st of sourceThemes) {
    if (st.id === targetTheme.id) continue;
    const links = await tx.observationTheme.findMany({ where: { themeId: st.id } });
    for (const link of links) {
      const dup = await tx.observationTheme.findUnique({
        where: {
          observationId_themeId: {
            observationId: link.observationId,
            themeId: targetTheme.id
          }
        }
      });
      if (dup) {
        await tx.observationTheme.delete({
          where: {
            observationId_themeId: {
              observationId: link.observationId,
              themeId: st.id
            }
          }
        });
      } else {
        await tx.observationTheme.update({
          where: {
            observationId_themeId: {
              observationId: link.observationId,
              themeId: st.id
            }
          },
          data: { themeId: targetTheme.id }
        });
      }
    }
    const remaining = await tx.observationTheme.count({ where: { themeId: st.id } });
    if (remaining === 0) {
      await tx.theme.delete({ where: { id: st.id } }).catch(() => {
        /* concurrent */
      });
    }
  }
}

export type MergeCodesParams = {
  projectId: string;
  targetCodeId: string;
  sourceCodeIds: string[];
  /** Appended to target code description for audit (ATLAS-style). */
  auditNote?: string;
};

/**
 * Merge source codes into target: moves assignments, group memberships, suggestions,
 * codebook example links; migrates observation themes by label; deletes sources.
 */
export async function mergeCodesInTransaction(
  tx: Tx,
  params: MergeCodesParams
): Promise<void> {
  const { projectId, targetCodeId } = params;
  const sourceCodeIds = [...new Set(params.sourceCodeIds.filter(id => id && id !== targetCodeId))];
  if (sourceCodeIds.length === 0) return;

  const target = await tx.code.findFirst({
    where: { id: targetCodeId, projectId },
    select: { id: true, label: true, description: true, codebookId: true }
  });
  if (!target) throw new Error("Target code not found");

  const sources = await tx.code.findMany({
    where: { id: { in: sourceCodeIds }, projectId },
    select: { id: true, label: true, codebookId: true }
  });
  if (sources.length !== sourceCodeIds.length) {
    throw new Error("One or more source codes not found");
  }

  for (const s of sources) {
    if (s.codebookId !== target.codebookId) {
      throw new Error("All merged codes must belong to the same codebook");
    }
  }

  const audit =
    params.auditNote?.trim() ||
    `[Merged codes on ${new Date().toISOString().slice(0, 10)}: ${sources.map(s => s.label).join(", ")}]`;
  const nextDesc = target.description?.trim()
    ? `${target.description.trim()}\n\n${audit}`
    : audit;
  await tx.code.update({
    where: { id: target.id },
    data: { description: nextDesc }
  });

  for (const source of sources) {
    await mergeObservationThemesForCodeLabels(tx, projectId, source.label, target.label);

    const assigns = await tx.chunkCodeAssignment.findMany({
      where: { codeId: source.id }
    });
    for (const a of assigns) {
      const existing = await tx.chunkCodeAssignment.findUnique({
        where: { chunkId_codeId: { chunkId: a.chunkId, codeId: target.id } }
      });
      if (existing) {
        const mergedConf = maxConfidence(existing.confidence, a.confidence);
        await tx.chunkCodeAssignment.update({
          where: { chunkId_codeId: { chunkId: a.chunkId, codeId: target.id } },
          data: {
            confidence: mergedConf,
            source: existing.source || a.source
          }
        });
        await tx.chunkCodeAssignment.delete({
          where: { chunkId_codeId: { chunkId: a.chunkId, codeId: source.id } }
        });
      } else {
        await tx.chunkCodeAssignment.update({
          where: { chunkId_codeId: { chunkId: a.chunkId, codeId: source.id } },
          data: { codeId: target.id }
        });
      }
    }

    const mems = await tx.codeGroupMembership.findMany({ where: { codeId: source.id } });
    for (const m of mems) {
      const exists = await tx.codeGroupMembership.findUnique({
        where: { codeId_groupId: { codeId: target.id, groupId: m.groupId } }
      });
      if (!exists) {
        await tx.codeGroupMembership.create({
          data: { projectId, codeId: target.id, groupId: m.groupId }
        });
      }
      await tx.codeGroupMembership.delete({
        where: { codeId_groupId: { codeId: source.id, groupId: m.groupId } }
      });
    }

    const suggs = await tx.codeSuggestion.findMany({ where: { codeId: source.id } });
    for (const s of suggs) {
      const twin = await tx.codeSuggestion.findFirst({
        where: {
          projectId,
          chunkId: s.chunkId,
          codeId: target.id,
          status: s.status
        }
      });
      if (twin) {
        const sScore = s.confidence ?? 0;
        const tScore = twin.confidence ?? 0;
        if (sScore > tScore || (sScore === tScore && s.updatedAt > twin.updatedAt)) {
          await tx.codeSuggestion.delete({ where: { id: twin.id } });
          await tx.codeSuggestion.update({
            where: { id: s.id },
            data: { codeId: target.id }
          });
        } else {
          await tx.codeSuggestion.delete({ where: { id: s.id } });
        }
      } else {
        await tx.codeSuggestion.update({
          where: { id: s.id },
          data: { codeId: target.id }
        });
      }
    }

    const exLinks = await tx.codebookExampleChunkCode.findMany({
      where: { codeId: source.id }
    });
    for (const l of exLinks) {
      const exists = await tx.codebookExampleChunkCode.findUnique({
        where: {
          exampleChunkId_codeId: { exampleChunkId: l.exampleChunkId, codeId: target.id }
        }
      });
      if (exists) {
        const mergedConf = maxConfidence(exists.confidence, l.confidence);
        await tx.codebookExampleChunkCode.update({
          where: {
            exampleChunkId_codeId: { exampleChunkId: l.exampleChunkId, codeId: target.id }
          },
          data: { confidence: mergedConf }
        });
        await tx.codebookExampleChunkCode.delete({
          where: {
            exampleChunkId_codeId: { exampleChunkId: l.exampleChunkId, codeId: source.id }
          }
        });
      } else {
        await tx.codebookExampleChunkCode.update({
          where: {
            exampleChunkId_codeId: { exampleChunkId: l.exampleChunkId, codeId: source.id }
          },
          data: { codeId: target.id }
        });
      }
    }

    await tx.code.updateMany({
      where: { supersededByCodeId: source.id },
      data: { supersededByCodeId: target.id }
    });

    await tx.code.delete({ where: { id: source.id } });
  }
}

export async function setCodeDeprecation(
  tx: Tx,
  params: {
    projectId: string;
    codeId: string;
    deprecated: boolean;
    supersededByCodeId?: string | null;
  }
): Promise<void> {
  const row = await tx.code.findFirst({
    where: { id: params.codeId, projectId: params.projectId },
    select: { id: true, codebookId: true }
  });
  if (!row) throw new Error("Code not found");

  if (params.supersededByCodeId) {
    const other = await tx.code.findFirst({
      where: { id: params.supersededByCodeId, projectId: params.projectId },
      select: { id: true, codebookId: true }
    });
    if (!other) throw new Error("Superseding code not found");
    if (other.codebookId !== row.codebookId) {
      throw new Error("Superseding code must be in the same codebook");
    }
    if (other.id === row.id) throw new Error("Invalid supersession");
  }

  await tx.code.update({
    where: { id: row.id },
    data: {
      deprecatedAt: params.deprecated ? new Date() : null,
      supersededByCodeId:
        params.deprecated && params.supersededByCodeId ? params.supersededByCodeId : null
    }
  });
}
