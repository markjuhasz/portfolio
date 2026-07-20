import {
  getInterviewDraftLabel,
  participantNamesFromInterviewParticipants
} from "@web/lib/interview-draft-label";
import { prisma } from "@web/lib/prisma";
import { ApplyThemesForm } from "@web/components/apply-themes-form";
import { SynthesisJobWatcher } from "@web/components/synthesis-job-watcher";
import { OpenInProButton } from "@web/components/workbench-pro/open-in-pro-button";
import {
  getCandidateObservations,
  getCandidateRecommendations,
  getCandidateRoadmapItems,
  getEvidenceSuggestionsByItemId,
  getUxResearchReport,
  parseSynthesisOutput,
  uxReportItemDraftKey
} from "@web/lib/synthesis";
import { computeLlmModelCatalog } from "@ai/llm-model-catalog";
import { LlmModelFilterablePicker } from "@web/components/llm-model-filterable-picker";
import { isSafeLocalModeEnabled } from "@ai/safe-local-mode";

function getOpenVikingTrace(outputData: unknown): unknown | null {
  if (
    outputData &&
    typeof outputData === "object" &&
    outputData !== null &&
    "openVikingTrace" in outputData
  ) {
    return (outputData as { openVikingTrace: unknown }).openVikingTrace;
  }
  return null;
}

type PageParams = {
  params: Promise<{ spaceId: string; projectId: string }>;
  searchParams?: Promise<{ jobId?: string }>;
};

const TASK_TEMPLATES = [
  {
    id: "extract-observations",
    label: "Extract observations",
    outputType: "observations"
  },
  {
    id: "summarize-findings",
    label: "Summarize findings",
    outputType: "doc"
  },
  {
    id: "create-roadmap-recommendations",
    label: "Research recommendations",
    outputType: "recommendations"
  },
  {
    id: "create-roadmap-items",
    label: "Planning items",
    outputType: "roadmap"
  },
  {
    id: "ux-research-report",
    label: "UX research report (personas, journey, plan)",
    outputType: "ux-research-report"
  }
];

