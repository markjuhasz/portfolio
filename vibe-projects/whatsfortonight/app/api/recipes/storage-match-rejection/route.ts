import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth/session';
import {
  deleteStorageMatchRejection,
  insertStorageMatchRejection,
} from '@/lib/storage/storage-match-rejections';

const BodySchema = z.object({
  ingredient_id: z.string().uuid(),
});

/** Mark automatic storage ↔ ingredient match as wrong (treat as unmatched until cleared). */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.issues },
        { status: 400 }
      );
    }
    await insertStorageMatchRejection(user.id, parsed.data.ingredient_id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('storage-match-rejection POST:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Undo rejection for one ingredient. */
export async function DELETE(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const ingredientId = (searchParams.get('ingredient_id') || '').trim();
    const parsed = z.string().uuid().safeParse(ingredientId);
    if (!parsed.success) {
      return NextResponse.json({ error: 'ingredient_id (uuid) required' }, { status: 400 });
    }
    await deleteStorageMatchRejection(user.id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('storage-match-rejection DELETE:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
