import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const text = fs.readFileSync(path.join(root, 'lava-lamp-essay'), 'utf8')
const blocks = text.split(/\n\n+/)
blocks.forEach((b, i) => {
  const preview = b.replace(/\n/g, '↵').slice(0, 80)
  console.log(i, blocks.length, preview)
})
