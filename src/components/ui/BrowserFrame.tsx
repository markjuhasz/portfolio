"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

export function BrowserFrame({
  children,
  src,
  alt,
  title,
}: {
  children?: ReactNode;
  src?: string;
  alt?: string;
  title?: string;
}) {
  const [imageError, setImageError] = useState(false);
  const showImage = Boolean(src) && !imageError;

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]">
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[#1f1f1f] px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" aria-hidden />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" aria-hidden />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" aria-hidden />
        <span className="ml-2 flex-1 truncate rounded-md border border-[var(--border)] bg-[#141414] px-3 py-1.5 text-xs text-[var(--text-subtle)]">
          {title ?? "preview"}
        </span>
      </div>
      <div className="relative aspect-[16/10] bg-[#262626]">
        {showImage ? (
          <Image
            src={src!}
            alt={alt ?? ""}
            fill
            priority={src?.startsWith("/previews/terminal")}
            className="object-cover object-top"
            sizes="(max-width: 768px) 100vw, 50vw"
            onError={() => setImageError(true)}
          />
        ) : (
          children ?? (
            <div
              className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center"
              role="img"
              aria-label={alt ?? "Preview placeholder"}
            >
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[var(--text)]">
                Preview
              </span>
              {alt ? (
                <span className="text-sm text-[var(--text-subtle)]">{alt}</span>
              ) : null}
              {src && imageError ? (
                <span className="text-xs text-[var(--muted)]">
                  Image failed to load
                </span>
              ) : null}
            </div>
          )
        )}
      </div>
    </div>
  );
}
