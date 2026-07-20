import fs from "fs/promises";
import path from "path";
/**
 * Writes evidence-graph tree (evidence/, observations/, recommendations/, chain_index.json)
 * under `stagingRoot`. Caller uploads `stagingRoot` to OpenViking.
 */
export async function writeEvidenceGraphStaging(prisma, projectId, stagingRoot) {
    const evidenceDir = path.join(stagingRoot, "evidence");
    const obsDir = path.join(stagingRoot, "observations");
    const recDir = path.join(stagingRoot, "recommendations");
    await fs.mkdir(evidenceDir, { recursive: true });
    await fs.mkdir(obsDir, { recursive: true });
    await fs.mkdir(recDir, { recursive: true });
    const [chunks, observations, recommendations] = await Promise.all([
        prisma.analysisChunk.findMany({
            where: { projectId },
            include: {
                assignments: {
                    include: { code: { select: { label: true, id: true } } }
                }
            }
        }),
        prisma.observation.findMany({
            where: { projectId },
            include: {
                analysisChunks: { select: { chunkId: true } },
                highlights: {
                    include: {
                        highlight: { select: { id: true, quoteText: true } }
                    }
                },
                themes: {
                    include: { theme: { select: { id: true, name: true } } }
                }
            }
        }),
        prisma.recommendation.findMany({
            where: { projectId },
            select: {
                id: true,
                title: true,
                description: true,
                status: true,
                sourceObservationIds: true
            }
        })
    ]);
    const obsIdsByChunk = new Map();
    for (const o of observations) {
        for (const link of o.analysisChunks) {
            const set = obsIdsByChunk.get(link.chunkId) ?? new Set();
            set.add(o.id);
            obsIdsByChunk.set(link.chunkId, set);
        }
    }
    const recIdsByObs = new Map();
    for (const r of recommendations) {
        const raw = r.sourceObservationIds;
        const ids = Array.isArray(raw)
            ? raw.filter((x) => typeof x === "string")
            : [];
        for (const oid of ids) {
            const set = recIdsByObs.get(oid) ?? new Set();
            set.add(r.id);
            recIdsByObs.set(oid, set);
        }
    }
    const chainIndex = {
        generatedAt: new Date().toISOString(),
        projectId,
        chunks: {},
        observations: {},
        recommendations: {}
    };
    for (const ch of chunks) {
        const obsIds = [...(obsIdsByChunk.get(ch.id) ?? [])];
        chainIndex.chunks[ch.id] = {
            observationIds: obsIds,
            interviewId: ch.interviewId,
            workflowNodeId: ch.workflowNodeId,
            ...(ch.speakerSummary?.trim()
                ? { speakerSummary: ch.speakerSummary.trim() }
                : {})
        };
        const codes = ch.assignments
            .map(a => `${a.code.label}${a.confidence != null ? ` (${a.confidence.toFixed(2)})` : ""}`)
            .join(", ");
        const meta = {
            type: "evidence",
            chunkId: ch.id,
            projectId,
            interviewId: ch.interviewId,
            workflowNodeId: ch.workflowNodeId ?? null,
            codes: codes || "(none)",
            ...(ch.speakerSummary?.trim()
                ? { speaker: ch.speakerSummary.trim() }
                : {})
        };
        const body = [
            "---",
            `meta: ${JSON.stringify(meta)}`,
            "---",
            "",
            ch.text.slice(0, 200000)
        ].join("\n");
        await fs.writeFile(path.join(evidenceDir, `${ch.id}.md`), body, "utf8");
    }
    for (const o of observations) {
        const chunkIds = o.analysisChunks.map(l => l.chunkId);
        const recIds = [...(recIdsByObs.get(o.id) ?? [])];
        chainIndex.observations[o.id] = {
            name: o.name,
            chunkIds,
            recommendationIds: recIds
        };
        const meta = {
            type: "observation",
            observationId: o.id,
            projectId,
            confidence: o.confidence ?? null,
            chunkIds,
            highlightIds: o.highlights.map(h => h.highlightId),
            themeNames: o.themes.map(t => t.theme.name)
        };
        const body = [
            "---",
            `meta: ${JSON.stringify(meta)}`,
            "---",
            "",
            `## ${o.name}`,
            "",
            (o.summary ?? "").slice(0, 80000)
        ].join("\n");
        await fs.writeFile(path.join(obsDir, `${o.id}.md`), body, "utf8");
    }
    for (const r of recommendations) {
        const raw = r.sourceObservationIds;
        const sourceObservationIds = Array.isArray(raw)
            ? raw.filter((x) => typeof x === "string")
            : [];
        chainIndex.recommendations[r.id] = {
            title: r.title,
            sourceObservationIds
        };
        const meta = {
            type: "recommendation",
            recommendationId: r.id,
            projectId,
            status: r.status,
            sourceObservationIds
        };
        const body = [
            "---",
            `meta: ${JSON.stringify(meta)}`,
            "---",
            "",
            `## ${r.title}`,
            "",
            (r.description ?? "").slice(0, 80000)
        ].join("\n");
        await fs.writeFile(path.join(recDir, `${r.id}.md`), body, "utf8");
    }
    await fs.writeFile(path.join(stagingRoot, "chain_index.json"), JSON.stringify(chainIndex, null, 2).slice(0, 2000000), "utf8");
    return chainIndex;
}
