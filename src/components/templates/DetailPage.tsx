"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { DetailSection } from "@/content/case-studies";
import type { PictogramVariant } from "@/components/animated/pictogram-paths";
import { PictogramLazy } from "@/components/animated/PictogramLazy";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import { getActiveAmongOrderedTargets, scrollToTarget } from "@/lib/scroll-spy";

const linkClass =
  "block cursor-pointer text-left text-sm transition-colors hover:text-[var(--text)]";

export function DetailPage({
  title,
  summary,
  sections,
  backHref,
  backLabel,
  pictogram = "detail",
}: {
  title: string;
  summary: string;
  sections: DetailSection[];
  backHref: string;
  backLabel: string;
  pictogram?: PictogramVariant;
}) {
  const [active, setActive] = useState(sections[0]?.id ?? "overview");
  const targetIds = useMemo(() => sections.map((s) => s.id), [sections]);

  const syncFromScroll = useCallback(() => {
    const id = getActiveAmongOrderedTargets(targetIds);
    if (id) setActive(id);
  }, [targetIds]);

  useScrollSpy(syncFromScroll);

  return (
    <div className="min-h-screen pl-[var(--sidebar-width)]">
      <aside className="fixed left-0 top-0 z-50 flex h-screen w-[var(--sidebar-width)] flex-col bg-[var(--bg)] px-6 py-10">
        <Link
          href="/"
          className="mb-12 font-serif text-2xl text-[var(--text)] hover:opacity-80"
        >
          M
        </Link>
        <nav className="flex flex-col gap-3">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className={linkClass}
              style={{
                color:
                  active === s.id ? "var(--text)" : "rgba(250, 250, 250, 0.45)",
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
          className="mt-auto text-xs text-[var(--muted)] hover:text-[var(--text)]"
        >
          ← {backLabel}
        </Link>
      </aside>

      <main className="mx-auto max-w-2xl px-8 py-16">
        <PictogramLazy variant={pictogram} size="medium" className="mb-8" />
        <h1 className="font-serif text-4xl text-[var(--text)]">{title}</h1>
        <p className="mt-4 text-lg text-[var(--muted)]">{summary}</p>

        <div className="mt-16 flex flex-col gap-12">
          {sections.map((s) => (
            <section key={s.id} id={s.id}>
              <h2 className="mb-3 font-serif text-xl text-[var(--text)]">
                {s.label}
              </h2>
              <p className="leading-relaxed text-[var(--muted)]">{s.body}</p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
