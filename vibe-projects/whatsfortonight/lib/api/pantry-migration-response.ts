import { NextResponse } from 'next/server';
import { PANTRY_MIGRATION_HINT } from '@/lib/pg-errors';

export function pantryMigrationRequiredResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'Pantry tables are not installed on this database.',
      hint: PANTRY_MIGRATION_HINT,
      code: 'MIGRATION_REQUIRED',
    },
    { status: 503 }
  );
}
