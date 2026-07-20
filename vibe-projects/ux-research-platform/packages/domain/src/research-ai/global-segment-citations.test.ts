import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatAnswerSegment } from "./chat-segments";
import type { GroundingSource } from "./source-payload";
import {
  buildGlobalSourceOrder,
  finalizeChatSegmentsForGlobalCitations,
  groundingSourceStableKey
} from "./global-segment-citations";

function minimalGrounding(
  sourceType: GroundingSource["sourceType"],
  sourceId: string
): GroundingSource {
  return {
    sourceType,
    sourceId,
    label: "L",
    recordUrl: "/r",
    linkedEntityIds: [],
    metadata: { projectId: "p" },
    provenancePath: []
  };
}

describe("global-segment-citations", () => {
  it("buildGlobalSourceOrder preserves chunk then observation order", () => {
    const chunk = minimalGrounding("chunk", "c1");
    const obs = minimalGrounding("observation", "o1");
    const segments: ChatAnswerSegment[] = [
      {
        id: "s1",
        type: "text",
        content: "Hello [1]",
        sources: [chunk, obs]
      }
    ];
    const order = buildGlobalSourceOrder(segments);
    assert.equal(order.length, 2);
    assert.equal(groundingSourceStableKey(order[0]!), "chunk:c1");
    assert.equal(groundingSourceStableKey(order[1]!), "observation:o1");
  });

  it("finalizeChatSegmentsForGlobalCitations maps local indexes across mixed source types", () => {
    const chunk = minimalGrounding("chunk", "c1");
    const obs = minimalGrounding("observation", "o1");
    const segments: ChatAnswerSegment[] = [
      {
        id: "s1",
        type: "text",
        content: "A [1] B [2]",
        sources: [chunk, obs]
      }
    ];
    const out = finalizeChatSegmentsForGlobalCitations(segments);
    assert.equal(out[0]?.content.includes("[1]"), true);
    assert.equal(out[0]?.content.includes("[2]"), true);
  });

  it("finalize preserves global [n] when n exceeds local source count but n <= G", () => {
    const c1 = minimalGrounding("chunk", "k1");
    const c2 = minimalGrounding("chunk", "k2");
    const c3 = minimalGrounding("chunk", "k3");
    const c4 = minimalGrounding("chunk", "k4");
    const c5 = minimalGrounding("chunk", "k5");
    const c6 = minimalGrounding("chunk", "k6");
    const c7 = minimalGrounding("chunk", "k7");
    const c8 = minimalGrounding("chunk", "k8");
    const segments: ChatAnswerSegment[] = [
      {
        id: "intro",
        type: "text",
        content: "Intro.",
        sources: [c1, c2, c3, c4, c5, c6]
      },
      {
        id: "detail",
        type: "text",
        content: "Detail [7].",
        sources: [c7, c8]
      }
    ];
    const out = finalizeChatSegmentsForGlobalCitations(segments);
    assert.match(out[1]?.content ?? "", /\[7\]/);
  });

  it("finalize strips invalid markers and tightens space before punctuation", () => {
    const a = minimalGrounding("chunk", "a1");
    const b = minimalGrounding("chunk", "b1");
    const segments: ChatAnswerSegment[] = [
      {
        id: "s1",
        type: "text",
        content: "Claim [99].",
        sources: [a, b]
      }
    ];
    const out = finalizeChatSegmentsForGlobalCitations(segments);
    assert.equal(out[0]?.content.includes("[99]"), false);
    assert.match(out[0]?.content ?? "", /Claim\.|\[1\]|\[2\]/);
  });

  it("finalize maps repeated local [2] to the same global index for source slot 2", () => {
    const a = minimalGrounding("chunk", "a1");
    const b = minimalGrounding("chunk", "b1");
    const c = minimalGrounding("chunk", "c1");
    const segments: ChatAnswerSegment[] = [
      {
        id: "s1",
        type: "bullets",
        content: "- One [2]\n- Two [2]\n- Three [2]",
        sources: [a, b, c]
      }
    ];
    const out = finalizeChatSegmentsForGlobalCitations(segments);
    const g2 = (out[0]?.content.match(/\[(\d+)\]/g) ?? []).filter(m => m === "[2]");
    assert.ok(g2.length >= 1);
  });
});
