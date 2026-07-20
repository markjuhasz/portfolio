import { NextRequest, NextResponse } from 'next/server';
import { BadRequestError } from 'groq-sdk';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import { getGroqClient } from '@/lib/groq/client';
import { parseJsonFromLlmText } from '@/lib/utils/parse-llm-json';

const IngredientSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number().optional(),
  unit: z.string().optional(),
});

const BodySchema = z.object({
  text: z.string().min(1),
  ingredients: z.array(IngredientSchema).optional().default([]),
  baseServings: z.number().int().positive().optional().default(4),
});

const QuantitySchema = z.object({
  quantity: z.number().nullish().transform((value) => value ?? 0),
  unit: z.string().nullish().transform((value) => value ?? ''),
});

const StepSchema = z.object({
  step: z.number().int().positive().optional().default(1),
  text: z.string().min(1),
  ingredients: z.array(z.string()).optional().default([]),
  quantities: z.record(z.string(), QuantitySchema).optional(),
  duration: z.number().nullable().optional(),
});

const InstructionsSchema = z.object({
  instructions: z.object({
    detailed: z.array(StepSchema).min(1),
    shortened: z.array(StepSchema.omit({ duration: true })).default([]),
  }),
});

const SYSTEM_PROMPT = `You split recipe instruction text into structured cooking steps.

Return ONLY valid JSON with this exact shape:
{
  "instructions": {
    "detailed": [
      {
        "step": 1,
        "text": "Clear instruction text. Preserve useful quantities and timing.",
        "ingredients": ["ingredient-id-if-mentioned"],
        "quantities": {
          "ingredient-id-if-mentioned": { "quantity": 100, "unit": "g" }
        },
        "duration": 10
      }
    ],
    "shortened": [
      {
        "step": 1,
        "text": "Concise action step.",
        "ingredients": ["ingredient-id-if-mentioned"],
        "quantities": {
          "ingredient-id-if-mentioned": { "quantity": 100, "unit": "g" }
        }
      }
    ]
  }
}

Rules:
- Split pasted prose into separate ordered steps where applicable.
- Keep original meaning; do not invent cooking steps.
- Use the provided ingredient IDs when an ingredient is clearly referenced.
- If quantity is not explicit, omit it from quantities or use 0 with an empty unit.
- Keep durations in minutes when explicitly present; otherwise use null.
- If the text is already numbered, preserve that order.`;

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!process.env.GROQ_API_KEY?.trim()) {
      return NextResponse.json(
        { error: 'Instruction parsing is unavailable: set GROQ_API_KEY.' },
        { status: 503 }
      );
    }

    const body = BodySchema.parse(await request.json());
    const ingredientContext = body.ingredients.map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.name,
      quantity: ingredient.quantity ?? null,
      unit: ingredient.unit ?? '',
    }));

    const groq = getGroqClient();
    const messages = [
      { role: 'system' as const, content: SYSTEM_PROMPT },
      {
        role: 'user' as const,
        content: JSON.stringify({
          baseServings: body.baseServings,
          ingredients: ingredientContext,
          instructionText: body.text,
        }),
      },
    ];

    const baseParams = {
      messages,
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
      temperature: 0.2,
      max_tokens: 4096,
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
      return NextResponse.json({ error: 'No response from Groq API' }, { status: 500 });
    }

    const parsed = parseJsonFromLlmText(responseText);
    const validated = InstructionsSchema.parse(parsed);
    const detailed = validated.instructions.detailed.map((step, index) => ({
      ...step,
      step: index + 1,
      ingredients: step.ingredients ?? [],
      duration: step.duration ?? null,
    }));
    const shortenedBase =
      validated.instructions.shortened.length > 0
        ? validated.instructions.shortened
        : detailed.map((step) => ({
            step: step.step,
            text: step.text,
            ingredients: step.ingredients,
            quantities: step.quantities,
          }));

    return NextResponse.json({
      instructions: {
        detailed,
        shortened: shortenedBase.map((step, index) => ({
          ...step,
          step: index + 1,
          ingredients: step.ingredients ?? [],
        })),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid instruction parse request', details: error.issues },
        { status: 400 }
      );
    }
    console.error('parse-instructions POST:', error);
    return NextResponse.json(
      { error: 'Failed to parse instruction text' },
      { status: 500 }
    );
  }
}
