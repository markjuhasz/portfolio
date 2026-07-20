"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SurveyOverviewAggregation } from "@web/components/survey-overview-aggregation";

type SurveyTemplate = {
  id: string;
  projectId: string | null;
  name: string;
  questions: unknown;
};

type SurveyInstance = {
  id: string;
  name: string;
  sourceFileName: string | null;
  templateId: string | null;
  template?: { id: string; name: string } | null;
  responses: Record<string, string>[];
  stats?: { rowCount: number; columnCount: number };
  updatedAt: string | Date;
};

function toQuestionDefs(input: string): { id: string; label: string }[] | null {
  try {
    const parsed = JSON.parse(input) as unknown;
    if (!Array.isArray(parsed)) return null;
    const out = parsed
      .filter(
        row =>
          !!row &&
          typeof row === "object" &&
          !Array.isArray(row) &&
          typeof (row as Record<string, unknown>).id === "string" &&
          typeof (row as Record<string, unknown>).label === "string"
      )
      .map(row => {
        const r = row as { id: string; label: string };
        return { id: r.id.trim(), label: r.label.trim() };
      })
      .filter(r => r.id && r.label);
    return out;
  } catch {
    return null;
  }
}

const PREVIEW_ROWS = 5;

export function SurveyWorkspace({
  spaceId,
  projectId,
  initialTemplates,
  initialInstances
}: {
  spaceId: string;
  projectId: string;
  initialTemplates: SurveyTemplate[];
  initialInstances: SurveyInstance[];
}) {
  const router = useRouter();
  const leftColumnRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"templates" | "instances">("instances");
  const [templates, setTemplates] = useState(initialTemplates);
  const [instances, setInstances] = useState(initialInstances);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasUploadFile, setHasUploadFile] = useState(false);
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(
    null
  );

  const selectedInstance = useMemo(
    () => instances.find(i => i.id === selectedInstanceId) ?? null,
    [instances, selectedInstanceId]
  );

  const overviewColumns = useMemo(() => {
    if (!selectedInstance || selectedInstance.responses.length === 0) return [];
    return Object.keys(selectedInstance.responses[0] ?? {}).sort();
  }, [selectedInstance]);

  useEffect(() => {
    if (!selectedInstanceId) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (leftColumnRef.current?.contains(t)) return;
      setSelectedInstanceId(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [selectedInstanceId]);

  async function refreshData() {
    const [tplRes, instRes] = await Promise.all([
      fetch(`/api/v1/projects/${projectId}/surveys/templates`, {
        cache: "no-store"
      }),
      fetch(`/api/v1/projects/${projectId}/surveys/instances`, {
        cache: "no-store"
      })
    ]);
    if (tplRes.ok) {
      const j = (await tplRes.json()) as { templates: SurveyTemplate[] };
      setTemplates(j.templates ?? []);
    }
    if (instRes.ok) {
      const j = (await instRes.json()) as { instances: SurveyInstance[] };
      const rows = j.instances ?? [];
      setInstances(rows);
      setSelectedInstanceId(prev => {
        if (prev && rows.some(r => r.id === prev)) return prev;
        return null;
      });
    }
    router.refresh();
  }

  async function createTemplate(formData: FormData) {
    setError(null);
    setBusy(true);
    try {
      const name = String(formData.get("name") ?? "").trim();
      const rawQuestions = String(formData.get("questions") ?? "").trim();
      const questions = toQuestionDefs(rawQuestions);
      if (!name || !questions) {
        setError("Template name and valid questions JSON are required.");
        return;
      }
      const res = await fetch(`/api/v1/projects/${projectId}/surveys/templates`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, questions })
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Failed to create template.");
        return;
      }
      await refreshData();
    } finally {
      setBusy(false);
    }
  }

  async function uploadCsv(formData: FormData) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/surveys/instances`, {
        method: "POST",
        body: formData
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Failed to upload CSV.");
        return;
      }
      const j = (await res.json()) as { instance?: SurveyInstance };
      await refreshData();
      if (j.instance?.id) {
        setSelectedInstanceId(j.instance.id);
      }
      setTab("instances");
    } finally {
      setBusy(false);
    }
  }

  async function createManual(formData: FormData) {
    setError(null);
    setBusy(true);
    try {
      const name = String(formData.get("name") ?? "").trim();
      const templateId = String(formData.get("templateId") ?? "").trim();
      const rows = Number(formData.get("rows") ?? "3");
      const colsRaw = String(formData.get("columns") ?? "question,answer")
        .split(",")
        .map(v => v.trim())
        .filter(Boolean);
      if (!name || colsRaw.length === 0) {
        setError("Manual survey needs a name and at least one column.");
        return;
      }
      const responses = Array.from({ length: Math.max(1, rows) }, () => {
        const out: Record<string, string> = {};
        for (const c of colsRaw) out[c] = "";
        return out;
      });
      const res = await fetch(`/api/v1/projects/${projectId}/surveys/instances`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          templateId: templateId || null,
          responses
        })
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Failed to create manual survey.");
        return;
      }
      const j = (await res.json()) as { instance?: SurveyInstance };
      await refreshData();
      if (j.instance?.id) {
        setSelectedInstanceId(j.instance.id);
      }
      setTab("instances");
    } finally {
      setBusy(false);
    }
  }

  function toggleInstanceSelection(id: string) {
    setSelectedInstanceId(prev => (prev === id ? null : id));
  }

  const detailHref = (id: string) =>
    `/spaces/${spaceId}/projects/${projectId}/collecting/evidence/surveys/${id}?mode=view`;

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded border border-border/40 bg-card/60 p-1 text-xs">
        <button
          type="button"
          className={`rounded px-3 py-1 ${tab === "templates" ? "bg-muted text-foreground" : "text-muted-foreground"}`}
          onClick={() => setTab("templates")}
        >
          Templates
        </button>
        <button
          type="button"
          className={`rounded px-3 py-1 ${tab === "instances" ? "bg-muted text-foreground" : "text-muted-foreground"}`}
          onClick={() => setTab("instances")}
        >
          Instances
        </button>
      </div>

      {error && (
        <div className="rounded border border-rose-900 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {tab === "templates" && (
        <section className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <div className="rounded border border-border/40 bg-card/40 p-3">
            <h3 className="mb-2 text-sm font-medium text-foreground">Existing templates</h3>
            <ul className="space-y-2 text-xs">
              {templates.map(t => (
                <li key={t.id} className="rounded border border-border/40 bg-background/40 px-2 py-2">
                  <div className="font-medium text-foreground">{t.name}</div>
                  <div className="text-muted-foreground">{t.projectId ? "Project template" : "Shared template"}</div>
                </li>
              ))}
              {templates.length === 0 && <li className="text-muted-foreground">No templates yet.</li>}
            </ul>
          </div>
          <form action={createTemplate} className="space-y-2 rounded border border-border/40 bg-card/40 p-3">
            <h3 className="text-sm font-medium text-foreground">Create template</h3>
            <input name="name" placeholder="Template name" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground" />
            <textarea
              name="questions"
              rows={8}
              defaultValue={`[\n  { "id": "q1", "label": "How satisfied are you?" },\n  { "id": "q2", "label": "What can we improve?" }\n]`}
              className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground"
            />
            <button disabled={busy} type="submit" className="rounded bg-emerald-500 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
              Save template
            </button>
          </form>
        </section>
      )}

      {tab === "instances" && (
        <section className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <div ref={leftColumnRef} className="space-y-3">
            <div className="rounded border border-border/40 bg-card/40 p-3">
              <h3 className="mb-1 text-sm font-medium text-foreground">Your surveys</h3>
              <p className="mb-3 text-[11px] text-muted-foreground">
                Click a survey for an overview. Click again, or click outside this column, to deselect and focus on upload.
              </p>
              <ul className="space-y-2 text-xs">
                {instances.map(i => {
                  const rowCount = i.stats?.rowCount ?? i.responses.length;
                  const colCount =
                    i.stats?.columnCount ??
                    (i.responses[0] ? Object.keys(i.responses[0]).length : 0);
                  const selected = selectedInstanceId === i.id;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={() => toggleInstanceSelection(i.id)}
                        className={`w-full rounded border px-2 py-2 text-left transition-colors ${selected ? "border-sky-500 bg-sky-950/25 ring-1 ring-sky-500/40" : "border-border/40 bg-background/40 hover:bg-muted/40"}`}
                      >
                        <div className="font-medium text-foreground">{i.name}</div>
                        <div className="text-muted-foreground">
                          {rowCount} row{rowCount === 1 ? "" : "s"}
                          {colCount > 0 ? ` · ${colCount} column${colCount === 1 ? "" : "s"}` : ""}
                          {i.template?.name ? ` · ${i.template.name}` : ""}
                        </div>
                        {i.sourceFileName ? (
                          <div className="mt-0.5 truncate text-[10px] text-muted-foreground/90">
                            File: {i.sourceFileName}
                          </div>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
                {instances.length === 0 && <li className="text-muted-foreground">No surveys yet.</li>}
              </ul>
            </div>

            {selectedInstance && (
              <div className="rounded border border-border/40 bg-card/50 p-3 ring-1 ring-border/30">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">Overview</h4>
                    <p className="text-[11px] text-muted-foreground">
                      {selectedInstance.name} — aggregated view below; edit cells on the survey page.
                    </p>
                  </div>
                  <Link
                    href={detailHref(selectedInstance.id)}
                    className="rounded bg-sky-600/90 px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-95"
                  >
                    View details
                  </Link>
                </div>
                <dl className="mb-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                  <div className="rounded border border-border/30 bg-background/30 px-2 py-1.5">
                    <dt className="text-muted-foreground">Rows</dt>
                    <dd className="font-medium text-foreground">
                      {selectedInstance.stats?.rowCount ?? selectedInstance.responses.length}
                    </dd>
                  </div>
                  <div className="rounded border border-border/30 bg-background/30 px-2 py-1.5">
                    <dt className="text-muted-foreground">Columns</dt>
                    <dd className="font-medium text-foreground">
                      {overviewColumns.length}
                    </dd>
                  </div>
                  <div className="col-span-2 rounded border border-border/30 bg-background/30 px-2 py-1.5 sm:col-span-1">
                    <dt className="text-muted-foreground">Updated</dt>
                    <dd className="font-medium text-foreground">
                      {new Date(selectedInstance.updatedAt).toLocaleString()}
                    </dd>
                  </div>
                </dl>
                {selectedInstance.responses.length > 0 && overviewColumns.length > 0 ? (
                  <div className="max-h-[min(70vh,720px)] overflow-y-auto rounded-lg bg-background/25 px-1 py-2">
                    <SurveyOverviewAggregation
                      key={selectedInstance.id}
                      responses={selectedInstance.responses}
                      projectId={projectId}
                      surveyInstanceId={selectedInstance.id}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No rows yet — upload CSV or add data manually.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <form action={uploadCsv} className="space-y-2 rounded border border-border/40 bg-card/40 p-3">
              <h3 className="text-sm font-medium text-foreground">Upload CSV</h3>
              <input name="name" placeholder="Instance name (optional)" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground" />
              <select name="templateId" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground">
                <option value="">No template</option>
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <input
                type="file"
                name="csvFile"
                accept=".csv,text/csv"
                className="w-full text-xs text-foreground/90"
                onChange={e => setHasUploadFile((e.target.files?.length ?? 0) > 0)}
              />
              <button disabled={busy || !hasUploadFile} type="submit" className="rounded bg-emerald-500 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
                Upload survey CSV
              </button>
              {!hasUploadFile && (
                <p className="text-[11px] text-muted-foreground">Attach a CSV file to enable upload.</p>
              )}
            </form>

            <form action={createManual} className="space-y-2 rounded border border-border/40 bg-card/40 p-3">
              <h3 className="text-sm font-medium text-foreground">Add manually</h3>
              <input name="name" placeholder="Manual survey name" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground" />
              <select name="templateId" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground">
                <option value="">No template</option>
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <input name="columns" defaultValue="question,answer" className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground" />
              <input type="number" name="rows" min={1} max={50} defaultValue={3} className="w-full rounded border border-border/50 bg-background px-2 py-1 text-xs text-foreground" />
              <button disabled={busy} type="submit" className="rounded bg-emerald-500 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
                Create manual survey
              </button>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
