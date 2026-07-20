import { getBookById } from '../../utils/mock-data';
import { getBookByIdFromNeon } from '../../utils/neon-data';

export default defineEventHandler(async event => {
  const bookId = getRouterParam(event, 'bookId') || '';
  const payloadNeon = await getBookByIdFromNeon(bookId);
  const payload = payloadNeon ?? getBookById(bookId);

  if (!payload?.book) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Book not found',
    });
  }
  return payload;
});
