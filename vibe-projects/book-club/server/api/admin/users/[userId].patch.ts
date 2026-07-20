import { z } from 'zod';

const updateUserSchema = z.object({
  role: z.enum(['owner', 'admin', 'member']).optional(),
  isActive: z.boolean().optional(),
});

export default defineEventHandler(async event => {
  const userId = getRouterParam(event, 'userId') || '';
  const body = await readBody(event);
  const parsed = updateUserSchema.parse(body);

  return {
    ok: true,
    userId,
    changes: parsed,
    message: 'User update validated in mock mode.',
  };
});
