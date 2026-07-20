"use client";

import type { ComponentType, ReactNode } from "react";
import { useCallback, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Database,
  Home,
  Lightbulb,
  Map as MapIcon,
  MessageSquareCode,
  MessageCircle,
  PanelLeftIcon,
  Settings2,
  Sparkles
} from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from "@web/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar
} from "@web/components/ui/sidebar";
import { cn } from "@web/lib/utils";
import { buildProjectNavTree, type ProjectNavNode } from "@web/lib/project-nav-model";
type Props = {
  spaceId: string;
  projectId: string;
  /** Server `OPENVIKING_ENABLED` — show OpenViking note in sidebar when set. */
  openVikingEnabled?: boolean;
  /** Server `SAFE_LOCAL_MODE` — hide AI-powered entries while keeping manual flows. */
  safeLocalMode?: boolean;
};

function normalizePath(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function pathMatches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function useRememberedOpen(key: string, defaultOpen: boolean) {
  const [open, setOpen] = useState<boolean>(defaultOpen);

  useLayoutEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw != null) setOpen(raw === "1");
    } catch {}
  }, [key]);

  const setOpenPersist = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      setOpen(prev => {
        const next = typeof value === "function" ? value(prev) : value;
        try {
          window.localStorage.setItem(key, next ? "1" : "0");
        } catch {}
        return next;
      });
    },
    [key]
  );

  return [open, setOpenPersist] as const;
}

function collectingGroupActive(pathname: string, base: string) {
  return (
    pathMatches(pathname, `${base}/collecting`) ||
    pathMatches(pathname, `${base}/interviews`) ||
    pathMatches(pathname, `${base}/participants`)
  );
}

function processingGroupActive(pathname: string, base: string) {
  return (
    pathMatches(pathname, `${base}/processing`) ||
    pathMatches(pathname, `${base}/processing/coding`) ||
    pathMatches(pathname, `${base}/themes`) ||
    pathMatches(pathname, `${base}/synthesis`) ||
    pathMatches(pathname, `${base}/workbench`)
  );
}

function outcomesGroupActive(pathname: string, base: string) {
  return (
    pathMatches(pathname, `${base}/outcomes`) ||
    pathMatches(pathname, `${base}/library`) ||
    pathMatches(pathname, `${base}/observations`) ||
    pathMatches(pathname, `${base}/deliverables`)
  );
}

function NavLinkTop({
  href,
  exact,
  icon: Icon,
  label
}: {
  href: string;
  exact?: boolean;
  icon: ComponentType<{ className?: string }>;
  label: string;
}) {
  const pathname = normalizePath(usePathname() ?? "");
  const active = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        render={<Link href={href} />}
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function NavLinkSub({
  href,
  icon: Icon,
  label,
  projectBase,
  activeMatch = "prefix",
  /** When set, active state follows this path (e.g. detail URLs under another segment). */
  activeWhenPrefix,
  /** Optional list of prefixes that should explicitly NOT activate this item. */
  excludePrefix
}: {
  href: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  /** Required when `activeMatch` is `insightsList`. */
  projectBase?: string;
  activeMatch?: "prefix" | "exact" | "insightsList";
  activeWhenPrefix?: string | string[];
  excludePrefix?: string | string[];
}) {
  const pathname = normalizePath(usePathname() ?? "");
  let active = false;
  const prefixList =
    activeWhenPrefix == null
      ? []
      : Array.isArray(activeWhenPrefix)
        ? activeWhenPrefix
        : [activeWhenPrefix];
  const viaLinkedRoute = prefixList.some(
    p => pathname === p || pathname.startsWith(`${p}/`)
  );

  const excludeList =
    excludePrefix == null
      ? []
      : Array.isArray(excludePrefix)
        ? excludePrefix
        : [excludePrefix];

  if (viaLinkedRoute) {
    active = true;
  } else if (activeMatch === "exact") {
    active = pathname === href;
  } else if (activeMatch === "insightsList") {
    const root = `${projectBase ?? ""}/insights`;
    if (pathname === `${root}/list` || pathname.startsWith(`${root}/list/`)) {
      active = true;
    } else if (pathname.startsWith(`${root}/`)) {
      const rest = pathname.slice(root.length + 1);
      const first = rest.split("/")[0] ?? "";
      const reserved = new Set([
        "list",
        "journey-steps",
        "section",
        "themes"
      ]);
      active = first !== "" && !reserved.has(first);
    }
  } else {
    active = pathname === href || pathname.startsWith(`${href}/`);
  }

  if (
    active &&
    excludeList.some(
      p => pathname === p || pathname.startsWith(`${p}/`)
    )
  ) {
    active = false;
  }

  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        isActive={active}
        size="sm"
        render={<Link href={href} />}
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  );
}

