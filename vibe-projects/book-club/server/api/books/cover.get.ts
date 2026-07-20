/**
 * Proxies Google Books cover images so they load reliably in the browser.
 * Google's image URLs often block direct requests from other origins (referrer/hotlink).
 * This route fetches the image server-side and returns it with cache headers.
 */
import { setHeader } from 'h3';

export default defineEventHandler(async event => {
  const id = getQuery(event).id?.toString().trim();
  if (!id) {
    throw createError({ statusCode: 400, message: 'Missing id (googleBooksId)' });
  }

  const imageUrl = `https://books.google.com/books/content?id=${encodeURIComponent(id)}&printsec=frontcover&img=1&zoom=1&fife=w400`;

  try {
    const buffer = await $fetch<ArrayBuffer>(imageUrl, {
      responseType: 'arrayBuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });

    setHeader(event, 'Content-Type', 'image/jpeg');
    setHeader(event, 'Cache-Control', 'public, max-age=86400');
    return Buffer.from(buffer);
  } catch {
    throw createError({ statusCode: 502, message: 'Failed to fetch cover image' });
  }
});
