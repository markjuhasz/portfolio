/**
 * Free.ai translation API (https://api.free.ai/v1/translate/).
 * Auth: Authorization: Bearer sk-free-… (see https://free.ai/api/)
 *
 * File name avoids hyphens: tsx on Windows can throw ERR_INVALID_URL_SCHEME when resolving
 * `free-ai-translate` with tsconfig path aliases.
 */

import { getFreeAiApiKey } from '../config/env';

const TRANSLATE_URL = 'https://api.free.ai/v1/translate/';

function normalizeBearerKey(raw: string): string {
  const t = raw.trim();
  if (!t) return t;
  if (t.startsWith('sk-free-')) return t;
  if (t.startsWith('sk-')) return t;
  return `sk-free-${t}`;
}

function pickTranslatedText(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const o = body as Record<string, unknown>;
  const tryStr = (v: unknown) =>
    typeof v === 'string' && v.trim() ? v.trim() : null;

  const direct =
    tryStr(o.text) ||
    tryStr(o.translation) ||
    tryStr(o.translated_text) ||
    tryStr(o.translated) ||
    tryStr(o.result);
  if (direct) return direct;

  if (typeof o.data === 'object' && o.data !== null) {
    const d = tryStr((o.data as Record<string, unknown>).text);
    if (d) return d;
  }
  return null;
}

export type FreeAiTranslateOptions = {
  source?: string;
  target?: string;
  model?: string;
  signal?: AbortSignal;
  /** Abort request after this many ms (default 120000 or FREE_AI_FETCH_TIMEOUT_MS). */
  timeoutMs?: number;
};

export async function freeAiTranslate(
  text: string,
  options: FreeAiTranslateOptions = {}
): Promise<string> {
  const key = getFreeAiApiKey();
  if (!key) {
    throw new Error(
      'FREE_AI_API_KEY is not set (add to .env.local; optional alias FREE-AI_API_KEY)'
    );
  }

  const source = options.source ?? 'hu';
  const target = options.target ?? 'en';
  const model =
    options.model?.trim() ||
    process.env.FREE_AI_TRANSLATE_MODEL?.trim() ||
    'nllb-200-3-3b';

  const payload: Record<string, unknown> = {
    text: text.trim(),
    source,
    target,
    model,
  };

  const auth = normalizeBearerKey(key);

  const defaultTimeout =
    Number(process.env.FREE_AI_FETCH_TIMEOUT_MS?.trim()) || 120_000;

  const run = async (m: string) => {
    payload.model = m;
    const ms = options.timeoutMs ?? defaultTimeout;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), ms);
    const signal =
      options.signal != null
        ? AbortSignal.any([options.signal, ctrl.signal])
        : ctrl.signal;
    let res: Response;
    try {
      res = await fetch(TRANSLATE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        throw new Error(
          `Free.ai translate: request timed out after ${ms}ms (set FREE_AI_FETCH_TIMEOUT_MS or timeoutMs)`
        );
      }
      throw e;
    } finally {
      clearTimeout(tid);
    }

    const rawText = await res.text();
    let json: unknown;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      const err =
        json && typeof json === 'object' && json !== null && 'error' in json
          ? String((json as { error?: unknown }).error)
          : rawText.slice(0, 400);
      const errObj = new Error(
        `Free.ai translate HTTP ${res.status}: ${err || rawText.slice(0, 200)}`
      ) as Error & { status?: number; body?: unknown };
      errObj.status = res.status;
      errObj.body = json;
      throw errObj;
    }

    const out = pickTranslatedText(json);
    if (!out) {
      throw new Error(
        `Free.ai translate: unexpected response shape: ${rawText.slice(0, 300)}`
      );
    }
    return out;
  };

  try {
    return await run(model);
  } catch (e) {
    const err = e as Error & { status?: number };
    if (
      model !== 'madlad' &&
      (err.status === 400 || err.status === 422 || err.status === 404)
    ) {
      return await run('madlad');
    }
    throw e;
  }
}
