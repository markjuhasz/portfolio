import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { z } from 'zod';
import { startOfWeek, format } from 'date-fns';

const MealPlanSchema = z.object({
  week_start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meals_json: z.object({
    monday: z.string().uuid().nullable().optional(),
    tuesday: z.string().uuid().nullable().optional(),
    wednesday: z.string().uuid().nullable().optional(),
    thursday: z.string().uuid().nullable().optional(),
    friday: z.string().uuid().nullable().optional(),
    saturday: z.string().uuid().nullable().optional(),
    sunday: z.string().uuid().nullable().optional(),
    /** Next 3 or 7 dinners from “today” — empty string = slot unset. */
    rolling_recipes: z
      .array(z.union([z.string().uuid(), z.literal('')]))
      .max(7)
      .optional(),
    rolling_breakfast: z
      .array(z.union([z.string().uuid(), z.literal('')]))
      .max(7)
      .optional(),
    rolling_lunch: z
      .array(z.union([z.string().uuid(), z.literal('')]))
      .max(7)
      .optional(),
  }),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const validation = MealPlanSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error.issues },
        { status: 400 }
      );
    }

    const { week_start_date, meals_json } = validation.data;
    const mealsJsonStr = JSON.stringify(meals_json);

    const rows = await sql`
      INSERT INTO public.meal_plans (user_id, week_start_date, meals_json, updated_at)
      VALUES (${user.id}::uuid, ${week_start_date}::date, ${mealsJsonStr}::jsonb, NOW())
      ON CONFLICT (user_id, week_start_date)
      DO UPDATE SET
        meals_json = EXCLUDED.meals_json,
        updated_at = NOW()
      RETURNING *
    `;

    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Error in meal-plans POST route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const week = searchParams.get('week');

    let weekStartDate: string;
    if (week) {
      weekStartDate = week;
    } else {
      const today = new Date();
      weekStartDate = format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    }

    const rows = await sql`
      SELECT * FROM public.meal_plans
      WHERE user_id = ${user.id}::uuid AND week_start_date = ${weekStartDate}::date
      LIMIT 1
    `;

    if (!rows.length) {
      return NextResponse.json({ meal_plan: null });
    }

    return NextResponse.json({ meal_plan: rows[0] });
  } catch (error) {
    console.error('Error in meal-plans GET route:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
