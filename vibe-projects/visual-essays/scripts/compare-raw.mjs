import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = fs.readFileSync(path.join(root, 'lava-lamp-essay'), 'utf8')
const { LAVA_LAMP_RAW } = await import(
  pathToFileURL(path.join(root, 'data/essays/lava-lamp/raw.ts')).href,
)

console.log('file len', file.length, 'raw len', LAVA_LAMP_RAW.length)
console.log('equal', file === LAVA_LAMP_RAW)

const split = (t) =>
  t.split(/\r?\n\r?\n+/).map((b) => b.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\n+/, ''))

const bf = split(file)
const br = split(LAVA_LAMP_RAW)
console.log('file blocks', bf.length, 'raw blocks', br.length)

if (bf.length !== br.length) {
  for (let i = Math.min(bf.length, br.length); i < Math.max(bf.length, br.length); i++) {
    console.log('extra at', i, ':', JSON.stringify((bf[i] || br[i] || '').slice(0, 80)))
  }
}
