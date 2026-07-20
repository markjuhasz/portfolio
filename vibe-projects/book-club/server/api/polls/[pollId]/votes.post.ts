import { z } from 'zod';
import { getSessionFromCookie } from '../../../utils/auth';
import { getPollById } from '../../../utils/mock-data';
import { getPollByIdFromNeon, upsertVoteInNeon } from '../../../utils/neon-data';

const castVoteSchema = z.object({
  userId: z.string().min(1),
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
  const parsed = castVoteSchema.parse(body);

  if (pollNeon) {
    const session = getSessionFromCookie(event);
    if (!session?.profileId) {
      throw createError({
        statusCode: 401,
        statusMessage: 'You must be logged in to vote.',
      });
    }
    const result = await upsertVoteInNeon(pollId, String(session.profileId), parsed.optionId);
    if (!result.ok) {
      throw createError({
        statusCode: 400,
        statusMessage: result.error ?? 'Could not save vote',
      });
    }
    return {
      ok: true,
      pollId,
      userId: session.profileId,
      optionId: parsed.optionId,
      message: 'Vote saved.',
    };
  }

  const existingVote = poll.votes.find(v => v.userId === parsed.userId);
  if (existingVote) {
    if (existingVote.optionId === parsed.optionId) {
      return {
        ok: true,
        pollId,
        userId: parsed.userId,
        optionId: parsed.optionId,
        message: 'Vote unchanged.',
      };
    }
    const oldOption = poll.options.find(o => o.id === existingVote.optionId);
    if (oldOption && typeof oldOption.voteCount === 'number') oldOption.voteCount--;
    existingVote.optionId = parsed.optionId;
  } else {
    poll.votes.push({
      id: `vote-${Date.now()}`,
      pollId: poll.id,
      optionId: parsed.optionId,
      userId: parsed.userId,
    });
  }

  const newOption = poll.options.find(o => o.id === parsed.optionId);
  if (newOption) newOption.voteCount = (newOption.voteCount ?? 0) + 1;

  return {
    ok: true,
    pollId,
    userId: parsed.userId,
    optionId: parsed.optionId,
    message: existingVote ? 'Vote updated.' : 'Vote accepted in mock mode.',
  };
});
