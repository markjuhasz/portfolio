import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const text = fs.readFileSync(path.join(root, 'lava-lamp-essay'), 'utf8')
const blocks = text.split(/\r?\n\r?\n+/).map((b) => b.replace(/\r\n/g, '\n').replace(/\r/g, '\n'))

const blocksTs = `// Auto-split from LAVA_LAMP_RAW — block indices for content.ts
import { LAVA_LAMP_RAW } from './raw'

export const LAVA_BLOCKS: string[] = LAVA_LAMP_RAW.split(/\\r?\\n\\r?\\n+/).map((b) =>
  b.replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n'),
)
`

fs.writeFileSync(path.join(root, 'data/essays/lava-lamp/blocks.ts'), blocksTs)

// Log blocks for manual mapping reference
blocks.forEach((b, i) => {
  const tag = b.includes('franklylamphard') ? ' FORUM' : b.includes('What we know') ? ' CHEM' : b.includes('patent') || b.includes('globules') ? ' PATENT' : b.startsWith('·') || b === '.' ? ' SPACE' : ''
  console.log(`${i}${tag}: ${JSON.stringify(b.slice(0, 50))}`)
})
