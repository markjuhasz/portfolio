import { getPollById } from '../../../utils/mock-data';
import { getPollByIdFromNeon } from '../../../utils/neon-data';

export default defineEventHandler(async event => {
  const pollId = getRouterParam(event, 'pollId') || '';
  const poll = (await getPollByIdFromNeon(pollId)) ?? getPollById(pollId);

  if (!poll) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Poll not found',
    });
  }

  return {
    id: poll.id,
    title: poll.title,
    status: poll.status,
    options: poll.options,
    resultOptionId: poll.resultOptionId,
  };
});
