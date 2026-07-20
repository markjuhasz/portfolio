import { z } from 'zod';

const updateCycleSchema = z.object({
  theme: z.string().optional(),
  locationText: z.string().optional(),
  notes: z.string().optional(),
  deadlineDate: z.string().optional(),
});

export default defineEventHandler(async event => {
  const cycleId = getRouterParam(event, 'cycleId') || '';
  const body = await readBody(event);
  const parsed = updateCycleSchema.parse(body);

  return {
    ok: true,
    cycleId,
    changes: parsed,
    message: 'Cycle update validated in mock mode.',
  };
});
