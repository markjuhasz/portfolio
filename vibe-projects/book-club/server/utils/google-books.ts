function toHttps(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.replace(/^http:\/\//i, 'https://');
}

interface GoogleBooksVolumeInfo {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  pageCount?: number;
  categories?: string[];
  imageLinks?: {
    thumbnail?: string;
    smallThumbnail?: string;
  };
  previewLink?: string;
  infoLink?: string;
  industryIdentifiers?: Array<{
    type: string;
    identifier: string;
  }>;
}

interface GoogleBooksItem {
  id: string;
  volumeInfo: GoogleBooksVolumeInfo;
}

export function normalizeGoogleBook(item: GoogleBooksItem) {
  const identifiers = item.volumeInfo.industryIdentifiers || [];
  const isbn10 = identifiers.find(entry => entry.type === 'ISBN_10')?.identifier;
  const isbn13 = identifiers.find(entry => entry.type === 'ISBN_13')?.identifier;

  return {
    id: `google-${item.id}`,
    googleBooksId: item.id,
    title: item.volumeInfo.title || 'Untitled',
    subtitle: item.volumeInfo.subtitle,
    authors: item.volumeInfo.authors || ['Unknown author'],
    publisher: item.volumeInfo.publisher,
    publishedDate: item.volumeInfo.publishedDate,
    description: item.volumeInfo.description || 'No description available.',
    pageCount: item.volumeInfo.pageCount,
    categories: item.volumeInfo.categories || [],
    thumbnailUrl: toHttps(
      item.volumeInfo.imageLinks?.thumbnail || item.volumeInfo.imageLinks?.smallThumbnail,
    ),
    previewLink: item.volumeInfo.previewLink,
    infoLink: item.volumeInfo.infoLink,
    isbn10,
    isbn13,
  };
}

export async function fetchGoogleBooks(query: string) {
  const config = useRuntimeConfig();
  const params = new URLSearchParams({
    q: query,
    maxResults: '8',
    printType: 'books',
    projection: 'lite',
  });

  if (config.googleBooksApiKey) {
    params.set('key', config.googleBooksApiKey);
  }

  const response = await $fetch<{ items?: GoogleBooksItem[] }>(
    `https://www.googleapis.com/books/v1/volumes?${params.toString()}`,
  );

  return (response.items || []).map(normalizeGoogleBook);
}
