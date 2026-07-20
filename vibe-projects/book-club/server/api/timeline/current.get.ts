import { getCyclesForYear, getTimelinePayload } from '../../utils/mock-data';
import { getCyclesForYearFromNeon, getTimelinePayloadFromNeon } from '../../utils/neon-data';
import { computeTimelineProgress } from '../../utils/timeline';

/** Current timeline only. Year view payload is loaded on demand via GET /api/timeline/current-year?year=YYYY */
export default defineEventHandler(async () => {
  const payloadNeon = await getTimelinePayloadFromNeon();
  const payload = payloadNeon ?? getTimelinePayload();
  const year = new Date(payload.cycle.startDate).getUTCFullYear();
  const cyclesInYearNeon = await getCyclesForYearFromNeon(year);
  const cyclesInYear = cyclesInYearNeon ?? getCyclesForYear(year);

  return {
    ...payload,
    progress: computeTimelineProgress(payload.cycle.startDate, payload.cycle.endDate, payload.todayIso),
    currentCycleId: payload.cycle.id,
    year,
    cyclesInYear,
  };
});
