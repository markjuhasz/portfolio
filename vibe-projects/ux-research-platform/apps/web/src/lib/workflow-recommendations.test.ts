import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractRecommendationsFromParsed } from "./workflow-recommendations";

describe("extractRecommendationsFromParsed", () => {
  it("composes description from new-shape fields when description missing", () => {
    const rows = extractRecommendationsFromParsed({
      recommendations: [
        {
          title: "Clarify filter apply model",
          action: "Clarify how filters take effect in the results controls",
          surface: "Search results filter bar",
          goal: "Help users narrow results confidently",
          rationale: "Observations show uncertainty about apply timing.",
          observationIds: ["obs1"]
        }
      ]
    });
    assert.equal(rows.length, 1);
    assert.ok(rows[0].description?.includes("Search results filter bar"));
    assert.equal(rows[0].surface, "Search results filter bar");
  });
});
