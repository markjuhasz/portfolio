import { NextRequest, NextResponse } from 'next/server';
import { getProductByBarcode } from '@/lib/api/openfoodfacts';
import { getSessionUser } from '@/lib/auth/session';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ barcode: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { barcode } = await context.params;
    const result = await getProductByBarcode(barcode);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false as const, state: 'not_found' as const, error: result.error },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true as const,
      product: result.product,
      health_summary: result.product.health_summary,
    });
  } catch (e) {
    console.error('products/barcode:', e);
    return NextResponse.json(
      { error: 'Failed to load product' },
      { status: 500 }
    );
  }
}
