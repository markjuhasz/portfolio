"use client";

import { useState } from "react";

export type TerminalTab = {
  id: string;
  label: string;
  lines: string[];
};

export function TerminalPanel({ tabs }: { tabs: TerminalTab[] }) {
  const [activeTabId, setActiveTabId] = useState(tabs[0]?.id ?? "");
  const tab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  if (!tab) return null;

  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]">
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[#1f1f1f] px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" aria-hidden />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" aria-hidden />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" aria-hidden />
        <span className="ml-2 font-mono text-xs text-[var(--text-subtle)]">
          claude
        </span>
      </div>
      <div
        className="flex flex-wrap gap-1 border-b border-[var(--border)] px-4 pt-3"
        role="tablist"
        aria-label="Terminal topics"
      >
        {tabs.map((t) => {
          const selected = t.id === activeTabId;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTabId(t.id)}
              className={`cursor-pointer rounded-t-md px-3 py-2 text-xs font-medium transition-colors ${
                selected
                  ? "bg-[var(--surface-raised)] text-[var(--text)]"
                  : "text-[var(--text-subtle)] hover:bg-[var(--surface-raised)]/50 hover:text-[var(--text)]"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        className="min-h-[8rem] space-y-3 p-6 font-mono text-sm leading-relaxed"
        role="tabpanel"
      >
        {tab.lines.map((line, i) => (
          <p key={`${tab.id}-${i}`} className="text-[var(--text)]">
            <span className="text-[var(--accent-vibe)]" aria-hidden>
              ⏺{" "}
            </span>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}
