import { NextResponse } from 'next/server';

/**
 * Maps `getProductByBarcode` / OFF failures to HTTP responses with stable `code` values for the client.
 */
export function responseForOpenFoodFactsFailure(errorMessage: string): NextResponse {
  const e = errorMessage.trim();

  if (e === 'Invalid barcode') {
    return NextResponse.json(
      {
        code: 'INVALID_BARCODE',
        error:
          'This barcode is too short or invalid. Use at least 8 digits (EAN-8, UPC-A, or EAN-13).',
        hint: 'Scan or type the full code from the package.',
      },
      { status: 400 }
    );
  }

  if (e === 'Product not found') {
    return NextResponse.json(
      {
        code: 'PRODUCT_NOT_FOUND',
        error: 'Open Food Facts has no product for this barcode.',
        hint: 'The item may be missing from their database, or the code is wrong. Add it manually with Quick add, or try another package.',
      },
      { status: 404 }
    );
  }

  if (e === 'Could not normalize product') {
    return NextResponse.json(
      {
        code: 'PRODUCT_UNREADABLE',
        error: 'Open Food Facts returned data we could not parse for this barcode.',
        hint: 'Try again later or add the item manually.',
      },
      { status: 422 }
    );
  }

  if (e.startsWith('HTTP ')) {
    const statusPart = e.replace(/^HTTP\s+/i, '');
    return NextResponse.json(
      {
        code: 'OPEN_FOOD_FACTS_HTTP',
        error: `Open Food Facts returned an error (${statusPart}).`,
        hint: 'Their API may be busy or temporarily unavailable. Retry in a moment.',
      },
      { status: 502 }
    );
  }

  const networkish =
    /abort|timeout|timed out|network|failed to fetch|fetch failed|econnrefused|enotfound|socket/i.test(
      e
    );
  if (networkish) {
    return NextResponse.json(
      {
        code: 'OPEN_FOOD_FACTS_NETWORK',
        error: 'Could not reach Open Food Facts (network or timeout).',
        hint: 'Check your internet connection and try again.',
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      code: 'OPEN_FOOD_FACTS_ERROR',
      error: e || 'Open Food Facts lookup failed.',
      hint: 'Try again later or add the item manually.',
    },
    { status: 502 }
  );
}

export function describeGenericDatabaseError(error: unknown): {
  message: string;
  hint: string;
} {
  const code =
    typeof error === 'object' && error !== null
      ? (error as { code?: string }).code
      : undefined;

  if (code === '23505') {
    return {
      message: 'This product is already stored in your catalog.',
      hint: 'You can still add it to your pantry from the preview.',
    };
  }
  if (code === '23503') {
    return {
      message: 'Database reference error (missing related row).',
      hint: 'Ensure pantry migrations ran and the generic store row exists (009_pantry_module.sql).',
    };
  }

  return {
    message: 'Could not save the product to your database.',
    hint: 'Check DATABASE_URL, run migrations, and try again. Barcode data was still retrieved if shown below.',
  };
}
