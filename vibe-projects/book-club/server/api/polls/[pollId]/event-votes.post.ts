import { z } from 'zod';
import { getSessionFromCookie } from '../../../utils/auth';
import { getPollById } from '../../../utils/mock-data';
import {
  addEventDateVoteInNeon,
  getPollByIdFromNeon,
  removeEventDateVoteInNeon,
} from '../../../utils/neon-data';

const addVoteSchema = z.object({
  eventDate: z.string().min(1),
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
  const parsed = addVoteSchema.parse(body);

  if (pollNeon) {
    const session = getSessionFromCookie(event);
    if (!session?.profileId) {
      throw createError({
        statusCode: 401,
        statusMessage: 'You must be logged in to vote on dates.',
      });
    }

    const result = await addEventDateVoteInNeon(pollId, String(session.profileId), parsed.eventDate);
    if (!result.ok || !result.poll) {
      throw createError({
        statusCode: 400,
        statusMessage: result.error ?? 'Could not save date vote',
      });
    }

    return {
      ok: true,
      poll: result.poll,
    };
  }

  // Mock mode: allow multiple votes per user by option, no constraint.
  const date = new Date(parsed.eventDate);
  const dateKey = date.toISOString().slice(0, 10);

  let option = poll.options.find(
    o => o.eventDate && new Date(o.eventDate).toISOString().slice(0, 10) === dateKey,
  );
  if (!option) {
    option = {
      id: `event-date-${Date.now()}`,
      pollId: poll.id,
      label: date.toUTCString(),
      eventDate: date.toISOString(),
      metadata: {},
      voteCount: 0,
    };
    poll.options.push(option);
  }

  const userId = 'user-member';
  const existing = poll.votes.find(
    v => v.pollId === poll.id && v.optionId === option!.id && v.userId === userId,
  );
  if (!existing) {
    poll.votes.push({
      id: `vote-${Date.now()}`,
      pollId: poll.id,
      optionId: option.id,
      userId,
    });
    option.voteCount = (option.voteCount ?? 0) + 1;
  }

  return {
    ok: true,
    poll,
  };
});

