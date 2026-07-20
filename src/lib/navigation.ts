export type SectionId =
  | "intro"
  | "case-studies"
  | "background"
  | "vibe-coding"
  | "contact";

export type SecondaryItem = {
  id: string;
  label: string;
  href: string;
};

export type SectionConfig = {
  id: SectionId;
  label: string;
  accent: string;
  secondary: SecondaryItem[];
};

export const PRIMARY_SECTIONS: SectionConfig[] = [
  {
    id: "intro",
    label: "Intro",
    accent: "#ffffff",
    secondary: [],
  },
  {
    id: "case-studies",
    label: "Case studies",
    accent: "#7eb8ff",
    secondary: [
      { id: "rms", label: "RMS", href: "#rms" },
      { id: "banking-app", label: "Banking app", href: "#banking-app" },
      {
        id: "interactive-infographic",
        label: "Infographic",
        href: "#interactive-infographic",
      },
    ],
  },
  {
    id: "background",
    label: "Background",
    accent: "#c4a1ff",
    secondary: [
      { id: "work-1", label: "Lab49 · Product", href: "#work-1" },
      { id: "work-2", label: "Lab49 · Visual", href: "#work-2" },
      { id: "work-3", label: "Vodafone", href: "#work-3" },
      { id: "work-4", label: "Freelance", href: "#work-4" },
      { id: "work-5", label: "Uber Digital", href: "#work-5" },
      { id: "work-6", label: "IDAPT", href: "#work-6" },
      { id: "edu-1", label: "GCU", href: "#edu-1" },
      { id: "edu-2", label: "IBA Kolding", href: "#edu-2" },
    ],
  },
  {
    id: "vibe-coding",
    label: "Vibe coding",
    accent: "#86efac",
    secondary: [
      { id: "festival-app", label: "Festival app", href: "#festival-app" },
      {
        id: "ux-research-repository",
        label: "UX repo",
        href: "#ux-research-repository",
      },
      {
        id: "book-club-website",
        label: "Book club",
        href: "#book-club-website",
      },
      { id: "recipe-app", label: "Recipe app", href: "#recipe-app" },
      {
        id: "interactive-essays",
        label: "Essays",
        href: "#interactive-essays",
      },
    ],
  },
  {
    id: "contact",
    label: "Contact",
    accent: "#fbbf24",
    secondary: [
      { id: "email", label: "Email", href: "#email" },
      { id: "linkedin", label: "LinkedIn", href: "#linkedin" },
      { id: "cv", label: "CV", href: "#cv" },
    ],
  },
];

const SECTION_IDS = new Set(PRIMARY_SECTIONS.map((s) => s.id));

export function isPrimarySectionId(id: string): id is SectionId {
  return SECTION_IDS.has(id as SectionId);
}

export function findSectionForTarget(targetId: string): {
  section: SectionConfig;
  secondary: SecondaryItem | null;
} | null {
  if (isPrimarySectionId(targetId)) {
    const section = PRIMARY_SECTIONS.find((s) => s.id === targetId);
    return section ? { section, secondary: null } : null;
  }

  for (const section of PRIMARY_SECTIONS) {
    const secondary = section.secondary.find(
      (item) => item.id === targetId || item.href === `#${targetId}`,
    );
    if (secondary) return { section, secondary };
  }

  return null;
}
