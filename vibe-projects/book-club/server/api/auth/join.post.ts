import { z } from 'zod';

const joinSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(2),
});

export default defineEventHandler(async event => {
  const body = await readBody(event);
  const parsed = joinSchema.parse(body);

  return {
    ok: true,
    message: 'Join request validated. Wire this to Supabase Auth signUp in production.',
    profile: {
      id: `signup-${Date.now()}`,
      email: parsed.email,
      displayName: parsed.displayName,
      role: 'member',
    },
  };
});
