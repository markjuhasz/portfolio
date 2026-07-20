import { z } from 'zod';
import { getSessionFromCookie } from '../../utils/auth';
import { insertSuggestionInNeon } from '../../utils/neon-data';

const suggestBookSchema = z.object({
  cycleId: z.string().min(1),
  suggestedByUserId: z.string().optional(),
  googleBooksId: z.string().optional(),
  title: z.string().min(1),
  authors: z.array(z.string()).min(1),
  note: z.string().max(280).optional().default(''),
  thumbnailUrl: z.string().url().optional(),
  description: z.string().optional(),
});

export default defineEventHandler(async event => {
  const body = await readBody(event);
  const parsed = suggestBookSchema.parse(body);
  const session = getSessionFromCookie(event);
  const suggestedByUserId = parsed.suggestedByUserId ?? (session?.profileId != null ? String(session.profileId) : '');

  const result = await insertSuggestionInNeon({
    cycleId: parsed.cycleId,
    suggestedByUserId,
    googleBooksId: parsed.googleBooksId,
    title: parsed.title,
    authors: parsed.authors,
    note: parsed.note,
    thumbnailUrl: parsed.thumbnailUrl,
    description: parsed.description,
  });

  if (result.ok) {
    return {
      ok: true,
      message: 'Suggestion saved.',
      suggestion: {
        id: result.suggestionId,
        bookId: result.bookId,
        optionId: result.optionId,
        ...parsed,
      },
    };
  }

  if (result.error === 'No database') {
    return {
      ok: true,
      message: 'Suggestion captured. Persist this via database when DATABASE_URL is set.',
      suggestion: { id: `suggestion-${Date.now()}`, ...parsed },
    };
  }

  if (result.error === 'User not found') {
    throw createError({
      statusCode: 401,
      statusMessage: 'You must be logged in to suggest a book.',
    });
  }

  return {
    ok: false,
    message: result.error ?? 'Could not save suggestion',
    suggestion: null,
  };
});
