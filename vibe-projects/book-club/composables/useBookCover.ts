import type { Book } from '~/shared/types';

/**
 * Returns the best URL to use for a book cover image.
 * Uses our server proxy for Google Books IDs so covers load reliably
 * (Google often blocks direct image requests from other origins).
 */
export function useBookCoverUrl(book: Book | null | undefined): string | undefined {
  if (!book) return undefined;
  if (book.googleBooksId && !book.googleBooksId.startsWith('mock-')) {
    return `/api/books/cover?id=${encodeURIComponent(book.googleBooksId)}`;
  }
  return book.thumbnailUrl;
}
