import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatAnswerSegment } from "@domain/research-ai/chat-segments";
import type { GroundingSource } from "@domain/research-ai/source-payload";
import {
  compareChatEvidenceSourcesStable,
  mergeChatSourcesForCitationResponse,
  orderChatSourcesForSegmentCitations
} from "./chat-sources-citation-order";

function seg(id: string, sources: GroundingSource[] = []): ChatAnswerSegment {
  return { id, type: "text", content: "x", sources };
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

describe("compareChatEvidenceSourcesStable", () => {
  it("orders by score desc, then uri, then fetchUri", () => {
    const rows = [
      { uri: "b", score: 0.5 as number | null },
      { uri: "a", score: 0.9 as number | null },
      { uri: "a", score: null, fetchUri: "/z" },
      { uri: "a", score: null, fetchUri: "/a" }
    ];
    const sorted = [...rows].sort(compareChatEvidenceSourcesStable);
    assert.equal(sorted[0]?.uri, "a");
    assert.equal(sorted[0]?.score, 0.9);
    assert.equal(sorted[1]?.uri, "b");
    assert.equal(sorted[2]?.fetchUri, "/a");
    assert.equal(sorted[3]?.fetchUri, "/z");
  });
});

describe("mergeChatSourcesForCitationResponse", () => {
  it("sorts full pool when nothing is cited", () => {
    const pool = [
      { uri: "u-low", score: 0.1 },
      { uri: "u-high", score: 0.99 }
    ];
    const out = mergeChatSourcesForCitationResponse([seg("a", [])], pool);
    assert.deepEqual(out.map(r => r.uri), ["u-high", "u-low"]);
  });

  it("puts segment order first, then uncited rows sorted", () => {
    const g: GroundingSource = observationG("o1");
    const segments = [seg("s", [g])];
    const pool = [
      {
        uri: "grounding://observation/o1",
        score: 0.5,
        fetchUri: "/api/evidence?observationId=o1"
      },
      { uri: "grounding://observation/o2", score: 0.9, fetchUri: "/api/evidence?observationId=o2" },
      { uri: "grounding://observation/o3", score: 0.2, fetchUri: "/api/evidence?observationId=o3" }
    ];
    const out = mergeChatSourcesForCitationResponse(segments, pool);
    assert.equal(out.length, 3);
    assert.match(out[0]?.uri ?? "", /o1/);
    assert.match(out[1]?.uri ?? "", /o2/);
    assert.match(out[2]?.uri ?? "", /o3/);
  });

  it("matches orderChatSources when every row is cited", () => {
    const segments = [seg("s", [observationG("x"), observationG("y")])];
    const pool = [
      {
        uri: "grounding://observation/y",
        score: 1,
        fetchUri: "/api/evidence?observationId=y"
      },
      {
        uri: "grounding://observation/x",
        score: 0.5,
        fetchUri: "/api/evidence?observationId=x"
      }
    ];
    const merged = mergeChatSourcesForCitationResponse(segments, pool);
    const ordered = orderChatSourcesForSegmentCitations(segments, pool);
    assert.deepEqual(
      merged.map(r => r.uri),
      ordered.map(r => r.uri)
    );
  });
});
