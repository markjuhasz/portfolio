import { createHash } from 'node:crypto';

import { logApiRequest } from '@/lib/cache/external-cache';
import {
  getNutritionCacheRow,
  setNutritionCache,
  ttlDays,
} from '@/lib/cache/nutrition-cache';
import { getApiNinjasApiKey } from '@/lib/config/env';

const PROVIDER = 'apininjas' as const;
const BASE = 'https://api.api-ninjas.com';

export type ApiNinjasNutritionHit = {
  serving_size_g?: number | null;
  calories?: number | null;
  protein_g?: number | null;
  fat_total_g?: number | null;
  fat_saturated_g?: number | null;
  carbohydrates_total_g?: number | null;
  fiber_g?: number | null;
  sugar_g?: number | null;
  sodium_mg?: number | null;
  potassium_mg?: number | null;
  cholesterol_mg?: number | null;
  name?: string | null;
};

export type ApiNinjasImageTextBlock = {
  text: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
};

function keyOf(parts: Array<string | number | null | undefined>): string {
  return createHash('sha256')
    .update(parts.map((part) => String(part ?? '')).join('\n'))
    .digest('hex');
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeNutritionHits(payload: unknown): ApiNinjasNutritionHit[] {
  if (!Array.isArray(payload)) return [];
  return payload.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      serving_size_g: toNumber(item.serving_size_g),
      calories: toNumber(item.calories),
      protein_g: toNumber(item.protein_g),
      fat_total_g: toNumber(item.fat_total_g),
      fat_saturated_g: toNumber(item.fat_saturated_g),
      carbohydrates_total_g: toNumber(item.carbohydrates_total_g),
      fiber_g: toNumber(item.fiber_g),
      sugar_g: toNumber(item.sugar_g),
      sodium_mg: toNumber(item.sodium_mg),
      potassium_mg: toNumber(item.potassium_mg),
      cholesterol_mg: toNumber(item.cholesterol_mg),
      name: typeof item.name === 'string' ? item.name : null,
    };
  });
}

function normalizeImageTextBlocks(payload: unknown): ApiNinjasImageTextBlock[] {
  if (!Array.isArray(payload)) return [];
  return payload
    .map((row): ApiNinjasImageTextBlock | null => {
      const item = row as Record<string, unknown>;
      const text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!text) return null;
      return {
        text,
        x: toNumber(item.x) ?? undefined,
        y: toNumber(item.y) ?? undefined,
        width: toNumber(item.width) ?? undefined,
        height: toNumber(item.height) ?? undefined,
      } satisfies ApiNinjasImageTextBlock;
    })
    .filter((row): row is ApiNinjasImageTextBlock => Boolean(row));
}

async function fetchJsonWithCache<TNormalized>(input: {
  cacheKind: string;
  cacheKey: string;
  endpoint: string;
  queryText?: string | null;
  quantityText?: string | null;
  url: string;
  init?: RequestInit;
  ttlDaysValue: number;
  normalize: (payload: unknown) => TNormalized;
}): Promise<{ data: TNormalized; cacheHit: boolean }> {
  const cached = await getNutritionCacheRow(PROVIDER, input.cacheKind, input.cacheKey);
  if (cached?.normalized_json != null) {
    return {
      data: cached.normalized_json as TNormalized,
      cacheHit: true,
    };
  }

  const apiKey = getApiNinjasApiKey();
  if (!apiKey) {
    throw new Error('API_NINJAS_API_KEY is not set');
  }

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(input.url, {
      ...input.init,
      headers: {
        'X-Api-Key': apiKey,
        ...(input.init?.headers ?? {}),
      },
      next: { revalidate: 0 },
    });
  } catch (error) {
    await logApiRequest({
      provider: PROVIDER,
      endpoint: input.endpoint,
      method: input.init?.method ?? 'GET',
      durationMs: Date.now() - started,
      errorMessage: error instanceof Error ? error.message : String(error),
      meta: {
        query: input.queryText ?? undefined,
        quantity: input.quantityText ?? undefined,
      },
    });
    throw error;
  }

  const durationMs = Date.now() - started;
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  await logApiRequest({
    provider: PROVIDER,
    endpoint: input.endpoint,
    method: input.init?.method ?? 'GET',
    statusCode: response.status,
    durationMs,
    meta: {
      query: input.queryText ?? undefined,
      quantity: input.quantityText ?? undefined,
    },
  });

  if (!response.ok) {
    throw new Error(`API Ninjas ${input.endpoint} failed with ${response.status}`);
  }

  const normalized = input.normalize(payload);
  await setNutritionCache(
    PROVIDER,
    input.cacheKind,
    input.cacheKey,
    payload,
    normalized,
    ttlDays(input.ttlDaysValue),
    {
      queryText: input.queryText,
      quantityText: input.quantityText,
    }
  );

  return {
    data: normalized,
    cacheHit: false,
  };
}

