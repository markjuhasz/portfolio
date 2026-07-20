import { z } from 'zod';
import { getPollById } from '../../../utils/mock-data';
import { finalizePollInNeon, getPollByIdFromNeon } from '../../../utils/neon-data';

const finalizeSchema = z.object({
  optionId: z.string().min(1),
});

export default defineEventHandler(async event => {
  const pollId = getRouterParam(event, 'pollId') || '';
  const pollNeon = await getPollByIdFromNeon(pollId);
  const poll = pollNeon ?? getPollById(pollId);

  if (!poll) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Poll not found',
    });
  }

  const body = await readBody(event);
  const parsed = finalizeSchema.parse(body);

  if (pollNeon) {
    const result = await finalizePollInNeon(pollId, parsed.optionId);
    if (!result.ok) {
      throw createError({
        statusCode: 400,
        statusMessage: result.error ?? 'Could not finalize poll',
      });
    }
    return {
      ok: true,
      message: 'Poll finalized.',
      pollId,
      optionId: parsed.optionId,
    };
  }

  return {
    ok: true,
    message: 'Poll finalized in mock mode.',
    pollId,
    optionId: parsed.optionId,
  };
});
