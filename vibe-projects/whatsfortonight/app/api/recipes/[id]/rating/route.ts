import { NextRequest, NextResponse } from 'next/server';
import { getRecipeAverageRating } from '@/lib/recipes';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: recipeId } = await params;
    const averageRating = await getRecipeAverageRating(recipeId);

    return NextResponse.json({ average_rating: averageRating });
  } catch (error) {
    console.error('Error in recipe rating GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

