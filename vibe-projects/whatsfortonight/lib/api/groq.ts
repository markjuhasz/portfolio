import { getGroqClient } from '@/lib/groq/client';
import { hasGroq } from '@/lib/config/features';
import { processedRecipeInputSchema, type ParsedRecipeJson } from '@/lib/schemas/processed-recipe-input';
import type { ProcessedRecipeInput } from '@/lib/types/recipe';
import type { ExternalRecipe } from '@/lib/types/external-recipe';

const MODEL = 'llama-3.3-70b-versatile';

function extractJsonBlock(text: string): string {
  const t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) return fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) return t.slice(start, end + 1);
  return t;
}

async function chatJson(system: string, user: string): Promise<string> {
  const groq = getGroqClient();
  const completion = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.2,
    max_tokens: 4096,
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('Empty Groq response');
  return content;
}

export async function parseRecipeText(rawText: string): Promise<{
  ok: true;
  recipe: ProcessedRecipeInput;
  rawAssistant?: string;
}> {
  if (!hasGroq()) {
    throw new Error('GROQ_API_KEY is not configured');
  }
  const system = `You extract structured recipe data from unstructured text. Reply with ONLY valid JSON matching the schema described in the user message. No markdown.`;
  const user = `Parse this recipe into JSON with keys: title, description, baseServings, prepTime, cookTime, difficulty (easy|medium|hard), cuisine, category, ingredients (array of {id, name, quantity, unit, notes?, group?}), instructions: { detailed: [{step, text, ingredients, quantities?, duration?}], shortened: [...] }, nutrition: { perServing: { calories, protein, carbs, fat } }.

Text:
${rawText.slice(0, 24_000)}`;

  let text = await chatJson(system, user);
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonBlock(text));
  } catch {
    text = await chatJson(system + ' Retry: output strictly valid JSON only.', user);
    parsed = JSON.parse(extractJsonBlock(text));
  }

  const validated = processedRecipeInputSchema.safeParse(parsed);
  if (!validated.success) {
    const retry = await chatJson(
      system + ' Previous output failed validation. Fix and output only valid JSON.',
      `${user}\n\nErrors: ${validated.error.message}`
    );
    const parsed2 = JSON.parse(extractJsonBlock(retry));
    const v2 = processedRecipeInputSchema.safeParse(parsed2);
    if (!v2.success) {
      throw new Error(`Invalid recipe JSON: ${v2.error.message}`);
    }
    return {
      ok: true,
      recipe: v2.data as ProcessedRecipeInput,
      rawAssistant:
        process.env.NODE_ENV === 'development' ? retry : undefined,
    };
  }

  return {
    ok: true,
    recipe: validated.data as ProcessedRecipeInput,
    rawAssistant: process.env.NODE_ENV === 'development' ? text : undefined,
  };
}

export async function normalizeImportedRecipe(
  raw: ExternalRecipe
): Promise<ProcessedRecipeInput> {
  const text = [
    raw.title,
    raw.description,
    raw.ingredients
      ?.map((i) => {
        const q = [i.amount != null ? String(i.amount) : '', (i.unit ?? '').trim()]
          .filter(Boolean)
          .join(' ')
          .trim();
        return q ? `${q} ${i.name}`.trim() : i.name;
      })
      .join('\n'),
    raw.instructions?.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

  const { recipe } = await parseRecipeText(text);
  return recipe;
}

const CATEGORY_PROMPT = `Given an ingredient name, respond with ONE JSON object only: {"category":"fridge"|"freezer"|"pantry"|"herbs_spices"|"other"}. Use herbs_spices for salt, pepper, dried herbs, spice mixes, and similar.`;

export async function suggestIngredientCategory(name: string): Promise<string> {
  if (!hasGroq()) return 'other';
  const text = await chatJson(
    CATEGORY_PROMPT,
    `Ingredient: ${name.trim().slice(0, 200)}`
  );
  try {
    const j = JSON.parse(extractJsonBlock(text)) as { category?: string };
    const c = j.category;
    if (
      c === 'fridge' ||
      c === 'freezer' ||
      c === 'pantry' ||
      c === 'herbs_spices' ||
      c === 'other'
    )
      return c;
  } catch {
    /* fall through */
  }
  return 'other';
}

export type PlanContext = { pantry?: string[]; preferences?: string };

export async function generatePlanCandidates(
  _context: PlanContext
): Promise<ParsedRecipeJson[]> {
  if (!hasGroq()) return [];
  return [];
}
