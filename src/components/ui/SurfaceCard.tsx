import Link from "next/link";
import { PictogramLazy } from "@/components/animated/PictogramLazy";
import type { PictogramVariant } from "@/components/animated/pictogram-paths";

function ArrowUpRightIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

export function SurfaceCard({
  id,
  title,
  body,
  meta,
  categories,
  href,
  pictogram,
}: {
  id?: string;
  title: string;
  body: string;
  meta?: string;
  categories: string[];
  href: string;
  pictogram: PictogramVariant;
}) {
  return (
    <Link
      id={id}
      href={href}
      className="surface-card group flex h-full scroll-mt-24 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8 transition-[border-color,box-shadow] duration-200 hover:border-[var(--accent-vibe)] hover:shadow-[0_0_0_1px_var(--accent-vibe)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-vibe)]"
    >
      <span className="sr-only">View case study: {title}</span>

      <div className="relative flex flex-1 flex-col gap-4">
        <ArrowUpRightIcon className="absolute right-0 top-0 h-5 w-5 text-[var(--muted)] transition-[color,transform] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--accent-vibe)]" />

        <PictogramLazy variant={pictogram} size="large" />

        <h3 className="pr-8 font-serif text-2xl font-normal text-[var(--text)]">
          {title}
        </h3>
        <p className="text-sm leading-relaxed text-[var(--muted)]">{body}</p>
      </div>

      <div className="mt-8 flex flex-col gap-4 border-t border-[var(--border)] pt-6 transition-colors duration-200 group-hover:border-[var(--accent-vibe)]/40">
        {meta ? (
          <p className="text-xs text-[var(--muted)]">{meta}</p>
        ) : null}
        <ul className="flex flex-wrap gap-2" aria-label="Disciplines">
          {categories.map((category) => (
            <li key={category}>
              <span className="inline-block rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 text-xs text-[var(--text-subtle)]">
                {category}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Link>
  );
}
