import type { PictogramVariant } from "@/components/animated/pictogram-paths";

export type SectionBlock =
  | { type: "lead"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; title?: string; items: string[] }
  | { type: "pullquote"; text: string; attribution?: string }
  | { type: "metrics"; items: { value: string; label: string }[] }
  | {
      type: "figure";
      caption: string;
      alt: string;
      layout?: "inline" | "wide" | "full";
    }
  | { type: "callout"; title?: string; text: string }
  | { type: "divider" };

/** @deprecated Used by project detail pages only */
export type DetailSection = {
  id: string;
  label: string;
  body: string;
};

export type CaseStudySection = {
  id: string;
  label: string;
  blocks: SectionBlock[];
};

export type CaseStudyMeta = {
  role: string;
  timeline: string;
  team: string;
  tools?: string;
};

export type EditorialDocument = {
  slug: string;
  title: string;
  summary: string;
  meta: string;
  categories: string[];
  pictogram: PictogramVariant;
  studyMeta: CaseStudyMeta;
  sections: CaseStudySection[];
};

export type CaseStudy = EditorialDocument;

export const caseStudies: CaseStudy[] = [
  {
    slug: "rms",
    title: "Research Management Software",
    summary:
      "Redesigning compliance-heavy submission workflows so researchers spend less time on admin—and more time on science.",
    meta: "Enterprise · Research ops",
    categories: [
      "UX research",
      "Product design",
      "Information architecture",
      "Enterprise UX",
    ],
    pictogram: "tier-1",
    studyMeta: {
      role: "Lead product designer",
      timeline: "8 months · 2024",
      team: "2 designers, 4 engineers, 1 PM, research ops",
      tools: "Figma, Maze, Dovetail",
    },
    sections: [
      {
        id: "overview",
        label: "Overview",
        blocks: [
          {
            type: "lead",
            text: "University research offices run on paperwork that pretends to be software. Our goal was to make submission status as legible as a package tracking page—without dumbing down compliance.",
          },
          {
            type: "paragraph",
            text: "The Research Management System (RMS) sits between principal investigators, department admins, and central research offices. Every grant and ethics application passes through it. When we joined, NPS from researchers hovered in the low 30s; admins fielded hundreds of “where is my application?” emails per month.",
          },
          {
            type: "metrics",
            items: [
              { value: "12k+", label: "Active researchers" },
              { value: "4", label: "Legacy systems replaced" },
              { value: "↓38%", label: "Support tickets (pilot)" },
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: dashboard overview with submission pipeline",
            caption:
              "Figure 1 — Early wireframe of a unified submission pipeline (placeholder).",
            layout: "wide",
          },
        ],
      },
      {
        id: "challenge",
        label: "The challenge",
        blocks: [
          {
            type: "paragraph",
            text: "Researchers experienced the product as a black box. Forms duplicated data already held in finance and lab systems. Status lived in email threads, not in the UI. Admins lacked a single view of blockers across committees.",
          },
          {
            type: "pullquote",
            text: "I never know if I’m waiting on ethics, finance, or my own PI—and I’m afraid to submit twice.",
            attribution: "Postdoc, formative interviews",
          },
          {
            type: "list",
            title: "Constraints we designed within",
            items: [
              "Regulatory fields cannot be removed—only sequenced and explained",
              "No net-new integrations in phase one; read-only sync from two source systems",
              "Accessibility: WCAG 2.2 AA for all researcher-facing flows",
              "Rollout by faculty; each unit has different approval chains",
            ],
          },
          {
            type: "callout",
            title: "North-star metric",
            text: "Time-to-clear-status: minutes from login to understanding what blocks submission, without contacting support.",
          },
        ],
      },
      {
        id: "research",
        label: "Research",
        blocks: [
          {
            type: "paragraph",
            text: "We ran 18 contextual interviews across three faculties, shadowed two admin half-days, and mapped service blueprints for ethics-only vs. combined ethics+finance paths. Diary studies captured the emotional beat of “submitted” vs. “approved.”",
          },
          {
            type: "list",
            title: "What we learned",
            items: [
              "Researchers tolerate long forms if progress is visible and savable",
              "Admins optimize for exception handling, not happy-path speed",
              "Status vocabulary differed by office—\"pending\" meant three different things",
              "Mobile use is rare for submission but common for status checks",
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: journey map wall with sticky notes",
            caption:
              "Figure 2 — Service blueprint excerpt: researcher → admin → committee handoffs (placeholder).",
            layout: "inline",
          },
          {
            type: "paragraph",
            text: "We synthesized findings into four archetypes—from first-time submitters to lab managers filing on behalf of others—and used them to stress-test navigation, not to stereotype users in the UI.",
          },
        ],
      },
      {
        id: "process",
        label: "Process",
        blocks: [
          {
            type: "paragraph",
            text: "We worked in two-week slices: map → prototype → test with five researchers and two admins. Higher-fidelity explorations focused on a single status surface and progressive disclosure for compliance fields.",
          },
          {
            type: "list",
            title: "Design principles",
            items: [
              "One timeline, many backends — aggregate status without exposing org chart",
              "Explain the blocker, not the bureaucracy — plain language + link to policy",
              "Save is sacred — autosave every 30s; explicit “resume draft” on return",
              "Admin parity — same truth, more actions",
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: comparison of old form vs. stepped flow",
            caption:
              "Figure 3 — Iteration: collapsing four status emails into one in-product timeline (placeholder).",
            layout: "full",
          },
          {
            type: "pullquote",
            text: "If the timeline is wrong, I’ll get blamed. Show me your source.",
            attribution: "Research admin, usability round 2",
          },
        ],
      },
      {
        id: "solution",
        label: "Solution",
        blocks: [
          {
            type: "lead",
            text: "We shipped a submission hub: draft → validation → routed review, with a timeline that names the blocking party and expected next action.",
          },
          {
            type: "paragraph",
            text: "The form layer uses stepped sections with inline validation tied to policy IDs researchers can reference. Admins get a queue filtered by blocker type, SLA risk, and faculty. Read-only sync pulls investigator and budget fields from upstream systems to kill duplicate entry.",
          },
          {
            type: "figure",
            alt: "Placeholder: status timeline component in hi-fi",
            caption:
              "Figure 4 — Status timeline with blocker callout and policy link (placeholder).",
            layout: "wide",
          },
          {
            type: "list",
            title: "Key interaction decisions",
            items: [
              "Amber vs. red states only when action is required from the researcher",
              "Expandable committee steps—collapsed by default to reduce anxiety",
              "Exportable PDF summary for PIs who live in email",
              "Keyboard-first admin queue for high-volume weeks",
            ],
          },
        ],
      },
      {
        id: "impact",
        label: "Impact",
        blocks: [
          {
            type: "metrics",
            items: [
              { value: "↓41%", label: "Abandoned drafts (pilot cohort)" },
              { value: "2.1 min", label: "Median time-to-clear-status" },
              { value: "↑22 pts", label: "Researcher task NPS" },
            ],
          },
          {
            type: "paragraph",
            text: "Pilot faculties adopted on a rolling basis over ten weeks. Support volume dropped as status emails declined; admins reported fewer “ping-pong” threads. Full rollout is scheduled after audit sign-off on audit trails.",
          },
          {
            type: "callout",
            title: "What we’d measure next",
            text: "End-to-end cycle time from draft to approval, segmented by application type—and correlation between timeline views and self-serve resolutions.",
          },
        ],
      },
      {
        id: "reflection",
        label: "Reflection",
        blocks: [
          {
            type: "paragraph",
            text: "Enterprise compliance products reward patience. The win wasn’t a flashier form—it was making obligation legible. If I repeated this project, I’d involve committee chairs earlier to co-design status language.",
          },
          {
            type: "pullquote",
            text: "Clarity is a feature. Trust follows when people can see the next step.",
          },
          {
            type: "divider",
          },
          {
            type: "paragraph",
            text: "Placeholder: link to redacted research report, admin playbook, and component library upon request.",
          },
        ],
      },
    ],
  },
  {
    slug: "banking-app",
    title: "Banking App",
    summary:
      "Rebuilding high-stakes mobile flows—balances, transfers, disputes—so hesitation on one screen doesn’t erode trust.",
    meta: "Mobile · Fintech",
    categories: [
      "UX research",
      "Mobile design",
      "Interaction design",
      "Visual design",
    ],
    pictogram: "tier-2",
    studyMeta: {
      role: "Product designer (mobile)",
      timeline: "5 months · 2023",
      team: "1 designer, 3 engineers, 1 PM, compliance",
      tools: "Figma, ProtoPie, Lookback",
    },
    sections: [
      {
        id: "overview",
        label: "Overview",
        blocks: [
          {
            type: "lead",
            text: "Mobile banking fails quietly: a user pauses, squints, and closes the app. We treated every critical task as a trust transaction, not a feature checklist.",
          },
          {
            type: "paragraph",
            text: "The client’s retail app served 2M+ monthly actives. Transfers and dispute entry lived three taps deep; error copy sounded accusatory. Competitors weren’t winning on features—they were winning on calm.",
          },
          {
            type: "metrics",
            items: [
              { value: "2.4M", label: "Monthly active users" },
              { value: "3", label: "Flows in scope" },
              { value: "↑19%", label: "Transfer completion (A/B)" },
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: home screen hierarchy study",
            caption:
              "Figure 1 — Information hierarchy audit: what users see in the first 3 seconds (placeholder).",
            layout: "wide",
          },
        ],
      },
      {
        id: "challenge",
        label: "The challenge",
        blocks: [
          {
            type: "paragraph",
            text: "Balances competed with promotions. Amount entry lacked account context. Dispute flows asked for details users didn’t have at hand, with no save-and-return.",
          },
          {
            type: "pullquote",
            text: "I triple-checked the amount because the UI didn’t show which account I was moving money from.",
            attribution: "Usability participant #7",
          },
          {
            type: "list",
            title: "Non-negotiables from compliance",
            items: [
              "Explicit confirmation before irrevocable transfer",
              "Dispute categorization must match back-office codes",
              "No dark patterns on overdraft or credit offers in scope flows",
              "Biometric re-auth after 60s background",
            ],
          },
        ],
      },
      {
        id: "research",
        label: "Research",
        blocks: [
          {
            type: "paragraph",
            text: "We combined analytics funnel review, 12 moderated mobile sessions, and a card sort on “what makes you nervous?” tasks. We measured time-to-understand (TTU) and taps-to-complete, not just SUS.",
          },
          {
            type: "metrics",
            items: [
              { value: "47%", label: "Dropped at amount entry (baseline)" },
              { value: "8.2", label: "Avg. taps to transfer (baseline)" },
              { value: "61", label: "Baseline SUS" },
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: funnel chart and session clips",
            caption:
              "Figure 2 — Funnel drop-offs vs. moderated task failures (placeholder).",
            layout: "inline",
          },
        ],
      },
      {
        id: "process",
        label: "Process",
        blocks: [
          {
            type: "paragraph",
            text: "We prototyped in ProtoPie with real latency and haptics. Each iteration had to pass a “one-thumb, one-glance” bar: can you answer amount, source, and destination without scrolling?",
          },
          {
            type: "list",
            title: "Patterns we tested",
            items: [
              "Sticky amount header with from/to accounts always visible",
              "Confirmation sheet with human-readable summary, not raw JSON",
              "Dispute wizard with photo capture and “I don’t know” graceful paths",
              "Recovery states that suggest next step, not error codes",
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: transfer flow side-by-side iterations",
            caption:
              "Figure 3 — Transfer confirmation: before/after summary layout (placeholder).",
            layout: "full",
          },
        ],
      },
      {
        id: "solution",
        label: "Solution",
        blocks: [
          {
            type: "lead",
            text: "A redesigned home with clear money-in/money-out zones, a two-step transfer with persistent context, and dispute entry that meets users where they are—angry, rushed, on a bus.",
          },
          {
            type: "paragraph",
            text: "Typography scales up for amounts; secondary actions drop to ghost buttons. Disputes save draft at each step. Support callback is one tap from any error.",
          },
          {
            type: "figure",
            alt: "Placeholder: final transfer screens on device frames",
            caption:
              "Figure 4 — Final transfer flow on iOS and Android (placeholder).",
            layout: "wide",
          },
          {
            type: "callout",
            title: "Accessibility",
            text: "Dynamic type tested to AX5; transfer summary readable at arm’s length; voiceover order matches visual priority.",
          },
        ],
      },
      {
        id: "impact",
        label: "Impact",
        blocks: [
          {
            type: "metrics",
            items: [
              { value: "↑19%", label: "Transfer completion" },
              { value: "↓3.1", label: "Taps to transfer" },
              { value: "↑14 pts", label: "Trust score (in-app survey)" },
            ],
          },
          {
            type: "paragraph",
            text: "Dispute submissions rose—not because problems increased, but because the path was finally findable. Support deflection on “where is my transfer” dropped in pilot markets.",
          },
        ],
      },
      {
        id: "reflection",
        label: "Reflection",
        blocks: [
          {
            type: "paragraph",
            text: "Fintech UX is risk UX. The best compliment we got was boring: “It felt normal.” Next time I’d push for instrumented TTU in production, not just lab.",
          },
          {
            type: "divider",
          },
          {
            type: "paragraph",
            text: "Placeholder: full prototype walkthrough and compliance review checklist available on request.",
          },
        ],
      },
    ],
  },
  {
    slug: "interactive-infographic",
    title: "Interactive Infographic",
    summary:
      "A scroll-driven data story where skimmers get the headline and deep readers get the proof—without overwhelm.",
    meta: "Editorial · Data viz",
    categories: [
      "Data visualization",
      "Editorial design",
      "Interaction design",
      "Visual design",
    ],
    pictogram: "tier-3",
    studyMeta: {
      role: "Design lead · narrative & interaction",
      timeline: "10 weeks · 2024",
      team: "1 designer, 2 developers, 1 editor, 1 data journalist",
      tools: "Figma, D3, Illustrator",
    },
    sections: [
      {
        id: "overview",
        label: "Overview",
        blocks: [
          {
            type: "lead",
            text: "The client had a report full of charts and a deadline tied to a policy announcement. We turned static PDFs into an editorial piece readers could explore at their own depth.",
          },
          {
            type: "paragraph",
            text: "Topic: regional inequality in public transit investment. Audience: journalists, advocates, and city staff—many on phones during commutes. Success meant the main insight landed in 30 seconds; methodology had to remain one scroll away.",
          },
          {
            type: "metrics",
            items: [
              { value: "4:42", label: "Median engaged time" },
              { value: "68%", label: "Reached final section" },
              { value: "2.1×", label: "Shares vs. PDF report" },
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: hero visualization wide crop",
            caption:
              "Figure 1 — Opening “headline” view: one number, one map (placeholder).",
            layout: "full",
          },
        ],
      },
      {
        id: "challenge",
        label: "The challenge",
        blocks: [
          {
            type: "paragraph",
            text: "Static charts failed the narrative. Readers bounced before the thesis. Too much data appeared above the fold; skimmers and analysts needed different on-ramps.",
          },
          {
            type: "pullquote",
            text: "I don’t want to download an appendix to understand if my city is an outlier.",
            attribution: "Advocacy partner interview",
          },
          {
            type: "list",
            title: "Requirements",
            items: [
              "Must work without WebGL on mid-tier Android",
              "Reduced motion: all scrollytelling degrades to stacked sections",
              "Cite sources inline; export chart images for press",
              "Launch aligned with embargoed report",
            ],
          },
        ],
      },
      {
        id: "research",
        label: "Research",
        blocks: [
          {
            type: "paragraph",
            text: "We tested three story architectures with 16 participants: article-first, map-first, and dual-track (headline column + explorer column). Map-first won on engagement; article-first won on trust. We merged them.",
          },
          {
            type: "figure",
            alt: "Placeholder: storyboard panels",
            caption:
              "Figure 2 — Storyboard: skimmer path vs. analyst path (placeholder).",
            layout: "inline",
          },
          {
            type: "callout",
            title: "Insight",
            text: "Layer the story: headline metric → regional comparison → segment filters → methodology footnotes. Never invert that order.",
          },
        ],
      },
      {
        id: "process",
        label: "Process",
        blocks: [
          {
            type: "paragraph",
            text: "Editorial and design paired on outline before pixels. We locked copy hierarchy in a Google Doc with embedded data refs, then built Figma scroll prototypes, then D3 specs with performance budgets per section.",
          },
          {
            type: "list",
            title: "Interaction rules",
            items: [
              "Motion illustrates change, never decorates",
              "Filters reset with visible undo",
              "Color encodes category; never rely on color alone",
              "Footnotes are links, not endnotes on a separate page",
            ],
          },
          {
            type: "figure",
            alt: "Placeholder: scroll prototype frames",
            caption:
              "Figure 3 — Scroll prototype: sticky map + updating caption (placeholder).",
            layout: "wide",
          },
        ],
      },
      {
        id: "solution",
        label: "Solution",
        blocks: [
          {
            type: "lead",
            text: "A single-page scrollyteller: sticky map and chart stage, scrolling narrative in the margin, filters that persist across sections.",
          },
          {
            type: "paragraph",
            text: "Skimmers see the national headline and three callout cities. Analysts open segment chips (income, mode share, capital vs. op-ex) and compare against peers. Methodology drawer slides over without leaving context.",
          },
          {
            type: "figure",
            alt: "Placeholder: full build screenshot desktop and mobile",
            caption:
              "Figure 4 — Responsive layout: sticky stage collapses to cards on narrow viewports (placeholder).",
            layout: "full",
          },
        ],
      },
      {
        id: "impact",
        label: "Impact",
        blocks: [
          {
            type: "metrics",
            items: [
              { value: "68%", label: "Read-through to conclusion" },
              { value: "4:42", label: "Median engaged time" },
              { value: "12", label: "Press citations in launch week" },
            ],
          },
          {
            type: "paragraph",
            text: "Analytics showed deep readers spent most time in filter interactions, not intro copy—validation that exploration was the right hook. The client reused the component kit for two follow-up briefs.",
          },
        ],
      },
      {
        id: "reflection",
        label: "Reflection",
        blocks: [
          {
            type: "paragraph",
            text: "Data stories are opinionated by what you omit. We were ruthless about default views. I’d invest earlier in a shared data schema with the newsroom to shorten rework.",
          },
          {
            type: "pullquote",
            text: "Let skimmers skim and nerds nerd—in the same page, without forking the URL.",
          },
          {
            type: "divider",
          },
          {
            type: "paragraph",
            text: "Placeholder: live demo URL and methodology PDF available after publication embargo.",
          },
        ],
      },
    ],
  },
];

export function getCaseStudy(slug: string): CaseStudy | undefined {
  return caseStudies.find((c) => c.slug === slug);
}

export function estimateReadingTime(study: EditorialDocument): number {
  const text = study.sections
    .flatMap((s) => s.blocks)
    .flatMap((b) => {
      if (b.type === "paragraph" || b.type === "lead") return [b.text];
      if (b.type === "pullquote") return [b.text];
      if (b.type === "callout") return [b.text, b.title ?? ""];
      if (b.type === "list") return b.items;
      return [];
    })
    .join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
