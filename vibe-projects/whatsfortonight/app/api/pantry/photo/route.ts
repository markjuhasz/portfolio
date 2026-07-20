import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';

const FutureBodySchema = z.object({
  ingredient_ids: z.array(z.string().uuid()).optional(),
  quantities: z.record(z.string(), z.number()).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({
    message: 'Coming soon: upload fridge photo',
    status: 'planned',
  });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const json = await request.json().catch(() => ({}));
    FutureBodySchema.safeParse(json);
  } catch {
    // ignore parse errors for mock
  }

  return NextResponse.json(
    {
      message: 'Coming soon: upload fridge photo',
      status: 'planned',
      accepted_schema: {
        ingredient_ids: 'uuid[]',
        quantities: 'Record<ingredient_id, number>',
      },
    },
    { status: 501 }
  );
}
