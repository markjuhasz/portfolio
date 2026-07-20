import { z } from 'zod';
import { getSessionFromCookie } from '../../utils/auth';
import { deleteSuggestionInNeon } from '../../utils/neon-data';
import { deleteSuggestionForCycle } from '../../utils/mock-data';

const deleteSuggestionSchema = z.object({
  cycleId: z.string().min(1),
  bookId: z.string().min(1),
});

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const parsed = deleteSuggestionSchema.parse(body);
  const session = getSessionFromCookie(event);

  if (!session?.profileId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'You must be logged in to delete a suggestion.',
    });
  }

  const neonResult = await deleteSuggestionInNeon(parsed.cycleId, String(session.profileId), parsed.bookId);

  if (neonResult.error === 'No database') {
    deleteSuggestionForCycle(parsed.cycleId, parsed.bookId, String(session.profileId));
  } else if (!neonResult.ok) {
    throw createError({
      statusCode: 400,
      statusMessage: neonResult.error ?? 'Could not delete suggestion',
    });
  }

  return {
    ok: true,
  };
}
);
