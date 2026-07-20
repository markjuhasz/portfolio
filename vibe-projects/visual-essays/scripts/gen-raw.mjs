import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const text = fs.readFileSync(path.join(root, 'lava-lamp-essay'), 'utf8')
const lineCount = text.split(/\r?\n/).length

const out = `// Canonical essay copy — do not edit. Source: lava-lamp-essay
// Regenerate: node scripts/gen-raw.mjs
export const LAVA_LAMP_RAW = ${JSON.stringify(text)};
export const LAVA_LAMP_LINE_COUNT = ${lineCount};
`

fs.writeFileSync(path.join(root, 'data/essays/lava-lamp/raw.ts'), out)

const blocks = text.split(/\r?\n\r?\n+/).length
console.log('Wrote raw.ts, lines:', lineCount, 'blocks:', blocks)
