export type InsightItem = {
  label: string;
  value: string;
  hint?: string;
  onPress?: () => void;
};

type InsightStripProps = {
  items: InsightItem[];
};

export default function InsightStrip({ items }: InsightStripProps) {
  return (
    <div
      className="flex flex-wrap gap-3 rounded-xl border border-border-subtle bg-soft-blue/40 px-4 py-3"
      role="region"
      aria-label="Summary"
    >
      {items.map((item) => (
        <InsightCell key={item.label} {...item} />
      ))}
    </div>
  );
}

function InsightCell({ label, value, hint, onPress }: InsightItem) {
  const inner = (
    <>
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-ink">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-xs text-ink-muted max-w-[14rem]">{hint}</p>
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <button
        type="button"
        onClick={onPress}
        className="min-w-[7rem] flex-1 text-left rounded-lg px-2 py-1 -mx-2 -my-1 hover:bg-black/[0.04] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical"
      >
        {inner}
      </button>
    );
  }

  return <div className="min-w-[7rem] flex-1">{inner}</div>;
}
