import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { alignProjectSourcesToGlobalGroundingOrder } from "./align-citation-project-sources";

function seg(
  id: string,
  sources: GroundingSource[] = []
): ChatAnswerSegment {
  return {
    id,
    type: "text",
    content: "x",
    sources
  };
}

function observationG(sourceId: string): GroundingSource {
  return {
    sourceType: "observation",
    sourceId,
    label: "t",
    recordUrl: "",
    linkedEntityIds: [],
    metadata: { projectId: "p" },
    provenancePath: []
  };
}

describe("alignProjectSourcesToGlobalGroundingOrder", () => {
  it("returns deduped messageSources when segments have no grounding order", () => {
    const segments: ChatAnswerSegment[] = [
      seg("a", []),
      seg("b", [])
    ];
    const pool: ProjectChatSource[] = [
      {
        uri: "grounding://observation/o1",
        label: "L1",
        title: "T1",
        score: 0.9,
        snippet: "s1",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o1"
      },
      {
        uri: "grounding://observation/o2",
        label: "L2",
        title: "T2",
        score: 0.8,
        snippet: "s2",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o2"
      }
    ];
    const out = alignProjectSourcesToGlobalGroundingOrder(
      segments,
      pool,
      () => {
        throw new Error("fallback should not run when pool is passed");
      }
    );
    assert.equal(out.length, 2);
    assert.equal(out[0]?.uri, pool[0]?.uri);
    assert.equal(out[1]?.uri, pool[1]?.uri);
  });

  it("dedupes messageSources by stable key when global order is empty", () => {
    const segments: ChatAnswerSegment[] = [seg("only", [])];
    const dupUri = "grounding://observation/o1";
    const dupFetch = "/api/v1/projects/p/evidence-chain?observationId=o1";
    const pool: ProjectChatSource[] = [
      {
        uri: dupUri,
        label: "A",
        title: "T",
        score: 1,
        snippet: "a",
        fetchUri: dupFetch
      },
      {
        uri: dupUri,
        label: "B",
        title: "T",
        score: 0.5,
        snippet: "b",
        fetchUri: dupFetch
      }
    ];
    const out = alignProjectSourcesToGlobalGroundingOrder(
      segments,
      pool,
      () => {
        throw new Error("unexpected fallback");
      }
    );
    assert.equal(out.length, 1);
    assert.equal(out[0]?.label, "A");
  });

  it("appends uncited messageSources after core, sorted by score then uri", () => {
    const segments: ChatAnswerSegment[] = [seg("s", [observationG("o1")])];
    const pool: ProjectChatSource[] = [
      {
        uri: "grounding://observation/o1",
        label: "cited",
        title: "",
        score: 0.5,
        snippet: "",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o1"
      },
      {
        uri: "grounding://observation/o3",
        label: "z",
        title: "",
        score: 0.2,
        snippet: "",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o3"
      },
      {
        uri: "grounding://observation/o2",
        label: "extra-high",
        title: "",
        score: 0.9,
        snippet: "",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o2"
      }
    ];
    const out = alignProjectSourcesToGlobalGroundingOrder(
      segments,
      pool,
      g => ({
        uri: `grounding://${g.sourceType}/${g.sourceId}`,
        label: "fb",
        title: "",
        score: 0,
        snippet: "",
        fetchUri: `/fb/${g.sourceId}`
      })
    );
    assert.equal(out.length, 3);
    assert.equal(out[0]?.label, "cited");
    assert.equal(out[1]?.label, "extra-high");
    assert.equal(out[2]?.label, "z");
  });

  it("uses global segment order when present", () => {
    const segments: ChatAnswerSegment[] = [
      seg("s", [observationG("o1"), observationG("o2")])
    ];
    const pool: ProjectChatSource[] = [
      {
        uri: "grounding://observation/o2",
        label: "second",
        title: "",
        score: 0,
        snippet: "",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o2"
      },
      {
        uri: "grounding://observation/o1",
        label: "first",
        title: "",
        score: 0,
        snippet: "",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=o1"
      }
    ];
    const out = alignProjectSourcesToGlobalGroundingOrder(
      segments,
      pool,
      g => ({
        uri: `grounding://${g.sourceType}/${g.sourceId}`,
        label: "fb",
        title: "",
        score: 0,
        snippet: "",
        fetchUri: `/fb/${g.sourceId}`
      })
    );
    assert.equal(out.length, 2);
    assert.equal(out[0]?.label, "first");
    assert.equal(out[1]?.label, "second");
  });
});
