/**
 * Ensure output/unique-breadcrumbs.txt and data/retailer-breadcrumb-en.tsv list the same HU labels
 * (embedding layer depends on TSV translations for each crumb).
 * Exit 1 if mismatch.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';

function lines(path) {
  return readFileSync(join(root, path), 'utf8')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
}

const unique = lines('output/unique-breadcrumbs.txt');
const tsvKeys = lines('data/retailer-breadcrumb-en.tsv').map((l) => {
  const tab = l.indexOf('\t');
  return tab === -1 ? null : l.slice(0, tab).trimEnd();
}).filter(Boolean);

const setU = new Set(unique);
const setT = new Set(tsvKeys);

const missingInTsv = unique.filter((x) => !setT.has(x));
const extraInTsv = tsvKeys.filter((x) => !setU.has(x));

if (missingInTsv.length || extraInTsv.length) {
  console.error('Breadcrumb / TSV mismatch.');
  if (missingInTsv.length) console.error('In unique-breadcrumbs.txt but not TSV:', missingInTsv);
  if (extraInTsv.length) console.error('In TSV but not unique-breadcrumbs.txt:', extraInTsv);
  process.exit(1);
}

console.log(`OK: ${unique.length} labels in sync (unique-breadcrumbs.txt ↔ retailer-breadcrumb-en.tsv)`);
