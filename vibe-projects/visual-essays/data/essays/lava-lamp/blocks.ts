// Block indices into LAVA_LAMP_RAW — preserves verbatim paragraph splits
import { LAVA_LAMP_RAW } from './raw'

export const LAVA_BLOCKS: string[] = LAVA_LAMP_RAW.split(/\r?\n\r?\n+/).map((b) =>
  b.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\s+/, '').trimEnd(),
)

export function block(index: number): string {
  const b = LAVA_BLOCKS[index]
  if (b === undefined) throw new Error(`Missing lava block ${index}`)
  return b
}

export function blocks(...indices: number[]): string {
  return indices.map(block).join('\n\n')
}
