import { z } from 'zod';

const hostOverrideSchema = z.object({
  hostUserId: z.string().min(1),
});

export default defineEventHandler(async event => {
  const cycleId = getRouterParam(event, 'cycleId') || '';
  const body = await readBody(event);
  const parsed = hostOverrideSchema.parse(body);

  return {
    ok: true,
    cycleId,
    hostUserId: parsed.hostUserId,
    message: 'Host override validated in mock mode.',
  };
});
