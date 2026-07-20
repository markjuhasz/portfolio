/** Categories and node types for the Pro Workbench add-node flow (single source of truth). */
export const WORKBENCH_NODE_LIBRARY: { title: string; types: string[] }[] = [
  {
    title: "Inputs",
    types: [
      "input.sessions",
      "input.chunks",
      "input.feedback",
      "input.surveys",
      "input.people",
      "input.observations",
      "input.documents"
    ]
  },
  {
    title: "Processing",
    types: [
      "process.role",
      "process.filter",
      "process.llmcode",
      "engine.llm"
    ]
  },
  {
    title: "Outputs",
    types: [
      "output.observations",
      "output.journey",
      "output.personas",
      "output.synthesis",
      "output.recommendations",
      "output.iaTree",
      "output.llmcodeChunks"
    ]
  }
];