function CollapsibleNavGroup({
  title,
  overviewHref,
  icon: Icon,
  isOverviewActive,
  defaultOpen = false,
  children
}: {
  title: string;
  overviewHref: string;
  icon: ComponentType<{ className?: string }>;
  isOverviewActive: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const { state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const [open, setOpen] = useRememberedOpen(
    `projectSidebar.groupOpen:${title}`,
    defaultOpen || isOverviewActive
  );

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarGroup className="py-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <div className="flex w-full min-w-0 items-stretch gap-0">
              <SidebarMenuButton
                isActive={isOverviewActive}
                tooltip={title}
                className={cn("min-w-0 flex-1", collapsed && "justify-center")}
                render={<Link href={overviewHref} />}
              >
                <Icon />
                <span className={cn("truncate", collapsed && "sr-only")}>
                  {title}
                </span>
              </SidebarMenuButton>
              {!collapsed && (
                <CollapsibleTrigger
                  type="button"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sidebar-foreground ring-sidebar-ring outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&>svg]:size-4 [&>svg]:shrink-0"
                  aria-label={`Expand or collapse ${title}`}
                >
                  {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </CollapsibleTrigger>
              )}
            </div>
            <CollapsibleContent>
              <SidebarMenuSub>{children}</SidebarMenuSub>
            </CollapsibleContent>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </Collapsible>
  );
}

function NavSubSection({
  groupKey,
  label,
  defaultOpen = false,
  children
}: {
  groupKey: string;
  label: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useRememberedOpen(
    `projectSidebar.subOpen:${groupKey}:${label}`,
    defaultOpen
  );

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="group/subsection space-y-1"
    >
      <CollapsibleTrigger
        type="button"
        className="flex w-full items-center justify-between rounded px-2 pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground hover:bg-muted/40 hover:text-foreground/90"
      >
        <span>{label}</span>
        {open ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub>{children}</SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function ProjectSidebar({
  spaceId,
  projectId,
  openVikingEnabled = false,
  safeLocalMode = false
}: Props) {
  const pathname = normalizePath(usePathname() ?? "");
  const base = `/spaces/${spaceId}/projects/${projectId}`;
  const { toggleSidebar } = useSidebar();

  const tree = buildProjectNavTree({ base, safeLocalMode });
  const byId = new Map<string, ProjectNavNode>();
  const walk = (nodes: ProjectNavNode[]) => {
    for (const n of nodes) {
      byId.set(n.id, n);
      if (n.children) walk(n.children);
    }
  };
  walk(tree);

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarContent className="pt-2">
        <SidebarGroup className="py-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip="Toggle sidebar"
                onClick={toggleSidebar}
                className="text-sidebar-foreground/75 [&>svg]:text-sidebar-foreground/55"
              >
                <PanelLeftIcon />
                <span>Toggle sidebar</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <NavLinkTop
              href={byId.get("overview")?.href ?? base}
              exact
              icon={Home}
              label={byId.get("overview")?.label ?? "Overview"}
            />
          </SidebarMenu>
        </SidebarGroup>

        <CollapsibleNavGroup
          title={byId.get("collecting")?.label ?? "Collecting"}
          overviewHref={byId.get("collecting")?.href ?? `${base}/collecting`}
          icon={Database}
          isOverviewActive={collectingGroupActive(pathname, base)}
        >
          <NavSubSection
            groupKey="Collecting"
            label={byId.get("collecting-planning")?.label ?? "Planning"}
            defaultOpen
          >
            <NavLinkSub
              href={
                byId.get("collecting-planning-calendar")?.href ??
                `${base}/collecting/planning/calendar`
              }
              icon={Database}
              label={byId.get("collecting-planning-calendar")?.label ?? "Calendar"}
            />
            <NavLinkSub
              href={
                byId.get("collecting-planning-research-plan")?.href ??
                `${base}/collecting/planning/research-plan`
              }
              icon={Database}
              label={byId.get("collecting-planning-research-plan")?.label ?? "Research Plan"}
            />
            <NavLinkSub
              href={
                byId.get("collecting-planning-research-questions")?.href ??
                `${base}/collecting/planning/research-questions`
              }
              icon={Database}
              label={
                byId.get("collecting-planning-research-questions")?.label ??
                "Research Questions"
              }
            />
          </NavSubSection>

          <NavSubSection
            groupKey="Collecting"
            label={byId.get("collecting-participants")?.label ?? "Participants"}
            defaultOpen
          >
            <NavLinkSub
              href={
                byId.get("collecting-participants-participants")?.href ??
                `${base}/collecting/participants`
              }
              icon={Database}
              label={byId.get("collecting-participants-participants")?.label ?? "Participants"}
              activeWhenPrefix={`${base}/participants`}
            />
            <NavLinkSub
              href={
                byId.get("collecting-participants-personas")?.href ??
                `${base}/outcomes/personas`
              }
              icon={Database}
              label={byId.get("collecting-participants-personas")?.label ?? "Personas"}
              activeWhenPrefix={`${base}/deliverables/personas`}
            />
          </NavSubSection>

          <NavSubSection
            groupKey="Collecting"
            label={byId.get("collecting-evidence")?.label ?? "Evidence"}
            defaultOpen
          >
            <NavLinkSub
              href={
                byId.get("collecting-evidence-sessions")?.href ??
                `${base}/collecting/evidence/sessions`
              }
              icon={Database}
              label={byId.get("collecting-evidence-sessions")?.label ?? "Sessions"}
              activeWhenPrefix={`${base}/interviews`}
            />
            <NavLinkSub
              href={
                byId.get("collecting-evidence-feedback")?.href ??
                `${base}/collecting/evidence/feedback`
              }
              icon={Database}
              label={byId.get("collecting-evidence-feedback")?.label ?? "Feedback"}
            />
            <NavLinkSub
              href={
                byId.get("collecting-evidence-surveys")?.href ??
                `${base}/collecting/evidence/surveys`
              }
              icon={Database}
              label={byId.get("collecting-evidence-surveys")?.label ?? "Surveys"}
            />
          </NavSubSection>
        </CollapsibleNavGroup>

        <CollapsibleNavGroup
          title={byId.get("coding")?.label ?? "Coding"}
          overviewHref={byId.get("coding")?.href ?? `${base}/processing/coding`}
          icon={MessageSquareCode}
          isOverviewActive={pathMatches(pathname, `${base}/processing/coding`)}
        >
          <NavLinkSub
            href={byId.get("coding-codebook")?.href ?? `${base}/processing/codebook`}
            icon={Settings2}
            label={byId.get("coding-codebook")?.label ?? "Codebook"}
          />
          <NavLinkSub
            href={byId.get("coding-code-groups")?.href ?? `${base}/processing/code-groups`}
            icon={Settings2}
            label={byId.get("coding-code-groups")?.label ?? "Code groups"}
          />
          <NavLinkSub
            href={
              byId.get("coding-chunk-library")?.href ??
              `${base}/processing/coding/chunks`
            }
            icon={Settings2}
            label={byId.get("coding-chunk-library")?.label ?? "Chunk Library"}
            activeWhenPrefix={`${base}/processing/coding/chunks`}
          />
        </CollapsibleNavGroup>

        {!safeLocalMode && (
          <SidebarGroup className="py-0">
            <SidebarMenu>
              <NavLinkTop
                href={byId.get("chat")?.href ?? `${base}/chat`}
                icon={MessageCircle}
                label={byId.get("chat")?.label ?? "Chat"}
              />
            </SidebarMenu>
          </SidebarGroup>
        )}

        <CollapsibleNavGroup
          title={byId.get("processing")?.label ?? "Processing"}
          overviewHref={byId.get("processing")?.href ?? `${base}/synthesis`}
          icon={Settings2}
          isOverviewActive={processingGroupActive(pathname, base)}
        >
          {!safeLocalMode && (
            <NavLinkSub
              href={byId.get("processing-workbench")?.href ?? `${base}/synthesis`}
              icon={Sparkles}
              label={byId.get("processing-workbench")?.label ?? "Workbench"}
              activeWhenPrefix={[`${base}/synthesis`, `${base}/workbench`]}
              excludePrefix={[`${base}/synthesis/workbench-pro`, `${base}/workbench/pro`]}
            />
          )}
          {!safeLocalMode && (
            <NavLinkSub
              href={
                byId.get("processing-pro-workbench")?.href ??
                `${base}/synthesis/workbench-pro`
              }
              icon={Sparkles}
              label={byId.get("processing-pro-workbench")?.label ?? "Pro Workbench"}
              activeWhenPrefix={[`${base}/synthesis/workbench-pro`, `${base}/workbench/pro`]}
            />
          )}
        </CollapsibleNavGroup>

        <CollapsibleNavGroup
          title={byId.get("outcomes")?.label ?? "Outcomes"}
          overviewHref={byId.get("outcomes")?.href ?? `${base}/outcomes`}
          icon={Lightbulb}
          isOverviewActive={outcomesGroupActive(pathname, base)}
        >
          <NavLinkSub
            href={
              byId.get("outcomes-observations")?.href ??
              `${base}/outcomes/observations`
            }
            icon={Lightbulb}
            label={byId.get("outcomes-observations")?.label ?? "Observations"}
            activeWhenPrefix={`${base}/observations`}
          />
          <NavLinkSub
            href={byId.get("outcomes-user-journeys")?.href ?? `${base}/outcomes/journeys`}
            icon={Lightbulb}
            label={byId.get("outcomes-user-journeys")?.label ?? "User Journeys"}
          />
          <NavLinkSub
            href={
              byId.get("outcomes-journey-maps")?.href ??
              `${base}/outcomes/journey-maps`
            }
            icon={Lightbulb}
            label={byId.get("outcomes-journey-maps")?.label ?? "Journey Maps"}
            activeWhenPrefix={`${base}/deliverables/journey`}
          />
          <NavLinkSub
            href={byId.get("outcomes-synthesis")?.href ?? `${base}/outcomes/synthesis`}
            icon={Lightbulb}
            label={byId.get("outcomes-synthesis")?.label ?? "Synthesis"}
            activeWhenPrefix={`${base}/outcomes/synthesis`}
          />
          <NavLinkSub
            href={byId.get("outcomes-ia-map")?.href ?? `${base}/outcomes/ia-map`}
            icon={Lightbulb}
            label={byId.get("outcomes-ia-map")?.label ?? "IA Map"}
          />
          <NavLinkSub
            href={
              byId.get("outcomes-recommendations")?.href ??
              `${base}/outcomes/recommendations`
            }
            icon={Lightbulb}
            label={byId.get("outcomes-recommendations")?.label ?? "Recommendations"}
          />
        </CollapsibleNavGroup>

        <SidebarGroup className="py-0">
          <SidebarMenu>
            <NavLinkTop
              href={byId.get("reports")?.href ?? `${base}/reports`}
              icon={BarChart3}
              label={byId.get("reports")?.label ?? "Reports"}
            />
            <NavLinkTop
              href={byId.get("project-map")?.href ?? `${base}/project-map`}
              icon={MapIcon}
              label={byId.get("project-map")?.label ?? "Project Map"}
            />
          </SidebarMenu>
        </SidebarGroup>

      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
