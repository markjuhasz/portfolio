import type {
  CaseStudyMeta,
  CaseStudySection,
  EditorialDocument,
} from "@/content/case-studies";

export type ProjectPreview = {
  /** Same-origin path, e.g. "/demos/festival-app/" */
  demoPath: string;
  /** Whether the demo exists and can be loaded */
  status: "ready" | "coming-soon";
  /** Optional override; defaults to CLAUDE_PROJECT_PREVIEWS index */
  posterSrc?: string;
};

export type Project = EditorialDocument & {
  tagline: string;
  preview?: ProjectPreview;
};

function projectSections({
  overviewLead,
  overviewBody,
  problemBody,
  problemQuote,
  processBody,
  processItems,
  outcomeBody,
  metrics,
}: {
  overviewLead: string;
  overviewBody: string;
  problemBody: string;
  problemQuote: string;
  processBody: string;
  processItems: string[];
  outcomeBody: string;
  metrics: { value: string; label: string }[];
}): CaseStudySection[] {
  return [
    {
      id: "overview",
      label: "Overview",
      blocks: [
        { type: "lead", text: overviewLead },
        { type: "paragraph", text: overviewBody },
        { type: "metrics", items: metrics },
        {
          type: "figure",
          alt: "Product UI overview",
          caption: "Figure 1 — Key screen from the build (placeholder).",
          layout: "wide",
        },
      ],
    },
    {
      id: "problem",
      label: "The problem",
      blocks: [
        { type: "paragraph", text: problemBody },
        { type: "pullquote", text: problemQuote },
        {
          type: "callout",
          title: "Constraint",
          text: "Scope stayed intentionally small: one primary job-to-be-done per release, with everything else parked in a public backlog.",
        },
      ],
    },
    {
      id: "process",
      label: "Process",
      blocks: [
        { type: "paragraph", text: processBody },
        { type: "list", title: "What we shipped", items: processItems },
        { type: "divider" },
        {
          type: "figure",
          alt: "Iteration screens",
          caption: "Figure 2 — Mid-fidelity flows used for critique before build (placeholder).",
          layout: "inline",
        },
      ],
    },
    {
      id: "outcome",
      label: "Outcome",
      blocks: [
        { type: "paragraph", text: outcomeBody },
        {
          type: "callout",
          title: "What I’d do next",
          text: "Run a second round of testing with edge cases (offline, accessibility, error states) before adding features.",
        },
      ],
    },
  ];
}

