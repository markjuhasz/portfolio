/**
 * Import reviewed CSV (review_off_barcode, review_ingredient_id) into matching + ingredient tables.
 */

import '../load-env';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { createNeonSql } from '../../lib/db/neon';
import { parseAldiCli, aldiCliHelp } from './cli';

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        q = !q;
      }
    } else if (c === ',' && !q) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const flags = parseAldiCli(argv);
  if (flags.help) {
    console.log(aldiCliHelp());
    return;
  }

  const fileArg = argv.find((a) => !a.startsWith('--'));
  const csvPath = fileArg
    ? resolve(process.cwd(), fileArg)
    : resolve(process.cwd(), 'output/aldi_unmatched_review.csv');

  if (!existsSync(csvPath)) {
    console.error(`Missing CSV: ${csvPath}`);
    process.exit(1);
  }

  const raw = readFileSync(csvPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    console.error('CSV has no data rows.');
    process.exit(1);
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim());
  const idx = (name: string) => header.indexOf(name);

  const iPid = idx('retailer_catalog_product_id');
  const iOff = idx('review_off_barcode');
  const iIng = idx('review_ingredient_id');
  if (iPid < 0 || iOff < 0 || iIng < 0) {
    console.error('CSV must include retailer_catalog_product_id, review_off_barcode, review_ingredient_id');
    process.exit(1);
  }

  const sql = createNeonSql();
  let n = 0;

  for (let li = 1; li < lines.length; li += 1) {
    const cells = parseCsvLine(lines[li]);
    const productId = cells[iPid]?.trim();
    const off = cells[iOff]?.replace(/\D/g, '').trim();
    const ing = cells[iIng]?.trim();

    if (!productId) continue;

    if (flags.dryRun) {
      n += 1;
      continue;
    }

    if (off && off.length >= 8) {
      await sql`
        INSERT INTO public.retailer_catalog_off_matching (
          retailer_catalog_product_id,
          open_food_facts_barcode,
          match_confidence,
          match_method,
          updated_at
        )
        VALUES (
          ${productId}::uuid,
          ${off},
          1,
          'manual_import',
          NOW()
        )
        ON CONFLICT (retailer_catalog_product_id) DO UPDATE SET
          open_food_facts_barcode = EXCLUDED.open_food_facts_barcode,
          match_confidence = EXCLUDED.match_confidence,
          match_method = EXCLUDED.match_method,
          updated_at = NOW()
      `;
    }

    if (ing && /^[0-9a-f-]{36}$/i.test(ing)) {
      await sql`
        INSERT INTO public.retailer_catalog_ingredient_map (
          retailer_catalog_product_id,
          ingredient_id,
          mapping_type,
          confidence
        )
        VALUES (
          ${productId}::uuid,
          ${ing}::uuid,
          'exact'::public.retailer_ingredient_mapping_type,
          1
        )
        ON CONFLICT (retailer_catalog_product_id, ingredient_id) DO UPDATE SET
          mapping_type = EXCLUDED.mapping_type,
          confidence = EXCLUDED.confidence
      `;
    }

    n += 1;
  }

  console.log(`Processed ${n} CSV rows from ${csvPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
