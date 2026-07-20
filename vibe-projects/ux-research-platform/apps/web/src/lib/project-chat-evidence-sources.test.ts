import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isEvidenceSurfacedChatSourceRow } from "./project-chat-evidence-sources";

describe("isEvidenceSurfacedChatSourceRow", () => {
  it("rejects artifact:// rows", () => {
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "artifact://job/x#c0",
        fetchUri: "/api/v1/projects/p/artifact-source?ragChunkId=z"
      }),
      false
    );
  });

  it("accepts grounding observation and recommendation", () => {
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "grounding://observation/obs-1",
        fetchUri: "/api/v1/projects/p/evidence-chain?observationId=obs-1"
      }),
      true
    );
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "grounding://recommendation/rec-1",
        fetchUri: "/api/v1/projects/p/evidence-chain?recommendationId=rec-1"
      }),
      true
    );
  });

  it("accepts evidence:// with research-embedding fetchUri", () => {
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "evidence://analysis_chunk/abc",
        fetchUri:
          "/api/v1/projects/p/research-embedding-source?sourceType=analysis_chunk&sourceId=abc"
      }),
      true
    );
  });

  it("accepts openviking-resource fetchUri", () => {
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "viking://resources/foo",
        fetchUri: "/api/v1/projects/p/openviking-resource?uri=viking%3A%2F%2Ffoo"
      }),
      true
    );
  });

  it("accepts grounding code entries", () => {
    assert.equal(
      isEvidenceSurfacedChatSourceRow({
        uri: "grounding://code/code-1"
      }),
      true
    );
  });
});
