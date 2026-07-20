import { z } from 'zod';
import { getSessionFromCookie } from '../../../utils/auth';
import { getPollById } from '../../../utils/mock-data';
import {
  getPollByIdFromNeon,
  removeEventDateVoteInNeon,
} from '../../../utils/neon-data';

const removeVoteSchema = z.object({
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

  if (poll.type !== 'event_date_vote') {
    throw createError({
      statusCode: 400,
      statusMessage: 'This endpoint only supports event_date_vote polls.',
    });
  }

  if (poll.status !== 'open') {
    throw createError({
      statusCode: 400,
      statusMessage: 'This poll is not open for voting.',
    });
  }

  const body = await readBody(event);
  const parsed = removeVoteSchema.parse(body);

  if (pollNeon) {
    const session = getSessionFromCookie(event);
    if (!session?.profileId) {
      throw createError({
        statusCode: 401,
        statusMessage: 'You must be logged in to update date votes.',
      });
    }

    const result = await removeEventDateVoteInNeon(
      pollId,
      String(session.profileId),
      parsed.optionId,
    );
    if (!result.ok || !result.poll) {
      throw createError({
        statusCode: 400,
        statusMessage: result.error ?? 'Could not update date vote',
      });
    }

    return {
      ok: true,
      poll: result.poll,
    };
  }

  // Mock mode: remove single vote for fixed mock user.
  const userId = 'user-member';
  const index = poll.votes.findIndex(
    v => v.pollId === poll.id && v.optionId === parsed.optionId && v.userId === userId,
  );
  if (index !== -1) {
    poll.votes.splice(index, 1);
    const option = poll.options.find(o => o.id === parsed.optionId);
    if (option && typeof option.voteCount === 'number' && option.voteCount > 0) {
      option.voteCount -= 1;
    }
  }

  return {
    ok: true,
    poll,
  };
});

