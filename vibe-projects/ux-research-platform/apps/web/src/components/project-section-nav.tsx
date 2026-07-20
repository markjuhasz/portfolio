import Link from "next/link";

import { cn } from "@web/lib/utils";

type Item = {
  href: string;
  label: string;
};

type Props = {
  items: Item[];
  currentHref: string;
};

export function ProjectSectionNav({ items, currentHref }: Props) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Section navigation">
      {items.map(item => {
        const active = currentHref === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs transition-colors",
              active
                ? "border-border/60 bg-muted text-foreground"
                : "border-border/50 bg-card/40 text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
