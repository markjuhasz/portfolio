import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { bumpUserPantryVersion } from '@/lib/discover/pantry-version';

const ShelfItemSchema = z.object({
  item_name: z.string().min(1),
  quantity: z.number().default(1),
  unit: z.string().default(''),
  category: z.enum(['fridge', 'essential', 'spice', 'other']),
  expires_at: z.string().nullable().optional(),
});

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const items = await sql`
      SELECT * FROM public.shelf_items
      WHERE user_id = ${user.id}::uuid
      ORDER BY category ASC, added_at DESC
    `;

    return NextResponse.json({ items: items || [] });
  } catch (error) {
    console.error('Error in shelf GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = ShelfItemSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { item_name, quantity, unit, category, expires_at } = validation.data;

    const rows = await sql`
      INSERT INTO public.shelf_items (
        user_id, item_name, quantity, unit, category, expires_at
      )
      VALUES (
        ${user.id}::uuid,
        ${item_name},
        ${quantity},
        ${unit},
        ${category},
        ${expires_at ? new Date(expires_at) : null}
      )
      RETURNING *
    `;

    await bumpUserPantryVersion(user.id);
    return NextResponse.json({ item: rows[0] });
  } catch (error) {
    console.error('Error in shelf POST route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
