import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { buildShoppingFromPlan } from '@/lib/shopping/from-plan';

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const planId = (searchParams.get('plan_id') || '').trim();
    const storeId = (searchParams.get('store_id') || '').trim();

    if (!planId || !/^[0-9a-f-]{36}$/i.test(planId)) {
      return NextResponse.json(
        { error: 'plan_id (uuid) is required' },
        { status: 400 }
      );
    }
    if (!storeId || !/^[0-9a-f-]{36}$/i.test(storeId)) {
      return NextResponse.json(
        { error: 'store_id (uuid) is required' },
        { status: 400 }
      );
    }

    const result = await buildShoppingFromPlan({
      userId: user.id,
      planId,
      storeId,
    });

    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result);
  } catch (e) {
    console.error('shopping/from-plan:', e);
    return NextResponse.json(
      { error: 'Failed to build shopping list' },
      { status: 500 }
    );
  }
}
