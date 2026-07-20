"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { EditorialDocument } from "@/content/case-studies";
import { estimateReadingTime } from "@/content/case-studies";
import { PictogramLazy } from "@/components/animated/PictogramLazy";
import { CaseStudyBlocks } from "@/components/templates/CaseStudyBlocks";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import { getActiveAmongOrderedTargets, scrollToTarget } from "@/lib/scroll-spy";

const linkClass =
  "block cursor-pointer text-left text-sm leading-snug transition-colors hover:text-[var(--text)]";

export function CaseStudyPage({
  study,
  backHref = "/#case-studies",
  backLabel = "Case studies",
}: {
  study: EditorialDocument;
  backHref?: string;
  backLabel?: string;
}) {
  const { sections, studyMeta } = study;
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const readingMin = estimateReadingTime(study);
  const targetIds = useMemo(() => sections.map((s) => s.id), [sections]);

  const syncFromScroll = useCallback(() => {
    const id = getActiveAmongOrderedTargets(targetIds);
    if (id) setActive(id);
  }, [targetIds]);

  useScrollSpy(syncFromScroll);

  return (
    <div className="min-h-screen pl-[var(--sidebar-width)]">
      <aside className="fixed left-0 top-0 z-50 flex h-screen w-[var(--sidebar-width)] flex-col border-r border-[var(--border)] bg-[var(--bg)] px-6 py-10">
        <Link
          href="/"
          className="mb-10 font-serif text-2xl text-[var(--text)] hover:opacity-80"
        >
          M
        </Link>
        <p className="mb-4 text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--muted)]">
          On this page
        </p>
        <nav className="flex flex-col gap-2.5" aria-label="Case study sections">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={linkClass}
              style={{
                color:
                  active === s.id ? "var(--text)" : "rgba(250, 250, 250, 0.58)",
                fontWeight: active === s.id ? 500 : 400,
              }}
              onClick={(e) => {
                e.preventDefault();
                setActive(s.id);
                scrollToTarget(s.id);
              }}
            >
              {s.label}
            </a>
          ))}
        </nav>
        <Link
          href={backHref}
          className="mt-auto text-xs text-[var(--muted)] transition-colors hover:text-[var(--text)]"
        >
          ← {backLabel}
        </Link>
      </aside>

      <main className="case-study-main">
        <header className="article-hero">
          <div className="article-hero-inner">
            <p className="article-kicker">{study.meta}</p>
            <PictogramLazy
              variant={study.pictogram}
              size="medium"
              className="mx-auto mb-6 block opacity-90"
            />
            <h1 className="article-title">{study.title}</h1>
            <p className="article-deck">{study.summary}</p>

            <dl className="article-meta-grid">
              <div>
                <dt>Role</dt>
                <dd>{studyMeta.role}</dd>
              </div>
              <div>
                <dt>Timeline</dt>
                <dd>{studyMeta.timeline}</dd>
              </div>
              <div>
                <dt>Team</dt>
                <dd>{studyMeta.team}</dd>
              </div>
              {studyMeta.tools ? (
                <div>
                  <dt>Tools</dt>
                  <dd>{studyMeta.tools}</dd>
                </div>
              ) : null}
            </dl>

            <p className="article-reading-time">{readingMin} min read</p>
          </div>
        </header>

        <article className="article-grid">
          {sections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              className="article-section"
            >
              <div className="article-section-header article-content">
                <span className="article-section-index" aria-hidden>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h2 className="article-section-title">{section.label}</h2>
              </div>
              <CaseStudyBlocks blocks={section.blocks} />
            </section>
          ))}
        </article>

        <footer className="article-footer">
          <Link href={backHref} className="article-footer-link">
            ← Back to {backLabel.toLowerCase()}
          </Link>
        </footer>
      </main>
    </div>
  );
}