export default async function SynthesisPage({
  params,
  searchParams
}: PageParams) {
  const { spaceId, projectId } = await params;
  const safeLocalMode = isSafeLocalModeEnabled();
  const { jobId } = (await searchParams) ?? {};

  const [project, interviews, taxonomyThemes, observations, surveyInstances, roleProfiles, job] =
    await Promise.all([
      prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true }
      }),
      prisma.interview.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          participants: {
            include: {
              participant: { select: { displayName: true, email: true } }
            }
          }
        }
      }),
      prisma.theme.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.observation.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: 80,
        select: { id: true, name: true }
      }),
      prisma.surveyInstance.findMany({
        where: { projectId },
        orderBy: { updatedAt: "desc" },
        take: 80,
        select: { id: true, name: true, sourceFileName: true, responses: true }
      }),
      prisma.synthesisRoleProfile.findMany({
        orderBy: { name: "asc" }
      }),
      jobId
        ? prisma.synthesisJob.findUnique({
            where: { id: jobId }
          })
        : Promise.resolve(null)
    ]);

  if (!project) {
    return null;
  }

  const llmCatalog = await computeLlmModelCatalog();

  const selectedTemplate = job
    ? TASK_TEMPLATES.find(t => t.id === job.task) ?? null
    : null;

  const latestStatus = job
    ? job.status === "completed"
      ? "Completed"
      : job.status === "running"
        ? "Running"
        : job.status === "failed"
          ? "Failed"
          : "Queued"
    : null;

  const previewObject = parseSynthesisOutput(job?.outputData, job?.rawOutput);

  const preview =
    previewObject != null
      ? JSON.stringify(previewObject, null, 2)
      : job?.rawOutput ?? "";

  const candidateObservations = getCandidateObservations(
    job?.outputType,
    job?.outputData,
    job?.rawOutput
  );
  const candidateRecommendations = getCandidateRecommendations(
    job?.outputType,
    job?.outputData,
    job?.rawOutput,
    job?.task
  );
  const candidateRoadmapItems = getCandidateRoadmapItems(
    job?.outputType,
    job?.outputData,
    job?.rawOutput,
    job?.task
  );

  const evidenceSuggestionsByItemId = getEvidenceSuggestionsByItemId(
    job?.outputData,
    job?.rawOutput
  );
  const evidenceHighlightsMap = new Map<string, { id: string; quoteText: string }>();

  /** Show all observation drafts; source links are optional and chunk-driven. */
  const QUOTE_PREVIEW_CHARS = 280;
  const observationsWithEvidence =
    job?.outputType === "observations" || job?.outputType === "themes"
      ? candidateObservations
      : [];

  const uxReport =
    job?.outputType === "ux-research-report"
      ? getUxResearchReport(job.outputType, job.outputData, job.rawOutput)
      : null;

  const openVikingTrace = job ? getOpenVikingTrace(job.outputData) : null;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Workbench
          </h1>
          {!safeLocalMode && (
            <OpenInProButton
              spaceId={spaceId}
              projectId={projectId}
              formId="synthesis-workbench-form"
            />
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Select inputs, choose a role and task, then run project-level synthesis processing.
        </p>
        {safeLocalMode && (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            SAFE_LOCAL_MODE is enabled. Automated synthesis/workbench runs are
            disabled; manual coding and reporting remain available.
          </p>
        )}
      </header>

      {job && jobId && (
        <SynthesisJobWatcher
          spaceId={spaceId}
          projectId={projectId}
          jobId={jobId}
          status={latestStatus}
        />
      )}

      <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1.4fr)]">
        <form
          id="synthesis-workbench-form"
          action={`/api/v1/projects/${projectId}/synthesis/run`}
          method="post"
          className="contents"
        >
        <section className="min-w-0 space-y-3 rounded-md border border-border/40 bg-card/40 p-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Inputs
            </h2>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-foreground">Interviews</span>
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                {interviews.map(interview => {
                  const participantNames = participantNamesFromInterviewParticipants(
                    interview.participants
                  );
                  const displayLabel = getInterviewDraftLabel(
                    interview,
                    participantNames,
                    interview.status === "completed" || interview.status === "canceled"
                      ? "past"
                      : "default"
                  );
                  return (
                  <label
                    key={interview.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      name="interviewIds"
                      value={interview.id}
                      className="h-3 w-3 rounded border-border/55 bg-background text-foreground"
                    />
                    <span className="flex-1 truncate text-foreground">
                      {displayLabel}
                    </span>
                  </label>
                  );
                })}
                {interviews.length === 0 && (
                  <div className="text-[11px] text-muted-foreground">
                    No interviews yet.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-medium text-foreground">Codebook tags</span>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                {taxonomyThemes.map(theme => (
                  <label
                    key={theme.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      name="themeIds"
                      value={theme.id}
                      className="h-3 w-3 rounded border-border/55 bg-background text-foreground"
                    />
                    <span className="flex-1 truncate text-foreground">
                      {theme.name}
                    </span>
                  </label>
                ))}
                {taxonomyThemes.length === 0 && (
                  <div className="text-[11px] text-muted-foreground">
                    No codebook tags in the project yet.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-medium text-foreground">Observations</span>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                {observations.map(obs => (
                  <label
                    key={obs.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      name="observationIds"
                      value={obs.id}
                      className="h-3 w-3 rounded border-border/55 bg-background text-foreground"
                    />
                    <span className="flex-1 truncate text-foreground">
                      {obs.name}
                    </span>
                  </label>
                ))}
                {observations.length === 0 && (
                  <div className="text-[11px] text-muted-foreground">
                    No observations yet.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-medium text-foreground">Survey instances</span>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                {surveyInstances.map(s => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60"
                  >
                    <input
                      type="checkbox"
                      name="surveyInstanceIds"
                      value={s.id}
                      className="h-3 w-3 rounded border-border/55 bg-background text-foreground"
                    />
                    <span className="flex-1 truncate text-foreground">
                      {s.name}
                      {Array.isArray(s.responses)
                        ? ` · ${s.responses.length} responses`
                        : ""}
                    </span>
                  </label>
                ))}
                {surveyInstances.length === 0 && (
                  <div className="text-[11px] text-muted-foreground">
                    No survey instances yet.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <span className="font-medium text-foreground">Documents</span>
              <p className="text-[11px] text-muted-foreground">
                Document upload and browsing are not implemented yet. Future
                versions will let you select study plans, reports, and other
                artifacts as inputs.
              </p>
              <label className="flex items-center gap-2 rounded px-1 py-0.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  name="includeDocuments"
                  value="1"
                  disabled
                  className="h-3 w-3 rounded border-border/50 bg-background text-foreground"
                />
                <span>Include project documents (coming soon)</span>
              </label>
            </div>
          </div>
        </section>

        <section className="min-w-0 space-y-3 rounded-md border border-border/40 bg-card/40 p-3 text-xs">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Engine
          </h2>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-foreground">Model</span>
                <LlmModelFilterablePicker
                  models={llmCatalog.models}
                  name="model"
                  defaultValue={llmCatalog.defaultModelId}
                  selectClassName="w-full rounded border border-border/40 bg-background px-2 py-1 text-xs text-foreground"
                  filterInputClassName="text-xs"
                />
              </label>
              {llmCatalog.degraded ? (
                <p className="text-[10px] text-amber-800 dark:text-amber-300">
                  Model list may be incomplete; built-in defaults are still included.
                </p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-foreground">Role</span>
                <select
                  name="roleProfileId"
                  className="w-full rounded border border-border/40 bg-background px-2 py-1 text-xs text-foreground"
                  defaultValue={roleProfiles[0]?.id ?? ""}
                >
                  {roleProfiles.map(profile => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-foreground">Task</span>
                <select
                  name="task"
                  className="w-full rounded border border-border/40 bg-background px-2 py-1 text-xs text-foreground"
                  defaultValue={TASK_TEMPLATES[0]?.id}
                >
                  {TASK_TEMPLATES.map(task => (
                    <option key={task.id} value={task.id}>
                      {task.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-foreground">Notes for this run (optional)</span>
                <textarea
                  name="instructions"
                  rows={4}
                  className="w-full rounded border border-border/40 bg-background px-2 py-1 text-xs text-foreground"
                  placeholder="e.g. focus on onboarding friction for self-serve SMB customers..."
                />
              </label>
            </div>

            <input type="hidden" name="spaceId" value={spaceId} />

            <button
              type="submit"
              disabled={safeLocalMode}
              className="mt-2 inline-flex w-full items-center justify-center rounded bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-400"
            >
              {safeLocalMode ? "Run disabled in SAFE_LOCAL_MODE" : "Run analysis"}
            </button>

            {latestStatus && (
              <div className="mt-2 rounded border border-border/40 bg-background/60 px-2 py-1.5 text-[11px] text-foreground/90">
                Last run status:{" "}
                <span className="font-medium text-foreground">{latestStatus}</span>
                {selectedTemplate && (
                  <>
                    {" "}
                    · Task:{" "}
                    <span className="text-foreground">{selectedTemplate.label}</span>
                  </>
                )}
                {job?.status === "failed" && job.statusDetail?.trim() ? (
                  <p
                    role="alert"
                    className="mt-2 border-t border-border/35 pt-2 text-[11px] leading-snug text-rose-700/95 dark:text-rose-400/95"
                  >
                    {job.statusDetail.trim()}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </section>

        </form>

        <section className="min-w-0 space-y-3 rounded-md border border-border/40 bg-card/40 p-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Output
            </h2>
          </div>

          {job ? (
            <div className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Job ID: {job.id.slice(0, 8)}…</span>
                <span>Status: {latestStatus}</span>
              </div>

              {job.status === "failed" && job.statusDetail?.trim() ? (
                <div
                  role="alert"
                  className="rounded border border-rose-500/40 bg-rose-950/25 px-2 py-2 text-[11px] leading-snug text-rose-800/95 dark:text-rose-300/95"
                >
                  {job.statusDetail.trim()}
                </div>
              ) : null}

              {(job?.outputType === "observations" || job?.outputType === "themes") &&
                candidateObservations.length > 0 &&
                observationsWithEvidence.length === 0 &&
                latestStatus === "Completed" && (
                  <div className="rounded border border-amber-500/35 dark:border-amber-700/50 bg-amber-500/10 dark:bg-amber-950/25 px-2 py-2 text-[11px] text-amber-700/90 dark:text-amber-600 dark:text-amber-400/90">
                    No draft observations were returned in the latest output.
                  </div>
                )}

              {observationsWithEvidence.length > 0 && job && (
                <ApplyThemesForm
                  key={job.id}
                  projectId={projectId}
                  spaceId={spaceId}
                  synthesisJobId={job.id}
                  themes={observationsWithEvidence.map((obs, index) => {
                    const themeKey = obs.id ?? String(index);
                    const suggestedHighlightIds =
                      evidenceSuggestionsByItemId.get(themeKey) ?? [];
                    const suggestedHighlights = suggestedHighlightIds
                      .map(id => evidenceHighlightsMap.get(id))
                      .filter(Boolean) as { id: string; quoteText: string }[];
                    return {
                      themeKey,
                      name: typeof obs.name === "string" ? obs.name : "",
                      summary: typeof obs.summary === "string" ? obs.summary : null,
                      highlights: suggestedHighlights
                    };
                  })}
                  quotePreviewChars={QUOTE_PREVIEW_CHARS}
                />
              )}

              {candidateRecommendations.length > 0 && job && (
                <form
                  action={`/api/v1/projects/${projectId}/synthesis/apply-roadmap`}
                  method="post"
                  className="space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Draft recommendations
                    </h3>
                    <button
                      type="submit"
                      className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-400"
                    >
                      Save recommendations
                    </button>
                  </div>
                  <input type="hidden" name="spaceId" value={spaceId} />
                  <input type="hidden" name="synthesisJobId" value={job.id} />
                  <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/60 p-2">
                    {candidateRecommendations.map((item, index) => {
                      const key = uxReportItemDraftKey(item.id, index, "roadmap");
                      const suggestedHighlightIds =
                        evidenceSuggestionsByItemId.get(key) ?? [];
                      const suggestedHighlights = suggestedHighlightIds
                        .map(id => evidenceHighlightsMap.get(id))
                        .filter(Boolean) as { id: string; quoteText: string }[];
                      return (
                        <div
                          key={key}
                          className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                        >
                          <label className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              name="roadmapDraftIds"
                              value={key}
                              defaultChecked
                              className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="text-xs font-medium text-foreground">
                                {item.title || item.id || "Recommendation"}
                              </div>
                              {item.description && (
                                <div className="text-[11px] text-foreground/90">
                                  {item.description}
                                </div>
                              )}
                              {item.status && (
                                <div className="text-[10px] text-muted-foreground">
                                  Status: {item.status}
                                </div>
                              )}
                            </div>
                          </label>
                          {suggestedHighlights.length > 0 ? (
                            <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                              <div className="text-[11px] font-medium text-muted-foreground">
                                Supporting quotes
                              </div>
                              {suggestedHighlights.map(h => (
                                <label
                                  key={h.id}
                                  className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                >
                                  <input
                                    type="checkbox"
                                    name="roadmapEvidence"
                                    value={`${key}:${h.id}`}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <span className="text-[11px] text-foreground/90 line-clamp-2">
                                    &ldquo;{h.quoteText.slice(0, 120)}
                                    {h.quoteText.length > 120 ? "…" : ""}&rdquo;
                                  </span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <div className="ml-5 text-[11px] text-muted-foreground">
                              No suggested quotes for this item.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </form>
              )}

              {candidateRoadmapItems.length > 0 && job && (
                <form
                  action={`/api/v1/projects/${projectId}/synthesis/apply-roadmap`}
                  method="post"
                  className="space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Draft planning items
                    </h3>
                    <button
                      type="submit"
                      className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-400"
                    >
                      Save planning items
                    </button>
                  </div>
                  <input type="hidden" name="spaceId" value={spaceId} />
                  <input type="hidden" name="synthesisJobId" value={job.id} />
                  <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/60 p-2">
                    {candidateRoadmapItems.map((item, index) => {
                      const key = uxReportItemDraftKey(item.id, index, "roadmap");
                      const suggestedHighlightIds =
                        evidenceSuggestionsByItemId.get(key) ?? [];
                      const suggestedHighlights = suggestedHighlightIds
                        .map(id => evidenceHighlightsMap.get(id))
                        .filter(Boolean) as { id: string; quoteText: string }[];
                      return (
                        <div
                          key={key}
                          className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                        >
                          <label className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              name="roadmapDraftIds"
                              value={key}
                              defaultChecked
                              className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="text-xs font-medium text-foreground">
                                {item.title || item.id || "Planning item"}
                              </div>
                              {item.description && (
                                <div className="text-[11px] text-foreground/90">
                                  {item.description}
                                </div>
                              )}
                              {item.status && (
                                <div className="text-[10px] text-muted-foreground">
                                  Status: {item.status}
                                </div>
                              )}
                            </div>
                          </label>
                          {suggestedHighlights.length > 0 ? (
                            <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                              <div className="text-[11px] font-medium text-muted-foreground">
                                Supporting quotes
                              </div>
                              {suggestedHighlights.map(h => (
                                <label
                                  key={h.id}
                                  className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                >
                                  <input
                                    type="checkbox"
                                    name="roadmapEvidence"
                                    value={`${key}:${h.id}`}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <span className="text-[11px] text-foreground/90 line-clamp-2">
                                    &ldquo;{h.quoteText.slice(0, 120)}
                                    {h.quoteText.length > 120 ? "…" : ""}&rdquo;
                                  </span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <div className="ml-5 text-[11px] text-muted-foreground">
                              No suggested quotes for this item.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </form>
              )}

              {uxReport && job && (
                <form
                  action={`/api/v1/projects/${projectId}/synthesis/apply-ux-report`}
                  method="post"
                  className="space-y-3 rounded border border-border/40 bg-background/60 p-2"
                >
                  <input type="hidden" name="spaceId" value={spaceId} />
                  <input type="hidden" name="synthesisJobId" value={job.id} />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      UX research deliverables
                    </h3>
                    <button
                      type="submit"
                      className="rounded bg-emerald-500 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-400"
                    >
                      Save to project
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Uncheck sections you don&apos;t want. Quote links become evidence on
                    each saved item.{" "}
                    <a
                      href={`/spaces/${spaceId}/projects/${projectId}/discover/research-plans`}
                      className="text-muted-foreground underline hover:text-foreground"
                    >
                      Open research plans
                    </a>
                  </p>

                  {(uxReport.researchPlan ||
                    (uxReport.usabilityPlan?.objectives?.length ?? 0) > 0) && (
                    <div className="space-y-2 rounded border border-border/40 bg-background/40 p-2">
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          name="includeResearchPlan"
                          value="1"
                          defaultChecked
                          className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-medium text-foreground">
                            Research plan + usability objectives
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Saved as one plan record (objectives from the report).
                          </div>
                        </div>
                      </label>
                      {(() => {
                        const planKey = "researchPlan";
                        const suggestedHighlightIds =
                          evidenceSuggestionsByItemId.get(planKey) ?? [];
                        const suggestedHighlights = suggestedHighlightIds
                          .map(id => evidenceHighlightsMap.get(id))
                          .filter(Boolean) as { id: string; quoteText: string }[];
                        return suggestedHighlights.length > 0 ? (
                          <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                            <div className="text-[11px] font-medium text-muted-foreground">
                              Supporting quotes (plan)
                            </div>
                            {suggestedHighlights.map(h => (
                              <label
                                key={h.id}
                                className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                              >
                                <input
                                  type="checkbox"
                                  name="uxEvidence"
                                  value={`${planKey}:${h.id}`}
                                  defaultChecked
                                  className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                />
                                <span className="text-[11px] text-foreground/90 line-clamp-2">
                                  &ldquo;{h.quoteText.slice(0, 120)}
                                  {h.quoteText.length > 120 ? "…" : ""}&rdquo;
                                </span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <div className="ml-5 text-[11px] text-muted-foreground">
                            No suggested quotes for the plan.
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {Array.isArray(uxReport.personas) &&
                    uxReport.personas.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-muted-foreground">
                          Personas
                        </div>
                        <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                          {uxReport.personas.map((raw, index) => {
                            if (!raw || typeof raw !== "object") return null;
                            const p = raw as Record<string, unknown>;
                            const key = uxReportItemDraftKey(p.id, index, "persona");
                            const name =
                              typeof p.name === "string"
                                ? p.name
                                : `Persona ${index + 1}`;
                            const suggestedHighlightIds =
                              evidenceSuggestionsByItemId.get(key) ?? [];
                            const suggestedHighlights =
                              suggestedHighlightIds
                                .map(id => evidenceHighlightsMap.get(id))
                                .filter(Boolean) as {
                                id: string;
                                quoteText: string;
                              }[];
                            return (
                              <div
                                key={key}
                                className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                              >
                                <label className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    name="personaDraftIds"
                                    value={key}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="text-xs font-medium text-foreground">
                                      {name}
                                    </div>
                                    {typeof p.demographics === "string" &&
                                      p.demographics && (
                                        <div className="text-[11px] text-foreground/90 line-clamp-3">
                                          {p.demographics}
                                        </div>
                                      )}
                                  </div>
                                </label>
                                {suggestedHighlights.length > 0 ? (
                                  <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                                    <div className="text-[11px] font-medium text-muted-foreground">
                                      Supporting quotes
                                    </div>
                                    {suggestedHighlights.map(h => (
                                      <label
                                        key={h.id}
                                        className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                      >
                                        <input
                                          type="checkbox"
                                          name="uxEvidence"
                                          value={`${key}:${h.id}`}
                                          defaultChecked
                                          className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                        />
                                        <span className="text-[11px] text-foreground/90 line-clamp-2">
                                          &ldquo;{h.quoteText.slice(0, 120)}
                                          {h.quoteText.length > 120 ? "…" : ""}
                                          &rdquo;
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="ml-5 text-[11px] text-muted-foreground">
                                    No suggested quotes.
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {Array.isArray(uxReport.journey) &&
                    uxReport.journey.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-muted-foreground">
                          Journey steps
                        </div>
                        <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                          {uxReport.journey.map((raw, index) => {
                            if (!raw || typeof raw !== "object") return null;
                            const j = raw as Record<string, unknown>;
                            const key = uxReportItemDraftKey(j.id, index, "journey");
                            const stage =
                              typeof j.stage === "string"
                                ? j.stage
                                : `Step ${index + 1}`;
                            const suggestedHighlightIds =
                              evidenceSuggestionsByItemId.get(key) ?? [];
                            const suggestedHighlights =
                              suggestedHighlightIds
                                .map(id => evidenceHighlightsMap.get(id))
                                .filter(Boolean) as {
                                id: string;
                                quoteText: string;
                              }[];
                            return (
                              <div
                                key={key}
                                className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                              >
                                <label className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    name="journeyDraftIds"
                                    value={key}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="text-xs font-medium text-foreground">
                                      {stage}
                                    </div>
                                    {typeof j.userGoal === "string" &&
                                      j.userGoal && (
                                        <div className="text-[11px] text-foreground/90 line-clamp-2">
                                          {j.userGoal}
                                        </div>
                                      )}
                                  </div>
                                </label>
                                {suggestedHighlights.length > 0 ? (
                                  <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                                    <div className="text-[11px] font-medium text-muted-foreground">
                                      Supporting quotes
                                    </div>
                                    {suggestedHighlights.map(h => (
                                      <label
                                        key={h.id}
                                        className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                      >
                                        <input
                                          type="checkbox"
                                          name="uxEvidence"
                                          value={`${key}:${h.id}`}
                                          defaultChecked
                                          className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                        />
                                        <span className="text-[11px] text-foreground/90 line-clamp-2">
                                          &ldquo;{h.quoteText.slice(0, 120)}
                                          {h.quoteText.length > 120 ? "…" : ""}
                                          &rdquo;
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="ml-5 text-[11px] text-muted-foreground">
                                    No suggested quotes.
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {Array.isArray(uxReport.usabilityPlan?.tasks) &&
                    uxReport.usabilityPlan!.tasks!.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-muted-foreground">
                          Usability tasks
                        </div>
                        <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                          {uxReport.usabilityPlan!.tasks!.map((raw, index) => {
                            if (!raw || typeof raw !== "object") return null;
                            const t = raw as Record<string, unknown>;
                            const key = uxReportItemDraftKey(t.id, index, "utask");
                            const name =
                              typeof t.name === "string"
                                ? t.name
                                : `Task ${index + 1}`;
                            const suggestedHighlightIds =
                              evidenceSuggestionsByItemId.get(key) ?? [];
                            const suggestedHighlights =
                              suggestedHighlightIds
                                .map(id => evidenceHighlightsMap.get(id))
                                .filter(Boolean) as {
                                id: string;
                                quoteText: string;
                              }[];
                            return (
                              <div
                                key={key}
                                className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                              >
                                <label className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    name="usabilityTaskDraftIds"
                                    value={key}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="text-xs font-medium text-foreground">
                                      {name}
                                    </div>
                                    {typeof t.scenario === "string" &&
                                      t.scenario && (
                                        <div className="text-[11px] text-foreground/90 line-clamp-2">
                                          {t.scenario}
                                        </div>
                                      )}
                                  </div>
                                </label>
                                {suggestedHighlights.length > 0 ? (
                                  <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                                    <div className="text-[11px] font-medium text-muted-foreground">
                                      Supporting quotes
                                    </div>
                                    {suggestedHighlights.map(h => (
                                      <label
                                        key={h.id}
                                        className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                      >
                                        <input
                                          type="checkbox"
                                          name="uxEvidence"
                                          value={`${key}:${h.id}`}
                                          defaultChecked
                                          className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                        />
                                        <span className="text-[11px] text-foreground/90 line-clamp-2">
                                          &ldquo;{h.quoteText.slice(0, 120)}
                                          {h.quoteText.length > 120 ? "…" : ""}
                                          &rdquo;
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="ml-5 text-[11px] text-muted-foreground">
                                    No suggested quotes.
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {Array.isArray(uxReport.recommendations) &&
                    uxReport.recommendations.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-muted-foreground">
                          Recommendations (saved under Outcomes → Recommendations)
                        </div>
                        <div className="max-h-52 space-y-2 overflow-y-auto rounded border border-border/40 bg-background/40 p-2">
                          {uxReport.recommendations.map((raw, index) => {
                            if (!raw || typeof raw !== "object") return null;
                            const r = raw as Record<string, unknown>;
                            const key = uxReportItemDraftKey(r.id, index, "rec");
                            const title =
                              typeof r.title === "string"
                                ? r.title
                                : `Recommendation ${index + 1}`;
                            const suggestedHighlightIds =
                              evidenceSuggestionsByItemId.get(key) ?? [];
                            const suggestedHighlights =
                              suggestedHighlightIds
                                .map(id => evidenceHighlightsMap.get(id))
                                .filter(Boolean) as {
                                id: string;
                                quoteText: string;
                              }[];
                            return (
                              <div
                                key={key}
                                className="space-y-2 rounded border border-border/40 bg-background/60 p-2"
                              >
                                <label className="flex items-start gap-2">
                                  <input
                                    type="checkbox"
                                    name="recommendationDraftIds"
                                    value={key}
                                    defaultChecked
                                    className="mt-0.5 h-3 w-3 rounded border-border/55 bg-background text-foreground"
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="text-xs font-medium text-foreground">
                                      {title}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground">
                                      {typeof r.priority === "string"
                                        ? `Priority: ${r.priority}`
                                        : ""}
                                      {typeof r.effort === "string"
                                        ? ` · Effort: ${r.effort}`
                                        : ""}
                                    </div>
                                    {typeof r.rationale === "string" &&
                                      r.rationale && (
                                        <div className="text-[11px] text-foreground/90 line-clamp-3">
                                          {r.rationale}
                                        </div>
                                      )}
                                  </div>
                                </label>
                                {suggestedHighlights.length > 0 ? (
                                  <div className="ml-5 space-y-1 border-l-2 border-border/40 pl-2">
                                    <div className="text-[11px] font-medium text-muted-foreground">
                                      Supporting quotes
                                    </div>
                                    {suggestedHighlights.map(h => (
                                      <label
                                        key={h.id}
                                        className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/40"
                                      >
                                        <input
                                          type="checkbox"
                                          name="uxEvidence"
                                          value={`${key}:${h.id}`}
                                          defaultChecked
                                          className="mt-0.5 h-3 w-3 shrink-0 rounded border-border/55 bg-background text-foreground"
                                        />
                                        <span className="text-[11px] text-foreground/90 line-clamp-2">
                                          &ldquo;{h.quoteText.slice(0, 120)}
                                          {h.quoteText.length > 120 ? "…" : ""}
                                          &rdquo;
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="ml-5 text-[11px] text-muted-foreground">
                                    No suggested quotes.
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                </form>
              )}

              <details className="mt-2 rounded border border-border/40 bg-background/60">
                <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-foreground/90">
                  View raw JSON
                </summary>
                <div className="max-h-64 overflow-auto border-t border-border/40">
                  {preview ? (
                    <pre className="whitespace-pre-wrap break-words p-2 text-[11px] text-foreground">
                      {preview}
                    </pre>
                  ) : (
                    <div className="px-3 py-4 text-[11px] text-muted-foreground">
                      This job does not have any output yet.
                    </div>
                  )}
                </div>
              </details>

              {openVikingTrace != null && (
                <details className="mt-2 rounded border border-border/40 bg-background/60">
                  <summary className="cursor-pointer px-2 py-1.5 text-[11px] text-foreground/90">
                    OpenViking trace (debug)
                  </summary>
                  <div className="max-h-64 overflow-auto border-t border-border/40">
                    <pre className="whitespace-pre-wrap break-words p-2 text-[11px] text-foreground">
                      {JSON.stringify(openVikingTrace, null, 2)}
                    </pre>
                    <p className="border-t border-border/40 px-2 py-1.5 text-[10px] text-muted-foreground">
                      API:{" "}
                      <code className="text-muted-foreground">
                        /api/v1/projects/{projectId}/synthesis/openviking-trace?jobId=
                        {job?.id}
                      </code>
                    </p>
                  </div>
                </details>
              )}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-3 py-6 text-[11px] text-muted-foreground">
              Run synthesis to see a live preview of the output here.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

