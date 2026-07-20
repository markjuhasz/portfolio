import type { WorkbenchTemplateId } from "@ux-platform/synthesis-workflow";

/** Human-readable names for pro workbench templates (palette, links). */
export const WORKBENCH_TEMPLATE_LABELS: Record<WorkbenchTemplateId, string> = {
  "sessions-llmcode-chunks": "Sessions → LLMCode → chunks",
  "chunks-to-observations": "Chunks → observations",
  "observations-to-recommendations": "Observations → recommendations"
};
