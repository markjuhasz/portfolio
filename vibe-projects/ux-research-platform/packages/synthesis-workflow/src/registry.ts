/** Wire kinds for Comfy-style slot typing (subset). */
export type WireKind = "evidence" | "role" | "json" | "text" | "any";

export type NodeSlotMap = Record<string, WireKind>;

export type RegisteredNodeType = {
  inputs: NodeSlotMap;
  outputs: NodeSlotMap;
};

export const NODE_REGISTRY: Record<string, RegisteredNodeType> = {
  "input.sessions": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "input.feedback": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "input.surveys": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "input.people": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "input.observations": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  /** Project analysis chunks by id (explicit evidence for engine.llm, etc.). */
  "input.chunks": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "input.documents": {
    inputs: {},
    outputs: { default: "evidence" }
  },
  "process.role": {
    inputs: {},
    outputs: { default: "role" }
  },
  "process.filter": {
    inputs: { default: "evidence" },
    outputs: { default: "evidence" }
  },
  "process.llmcode": {
    inputs: { default: "evidence" },
    outputs: { default: "evidence" }
  },
  "engine.llm": {
    inputs: {
      default: "evidence",
      evidence: "evidence",
      role: "role"
    },
    outputs: { default: "json" }
  },
  "output.observations": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.journey": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.personas": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.synthesis": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.iaTree": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.recommendations": {
    inputs: { default: "json" },
    outputs: {}
  },
  "output.roadmap": {
    inputs: { default: "json" },
    outputs: {}
  },
  /** Preview of LLMCode chunks + code assignments (wired from process.llmcode). */
  "output.llmcodeChunks": {
    inputs: { default: "evidence" },
    outputs: {}
  }
};

export function isRegisteredNodeType(type: string): boolean {
  return Object.prototype.hasOwnProperty.call(NODE_REGISTRY, type);
}

function normalizeHandle(h: string | null | undefined): string {
  if (h == null || h === "") return "default";
  return h;
}

function wireCompatible(a: WireKind, b: WireKind): boolean {
  if (a === "any" || b === "any") return true;
  return a === b;
}

export function validateEdgeWire(
  sourceType: string,
  sourceHandle: string | null | undefined,
  targetType: string,
  targetHandle: string | null | undefined
): { ok: true } | { ok: false; message: string } {
  const srcReg = NODE_REGISTRY[sourceType];
  const tgtReg = NODE_REGISTRY[targetType];
  if (!srcReg) {
    return { ok: false, message: `Unknown source node type: ${sourceType}` };
  }
  if (!tgtReg) {
    return { ok: false, message: `Unknown target node type: ${targetType}` };
  }
  const sh = normalizeHandle(sourceHandle);
  const th = normalizeHandle(targetHandle);
  const outWire = srcReg.outputs[sh];
  const inWire = tgtReg.inputs[th];
  if (!outWire) {
    return {
      ok: false,
      message: `Source ${sourceType} has no output slot "${sh}"`
    };
  }
  if (!inWire) {
    return {
      ok: false,
      message: `Target ${targetType} has no input slot "${th}"`
    };
  }
  if (!wireCompatible(outWire, inWire)) {
    return {
      ok: false,
      message: `Type mismatch ${sourceType}.${sh}(${outWire}) -> ${targetType}.${th}(${inWire})`
    };
  }
  return { ok: true };
}
