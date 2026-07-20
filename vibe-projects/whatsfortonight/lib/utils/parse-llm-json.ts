import { jsonrepair } from 'jsonrepair';

/**
 * Removes markdown fences and leading/trailing prose around a JSON object.
 */
export function stripLlmJsonWrappers(text: string): string {
  let s = text.trim();
  if (s.includes('```')) {
    const fenced = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
    if (fenced?.[1]) {
      s = fenced[1].trim();
    } else {
      s = s.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    }
  }
  return s.trim();
}

/**
 * Extracts one balanced `{ ... }` from the first `{`, respecting strings and escapes.
 * If the object is truncated (no closing `}`), returns from `{` through end of string for repair.
 */
export function extractBalancedJsonObject(s: string): string {
  const start = s.indexOf('{');
  if (start === -1) {
    return s;
  }

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < s.length; i++) {
    const c = s[i]!;

    if (inString) {
      if (escape) {
        escape = false;
      } else if (c === '\\') {
        escape = true;
      } else if (c === '"') {
        inString = false;
      }
      continue;
    }

    if (c === '"') {
      inString = true;
      continue;
    }

    if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) {
        return s.slice(start, i + 1);
      }
    }
  }

  return s.slice(start);
}

/**
 * Parses JSON from LLM output: tolerates markdown fences, extra prose, trailing commas,
 * minor syntax issues, and some truncation (via jsonrepair).
 */
export function parseJsonFromLlmText(raw: string): unknown {
  const stripped = stripLlmJsonWrappers(raw);
  const trimmed = stripped.trimStart();

  // Prefer full-document parse when the model returns a top-level array.
  if (trimmed.startsWith('[')) {
    try {
      return JSON.parse(stripped);
    } catch {
      try {
        return JSON.parse(jsonrepair(stripped));
      } catch {
        // fall through to object path
      }
    }
  }

  const candidate = extractBalancedJsonObject(stripped);

  try {
    return JSON.parse(candidate);
  } catch {
    // continue
  }

  try {
    return JSON.parse(jsonrepair(candidate));
  } catch {
    // continue
  }

  try {
    return JSON.parse(jsonrepair(stripped));
  } catch {
    // continue
  }

  try {
    return JSON.parse(jsonrepair(stripLlmJsonWrappers(raw)));
  } catch {
    // rethrow below
  }

  throw new Error('Could not parse JSON from model response');
}
