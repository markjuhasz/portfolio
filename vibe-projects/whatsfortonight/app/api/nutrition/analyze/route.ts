import { NextRequest, NextResponse } from 'next/server';

import {
  extractTextFromImage,
  getNutritionForItem,
  getNutritionFromText,
} from '@/lib/api/api-ninjas-nutrition';
import { getApiNinjasApiKey } from '@/lib/config/env';
import { summarizeNutritionHits } from '@/lib/nutrition/api-ninjas-helpers';

function responseSummary(items: Awaited<ReturnType<typeof getNutritionFromText>>['hits']) {
  const summary = summarizeNutritionHits(items);
  return {
    servingSizeG: summary.servingSizeG,
    calories: summary.calories,
    protein: summary.protein,
    carbs: summary.carbs,
    fat: summary.fat,
    sugarG: summary.sugarG,
    fiberG: summary.fiberG,
    sodiumMg: summary.sodiumMg,
    potassiumMg: summary.potassiumMg,
    cholesterolMg: summary.cholesterolMg,
  };
}

export async function POST(request: NextRequest) {
  try {
    if (!getApiNinjasApiKey()) {
      return NextResponse.json(
        {
          error: 'Nutrition analysis is unavailable: set API_NINJAS_API_KEY in the server environment.',
        },
        { status: 503 }
      );
    }

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const image = (formData.get('image') || formData.get('file')) as File | null;
      if (!image) {
        return NextResponse.json({ error: 'No image provided.' }, { status: 400 });
      }

      if (!['image/jpeg', 'image/jpg', 'image/png'].includes(image.type)) {
        return NextResponse.json(
          { error: 'Only JPEG and PNG images are supported for OCR nutrition analysis.' },
          { status: 400 }
        );
      }

      const ocrResult = await extractTextFromImage({
        file: image,
        filename: image.name,
      });
      const query = ocrResult.blocks.map((block) => block.text).join('\n').trim();
      if (!query) {
        return NextResponse.json(
          { error: 'No readable text was found in the uploaded image.' },
          { status: 422 }
        );
      }

      const nutrition = await getNutritionFromText(query);
      return NextResponse.json({
        mode: 'image_ocr',
        query,
        items: nutrition.hits,
        summary: responseSummary(nutrition.hits),
        cacheHit: nutrition.cacheHit,
        ocr: {
          cacheHit: ocrResult.cacheHit,
          blocks: ocrResult.blocks,
        },
      });
    }

    const body = (await request.json()) as {
      query?: string;
      quantity?: string;
    };
    const query = body.query?.trim();
    const quantity = body.quantity?.trim();

    if (!query) {
      return NextResponse.json(
        { error: 'Provide `query`, or upload an image with `image`/`file`.' },
        { status: 400 }
      );
    }

    if (quantity) {
      const nutrition = await getNutritionForItem(query, quantity);
      return NextResponse.json({
        mode: 'single_item',
        query,
        quantity,
        items: nutrition.hits,
        summary: responseSummary(nutrition.hits),
        cacheHit: nutrition.cacheHit,
      });
    }

    const nutrition = await getNutritionFromText(query);
    return NextResponse.json({
      mode: 'freeform_text',
      query,
      items: nutrition.hits,
      summary: responseSummary(nutrition.hits),
      cacheHit: nutrition.cacheHit,
    });
  } catch (error) {
    console.error('POST /api/nutrition/analyze failed:', error);
    return NextResponse.json(
      {
        error: 'Failed to analyze nutrition',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
