"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronDown, Plus, Search } from "lucide-react";

import { Button } from "@web/components/ui/button";
import { Input } from "@web/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle
} from "@web/components/ui/sheet";
import { InternetIsolationTest } from "@web/components/internet-isolation-test";
import { cn } from "@web/lib/utils";
import { slugFromName } from "@web/lib/project-slug";

export type HomeProjectItem = {
  id: string;
  name: string;
  slug: string;
  status: string;
  productArea: string | null;
  organizationSlug: string;
};

type CreateProjectJson = {
  id: string;
  organizationSlug: string;
  slug: string;
  error?: string;
};

function statusLabel(s: string) {
  if (s === "active") return "Active";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function HomeProjectsView({
  projects,
  databaseUnavailable = false
}: {
  projects: HomeProjectItem[];
  /** When true, list failed to load (e.g. DB down); show a banner instead of a 500. */
  databaseUnavailable?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [name, setName] = useState("");
  const [productArea, setProductArea] = useState("");
  const [slugOverride, setSlugOverride] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const statuses = useMemo(() => {
    const u = new Set(projects.map(p => p.status));
    return [...u].sort();
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter(p => {
      if (statusFilter !== "all" && p.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.name} ${p.productArea ?? ""} ${p.status}`.toLowerCase();
      return hay.includes(q);
    });
  }, [projects, query, statusFilter]);

  const previewSlug = slugFromName(slugOverride.trim() || name);

  function openCreate() {
    setFormError(null);
    setName("");
    setProductArea("");
    setSlugOverride("");
    setSheetOpen(true);
  }

  function closeSheet(open: boolean) {
    setSheetOpen(open);
    if (!open) {
      setFormError(null);
      setBusy(false);
    }
  }

  async function submitCreate() {
    setFormError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Enter a project name.");
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, string> = {
        name: trimmed,
        ...(productArea.trim() ? { productArea: productArea.trim() } : {}),
        ...(slugOverride.trim() ? { slug: slugOverride.trim() } : {})
      };
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(body)
      });
      const data = (await res.json().catch(() => ({}))) as CreateProjectJson & {
        error?: string;
      };
      if (!res.ok) {
        setFormError(
          typeof data.error === "string" ? data.error : "Could not create project."
        );
        return;
      }
      if (!data.id || !data.organizationSlug) {
        setFormError("Unexpected response from server.");
        return;
      }
      setSheetOpen(false);
      router.push(`/spaces/${data.organizationSlug}/projects/${data.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Research projects
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Browse your workspace, then open a project for interviews, synthesis,
            and recommendations work.
          </p>
        </div>
        <Button
          type="button"
          className="shrink-0 gap-1.5 self-start sm:self-auto"
          onClick={openCreate}
          disabled={databaseUnavailable}
          title={
            databaseUnavailable
              ? "Fix database connection (DATABASE_URL) before creating a project."
              : undefined
          }
        >
          <Plus className="size-4" data-icon="inline-start" />
          New project
        </Button>
      </header>

      {databaseUnavailable ? (
        <div
          role="alert"
          className="rounded-xl bg-amber-950/35 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-800/40 dark:bg-amber-950/50 dark:text-amber-50"
        >
          <p className="font-medium text-amber-50">Database unavailable</p>
          <p className="mt-1 text-amber-100/90 dark:text-amber-100/85">
            The app could not reach your Postgres server. Check that{" "}
            <code className="rounded bg-background/30 px-1 py-0.5 font-mono text-xs">
              DATABASE_URL
            </code>{" "}
            is correct, the database is running, and your network allows the connection—then
            refresh this page.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search by name, area, or status…"
            className="pl-9"
            aria-label="Search projects"
          />
        </div>

        {statuses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Status</span>
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                statusFilter === "all"
                  ? "bg-secondary text-secondary-foreground ring-border/25"
                  : "bg-muted/40 text-muted-foreground ring-border/15 hover:bg-muted/70 hover:text-foreground"
              )}
            >
              All
            </button>
            {statuses.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  statusFilter === s
                    ? "bg-secondary text-secondary-foreground ring-border/25"
                    : "bg-muted/40 text-muted-foreground ring-border/15 hover:bg-muted/70 hover:text-foreground"
                )}
              >
                {statusLabel(s)}
              </button>
            ))}
          </div>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl bg-card/50 px-6 py-16 text-center ring-1 ring-border/15">
          <p className="max-w-sm text-sm text-muted-foreground">
            {databaseUnavailable
              ? "Projects could not be loaded. After the database is reachable, refresh this page."
              : "No projects yet. Create one to start capturing interviews and evidence."}
          </p>
          <Button
            type="button"
            onClick={openCreate}
            className="gap-1.5"
            disabled={databaseUnavailable}
          >
            <Plus className="size-4" data-icon="inline-start" />
            New project
          </Button>
        </div>
      ) : (
        <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {filtered.map(project => (
            <li key={project.id}>
              <Link
                href={`/spaces/${project.organizationSlug}/projects/${project.id}`}
                className="block h-full rounded-2xl bg-card/55 p-4 ring-1 ring-border/15 transition-[background-color,box-shadow] hover:bg-card/75 hover:ring-border/35 focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
              >
                <div className="flex h-full min-h-[7.5rem] flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 font-medium text-foreground">
                      {project.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-muted/50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      {project.status}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {project.productArea?.trim()
                      ? project.productArea
                      : "No product area"}
                  </p>
                  <span className="mt-auto pt-1 text-[11px] text-muted-foreground/80">
                    /{project.slug}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {projects.length > 0 && filtered.length === 0 && (
        <p className="text-center text-sm text-muted-foreground">
          No projects match your search or filters.
        </p>
      )}

      <footer className="mt-auto flex flex-col gap-4 pt-4 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {projects.length} project{projects.length === 1 ? "" : "s"} in this workspace
          </span>
          {query.trim() || statusFilter !== "all" ? (
            <span>
              Showing {filtered.length} of {projects.length}
            </span>
          ) : null}
        </div>
        <InternetIsolationTest />
      </footer>

      <Sheet open={sheetOpen} onOpenChange={closeSheet}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>New project</SheetTitle>
            <SheetDescription>
              Name your research effort. A URL-safe slug is generated automatically;
              you can override it under Advanced.
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-2">
            {formError ? (
              <p
                className="rounded-md bg-destructive/12 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {formError}
              </p>
            ) : null}

            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">Name</span>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Onboarding experience"
                autoFocus
                aria-required
              />
            </label>

            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">Product area (optional)</span>
              <Input
                value={productArea}
                onChange={e => setProductArea(e.target.value)}
                placeholder="e.g. Activation"
              />
            </label>

            <p className="rounded-lg bg-muted/30 px-3 py-2 text-xs text-muted-foreground ring-1 ring-border/10">
              <span className="font-medium text-foreground/90">Slug preview: </span>
              <code className="text-foreground/85">{previewSlug}</code>
              <span className="mt-1 block text-[11px] text-muted-foreground/90">
                If this slug is already taken, a suffix like{" "}
                <code className="text-foreground/80">-2</code> is added automatically.
              </span>
            </p>

            <details className="group rounded-lg ring-1 ring-border/15">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-foreground marker:content-[''] hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                Advanced
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-border/10 px-3 pb-3">
                <label className="mt-3 block space-y-1.5 text-sm">
                  <span className="text-muted-foreground">Slug override</span>
                  <Input
                    value={slugOverride}
                    onChange={e => setSlugOverride(e.target.value)}
                    placeholder="Leave blank to derive from name"
                    aria-label="Slug override"
                  />
                </label>
              </div>
            </details>
          </div>

          <SheetFooter className="flex flex-row flex-wrap justify-end gap-2 border-t border-border/15 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => closeSheet(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void submitCreate()}>
              {busy ? "Creating…" : "Create project"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
