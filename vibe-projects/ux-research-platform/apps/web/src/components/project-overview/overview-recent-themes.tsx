import Link from "next/link";

type Theme = {
  id: string;
  name: string;
  confidence: number | null;
  observationCount: number;
};

function confidenceStyle(c: number | null | undefined): {
  pctLabel: string;
  className: string;
} {
  if (c == null) {
    return { pctLabel: "", className: "text-muted-foreground" };
  }
  const pct = Math.round(c * 100);
  const pctLabel = `${pct}%`;
  if (pct >= 75) return { pctLabel, className: "text-tertiary" };
  if (pct >= 50) return { pctLabel, className: "text-foreground/85" };
  return { pctLabel, className: "text-muted-foreground" };
}

export function OverviewRecentThemes({
  base,
  themes
}: {
  base: string;
  themes: Theme[];
}) {
  return (
    <div className="rounded-lg bg-card/45 ring-1 ring-border/25">
      <div className="flex items-center justify-between border-b border-border/15 px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Recent themes
        </h3>
        <Link
          href={`${base}/themes`}
          className="text-xs font-medium text-primary hover:underline"
        >
          View all
        </Link>
      </div>
      {themes.map(theme => {
        const conf = confidenceStyle(theme.confidence);
        return (
          <Link
            key={theme.id}
            href={`${base}/themes/${theme.id}`}
            className="block border-b border-border/10 px-3 py-2.5 last:border-b-0 hover:bg-muted/35"
          >
            <div className="text-sm font-medium text-foreground">{theme.name}</div>
            <div className={`mt-0.5 text-[11px] ${conf.className}`}>
              {conf.pctLabel ? `${conf.pctLabel} · ` : ""}
              {theme.observationCount} obs
            </div>
          </Link>
        );
      })}
      {themes.length === 0 && (
        <div className="px-3 py-4 text-xs text-muted-foreground">
          No themes yet. Code evidence or apply taxonomy from synthesis.
        </div>
      )}
    </div>
  );
}
