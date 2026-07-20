"use client";

import { useCallback, useMemo, useState } from "react";
import { PictogramLazy } from "@/components/animated/PictogramLazy";
import { timeline } from "@/content/timeline";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import { getActiveAmongOrderedTargets, scrollToTarget } from "@/lib/scroll-spy";

export function Background() {
  const [activeId, setActiveId] = useState(timeline[0]?.id ?? "");
  const targetIds = useMemo(() => timeline.map((entry) => entry.id), []);

  const syncFromScroll = useCallback(() => {
    const active = getActiveAmongOrderedTargets(targetIds);
    if (active) setActiveId(active);
  }, [targetIds]);

  useScrollSpy(syncFromScroll);

  return (
    <section id="background" className="section-shell">
      <PictogramLazy variant="timeline" size="small" className="mb-6" />
      <h2 className="mb-12 font-serif text-3xl tracking-tight text-[var(--text)]">
        Background
      </h2>

      <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
        {timeline.map((entry, index) => {
          const isActive = activeId === entry.id;
          const isLast = index === timeline.length - 1;

          return (
            <div
              key={entry.id}
              id={entry.id}
              className={`grid gap-x-10 gap-y-5 px-6 py-8 transition-colors duration-300 md:grid-cols-[6.5rem_minmax(0,13rem)_minmax(0,1fr)] md:items-start md:px-10 md:py-9 ${
                isLast ? "" : "border-b border-[var(--border)]"
              }`}
              style={{
                backgroundColor: isActive
                  ? "rgba(196, 161, 255, 0.04)"
                  : "transparent",
              }}
            >
              <a
                href={`#${entry.id}`}
                className="hidden font-mono text-sm transition-opacity duration-300 md:block md:pt-1"
                style={{
                  opacity: isActive ? 1 : 0.4,
                  color: isActive ? "var(--text)" : "var(--muted)",
                }}
                onClick={(e) => {
                  e.preventDefault();
                  setActiveId(entry.id);
                  scrollToTarget(entry.id);
                }}
              >
                {entry.years}
              </a>

              <div className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-widest text-[#c4a1ff]">
                    {entry.type === "education" ? "Education" : "Work"}
                  </p>
                  <a
                    href={`#${entry.id}`}
                    className="font-mono text-xs text-[var(--muted)] transition-opacity duration-300 md:hidden"
                    style={{ opacity: isActive ? 1 : 0.55 }}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveId(entry.id);
                      scrollToTarget(entry.id);
                    }}
                  >
                    {entry.years}
                  </a>
                </div>
                <h3 className="font-serif text-[1.65rem] leading-snug tracking-tight text-[var(--text)]">
                  {entry.org}
                </h3>
                <p className="mt-1 text-[var(--text)]">{entry.role}</p>
                {entry.location ? (
                  <p className="mt-1.5 text-sm text-[var(--muted)]">
                    {entry.location}
                  </p>
                ) : null}
              </div>

              {entry.highlights?.length ? (
                <ul
                  className="flex flex-col gap-2.5 text-sm leading-relaxed transition-opacity duration-300 md:pt-1"
                  style={{
                    opacity: isActive ? 1 : 0.45,
                    color: isActive ? "var(--text-subtle)" : "var(--muted)",
                  }}
                >
                  {entry.highlights.map((highlight) => (
                    <li key={highlight} className="flex gap-3">
                      <span
                        className="mt-2 h-1 w-1 shrink-0 rounded-full"
                        style={{
                          backgroundColor: isActive ? "#c4a1ff" : "var(--muted)",
                        }}
                        aria-hidden
                      />
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="hidden md:block" aria-hidden />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
