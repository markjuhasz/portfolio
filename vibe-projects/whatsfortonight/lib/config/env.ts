/**
 * Server-side environment reads. Never import this in client components.
 */

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set');
  }
  return url;
}

export function getGroqApiKey(): string | undefined {
  const k = process.env.GROQ_API_KEY;
  return k && k.trim() ? k.trim() : undefined;
}

/** Free.ai API (translate, chat, etc.); key often `sk-free-…`. */
export function getFreeAiApiKey(): string | undefined {
  const k =
    process.env.FREE_AI_API_KEY?.trim() ||
    process.env['FREE-AI_API_KEY']?.trim();
  return k || undefined;
}

/** Spoonacular Food API; supports `SPOONACULAR_API_KEY` or `SPOONACULAR-API-KEY`. */
export function getSpoonacularApiKey(): string | undefined {
  const k =
    process.env.SPOONACULAR_API_KEY?.trim() ||
    process.env['SPOONACULAR-API-KEY']?.trim();
  return k || undefined;
}

export function getEdamamCredentials(): {
  appId: string | undefined;
  appKey: string | undefined;
} {
  const appId = process.env.EDAMAM_APP_ID?.trim();
  const appKey = process.env.EDAMAM_APP_KEY?.trim();
  return {
    appId: appId || undefined,
    appKey: appKey || undefined,
  };
}

/** API Ninjas (recipe API, etc.); supports `API_NINJAS_API_KEY` or `API-NINJAS_API_KEY`. */
export function getApiNinjasApiKey(): string | undefined {
  const k =
    process.env.API_NINJAS_API_KEY?.trim() ||
    process.env['API-NINJAS_API_KEY']?.trim();
  return k || undefined;
}
