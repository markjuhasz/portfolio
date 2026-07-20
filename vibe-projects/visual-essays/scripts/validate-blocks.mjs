import { readFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const content = readFileSync(path.join(root, 'data/essays/lava-lamp/content.ts'), 'utf8')
const raw = readFileSync(path.join(root, 'lava-lamp-essay'), 'utf8')
const blockCount = raw.split(/\r?\n\r?\n+/).length

const allIndices = []
for (const m of content.matchAll(/\bblock\((\d+)\)/g)) allIndices.push(Number(m[1]))
for (const m of content.matchAll(/\bblocks\(([^)]+)\)/g)) {
  const nums = m[1].split(',').map((s) => Number(s.trim()))
  allIndices.push(...nums)
}

const bad = allIndices.filter((i) => i < 0 || i >= blockCount)
console.log('blockCount', blockCount, 'indices', allIndices.length)
if (bad.length) console.error('BAD indices', bad)
else console.log('All indices OK')
