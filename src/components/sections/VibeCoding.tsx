"use client";

import Link from "next/link";
import { PictogramLazy } from "@/components/animated/PictogramLazy";
import { InteractiveBrowserPreview } from "@/components/ui/InteractiveBrowserPreview";
import {
  TerminalPanel,
  type TerminalTab,
} from "@/components/ui/TerminalPanel";
import { projects } from "@/content/projects";
import { CLAUDE_PROJECT_PREVIEWS } from "@/lib/claude-assets";

const TERMINAL_TABS: TerminalTab[] = [
  {
    id: "why",
    label: "Why vibe code",
    lines: [
      "I use AI-assisted coding to shrink the gap between intent and prototype.",
      "Design decisions stay mine. The model handles boilerplate and iteration speed.",
      "Best for side projects, internal tools, and proof-of-concept flows.",
    ],
  },
  {
    id: "how",
    label: "How I work",
    lines: [
      "Start with a narrow scope and explicit acceptance criteria.",
      "Review diffs like any PR—security, a11y, and naming still matter.",
      "Ship small slices; keep production paths boring and well-tested.",
    ],
  },
  {
    id: "limits",
    label: "Limits",
    lines: [
      "Not a substitute for research, critique, or stakeholder alignment.",
      "Sensitive systems get the same threat modeling as any other code.",
      "When ambiguity is high, I slow down and sketch before generating.",
    ],
  },
];

export function VibeCoding() {
  return (
    <section id="vibe-coding" className="section-shell">
      <PictogramLazy variant="terminal" size="small" className="mb-6" />
      <h2 className="mb-3 font-serif text-3xl text-[var(--text)]">Vibe coding</h2>
      <p className="mb-12 max-w-xl text-[var(--text-subtle)]">
        Side projects built with AI pair programming—fast loops, clear constraints.
      </p>

      <div className="mx-auto w-full max-w-3xl">
        <TerminalPanel tabs={TERMINAL_TABS} />
      </div>

      <div className="mt-20 flex flex-col gap-20">
        {projects.map((project, index) => (
          <article
            key={project.slug}
            id={project.slug}
            className="scroll-mt-24"
          >
            <div className="grid items-center gap-8 lg:grid-cols-2">
              <div>
                <PictogramLazy
                  variant={project.pictogram}
                  size="small"
                  className="mb-4"
                />
                <h3 className="font-serif text-2xl text-[var(--text)]">
                  {project.title}
                </h3>
                <p className="mt-2 text-sm font-medium text-[var(--accent-vibe)]">
                  {project.tagline}
                </p>
                <p className="mt-4 text-[var(--text-subtle)]">{project.summary}</p>
                <Link
                  href={`/projects/${project.slug}`}
                  className="mt-6 inline-block text-sm font-medium text-[var(--text)] underline decoration-[var(--border)] underline-offset-4 hover:decoration-[var(--text)]"
                >
                  View project
                </Link>
              </div>
              <InteractiveBrowserPreview
                demoPath={project.preview?.demoPath}
                status={project.preview?.status ?? "coming-soon"}
                posterSrc={
                  project.preview?.posterSrc ??
                  CLAUDE_PROJECT_PREVIEWS[index] ??
                  CLAUDE_PROJECT_PREVIEWS[0]
                }
                title={project.title}
                alt={`${project.title} preview`}
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
