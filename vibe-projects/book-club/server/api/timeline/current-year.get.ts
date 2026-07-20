import { getTimelinePayloadForYear } from '../../utils/mock-data';
import { getTimelinePayloadForYearFromNeon } from '../../utils/neon-data';
import { computeTimelineProgress } from '../../utils/timeline';

export default defineEventHandler(async (event) => {
  const year = getQuery(event).year;
  const yearNum = typeof year === 'string' ? parseInt(year, 10) : NaN;
  if (!Number.isFinite(yearNum)) {
    throw createError({ statusCode: 400, message: 'Missing or invalid year' });
  }

  const yearPayloadNeon = await getTimelinePayloadForYearFromNeon(yearNum);
  const yearPayload = yearPayloadNeon ?? getTimelinePayloadForYear(yearNum);
  const progress = computeTimelineProgress(
    yearPayload.cycle.startDate,
    yearPayload.cycle.endDate,
    yearPayload.todayIso,
  );

  return {
    ...yearPayload,
    progress,
  };
});
