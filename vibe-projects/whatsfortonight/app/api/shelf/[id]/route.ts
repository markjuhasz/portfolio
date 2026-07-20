import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { bumpUserPantryVersion } from '@/lib/discover/pantry-version';

const UpdateShelfItemSchema = z.object({
  item_name: z.string().min(1).optional(),
  quantity: z.number().optional(),
  unit: z.string().optional(),
  category: z.enum(['fridge', 'essential', 'spice', 'other']).optional(),
  expires_at: z.string().nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const found = await sql`
      SELECT user_id FROM public.shelf_items WHERE id = ${id}::uuid LIMIT 1
    `;
    const item = found[0] as { user_id: string } | undefined;

    if (!item) {
      return NextResponse.json({ error: 'Shelf item not found' }, { status: 404 });
    }

    if (item.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const validation = UpdateShelfItemSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const v = validation.data;
    const existingRows = await sql`
      SELECT * FROM public.shelf_items WHERE id = ${id}::uuid LIMIT 1
    `;
    const existing = existingRows[0] as Record<string, unknown>;

    let nextExpires: Date | null;
    if (v.expires_at !== undefined) {
      nextExpires = v.expires_at ? new Date(v.expires_at) : null;
    } else {
      nextExpires = existing.expires_at as Date | null;
    }

    const rows = await sql`
      UPDATE public.shelf_items SET
        item_name = ${v.item_name ?? existing.item_name},
        quantity = ${v.quantity ?? existing.quantity},
        unit = ${v.unit ?? existing.unit},
        category = ${v.category ?? existing.category},
        expires_at = ${nextExpires}
      WHERE id = ${id}::uuid
      RETURNING *
    `;

    await bumpUserPantryVersion(user.id);
    return NextResponse.json({ item: rows[0] });
  } catch (error) {
    console.error('Error in shelf PATCH route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const found = await sql`
      SELECT user_id FROM public.shelf_items WHERE id = ${id}::uuid LIMIT 1
    `;
    const item = found[0] as { user_id: string } | undefined;

    if (!item) {
      return NextResponse.json({ error: 'Shelf item not found' }, { status: 404 });
    }

    if (item.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await sql`DELETE FROM public.shelf_items WHERE id = ${id}::uuid`;
    await bumpUserPantryVersion(user.id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in shelf DELETE route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
