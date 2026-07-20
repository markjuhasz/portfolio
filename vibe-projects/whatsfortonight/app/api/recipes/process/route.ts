import { NextRequest, NextResponse } from 'next/server';
import { BadRequestError } from 'groq-sdk';
import { getGroqClient } from '@/lib/groq/client';
import { extractRecipeTextFromUrl, isUrl } from '@/lib/utils/url-extractor';
import { parseJsonFromLlmText } from '@/lib/utils/parse-llm-json';
import { ProcessedRecipeInput } from '@/lib/types/recipe';
import { processedRecipeInputSchema as RecipeSchema } from '@/lib/schemas/processed-recipe-input';
import {
  enrichRecipeWithApiNinjasNutrition,
  shouldEstimateNutrition,
} from '@/lib/nutrition/recipe-enrichment';

const GROQ_PROMPT = `You are a recipe parser. Extract structured recipe data from the provided text.

IMPORTANT: The text may contain extra content from a webpage (navigation, ads, etc.). Focus ONLY on the recipe content.

CRITICAL REQUIREMENTS:
- The recipe text may be in any language. Always interpret it correctly and output all fields in English.
- Use metric units (g, kg, ml, l) by default
- Convert imperial units to metric if found (1 cup ≈ 240ml, 1 oz ≈ 28g, 1 lb ≈ 454g, etc.)
- Handle fractional quantities correctly: ¾ = 0.75, ½ = 0.5, ¼ = 0.25, ⅓ = 0.333, ⅔ = 0.667, etc.
- For ingredients with "divided" (e.g., "¾ teaspoon ground cumin, divided"), use the total quantity and unit
- For ingredients with parenthetical notes (e.g., "¼ cup finely chopped onion (½ small onion or 40 grams)"), extract the main quantity and unit, ignore the parenthetical
- ALWAYS provide a quantity (number) and unit (string) for every ingredient - never use null
- If quantity cannot be determined, use 1 as default
- If unit cannot be determined, use empty string "" as default
- Include quantities WITH units in instruction text (e.g., "Add 400g pasta", not "Add pasta")
- Instructions must include the actual quantities so they can be updated when portion size changes
- Generate both detailed (preserve original style) and shortened (concise, action-focused) instructions
- Both instruction types must include quantities with units in the text
- If some information is missing, use reasonable defaults (e.g., difficulty: "medium", cuisine: "", category: "")
- Ensure all required fields are present, even if you need to infer them
- For nutrition values, always provide numbers (use 0 if unknown, never null)

Return ONLY valid JSON matching this exact schema. Do not include any markdown formatting, code blocks, or explanatory text - just the raw JSON object:
{
  "title": "string",
  "description": "string",
  "baseServings": number,
  "prepTime": number (minutes, minimum 1),
  "cookTime": number (minutes, minimum 1),
  "difficulty": "easy" | "medium" | "hard",
  "cuisine": "string",
  "category": "string",
  "ingredients": [
    {
      "id": "ing-1",
      "name": "string",
      "quantity": number (convert fractions: ¾=0.75, ½=0.5, ¼=0.25; never null),
      "unit": "string (metric: g, kg, ml, l, etc.; use empty string if unknown, never null)",
      "notes": "string | null",
      "group": "string | null"
    }
  ],
  "instructions": {
    "detailed": [
      {
        "step": number,
        "text": "string (include quantities with units, e.g., 'Add 400g pasta to boiling water')",
        "ingredients": ["ing-1"],
        "quantities": {
          "ing-1": {"quantity": number (never null), "unit": "string (never null)"}
        },
        "duration": number | null
      }
    ],
    "shortened": [
      {
        "step": number,
        "text": "string (concise, include quantities with units, e.g., 'Boil 400g pasta until al dente')",
        "ingredients": ["ing-1"],
        "quantities": {
          "ing-1": {"quantity": number (never null), "unit": "string (never null)"}
        }
      }
    ]
  },
  "nutrition": {
    "perServing": {
      "calories": number,
      "protein": number (use 0 if unknown, never null),
      "carbs": number (use 0 if unknown, never null),
      "fat": number (use 0 if unknown, never null)
    }
  }
}

Recipe text to parse:`;

