import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import { chatSourceStableKey } from "./chat-source-stable-key";
import {
  buildRefKeyToCitationIndex1Based,
  replaceBracketRegistryRefsWithCitations,
  stripBracketRegistryRefMarkers
} from "./chat-markdown-registry-refs";

describe("buildRefKeyToCitationIndex1Based", () => {
  it("indexes chunk grounding uris by chunk id", () => {
    const id = "cmozh57ev003j25thfhxsldzy";
    const sources: ProjectChatSource[] = [
      {
        uri: `grounding://chunk/${id}`,
        label: "L",
        title: "T",
        score: null,
        snippet: "s",
        fetchUri: `/api/v1/projects/p/evidence-chain?chunkId=${id}`
      }
    ];
    const m = buildRefKeyToCitationIndex1Based(sources);
    assert.equal(m.get(`chunk:${id}`), 1);
    assert.equal(m.get(chatSourceStableKey(sources[0]!.uri, sources[0]!.fetchUri)), 1);
  });
});

describe("replaceBracketRegistryRefsWithCitations", () => {
  it("replaces [chunk:id] with uxcite when id matches pool", () => {
    const id = "cmozh57ev003j25thfhxsldzy";
    const sources: ProjectChatSource[] = [
      {
        uri: `grounding://chunk/${id}`,
        label: "L",
        title: "T",
        score: null,
        snippet: "s",
        fetchUri: `/api/v1/projects/p/evidence-chain?chunkId=${id}`
      }
    ];
    const m = buildRefKeyToCitationIndex1Based(sources);
    const out = replaceBracketRegistryRefsWithCitations(`Hello [chunk:${id}] world`, m);
    assert.match(out, /uxcite:1/);
    assert.ok(!out.includes("[chunk:"));
  });

  it("strips unknown chunk refs", () => {
    const m = buildRefKeyToCitationIndex1Based([]);
    const out = replaceBracketRegistryRefsWithCitations("x [chunk:unknown] y", m);
    assert.equal(out, "x  y");
  });
});

describe("stripBracketRegistryRefMarkers", () => {
  it("removes bracket registry markers", () => {
    assert.equal(
      stripBracketRegistryRefMarkers("a [chunk:x] b [observation:o1] c"),
      "a  b  c"
    );
  });
});
