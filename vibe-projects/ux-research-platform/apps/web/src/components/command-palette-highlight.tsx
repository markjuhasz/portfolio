"use client";

import { Fragment } from "react";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function PaletteHighlightedText({
  text,
  tokens
}: {
  text: string;
  tokens: string[];
}) {
  if (!tokens.length) {
    return <>{text}</>;
  }
  const unique = [...new Set(tokens.filter(Boolean))].sort(
    (a, b) => b.length - a.length
  );
  if (!unique.length) {
    return <>{text}</>;
  }
  const pattern = unique.map(escapeRegExp).join("|");
  if (!pattern) {
    return <>{text}</>;
  }
  const re = new RegExp(`(${pattern})`, "gi");
  const parts = text.split(re);
  return parts.map((part, i) => {
    const isMatch = unique.some(
      t => part.toLowerCase() === t.toLowerCase()
    );
    if (isMatch) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {part}
        </strong>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}
