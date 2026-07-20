export type ProjectNavNode = {
  id: string;
  label: string;
  href: string;
  children?: ProjectNavNode[];
};

export function buildProjectNavTree(input: {
  base: string;
  /** Mirrors `ProjectSidebar` behavior. */
  safeLocalMode: boolean;
}): ProjectNavNode[] {
  const { base, safeLocalMode } = input;

  const collecting: ProjectNavNode = {
    id: "collecting",
    label: "Collecting",
    href: `${base}/collecting`,
    children: [
      {
        id: "collecting-planning",
        label: "Planning",
        href: `${base}/collecting/planning`,
        children: [
          {
            id: "collecting-planning-calendar",
            label: "Calendar",
            href: `${base}/collecting/planning/calendar`
          },
          {
            id: "collecting-planning-research-plan",
            label: "Research Plan",
            href: `${base}/collecting/planning/research-plan`
          },
          {
            id: "collecting-planning-research-questions",
            label: "Research Questions",
            href: `${base}/collecting/planning/research-questions`
          }
        ]
      },
      {
        id: "collecting-participants",
        label: "Participants",
        href: `${base}/collecting/participants`,
        children: [
          {
            id: "collecting-participants-participants",
            label: "Participants",
            href: `${base}/collecting/participants`
          },
          {
            id: "collecting-participants-personas",
            label: "Personas",
            href: `${base}/outcomes/personas`
          }
        ]
      },
      {
        id: "collecting-evidence",
        label: "Evidence",
        href: `${base}/collecting/evidence`,
        children: [
          {
            id: "collecting-evidence-sessions",
            label: "Sessions",
            href: `${base}/collecting/evidence/sessions`
          },
          {
            id: "collecting-evidence-feedback",
            label: "Feedback",
            href: `${base}/collecting/evidence/feedback`
          },
          {
            id: "collecting-evidence-surveys",
            label: "Surveys",
            href: `${base}/collecting/evidence/surveys`
          }
        ]
      }
    ]
  };

  const coding: ProjectNavNode = {
    id: "coding",
    label: "Coding",
    href: `${base}/processing/coding`,
    children: [
      {
        id: "coding-codebook",
        label: "Codebook",
        href: `${base}/processing/codebook`
      },
      {
        id: "coding-code-groups",
        label: "Code groups",
        href: `${base}/processing/code-groups`
      },
      {
        id: "coding-chunk-library",
        label: "Chunk Library",
        href: `${base}/processing/coding/chunks`
      }
    ]
  };

  const processing: ProjectNavNode = {
    id: "processing",
    label: "Processing",
    href: `${base}/synthesis`,
    children: [
      ...(!safeLocalMode
        ? ([
            {
              id: "processing-workbench",
              label: "Workbench",
              href: `${base}/synthesis`
            },
            {
              id: "processing-pro-workbench",
              label: "Pro Workbench",
              href: `${base}/synthesis/workbench-pro`
            }
          ] satisfies ProjectNavNode[])
        : [])
    ]
  };

  const outcomes: ProjectNavNode = {
    id: "outcomes",
    label: "Outcomes",
    href: `${base}/outcomes`,
    children: [
      {
        id: "outcomes-observations",
        label: "Observations",
        href: `${base}/outcomes/observations`
      },
      {
        id: "outcomes-user-journeys",
        label: "User Journeys",
        href: `${base}/outcomes/journeys`
      },
      {
        id: "outcomes-journey-maps",
        label: "Journey Maps",
        href: `${base}/outcomes/journey-maps`
      },
      {
        id: "outcomes-synthesis",
        label: "Synthesis",
        href: `${base}/outcomes/synthesis`
      },
      {
        id: "outcomes-ia-map",
        label: "IA Map",
        href: `${base}/outcomes/ia-map`
      },
      {
        id: "outcomes-recommendations",
        label: "Recommendations",
        href: `${base}/outcomes/recommendations`
      }
    ]
  };

  const reports: ProjectNavNode = {
    id: "reports",
    label: "Reports",
    href: `${base}/reports`,
    children: [
      {
        id: "reports-overview",
        label: "Overview",
        href: `${base}/reports`
      },
      {
        id: "reports-chunk-code-heatmap",
        label: "Chunk code heatmap",
        href: `${base}/reports/chunk-code-heatmap`
      }
    ]
  };

  const projectMap: ProjectNavNode = {
    id: "project-map",
    label: "Project Map",
    href: `${base}/project-map`
  };

  const overview: ProjectNavNode = {
    id: "overview",
    label: "Overview",
    href: base
  };

  const root: ProjectNavNode[] = [
    overview,
    collecting,
    coding,
    ...(!safeLocalMode
      ? ([
          {
            id: "chat",
            label: "Chat",
            href: `${base}/chat`
          }
        ] satisfies ProjectNavNode[])
      : []),
    processing,
    outcomes,
    reports,
    projectMap
  ];

  return root;
}