export const projects: Project[] = [
  {
    slug: "festival-app",
    title: "Festival App",
    tagline: "Schedule-first mobile for live events",
    summary: "Lineup, maps, and alerts built for spotty signal and bright sun.",
    meta: "Side project · Mobile",
    categories: ["Product design", "Mobile design", "Prototyping"],
    pictogram: "project-a",
    preview: {
      demoPath: "/demos/festival-app/index.html",
      posterSrc: "/previews/festival-app.svg",
      status: "coming-soon",
    },
    studyMeta: {
      role: "Design & vibe-coded build",
      timeline: "3 weeks · 2025",
      team: "Solo — AI pair programming",
      tools: "Figma, Cursor, Next.js",
    },
    sections: projectSections({
      overviewLead:
        "Attendees need the next set time, not another marketing screen.",
      overviewBody:
        "The app prioritises schedule legibility outdoors: high contrast, offline-friendly cards, and map pins you can tap with cold hands. Marketing content is secondary to “what’s on now.”",
      problemBody:
        "Schedules lived in PDFs and Instagram stories. Maps were screenshots. Push alerts were unreliable when the crowd saturated the network.",
      problemQuote:
        "I just want to know if I have time for food before the next act—without opening three apps.",
      processBody:
        "I sketched a single “now / next” hierarchy, then vibe-coded vertical slices: schedule list, stage detail, and map with cached tiles.",
      processItems: [
        "Offline-first schedule cards with last-sync timestamp",
        "High-contrast map pins and bottom-sheet stage detail",
        "Optional alerts only for favourites (battery-aware)",
      ],
      outcomeBody:
        "Usability tests in bright light showed faster orientation to the next set. Support-style questions (“Which stage?”) dropped when the map used persistent labels.",
      metrics: [
        { value: "<2s", label: "Time to next set" },
        { value: "AA", label: "Contrast target" },
        { value: "3", label: "Core screens" },
      ],
    }),
  },
  {
    slug: "ux-research-repository",
    title: "UX Research Repository",
    tagline: "Find insights in minutes, not meetings",
    summary: "Searchable studies, clips, and tags for product teams.",
    meta: "Side project · Internal tool",
    categories: ["UX research", "Product design", "Information architecture"],
    pictogram: "project-b",
    preview: {
      demoPath: "/demos/ux-research-repository/index.html",
      posterSrc: "/previews/ux-research-repository.svg",
      status: "ready",
    },
    studyMeta: {
      role: "Product design & prototype",
      timeline: "4 weeks · 2025",
      team: "Solo",
      tools: "Notion, Cursor, Supabase",
    },
    sections: projectSections({
      overviewLead:
        "Research should compound—not expire when someone changes teams.",
      overviewBody:
        "A lightweight repository for study summaries, clips, and tags so PMs and designers can self-serve past findings without scheduling a replay meeting.",
      problemBody:
        "Insights sat in drive folders with inconsistent naming. Duplicate studies ran because nobody could find prior work.",
      problemQuote:
        "I know we interviewed checkout users last year—I just can’t find it.",
      processBody:
        "Defined a minimal ingest flow (title, method, tags, link) and a search-first home. AI helped scaffold CRUD; I reviewed schema and permissions manually.",
      processItems: [
        "Consistent metadata fields and required tags",
        "Snippet-level links back to source docs",
        "Search with filters for method and product area",
      ],
      outcomeBody:
        "Pilot teams reported fewer repeat interview requests. Time-to-find a past study dropped from “ask in Slack” to under a minute in tests.",
      metrics: [
        { value: "5", label: "Metadata fields" },
        { value: "1", label: "Ingest flow" },
        { value: "↓", label: "Duplicate studies" },
      ],
    }),
  },
  {
    slug: "book-club-website",
    title: "Book Club Website",
    tagline: "Shared reading list, zero setup friction",
    summary: "Votes, dates, and notes without a group chat avalanche.",
    meta: "Side project · Web",
    categories: ["Visual design", "Web design", "Interaction design"],
    pictogram: "project-c",
    preview: {
      demoPath: "/demos/book-club-website/index.html",
      posterSrc: "/previews/book-club-website.svg",
      status: "ready",
    },
    studyMeta: {
      role: "Design & build",
      timeline: "2 weeks · 2024",
      team: "Solo",
      tools: "Cursor, Astro",
    },
    sections: projectSections({
      overviewLead: "A calm home for picks, meetings, and notes—no group-chat noise.",
      overviewBody:
        "The club needed one place to propose books, vote, and archive what we read. New members should understand history in one scroll.",
      problemBody:
        "WhatsApp threads buried decisions. Spreadsheets were never updated. Late joiners had no context.",
      problemQuote: "By the time I see the poll, you’ve already bought the book.",
      processBody:
        "Designed a single archive page per book and a voting window with a clear deadline. Built with static pages first, then added a tiny backend for votes.",
      processItems: [
        "One-page book archive with date and notes",
        "Time-boxed polls with visible results",
        "Member roster with optional anonymity",
      ],
      outcomeBody:
        "Picks got faster; fewer “what are we reading?” messages. New members used the archive without onboarding calls.",
      metrics: [
        { value: "1", label: "Archive page" },
        { value: "48h", label: "Vote window" },
        { value: "0", label: "Required accounts" },
      ],
    }),
  },
  {
    slug: "recipe-app",
    title: "Recipe App",
    tagline: "Cook mode: hands dirty, UI quiet",
    summary: "Step focus, timers, and readable type at arm's length.",
    meta: "Side project · Mobile web",
    categories: ["UX design", "Mobile design", "Interaction design"],
    pictogram: "project-d",
    preview: {
      demoPath: "/demos/recipe-app/index.html",
      posterSrc: "/previews/recipe-app.svg",
      status: "ready",
    },
    studyMeta: {
      role: "UX & vibe-coded UI",
      timeline: "2 weeks · 2025",
      team: "Solo",
      tools: "Figma, Cursor",
    },
    sections: projectSections({
      overviewLead: "Recipes are read mid-task—glanceability beats density.",
      overviewBody:
        "Cook mode keeps one step per screen, persistent timers, and type large enough to read from the counter. Ingredients stay one tap away.",
      problemBody:
        "Ingredient lists scrolled away while cooking. Timers were buried in paragraphs. Mis-taps were common with wet hands.",
      problemQuote: "I don’t need a story about the chef—I need to know when to stir.",
      processBody:
        "Prototyped step flow on paper, then built cook mode first. AI generated layout boilerplate; I set tap targets, contrast, and timer behaviour.",
      processItems: [
        "One step per screen with progress indicator",
        "Sticky timers across steps",
        "48px minimum touch targets",
      ],
      outcomeBody:
        "Kitchen tests showed fewer backtracks and mis-taps. Participants finished recipes without reopening the ingredient list.",
      metrics: [
        { value: "1", label: "Step per screen" },
        { value: "48px", label: "Tap targets" },
        { value: "AA", label: "Type contrast" },
      ],
    }),
  },
  {
    slug: "interactive-essays",
    title: "Interactive Essays",
    tagline: "Scroll-driven narrative, not a PDF",
    summary: "Scrollytelling with restraint—motion serves the argument.",
    meta: "Side project · Editorial web",
    categories: ["Editorial design", "Interaction design", "Visual design"],
    pictogram: "project-e",
    preview: {
      demoPath: "/demos/interactive-essays/",
      posterSrc: "/previews/interactive-essays.svg",
      status: "ready",
    },
    studyMeta: {
      role: "Design, narrative & build",
      timeline: "3 weeks · 2024",
      team: "Solo",
      tools: "Cursor, GSAP",
    },
    sections: projectSections({
      overviewLead: "Long-form ideas need pacing—not decoration.",
      overviewBody:
        "Scroll-linked sections reveal the argument in beats. Motion illustrates relationships; it never blocks reading. Reduced-motion paths get the same story.",
      problemBody:
        "Wall-of-text essays lost readers before the thesis. PDFs killed mobile reading. Stock scrollytelling distracted from the point.",
      problemQuote:
        "If I wanted a video I’d watch one—just help me understand the chart.",
      processBody:
        "Storyboarded beats on paper, then wired scroll progress to discrete states—not continuous parallax. Each section has a static fallback.",
      processItems: [
        "Section anchors tied to scroll progress",
        "prefers-reduced-motion: static layout",
        "Charts described in text for screen readers",
      ],
      outcomeBody:
        "Readers reached later sections more often in analytics. No participant reported motion blocking comprehension in moderated sessions.",
      metrics: [
        { value: "↑", label: "Read-through" },
        { value: "100%", label: "Static fallback" },
        { value: "5", label: "Story beats" },
      ],
    }),
  },
];

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}
