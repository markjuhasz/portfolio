export function clampProgress(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function computeTimelineProgress(startIso: string, endIso: string, todayIso = new Date().toISOString()) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const today = new Date(todayIso).getTime();

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }

  return clampProgress((today - start) / (end - start));
}

export function milestonePosition(startIso: string, endIso: string, milestoneIso?: string) {
  if (!milestoneIso) {
    return 0.94;
  }

  return computeTimelineProgress(startIso, endIso, milestoneIso);
}

export function formatDay(iso?: string) {
  if (!iso) {
    return '??';
  }

  return new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

export function formatMonth(iso: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(iso));
}
