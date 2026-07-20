import { getTimelinePayload } from '../../utils/mock-data';
import { getTimelinePayloadFromNeon } from '../../utils/neon-data';
import { computeTimelineProgress } from '../../utils/timeline';

export default defineEventHandler(async event => {
  const cycleId = getRouterParam(event, 'cycleId');
  const payloadNeon = await getTimelinePayloadFromNeon(cycleId ?? undefined);
  const payload = payloadNeon ?? getTimelinePayload(cycleId ?? undefined);

  return {
    ...payload,
    progress: computeTimelineProgress(payload.cycle.startDate, payload.cycle.endDate, payload.todayIso),
  };
});
