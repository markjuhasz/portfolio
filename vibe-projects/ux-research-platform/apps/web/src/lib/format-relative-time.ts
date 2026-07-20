/** Short relative labels for server-rendered timestamps (no date-fns). */
export function formatRelativeTimeShort(date: Date, nowMs = Date.now()): string {
  const ms = nowMs - date.getTime();
  if (ms < 45_000) return "just now";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
