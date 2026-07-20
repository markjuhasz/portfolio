import { getTimelinePayload, getCyclesForYear } from '../server/utils/mock-data';
import { computeTimelineProgress } from '../server/utils/timeline';

export function portfolioTimelineCurrent() {
  const payload = getTimelinePayload();
  const year = new Date(payload.cycle.startDate).getUTCFullYear();
  return {
    ...payload,
    progress: computeTimelineProgress(
      payload.cycle.startDate,
      payload.cycle.endDate,
      payload.todayIso,
    ),
    currentCycleId: payload.cycle.id,
    year,
    cyclesInYear: getCyclesForYear(year),
  };
}

export function portfolioTimelineByCycle(cycleId: string) {
  const payload = getTimelinePayload();
  if (payload.cycle.id !== cycleId) return portfolioTimelineCurrent();
  return {
    ...payload,
    progress: computeTimelineProgress(
      payload.cycle.startDate,
      payload.cycle.endDate,
      payload.todayIso,
    ),
  };
}

export function portfolioTimelineYear(year: number) {
  return {
    year,
    cycles: getCyclesForYear(year),
    progress: 0.42,
  };
}
