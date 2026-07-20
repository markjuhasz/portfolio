import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const text = fs.readFileSync(
  path.join(root, 'data/essays/billion-names/raw.txt'),
  'utf8',
)
const lineCount = text.split(/\r?\n/).length

const out = `// Canonical essay copy — do not edit. Source: raw.txt
// Regenerate: node scripts/gen-billion-raw.mjs
export const BILLION_NAMES_RAW = ${JSON.stringify(text)};
export const BILLION_NAMES_LINE_COUNT = ${lineCount};
`

fs.writeFileSync(path.join(root, 'data/essays/billion-names/raw.ts'), out)

const blocks = text.split(/\r?\n\r?\n+/).filter((b) => b.trim()).length
console.log('Wrote raw.ts, lines:', lineCount, 'blocks:', blocks)
