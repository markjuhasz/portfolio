/**
 * Declarative output contracts for LLM calls (constrained decoding where supported).
 */

export type JsonSchemaObject = Record<string, unknown>;

export type LlmOutputContract =
  | { kind: "none" }
  | { kind: "json_object" }
  | {
      kind: "json_schema";
      schemaName: string;
      schema: JsonSchemaObject;
      /** When true, request strict schema adherence (OpenAI-style). */
      strict?: boolean;
    }
  | { kind: "choice"; choices: string[] }
  | { kind: "regex"; pattern: string }
  | { kind: "grammar"; grammar: string }
  | { kind: "text_protocol"; protocol: "llmcode_assignments_v1" };

export function contractUsesStructuredDecoding(c: LlmOutputContract | undefined): boolean {
  if (!c || c.kind === "none") return false;
  return (
    c.kind === "json_object" ||
    c.kind === "json_schema" ||
    c.kind === "choice" ||
    c.kind === "regex" ||
    c.kind === "grammar"
  );
}
