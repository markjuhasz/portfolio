/**
 * MCP AI adapter: exposes research-ai HTTP APIs as MCP tools/resources/prompts.
 *
 * Env:
 * - UX_PLATFORM_API_BASE_URL (default http://127.0.0.1:3000)
 * - UX_PLATFORM_COOKIE optional session cookie for authenticated API routes
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const BASE =
  process.env.UX_PLATFORM_API_BASE_URL?.trim() || "http://127.0.0.1:3000";
const COOKIE = process.env.UX_PLATFORM_COOKIE?.trim() || "";

async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${BASE.replace(/\/$/, "")}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(COOKIE ? { Cookie: COOKIE } : {}),
      ...(init?.headers ?? {})
    }
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Non-JSON from ${path}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    throw new Error(
      `API ${path} failed: ${res.status} ${JSON.stringify(json).slice(0, 500)}`
    );
  }
  return json;
}

const projectIdParam = z.object({ projectId: z.string().min(1) });
const projectQuery = z.object({ projectId: z.string().min(1), query: z.string().min(1) });

const server = new Server(
  { name: "ux-research-platform", version: "0.1.0" },
  { capabilities: { tools: {}, resources: {}, prompts: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "search_chunks",
      description:
        "Semantic + keyword search for verbatim chunk-level evidence (Postgres-backed).",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          query: { type: "string" },
          limit: { type: "number" }
        },
        required: ["projectId", "query"]
      }
    },
    {
      name: "get_chunk",
      description: "Fetch one AnalysisChunk by id with grounded sources.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          chunkId: { type: "string" }
        },
        required: ["projectId", "chunkId"]
      }
    },
    {
      name: "search_codes",
      description: "Search codebook codes by label/description.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          query: { type: "string" }
        },
        required: ["projectId", "query"]
      }
    },
    {
      name: "get_codebook",
      description: "Return the default or requested codebook with codes.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          codebookId: { type: "string" }
        },
        required: ["projectId"]
      }
    },
    {
      name: "search_observations",
      description: "Search observations (insights) by name/summary.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          query: { type: "string" }
        },
        required: ["projectId", "query"]
      }
    },
    {
      name: "get_observation_evidence",
      description: "Observation plus linked chunk evidence.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          observationId: { type: "string" }
        },
        required: ["projectId", "observationId"]
      }
    },
    {
      name: "search_recommendations",
      description: "Search recommendations by title/description.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          query: { type: "string" }
        },
        required: ["projectId", "query"]
      }
    },
    {
      name: "get_recommendation_chain",
      description:
        "Recommendation → observations → chunks chain with grounded sources.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          recommendationId: { type: "string" }
        },
        required: ["projectId", "recommendationId"]
      }
    },
    {
      name: "get_insight_bundle",
      description: "Mixed retrieval: chunks + observations + recommendations.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          query: { type: "string" }
        },
        required: ["projectId", "query"]
      }
    },
    {
      name: "export_evidence_bundle",
      description: "Structured evidence export for selected entities.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string" },
          entityIds: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: {
                  type: "string",
                  enum: ["chunk", "observation", "recommendation"]
                },
                id: { type: "string" }
              },
              required: ["kind", "id"]
            }
          }
        },
        required: ["projectId", "entityIds"]
      }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async request => {
  const args = request.params.arguments ?? {};
  try {
    switch (request.params.name) {
      case "search_chunks": {
        const p = projectQuery.extend({ limit: z.number().optional() }).parse(args);
        const data = await apiFetch(`/api/v1/projects/${p.projectId}/ai/chunks/search`, {
          method: "POST",
          body: JSON.stringify({ query: p.query, limit: p.limit })
        });
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_chunk": {
        const p = z
          .object({ projectId: z.string(), chunkId: z.string() })
          .parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/chunks/${p.chunkId}`
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "search_codes": {
        const p = projectQuery.parse(args);
        const data = await apiFetch(`/api/v1/projects/${p.projectId}/ai/codes/search`, {
          method: "POST",
          body: JSON.stringify({ query: p.query })
        });
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_codebook": {
        const p = projectIdParam
          .extend({ codebookId: z.string().optional() })
          .parse(args);
        const q = p.codebookId
          ? `?codebookId=${encodeURIComponent(p.codebookId)}`
          : "";
        const data = await apiFetch(`/api/v1/projects/${p.projectId}/ai/codebook${q}`);
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "search_observations": {
        const p = projectQuery.parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/observations/search`,
          {
            method: "POST",
            body: JSON.stringify({ query: p.query })
          }
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_observation_evidence": {
        const p = z
          .object({ projectId: z.string(), observationId: z.string() })
          .parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/observations/${p.observationId}/evidence`
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "search_recommendations": {
        const p = projectQuery.parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/recommendations/search`,
          {
            method: "POST",
            body: JSON.stringify({ query: p.query })
          }
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_recommendation_chain": {
        const p = z
          .object({ projectId: z.string(), recommendationId: z.string() })
          .parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/recommendations/${p.recommendationId}/chain`
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_insight_bundle": {
        const p = projectQuery.parse(args);
        const data = await apiFetch(`/api/v1/projects/${p.projectId}/ai/insight-bundle`, {
          method: "POST",
          body: JSON.stringify({ query: p.query })
        });
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "export_evidence_bundle": {
        const p = z
          .object({
            projectId: z.string(),
            entityIds: z.array(
              z.object({
                kind: z.enum(["chunk", "observation", "recommendation"]),
                id: z.string()
              })
            )
          })
          .parse(args);
        const data = await apiFetch(
          `/api/v1/projects/${p.projectId}/ai/evidence-bundle/export`,
          {
            method: "POST",
            body: JSON.stringify({ entityIds: p.entityIds })
          }
        );
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      default:
        throw new Error(`Unknown tool: ${request.params.name}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      content: [{ type: "text", text: JSON.stringify({ error: msg }) }],
      isError: true
    };
  }
});

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: "research-ai://prompt-catalog",
      name: "research-ai-prompt-catalog",
      description: "Built-in prompt ids for grounded research tasks.",
      mimeType: "application/json"
    }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async request => {
  if (request.params.uri === "research-ai://prompt-catalog") {
    const catalog = [
      "open-coding-pass",
      "evidence-backed-summary",
      "recommendation-with-supporting-quotes",
      "executive-summary-from-coded-chunks",
      "trace-insight-to-evidence",
      "recommendation-to-requirements"
    ];
    return {
      contents: [
        {
          uri: request.params.uri,
          mimeType: "application/json",
          text: JSON.stringify({ prompts: catalog }, null, 2)
        }
      ]
    };
  }
  throw new Error(`Unknown resource: ${request.params.uri}`);
});

server.setRequestHandler(ListPromptsRequestSchema, async () => ({
  prompts: [
    {
      name: "evidence-backed-summary",
      description:
        "Summarize user research using verbatim chunk evidence where possible.",
      arguments: [{ name: "projectId", description: "Project id", required: true }]
    },
    {
      name: "trace-insight-to-evidence",
      description:
        "Trace an observation or recommendation back to supporting chunks.",
      arguments: [
        { name: "projectId", description: "Project id", required: true },
        {
          name: "focus",
          description: "Observation or recommendation id context",
          required: false
        }
      ]
    }
  ]
}));

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
