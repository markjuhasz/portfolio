"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PanelLeft, Search } from "lucide-react";

import { Input } from "@web/components/ui/input";
import { cn } from "@web/lib/utils";
import {
  buildActionCommands,
  buildIndexCommands,
  buildProjectNavigationCommands,
  comparePaletteSections,
  emptyIndexPayload,
  filterPaletteCommandsUnlimited,
  type CommandItem,
  type PaletteIndexPayload,
  tokenizeQuery
} from "@web/lib/command-palette-index-build";
import { useSidebar } from "@web/components/ui/sidebar";
import { primaryModLabel } from "@web/lib/mod-key-label";

type Props = {
  spaceId: string;
  projectId: string;
  initialQuery: string;
  initialSection: string;
};

export function EntireProjectSearchClient({
  spaceId,
  projectId,
  initialQuery,
  initialSection
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { toggleSidebar } = useSidebar();
  const [query, setQuery] = useState(initialQuery);
  const [sectionFilter, setSectionFilter] = useState(
    () => initialSection.trim()
  );
  const [projectIndex, setProjectIndex] = useState<PaletteIndexPayload | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const base = `/spaces/${spaceId}/projects/${projectId}`;

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setSectionFilter(initialSection.trim());
  }, [initialSection]);

  const syncUrl = useCallback(
    (q: string, section: string) => {
      const params = new URLSearchParams();
      const t = q.trim();
      if (t) {
        params.set("q", t);
      }
      const sec = section.trim();
      if (sec) {
        params.set("section", sec);
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetch(`/api/v1/projects/${encodeURIComponent(projectId)}/command-palette-index`, {
      cache: "no-store"
    })
      .then(async res => {
        if (!res.ok) {
          throw new Error(String(res.status));
        }
        return res.json() as Promise<PaletteIndexPayload>;
      })
      .then(data => {
        if (!cancelled && data) {
          setProjectIndex(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProjectIndex(emptyIndexPayload());
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const allCommands = useMemo((): CommandItem[] => {
    const sidebarAction: CommandItem = {
      id: "toggle-sidebar",
      section: "UI",
      label: "Toggle sidebar",
      icon: PanelLeft,
      shortcutLabel: `${primaryModLabel()}B`,
      keywords: ["sidebar", "panel", "toggle", "layout"],
      onSelect: () => toggleSidebar()
    };
    if (!projectIndex) {
      return [sidebarAction];
    }
    return [
      ...buildIndexCommands(base, projectIndex),
      ...buildActionCommands(base),
      ...buildProjectNavigationCommands(base),
      sidebarAction
    ];
  }, [base, projectIndex, toggleSidebar]);

  const tokens = useMemo(() => tokenizeQuery(query), [query]);

  const visibleCommands = useMemo(
    () =>
      filterPaletteCommandsUnlimited(allCommands, tokens, {
        sectionFilter: sectionFilter || null
      }),
    [allCommands, tokens, sectionFilter]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const c of visibleCommands) {
      const list = map.get(c.section) ?? [];
      list.push(c);
      map.set(c.section, list);
    }
    return map;
  }, [visibleCommands]);

  const sortedSectionKeys = useMemo(
    () => [...grouped.keys()].sort(comparePaletteSections),
    [grouped]
  );

  const browseAllHref = (() => {
    const params = new URLSearchParams();
    if (query.trim()) {
      params.set("q", query.trim());
    }
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  })();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 xl:max-w-4xl 2xl:max-w-5xl">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">
          Entire project search
          {sectionFilter ? (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {sectionFilter}
            </span>
          ) : null}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          All matches in this project, grouped by type. Same index as the command
          palette, without the per-group limit.
        </p>
        {sectionFilter ? (
          <p className="mt-2 text-sm">
            <Link
              href={browseAllHref}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Show all types
            </Link>
          </p>
        ) : null}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={e => {
            const v = e.target.value;
            setQuery(v);
            syncUrl(v, sectionFilter);
          }}
          placeholder="Filter results…"
          className="h-10 pl-9"
          autoComplete="off"
          aria-label="Filter entire project results"
        />
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading index…</p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive">
          Could not load the project search index.
        </p>
      ) : null}

      {!loading &&
      !error &&
      tokens.length === 0 &&
      !sectionFilter &&
      visibleCommands.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          Type a query to narrow results, or browse every indexed item below.
        </p>
      ) : null}

      {!loading &&
      !error &&
      sectionFilter &&
      tokens.length === 0 &&
      visibleCommands.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No items in this section.
        </p>
      ) : null}

      {!loading && !error && tokens.length > 0 && visibleCommands.length === 0 ? (
        <p className="text-sm text-muted-foreground">No matching items.</p>
      ) : null}

      {!loading && !error
        ? sortedSectionKeys.map(section => {
            const items = grouped.get(section) ?? [];
            return (
              <section key={section}>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {section}
                  <span className="ml-2 font-normal normal-case text-muted-foreground/80">
                    ({items.length})
                  </span>
                </h2>
                <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card/30">
                  {items.map(cmd => {
                    const Icon = cmd.icon;
                    const inner = (
                      <>
                        <Icon className="size-4 shrink-0 opacity-70" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{cmd.label}</span>
                          {cmd.subtitle ? (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {cmd.subtitle}
                            </span>
                          ) : null}
                        </span>
                        {cmd.shortcutLabel ? (
                          <kbd className="shrink-0 rounded border border-border/80 bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {cmd.shortcutLabel}
                          </kbd>
                        ) : null}
                      </>
                    );
                    if (cmd.href) {
                      return (
                        <li key={cmd.id}>
                          <Link
                            href={cmd.href}
                            className={cn(
                              "flex items-center gap-2 px-3 py-2.5 text-sm transition-colors",
                              "hover:bg-muted/60"
                            )}
                          >
                            {inner}
                          </Link>
                        </li>
                      );
                    }
                    return (
                      <li key={cmd.id}>
                        <button
                          type="button"
                          onClick={() => cmd.onSelect?.()}
                          className={cn(
                            "flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition-colors",
                            "hover:bg-muted/60"
                          )}
                        >
                          {inner}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })
        : null}
    </div>
  );
}
