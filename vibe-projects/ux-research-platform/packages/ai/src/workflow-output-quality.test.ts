import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  composeRecommendationDescription,
  sanitizeWorkflowObservationsPayload,
  validateWorkflowObservationRow,
  validateWorkflowRecommendationRow
} from "./workflow-output-quality.js";

describe("validateWorkflowObservationRow", () => {
  it("accepts a well-formed new-shape observation", () => {
    const row = {
      id: "o1",
      title: "Hesitation before applying filters",
      statement:
        "Participants pause before using filters because the interface does not make how filters take effect obvious, which increases uncertainty during narrowing.",
      kind: "friction" as const,
      whyItMatters: "This likely increases trial-and-error and abandonment of refinement.",
      confidence: "medium" as const,
      evidenceStrength: "weak" as const,
      chunkIds: ["chunk_a"]
    };
    const v = validateWorkflowObservationRow(row, {});
    assert.equal(v.ok, true);
  });

  it("rejects solutioning language in statement", () => {
    const row = {
      title: "Should add a clearer button",
      statement:
        "We should add a clearer button so users know how filters apply when narrowing search results in the results area.",
      kind: "friction" as const,
      whyItMatters: "Reduces confusion during refinement and supports confident narrowing.",
      confidence: "medium" as const,
      evidenceStrength: "weak" as const,
      chunkIds: ["c1"]
    };
    const v = validateWorkflowObservationRow(row, {});
    assert.equal(v.ok, false);
  });

  it("rejects high confidence with a single evidence id", () => {
    const row = {
      title: "Single-quote overclaim",
      statement:
        "The evidence suggests users struggle with filter feedback, though support is limited to one excerpt.",
      kind: "friction" as const,
      whyItMatters: "If widespread, refinement tasks may feel risky.",
      confidence: "high" as const,
      evidenceStrength: "strong" as const,
      highlightIds: ["h1"]
    };
    const v = validateWorkflowObservationRow(row, {});
    assert.equal(v.ok, false);
  });
});

describe("validateWorkflowRecommendationRow", () => {
  it("accepts new-shape recommendation with distinct goal", () => {
    const row = {
      title: "Clarify filter application in results",
      action: "Clarify how filters take effect in the results controls",
      surface: "Search results filter bar",
      goal: "Help users narrow results confidently with less trial-and-error",
      rationale: "Linked observations show uncertainty about immediate vs explicit apply behavior.",
      observationIds: ["obs_1"]
    };
    const v = validateWorkflowRecommendationRow(row, {});
    assert.equal(v.ok, true);
  });

  it("rejects vague surface", () => {
    const row = {
      title: "Improve the product",
      action: "Improve clarity across the experience for users",
      surface: "product",
      goal: "Better usability overall",
      rationale: "Observations indicate general confusion.",
      observationIds: ["obs_1"]
    };
    const v = validateWorkflowRecommendationRow(row, {});
    assert.equal(v.ok, false);
  });

  it("composes description for storage", () => {
    const d = composeRecommendationDescription({
      surface: "Checkout",
      action: "Expose fee totals earlier",
      goal: "Reduce surprise at payment",
      rationale: "Users reported shock at final totals."
    });
    assert.ok(d.includes("Checkout"));
    assert.ok(d.includes("Goal:"));
  });
});

describe("sanitizeWorkflowObservationsPayload", () => {
  it("drops observations that fail validation", () => {
    const parsed: Record<string, unknown> = {
      observations: [
        {
          title: "Bad",
          statement: "Users said the filters are confusing.",
          kind: "friction",
          whyItMatters: "Matters because confusion is bad for tasks.",
          confidence: "high",
          evidenceStrength: "strong",
          highlightIds: ["h1"]
        },
        {
          title: "Good observation title",
          statement:
            "Participants hesitate before committing filter choices when the system does not signal whether selections apply immediately or require confirmation.",
          kind: "friction",
          whyItMatters: "This increases cognitive load during a high-intent narrowing step.",
          confidence: "medium",
          evidenceStrength: "weak",
          highlightIds: ["h2"]
        }
      ]
    };
    const kept = sanitizeWorkflowObservationsPayload(parsed, {});
    assert.equal(kept, 1);
    assert.equal(Array.isArray(parsed.observations) ? parsed.observations.length : 0, 1);
  });
});
