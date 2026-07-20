export function useTimelineProgress() {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));

  const progressBetween = (startIso: string, endIso: string, currentIso: string) => {
    const start = new Date(startIso).getTime();
    const end = new Date(endIso).getTime();
    const current = new Date(currentIso).getTime();

    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return 0;
    }

    return clamp((current - start) / (end - start));
  };

  const dayLabel = (iso?: string) => {
    if (!iso) {
      return '??';
    }

    return new Intl.DateTimeFormat('en-US', {
      day: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(iso));
  };

  const monthLabel = (iso: string) =>
    new Intl.DateTimeFormat('en-US', {
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(iso));

  const shortMonthLabel = (iso: string) =>
    new Intl.DateTimeFormat('en-US', {
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(iso));

  return {
    clamp,
    progressBetween,
    dayLabel,
    monthLabel,
    shortMonthLabel,
  };
}

