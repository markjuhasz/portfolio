import Link from "next/link";

type Crumb = {
  href?: string;
  label: string;
};

type Props = {
  items: Crumb[];
};

export function ProjectBreadcrumb({ items }: Props) {
  if (!items.length) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-1 text-xs text-muted-foreground"
    >
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <span key={index} className="flex items-center gap-1">
            {index > 0 && <span className="text-muted-foreground">/</span>}
            {item.href && !isLast ? (
              <Link
                href={item.href}
                className="hover:text-foreground underline-offset-2 hover:underline"
              >
                {item.label}
              </Link>
            ) : (
              <span className="text-foreground">{item.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