export function normalizePath(pathname: string) {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

function hrefMatches(pathname: string, href: string) {
  const p = normalizePath(pathname);
  const h = normalizePath(href);
  return p === h || p.startsWith(`${h}/`);
}

/**
 * Map live URLs onto the hierarchical paths used by `buildProjectNavTree`.
 * Canonical routes (sidebar `activeWhenPrefix`) often omit the `/collecting/...`
 * segments; breadcrumb matching would otherwise stick on Overview (`base`).
 */
export function canonicalizeProjectPathForNav(base: string, pathname: string) {
  const b = normalizePath(base);
  const p = normalizePath(pathname);
  if (!(p === b || p.startsWith(`${b}/`))) return p;

  const interviews = `${b}/interviews`;
  if (p === interviews || p.startsWith(`${interviews}/`)) {
    return `${b}/collecting/evidence/sessions${p.slice(interviews.length)}`;
  }

  const participants = `${b}/participants`;
  if (p === participants || p.startsWith(`${participants}/`)) {
    return `${b}/collecting/participants${p.slice(participants.length)}`;
  }

  const evidenceFeedback = `${b}/evidence/feedback`;
  if (p === evidenceFeedback || p.startsWith(`${evidenceFeedback}/`)) {
    return `${b}/collecting/evidence/feedback${p.slice(evidenceFeedback.length)}`;
  }

  const observations = `${b}/observations`;
  if (p === observations || p.startsWith(`${observations}/`)) {
    return `${b}/outcomes/observations${p.slice(observations.length)}`;
  }

  return p;
}

function pickLongestPrefixMatch(nodes: ProjectNavNode[], pathname: string): ProjectNavNode | null {
  let best: ProjectNavNode | null = null;
  let bestLen = -1;
  for (const n of nodes) {
    if (!hrefMatches(pathname, n.href)) continue;
    const len = normalizePath(n.href).length;
    if (len > bestLen) {
      best = n;
      bestLen = len;
    }
  }
  return best;
}

/** Walk the nav tree using longest-prefix sibling matches at each depth. */
export function matchProjectNavPath(tree: ProjectNavNode[], pathname: string, base: string) {
  const canonicalPath = canonicalizeProjectPathForNav(base, pathname);
  const out: ProjectNavNode[] = [];
  let nodes = tree;
  while (true) {
    const next = pickLongestPrefixMatch(nodes, canonicalPath);
    if (!next) break;
    out.push(next);
    if (!next.children?.length) break;
    nodes = next.children;
  }
  return out;
}

export function leafLabelFromPathname(input: {
  base: string;
  pathname: string;
  matched: ProjectNavNode[];
}): string | null {
  const p = canonicalizeProjectPathForNav(input.base, input.pathname);
  const lastMatch = input.matched[input.matched.length - 1];
  const consumed = normalizePath(lastMatch?.href ?? input.base);
  if (!p.startsWith(consumed)) return null;
  const rest = p.slice(consumed.length).replace(/^\/+/, "");
  if (!rest) return null;
  const lastSeg = rest.split("/").filter(Boolean).slice(-1)[0];
  if (!lastSeg) return null;
  try {
    return decodeURIComponent(lastSeg);
  } catch {
    return lastSeg;
  }
}

