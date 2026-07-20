import { getMilestonesByType } from '../../utils/mock-data';
import { getMilestonesByTypeFromNeon } from '../../utils/neon-data';

export default defineEventHandler(async event => {
  const type = getQuery(event).type as string | undefined;
  if (!type || !['deadline', 'event', 'book_vote'].includes(type)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid or missing type' });
  }
  const typed = type as 'deadline' | 'event' | 'book_vote';
  const itemsNeon = await getMilestonesByTypeFromNeon(typed);
  const items = itemsNeon ?? getMilestonesByType(typed);
  return { items };
});
