import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const source = searchParams.get('source');
    const sourceId = searchParams.get('sourceId');

    if (!source || !sourceId) {
      return NextResponse.json(
        { error: 'source and sourceId are required' },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, title FROM public.recipes
      WHERE source_provider = ${source} AND source_id = ${sourceId}
      LIMIT 1
    `;

    const existingRecipe = rows[0] as
      | { id: string; title: string }
      | undefined;

    return NextResponse.json({
      exists: !!existingRecipe,
      recipe: existingRecipe || null,
    });
  } catch (error) {
    console.error('Error in check-existing route:', error);
    return NextResponse.json({
      exists: false,
      recipe: null,
    });
  }
}
