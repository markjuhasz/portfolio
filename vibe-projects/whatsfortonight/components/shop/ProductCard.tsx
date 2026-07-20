'use client';

type Props = {
  name: string;
  priceHuf: number | null;
  nutriscore: string | null;
  inSeason: boolean;
  compact?: boolean;
};

export default function ProductCard({
  name,
  priceHuf,
  nutriscore,
  inSeason,
  compact,
}: Props) {
  const grade = nutriscore?.toUpperCase().slice(0, 1) ?? '—';
  return (
    <div
      className={`rounded-lg border border-border-subtle bg-paper ${
        compact ? 'px-2 py-1.5' : 'px-3 py-2'
      }`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <p className="text-sm font-medium text-ink break-words leading-snug">
          {name}
        </p>
        {priceHuf != null ? (
          <span className="text-sm font-semibold text-ink shrink-0">
            {priceHuf.toLocaleString('hu-HU')} Ft
          </span>
        ) : (
          <span className="text-xs text-ink-muted shrink-0">—</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
        <span
          className="rounded-full px-2 py-0.5 font-semibold bg-soft-blue/50 text-ink"
          title="Nutri-Score"
        >
          {grade}
        </span>
        {inSeason ? (
          <span className="text-botanical font-medium">In season ✓</span>
        ) : (
          <span>Seasonal n/a</span>
        )}
      </div>
    </div>
  );
}