export async function getNutritionFromText(query: string): Promise<{
  hits: ApiNinjasNutritionHit[];
  cacheHit: boolean;
}> {
  const trimmed = query.trim();
  if (!trimmed) return { hits: [], cacheHit: false };
  const url = `${BASE}/v1/nutrition?${new URLSearchParams({ query: trimmed }).toString()}`;
  const cacheKey = keyOf(['nutrition', trimmed.toLowerCase()]);
  const result = await fetchJsonWithCache({
    cacheKind: 'nutrition_text',
    cacheKey,
    endpoint: '/v1/nutrition',
    queryText: trimmed,
    url,
    ttlDaysValue: 30,
    normalize: normalizeNutritionHits,
  });
  return { hits: result.data, cacheHit: result.cacheHit };
}

export async function getNutritionForItem(
  query: string,
  quantity: string
): Promise<{
  hits: ApiNinjasNutritionHit[];
  cacheHit: boolean;
}> {
  const trimmedQuery = query.trim();
  const trimmedQuantity = quantity.trim();
  if (!trimmedQuery || !trimmedQuantity) return { hits: [], cacheHit: false };
  const params = new URLSearchParams({
    query: trimmedQuery,
    quantity: trimmedQuantity,
  });
  const url = `${BASE}/v1/nutritionitem?${params.toString()}`;
  const cacheKey = keyOf([
    'nutritionitem',
    trimmedQuery.toLowerCase(),
    trimmedQuantity.toLowerCase(),
  ]);
  const result = await fetchJsonWithCache({
    cacheKind: 'nutrition_item',
    cacheKey,
    endpoint: '/v1/nutritionitem',
    queryText: trimmedQuery,
    quantityText: trimmedQuantity,
    url,
    ttlDaysValue: 45,
    normalize: normalizeNutritionHits,
  });
  return { hits: result.data, cacheHit: result.cacheHit };
}

export async function extractTextFromImage(input: {
  file: Blob;
  filename?: string;
}): Promise<{ blocks: ApiNinjasImageTextBlock[]; cacheHit: boolean }> {
  const buffer = Buffer.from(await input.file.arrayBuffer());
  const cacheKey = keyOf([
    'imagetotext',
    input.filename ?? 'upload',
    buffer.byteLength,
    createHash('sha256').update(buffer).digest('hex'),
  ]);

  const cached = await getNutritionCacheRow(PROVIDER, 'ocr_image', cacheKey);
  if (cached?.normalized_json != null) {
    return {
      blocks: cached.normalized_json as ApiNinjasImageTextBlock[],
      cacheHit: true,
    };
  }

  const apiKey = getApiNinjasApiKey();
  if (!apiKey) {
    throw new Error('API_NINJAS_API_KEY is not set');
  }

  const formData = new FormData();
  formData.append(
    'image',
    new File([buffer], input.filename ?? 'nutrition-image.png', {
      type: input.file.type || 'image/png',
    })
  );

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(`${BASE}/v1/imagetotext`, {
      method: 'POST',
      headers: {
        'X-Api-Key': apiKey,
      },
      body: formData,
      next: { revalidate: 0 },
    });
  } catch (error) {
    await logApiRequest({
      provider: PROVIDER,
      endpoint: '/v1/imagetotext',
      method: 'POST',
      durationMs: Date.now() - started,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }

  const durationMs = Date.now() - started;
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  await logApiRequest({
    provider: PROVIDER,
    endpoint: '/v1/imagetotext',
    method: 'POST',
    statusCode: response.status,
    durationMs,
    meta: { filename: input.filename ?? 'upload' },
  });

  if (!response.ok) {
    throw new Error(`API Ninjas /v1/imagetotext failed with ${response.status}`);
  }

  const blocks = normalizeImageTextBlocks(payload);
  await setNutritionCache(
    PROVIDER,
    'ocr_image',
    cacheKey,
    payload,
    blocks,
    ttlDays(14),
    {
      queryText: input.filename ?? null,
      quantityText: null,
    }
  );

  return { blocks, cacheHit: false };
}
