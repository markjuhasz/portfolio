type Props = {
  counts: number[];
  className?: string;
};

/** Tiny bar chart for 7 daily activity counts (server-safe SVG). */
export function OverviewActivitySparkline({ counts, className }: Props) {
  const max = Math.max(1, ...counts);
  const w = 120;
  const h = 36;
  const pad = 4;
  const n = counts.length || 1;
  const inner = w - pad * 2;
  const step = inner / n;
  const barW = Math.max(3, step - 3);

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className={className}
      role="img"
      aria-label="Activity over the last seven days"
    >
      <title>Activity over the last seven days</title>
      {counts.map((c, i) => {
        const bh = Math.max(2, (c / max) * (h - 6));
        const x = pad + i * step + (step - barW) / 2;
        const y = h - 2 - bh;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={barW}
            height={bh}
            rx={2}
            className="fill-tertiary/70"
          />
        );
      })}
    </svg>
  );
}
