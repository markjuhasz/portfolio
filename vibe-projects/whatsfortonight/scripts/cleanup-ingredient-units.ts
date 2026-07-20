import './load-env';

import { sql } from '../lib/db';

const COUNT_UNIT_PATTERN =
  '^(?:\\d+(?:[.,]\\d+)?\\s+)?(?:items?|pieces?|pcs?|pc|each|ea|whole)$';

type Args = {
  dryRun: boolean;
};

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false };
  for (const arg of argv) {
    if (arg === '--dry-run') args.dryRun = true;
    if (arg === '--help') {
      console.log(`Usage: npm run recipes:cleanup-ingredient-units -- [--dry-run]

Normalizes count-like ingredient units in public.recipes recipe_data.ingredients:
  item, items, piece, pieces, pc, pcs, each, ea, whole, and "1 item" style values -> pcs

Options:
  --dry-run    Show how many recipes would be updated without writing
  --help       Show this message`);
      process.exit(0);
    }
  }
  return args;
}

async function countAffectedRecipes(): Promise<number> {
  const rows = await sql`
    SELECT COUNT(*)::int AS c
    FROM public.recipes r
    WHERE EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(r.recipe_data->'ingredients', '[]'::jsonb)) AS e(elem)
      WHERE LOWER(TRIM(COALESCE(e.elem->>'unit', ''))) ~ ${COUNT_UNIT_PATTERN}
        AND LOWER(TRIM(COALESCE(e.elem->>'unit', ''))) <> 'pcs'
    )
  `;
  return Number((rows[0] as { c?: number } | undefined)?.c ?? 0);
}

async function updateUnitsToPcs(): Promise<number> {
  const rows = await sql`
    UPDATE public.recipes r
    SET
      recipe_data = jsonb_set(
        COALESCE(r.recipe_data, '{}'::jsonb),
        '{ingredients}',
        COALESCE(
          (
            SELECT jsonb_agg(
              CASE
                WHEN LOWER(TRIM(COALESCE(e.elem->>'unit', ''))) ~ ${COUNT_UNIT_PATTERN}
                THEN jsonb_set(e.elem, '{unit}', to_jsonb('pcs'::text), true)
                ELSE e.elem
              END
              ORDER BY e.ord
            )
            FROM jsonb_array_elements(COALESCE(r.recipe_data->'ingredients', '[]'::jsonb))
              WITH ORDINALITY AS e(elem, ord)
          ),
          '[]'::jsonb
        ),
        true
      ),
      updated_at = NOW()
    WHERE EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(r.recipe_data->'ingredients', '[]'::jsonb)) AS e(elem)
      WHERE LOWER(TRIM(COALESCE(e.elem->>'unit', ''))) ~ ${COUNT_UNIT_PATTERN}
        AND LOWER(TRIM(COALESCE(e.elem->>'unit', ''))) <> 'pcs'
    )
    RETURNING id
  `;
  return rows.length;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const affected = await countAffectedRecipes();

  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          finished: true,
          dryRun: true,
          affectedRecipes: affected,
          message: 'No changes written.',
        },
        null,
        2
      )
    );
    return;
  }

  const updated = await updateUnitsToPcs();
  console.log(
    JSON.stringify(
      {
        finished: true,
        dryRun: false,
        affectedRecipes: affected,
        updatedRecipes: updated,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