export async function POST(request: NextRequest) {
  try {
    if (!process.env.GROQ_API_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            'Recipe parsing is unavailable: set GROQ_API_KEY in the server environment.',
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const { input, allowUrl } = body;
    const allowUrlImport = allowUrl === true;

    if (!input || typeof input !== 'string' || input.trim().length === 0) {
      return NextResponse.json(
        { error: 'Invalid input. Please provide recipe text or URL.' },
        { status: 400 }
      );
    }

    let recipeText = input.trim();

    // Check if input is a URL
    if (isUrl(recipeText)) {
      if (!allowUrlImport) {
        return NextResponse.json(
          {
            error:
              'Recipe URL import is available from Saved → Import from link.',
            code: 'URL_IMPORT_REQUIRES_SAVED',
          },
          { status: 400 }
        );
      }
      try {
        recipeText = await extractRecipeTextFromUrl(recipeText);
        if (recipeText.length < 100) {
          return NextResponse.json(
            { error: 'Could not extract sufficient recipe content from URL.' },
            { status: 400 }
          );
        }
      } catch (error) {
        console.error('Error extracting URL:', error);
        return NextResponse.json(
          { error: 'Failed to extract recipe from URL. Please try pasting the recipe text directly.' },
          { status: 400 }
        );
      }
    }

    const groq = getGroqClient();

    const messages = [
      { role: 'system' as const, content: GROQ_PROMPT },
      { role: 'user' as const, content: recipeText },
    ];

    const baseParams = {
      messages,
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      temperature: 0.3,
      /** Keep max_tokens within this model's hard output limit. */
      max_tokens: 8192,
    };

    let completion;
    try {
      completion = await groq.chat.completions.create({
        ...baseParams,
        response_format: { type: 'json_object' },
      });
    } catch (err) {
      if (err instanceof BadRequestError) {
        completion = await groq.chat.completions.create(baseParams);
      } else {
        throw err;
      }
    }

    const responseText = completion.choices[0]?.message?.content;

    if (!responseText) {
      return NextResponse.json(
        { error: 'No response from Groq API' },
        { status: 500 }
      );
    }

    const finishReason = completion.choices[0]?.finish_reason;
    if (finishReason === 'length') {
      console.warn(
        'Recipe parse: model output may be truncated (finish_reason=length). Repair pipeline will still run.'
      );
    }

    let parsedResponse: ProcessedRecipeInput;
    try {
      const parsed = parseJsonFromLlmText(responseText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Model did not return a JSON object');
      }
      parsedResponse = parsed as ProcessedRecipeInput;
    } catch (parseError) {
      console.error('JSON parse error:', parseError);
      console.error('Response text (truncated):', responseText.slice(0, 8000));
      return NextResponse.json(
        { error: 'Failed to parse recipe data. Please try again.' },
        { status: 500 }
      );
    }

    // Preprocess: normalize null values to defaults before validation
    if (parsedResponse.ingredients) {
      parsedResponse.ingredients = parsedResponse.ingredients.map((ing) => ({
        ...ing,
        quantity: ing.quantity ?? 1,
        unit: ing.unit ?? '',
      }));
    }

    if (parsedResponse.instructions) {
      if (parsedResponse.instructions.detailed) {
        parsedResponse.instructions.detailed = parsedResponse.instructions.detailed.map((inst) => {
          if (inst.quantities) {
            const normalizedQuantities: Record<string, { quantity: number; unit: string }> = {};
            for (const [key, value] of Object.entries(inst.quantities)) {
              const qty = value as
                | { quantity?: number | null; unit?: string | null }
                | undefined;
              normalizedQuantities[key] = {
                quantity: qty?.quantity ?? 0,
                unit: qty?.unit ?? '',
              };
            }
            inst.quantities = normalizedQuantities;
          }
          return inst;
        });
      }
      if (parsedResponse.instructions.shortened) {
        parsedResponse.instructions.shortened = parsedResponse.instructions.shortened.map((inst) => {
          if (inst.quantities) {
            const normalizedQuantities: Record<string, { quantity: number; unit: string }> = {};
            for (const [key, value] of Object.entries(inst.quantities)) {
              const qty = value as
                | { quantity?: number | null; unit?: string | null }
                | undefined;
              normalizedQuantities[key] = {
                quantity: qty?.quantity ?? 0,
                unit: qty?.unit ?? '',
              };
            }
            inst.quantities = normalizedQuantities;
          }
          return inst;
        });
      }
    }

    if (parsedResponse.nutrition?.perServing) {
      parsedResponse.nutrition.perServing = {
        calories: parsedResponse.nutrition.perServing.calories ?? 0,
        protein: parsedResponse.nutrition.perServing.protein ?? 0,
        carbs: parsedResponse.nutrition.perServing.carbs ?? 0,
        fat: parsedResponse.nutrition.perServing.fat ?? 0,
      };
    }

    // Validate with Zod
    const validationResult = RecipeSchema.safeParse(parsedResponse);

    if (!validationResult.success) {
      console.error('Validation errors:', validationResult.error);
      console.error('Parsed response:', JSON.stringify(parsedResponse, null, 2));
      
      // Return more helpful error message
      const errorMessages = validationResult.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`
      );
      
      return NextResponse.json(
        {
          error: 'Recipe data validation failed',
          details: validationResult.error.issues,
          message: `Validation errors: ${errorMessages.join('; ')}`,
        },
        { status: 500 }
      );
    }

    // Ensure ingredient IDs are properly formatted and normalize data
    const validatedData = validationResult.data;
    validatedData.ingredients = validatedData.ingredients.map((ing, index) => ({
      ...ing,
      id: ing.id || `ing-${index + 1}`,
      notes: ing.notes || null,
      group: ing.group || null,
    }));

    // Ensure instruction steps are numbered correctly
    validatedData.instructions.detailed = validatedData.instructions.detailed.map(
      (inst, index) => ({
        ...inst,
        step: inst.step || index + 1,
        ingredients: inst.ingredients || [],
      })
    );
    validatedData.instructions.shortened = validatedData.instructions.shortened.map(
      (inst, index) => ({
        ...inst,
        step: inst.step || index + 1,
        ingredients: inst.ingredients || [],
      })
    );

    let outputRecipe = validatedData;
    if (shouldEstimateNutrition(validatedData)) {
      try {
        outputRecipe = await enrichRecipeWithApiNinjasNutrition(validatedData, {
          persistIngredientProfiles: true,
        });
      } catch (enrichmentError) {
        console.warn('API Ninjas nutrition enrichment skipped:', enrichmentError);
      }
    }

    return NextResponse.json({ recipe: outputRecipe });
  } catch (error) {
    console.error('Error processing recipe:', error);
    return NextResponse.json(
      {
        error: 'Failed to process recipe',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

