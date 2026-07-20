"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useScrollSpy } from "@/hooks/useScrollSpy";
import {
  PRIMARY_SECTIONS,
  type SectionId,
} from "@/lib/navigation";
import {
  getSidebarActiveState,
  scrollToTarget,
} from "@/lib/scroll-spy";

const linkClass =
  "block cursor-pointer border-0 bg-transparent p-0 text-left transition-colors hover:text-[var(--text)]";

export function Sidebar() {
  const [active, setActive] = useState<SectionId>("intro");
  const [activeSecondary, setActiveSecondary] = useState<string | null>(null);

  const syncFromScroll = useCallback(() => {
    const { primary, secondary } = getSidebarActiveState();
    setActive(primary);
    setActiveSecondary(secondary);
  }, []);

  useScrollSpy(syncFromScroll);

  const current = PRIMARY_SECTIONS.find((s) => s.id === active) ?? PRIMARY_SECTIONS[0];

  return (
    <aside
      className="fixed left-0 top-0 z-50 flex h-screen w-[var(--sidebar-width)] flex-col justify-between bg-[var(--bg)] px-6 py-10"
      aria-label="Site navigation"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Link
          href="/"
          className="mb-12 block font-serif text-2xl text-[var(--text)]"
          aria-label="Home"
        >
          M
        </Link>
        <nav className="flex flex-col gap-3">
          {PRIMARY_SECTIONS.map((section) => {
            const isActive = section.id === active;
            return (
              <button
                key={section.id}
                type="button"
                className={`${linkClass} text-sm`}
                style={{
                  color: isActive ? section.accent : "rgba(250, 250, 250, 0.58)",
                }}
                onClick={() => {
                  scrollToTarget(section.id);
                  setActive(section.id);
                  setActiveSecondary(null);
                }}
              >
                {section.label}
              </button>
            );
          })}
        </nav>

        {current.secondary.length > 0 ? (
          <nav
            className="mt-10 flex flex-col gap-2 border-t border-[var(--border)] pt-8"
            aria-label={`${current.label} section links`}
          >
            {current.secondary.map((item) => {
              const isActive = activeSecondary === item.id;
              const targetId = item.href.startsWith("#") ? item.href.slice(1) : item.href;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${linkClass} text-xs tracking-wide`}
                  style={{
                    color: current.accent,
                    opacity: isActive ? 1 : 0.65,
                  }}
                  onClick={() => {
                    setActive(current.id);
                    setActiveSecondary(item.id);
                    scrollToTarget(targetId);
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        ) : null}
      </div>

      <p className="shrink-0 pt-6 text-xs text-[var(--muted)]">Designer</p>
    </aside>
  );
}
