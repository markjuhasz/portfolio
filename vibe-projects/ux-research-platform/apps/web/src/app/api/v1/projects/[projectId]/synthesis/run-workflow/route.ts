import { NextResponse } from "next/server";
import { Queue } from "bullmq";
import {
  compileToExecutionPlan,
  zPersistedWorkbenchGraph,
  type PersistedWorkbenchGraph
} from "@ux-platform/synthesis-workflow";
import { DEFAULT_SHARED_LLM_MODEL_ID } from "@ai/llm-model-registry";
import { computeLlmModelCatalog, resolveModelIdWithReachability } from "@ai/llm-model-catalog";
import {
  getGroqChatEnvIfConfigured,
  getLocalLmChatEnv
} from "@ai/chat-completion-env";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";
import { prisma } from "@web/lib/prisma";

type RouteParams = {
  params: Promise<{ projectId: string }>;
};

const DEFAULT_WORKFLOW_MODEL = DEFAULT_SHARED_LLM_MODEL_ID;

function resolveModelFromWorkflowGraph(
  graph: PersistedWorkbenchGraph,
  fallback: string
): string {
  const engine = graph.nodes.find(n => n.type === "engine.llm");
  const raw =
    engine?.data &&
    typeof (engine.data as Record<string, unknown>).modelId === "string"
      ? String((engine.data as Record<string, unknown>).modelId).trim()
      : "";
  return raw || fallback;
}

function getConnection() {
  return {
    host: process.env.REDIS_HOST ?? "127.0.0.1",
    port: Number(process.env.REDIS_PORT ?? "6379"),
    password: process.env.REDIS_PASSWORD
  };
}

export async function POST(request: Request, { params }: RouteParams) {
  if (isSafeLocalModeEnabled()) {
    return NextResponse.json(
      {
        error:
          "Workflow runs are disabled in SAFE_LOCAL_MODE. Use manual processing and reports."
      },
      { status: 403 }
    );
  }
  const { projectId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected object body" }, { status: 400 });
  }

  const b = body as Record<string, unknown>;
  const workflowRaw = b.workflow;
  const bodyModelFallback =
    typeof b.model === "string" && b.model.trim()
      ? b.model.trim()
      : DEFAULT_WORKFLOW_MODEL;
  const templateId =
    typeof b.templateId === "string" && b.templateId.trim()
      ? b.templateId.trim()
      : null;

  const parsedGraph = zPersistedWorkbenchGraph.safeParse(workflowRaw);
  if (!parsedGraph.success) {
    return NextResponse.json(
      {
        error: "Invalid workflow graph",
        details: parsedGraph.error.issues
      },
      { status: 400 }
    );
  }

  const compiled = compileToExecutionPlan(parsedGraph.data);
  if (!compiled.ok) {
    return NextResponse.json(
      { error: "Workflow compile failed", details: compiled.errors },
      { status: 400 }
    );
  }

  const requestedFromGraph = resolveModelFromWorkflowGraph(
    parsedGraph.data,
    bodyModelFallback
  );

  const catalog = await computeLlmModelCatalog();
  const reachCtx = {
    hasGroq: Boolean(getGroqChatEnvIfConfigured()),
    hasLocalOpenAi: Boolean(getLocalLmChatEnv()),
    hasGoogleGemini: Boolean(
      process.env.GOOGLE_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim()
    )
  };
  const { modelId: resolvedModel, swapped } = resolveModelIdWithReachability({
    requestedModelId: requestedFromGraph,
    catalog,
    ctx: reachCtx
  });

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true }
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const connection = getConnection();

  try {
    const job = await prisma.synthesisJob.create({
      data: {
        projectId,
        roleProfileId: null,
        inputs: [],
        model: resolvedModel,
        role: "",
        task: "workflow-v1",
        outputType: "workflow",
        status: "queued",
        workflow: parsedGraph.data as object,
        templateId
      }
    });

    const queue = new Queue("synthesis", { connection });
    await queue.add("run", { synthesisJobId: job.id });
    await queue.close();

    return NextResponse.json({
      jobId: job.id,
      ...(swapped ? { modelSwapped: swapped } : {})
    });
  } catch (err) {
    console.error("[synthesis/run-workflow]", err);
    return NextResponse.json(
      { error: "Failed to queue workflow job" },
      { status: 503 }
    );
  }
}
