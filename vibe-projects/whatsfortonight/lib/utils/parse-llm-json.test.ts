import { describe, expect, it } from 'vitest';
import { extractBalancedJsonObject, parseJsonFromLlmText, stripLlmJsonWrappers } from './parse-llm-json';

describe('parseJsonFromLlmText', () => {
  it('parses fenced JSON with trailing commas', () => {
    const raw = '```json\n{"a":1,}\n```';
    expect(parseJsonFromLlmText(raw)).toEqual({ a: 1 });
  });

  it('extracts object from surrounding text', () => {
    const raw = 'Sure! {"title":"Soup","ingredients":[]}';
    expect(parseJsonFromLlmText(raw)).toEqual({ title: 'Soup', ingredients: [] });
  });

  it('balances braces inside strings', () => {
    const inner = '{"text":"use { and }","n":1}';
    expect(extractBalancedJsonObject(`prefix ${inner} tail`)).toBe(inner);
  });
});

describe('stripLlmJsonWrappers', () => {
  it('strips ```json fences', () => {
    expect(stripLlmJsonWrappers('```json\n{"x":1}\n```').trim()).toBe('{"x":1}');
  });
});
