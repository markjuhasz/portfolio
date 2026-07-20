"use client";

import { ChevronDown, FolderOpen, Home } from "lucide-react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from "@web/components/ui/dropdown-menu";
import { Input } from "@web/components/ui/input";
import { parseProjectRoute } from "@web/lib/project-path";
import {
  buildProjectNavTree,
  leafLabelFromPathname,
  matchProjectNavPath,
  normalizePath,
  type ProjectNavNode
} from "@web/lib/project-nav-model";
import { cn } from "@web/lib/utils";

type OrgApi = {
  id: string;
  name: string;
  slug: string;
  projects: { id: string; name: string; slug: string }[];
};

type FlatProject = {
  projectId: string;
  projectName: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
};

export function WorkspaceOrgProjectBar() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const routeCtx = useMemo(() => parseProjectRoute(pathname), [pathname]);

  const [orgs, setOrgs] = useState<OrgApi[]>([]);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error">("idle");
  const [search, setSearch] = useState("");

  const loadOrgs = useCallback(async () => {
    setLoadState("loading");
    try {
      const res = await fetch("/api/v1/organizations", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as unknown;
      const list = Array.isArray(data) ? data : [];
      setOrgs(
        list.filter(
          (o): o is OrgApi =>
            !!o &&
            typeof o === "object" &&
            typeof (o as OrgApi).id === "string" &&
            typeof (o as OrgApi).name === "string" &&
            typeof (o as OrgApi).slug === "string" &&
            Array.isArray((o as OrgApi).projects)
        )
      );
      setLoadState("idle");
    } catch {
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    void loadOrgs();
  }, [loadOrgs]);

  const flatProjects = useMemo((): FlatProject[] => {
    const out: FlatProject[] = [];
    for (const o of orgs) {
      for (const p of o.projects) {
        out.push({
          projectId: p.id,
          projectName: p.name,
          orgId: o.id,
          orgName: o.name,
          orgSlug: o.slug
        });
      }
    }
    return out;
  }, [orgs]);

  const currentOrg = useMemo(() => {
    if (!routeCtx) return null;
    return (
      orgs.find(o => o.slug === routeCtx.spaceId || o.id === routeCtx.spaceId) ?? null
    );
  }, [orgs, routeCtx]);

  const currentProject = useMemo(() => {
    if (!routeCtx || !currentOrg) return null;
    return (
      currentOrg.projects.find(p => p.id === routeCtx.projectId) ?? null
    );
  }, [currentOrg, routeCtx]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return flatProjects;
    return flatProjects.filter(
      row =>
        row.projectName.toLowerCase().includes(q) ||
        row.orgName.toLowerCase().includes(q)
    );
  }, [flatProjects, search]);

  const orgLabel = currentOrg?.name ?? "Organization";
  const projectLabel = currentProject?.name ?? "Project";

  const base = routeCtx ? `/spaces/${routeCtx.spaceId}/projects/${routeCtx.projectId}` : "";
  const projectNavTree = useMemo(() => {
    if (!routeCtx) return [];
    return buildProjectNavTree({ base, safeLocalMode: false });
  }, [base, routeCtx]);
  const matched = useMemo(() => {
    if (!routeCtx) return [];
    return matchProjectNavPath(projectNavTree, pathname, base);
  }, [projectNavTree, pathname, routeCtx, base]);
  const leaf = useMemo(() => {
    if (!routeCtx) return null;
    return leafLabelFromPathname({ base, pathname, matched });
  }, [base, pathname, matched, routeCtx]);

  const interviewIdForBreadcrumb = useMemo(() => {
    if (!base) return null;
    const p = normalizePath(pathname);
    const prefix = `${normalizePath(base)}/interviews/`;
    if (!p.startsWith(prefix)) return null;
    const rest = p.slice(prefix.length);
    const id = rest.split("/").filter(Boolean)[0];
    if (!id || id === "new") return null;
    return id;
  }, [base, pathname]);

  const [interviewCrumbLabel, setInterviewCrumbLabel] = useState<string | null>(null);

  useEffect(() => {
    setInterviewCrumbLabel(null);
    if (!interviewIdForBreadcrumb) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/v1/interviews/${interviewIdForBreadcrumb}`, {
          cache: "no-store"
        });
        if (!res.ok) return;
        const data = (await res.json()) as { displayLabel?: string };
        if (cancelled || typeof data.displayLabel !== "string") return;
        const t = data.displayLabel.trim();
        if (t) setInterviewCrumbLabel(t);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [interviewIdForBreadcrumb]);

  const crumbItems = useMemo(() => {
    if (!routeCtx) return [];
    const out: {
      key: string;
      label: string;
      href?: string;
      siblings?: ProjectNavNode[];
      currentId?: string;
    }[] = [];
    for (let i = 0; i < matched.length; i++) {
      const node = matched[i]!;
      const parent = i === 0 ? null : matched[i - 1]!;
      const siblings = parent?.children ?? projectNavTree;
      out.push({
        key: node.id,
        label: node.label,
        href: node.href,
        siblings,
        currentId: node.id
      });
    }
    const leafLabel =
      interviewCrumbLabel && interviewIdForBreadcrumb ? interviewCrumbLabel : leaf;
    if (
      leafLabel &&
      (matched.length === 0 || leafLabel !== matched[matched.length - 1]!.label)
    ) {
      out.push({ key: "leaf", label: leafLabel });
    }
    return out;
  }, [
    matched,
    leaf,
    projectNavTree,
    routeCtx,
    interviewCrumbLabel,
    interviewIdForBreadcrumb
  ]);

  if (!routeCtx) {
    return null;
  }

  return (
    <div className="flex min-w-0 max-w-full items-center gap-1">
      <Link
        href="/"
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none",
          "ring-1 ring-transparent hover:bg-muted/40 hover:text-foreground",
          "focus-visible:ring-2 focus-visible:ring-ring/50"
        )}
        aria-label="Home"
      >
        <Home className="size-4" aria-hidden />
      </Link>

      <span className="text-muted-foreground/60">/</span>

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "inline-flex min-w-0 max-w-[12rem] items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-foreground/90 outline-none",
            "ring-1 ring-transparent hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50"
          )}
          aria-label="Switch organization"
        >
          <span className="min-w-0 truncate">{orgLabel}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground opacity-80" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="bottom"
          className="w-[min(100vw-2rem,18rem)] max-w-[18rem] p-1"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Organisations
            </DropdownMenuLabel>
            {loadState === "loading" && orgs.length === 0 && (
              <DropdownMenuItem disabled className="text-xs">
                Loading…
              </DropdownMenuItem>
            )}
            {loadState === "error" && (
              <DropdownMenuItem
                className="text-xs"
                onClick={() => {
                  void loadOrgs();
                }}
              >
                Couldn&apos;t load — tap to retry
              </DropdownMenuItem>
            )}
            {orgs.map(o => {
              const firstProjectId = o.projects[0]?.id ?? null;
              const preferProject =
                o.projects.some(p => p.id === routeCtx.projectId) ? routeCtx.projectId : null;
              const nextProjectId = preferProject ?? firstProjectId;
              const href =
                nextProjectId != null ? `/spaces/${o.slug}/projects/${nextProjectId}` : "/";
              const isCurrent = currentOrg?.id === o.id || currentOrg?.slug === o.slug;
              return (
                <DropdownMenuItem
                  key={o.id}
                  disabled={nextProjectId == null}
                  onClick={() => {
                    if (nextProjectId == null) return;
                    router.push(href);
                  }}
                  className={cn("text-sm", isCurrent && "bg-muted/60 font-medium")}
                >
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                </DropdownMenuItem>
              );
            })}
            {loadState === "idle" && orgs.length === 0 && (
              <DropdownMenuItem disabled className="text-xs">
                No organisations
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <span className="text-muted-foreground/60">/</span>

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "inline-flex min-w-0 max-w-[14rem] items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground outline-none",
            "ring-1 ring-transparent hover:bg-muted/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          )}
          aria-label="Switch project"
        >
          <span className="min-w-0 truncate">{projectLabel}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-80" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="bottom"
          className="w-[min(100vw-2rem,22rem)] max-w-[22rem] p-0"
        >
          <div className="border-b border-border/15 p-2">
            <Input
              placeholder="Search projects…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="h-8 bg-input-fill text-sm"
              autoComplete="off"
            />
          </div>
          <DropdownMenuGroup className="max-h-[min(60vh,20rem)] overflow-y-auto p-1">
            <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Projects
            </DropdownMenuLabel>
            {loadState === "loading" && filteredProjects.length === 0 && (
              <DropdownMenuItem disabled className="text-xs">
                Loading…
              </DropdownMenuItem>
            )}
            {loadState === "error" && (
              <DropdownMenuItem
                className="text-xs"
                onClick={() => {
                  void loadOrgs();
                }}
              >
                Couldn&apos;t load — tap to retry
              </DropdownMenuItem>
            )}
            {filteredProjects.map(row => {
              const spaceKey = row.orgSlug;
              const href = `/spaces/${spaceKey}/projects/${row.projectId}`;
              const isCurrent =
                routeCtx.projectId === row.projectId &&
                (routeCtx.spaceId === row.orgSlug || routeCtx.spaceId === row.orgId);
              return (
                <DropdownMenuItem
                  key={`${row.orgId}:${row.projectId}`}
                  onClick={() => {
                    router.push(href);
                    setSearch("");
                  }}
                  className={cn(
                    "flex flex-col items-start gap-0.5 py-2",
                    isCurrent && "bg-muted/60 font-medium"
                  )}
                >
                  <span className="flex w-full min-w-0 items-center gap-2 text-sm text-foreground">
                    <FolderOpen className="size-3.5 shrink-0 opacity-70" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{row.projectName}</span>
                  </span>
                  <span className="pl-5 text-[11px] text-muted-foreground">
                    {row.orgName}
                  </span>
                </DropdownMenuItem>
              );
            })}
            {loadState === "idle" && filteredProjects.length === 0 && (
              <DropdownMenuItem disabled className="text-xs">
                No matching projects
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {crumbItems.map((c, idx) => {
        const withDropdown = !!c.siblings && c.siblings.length > 0 && c.key !== "leaf";
        return (
          <span key={`${c.key}:${idx}`} className="flex min-w-0 items-center gap-1">
            <span className="text-muted-foreground/60">/</span>
            {withDropdown ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn(
                    "inline-flex min-w-0 max-w-[14rem] items-center gap-1 rounded-md px-2 py-1 text-sm outline-none",
                    idx === crumbItems.length - 1
                      ? "text-foreground/90"
                      : "text-muted-foreground hover:text-foreground",
                    "ring-1 ring-transparent hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50"
                  )}
                  aria-label={`Open ${c.label} menu`}
                >
                  <span className="min-w-0 truncate">{c.label}</span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-80" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="bottom"
                  className="w-[min(100vw-2rem,18rem)] max-w-[18rem] p-1"
                >
                  {c.siblings!.map(sib => {
                    const active = sib.id === c.currentId;
                    return (
                      <DropdownMenuItem
                        key={sib.id}
                        onClick={() => router.push(sib.href)}
                        className={cn("text-sm", active && "bg-muted/60 font-medium")}
                      >
                        <span className="min-w-0 flex-1 truncate">{sib.label}</span>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : c.href ? (
              <Link
                href={c.href}
                className={cn(
                  "rounded-md px-2 py-1 text-sm outline-none",
                  "text-muted-foreground ring-1 ring-transparent hover:bg-muted/40 hover:text-foreground",
                  "focus-visible:ring-2 focus-visible:ring-ring/50"
                )}
              >
                <span className="truncate">{c.label}</span>
              </Link>
            ) : (
              <span className="min-w-0 truncate px-2 py-1 text-sm text-foreground/90">
                {c.label}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
