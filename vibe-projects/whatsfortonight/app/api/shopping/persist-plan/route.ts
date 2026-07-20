import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { persistShoppingFromPlan } from '@/lib/shopping/persist-plan';
import { z } from 'zod';

const BodySchema = z.object({
  plan_id: z.string().uuid(),
  store_id: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = BodySchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { plan_id, store_id } = validation.data;
    const result = await persistShoppingFromPlan({
      userId: user.id,
      planId: plan_id,
      storeId: store_id,
    });

    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result);
  } catch (e) {
    console.error('shopping/persist-plan:', e);
    return NextResponse.json(
      { error: 'Failed to save shopping list' },
      { status: 500 }
    );
  }
}
