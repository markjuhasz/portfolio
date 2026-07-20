import { searchMockBooks } from '../../utils/mock-data';
import { fetchGoogleBooks } from '../../utils/google-books';

export default defineEventHandler(async event => {
  const query = getQuery(event).q?.toString().trim() || '';

  if (!query) {
    return {
      items: [],
      source: 'empty',
    };
  }

  const config = useRuntimeConfig();

  if (!config.googleBooksApiKey) {
    return {
      items: searchMockBooks(query),
      source: 'mock',
    };
  }

  try {
    const items = await fetchGoogleBooks(query);
    return {
      items: items?.length ? items : searchMockBooks(query),
      source: items?.length ? 'google-books' : 'mock',
    };
  } catch {
    return {
      items: searchMockBooks(query),
      source: 'mock',
    };
  }
});
