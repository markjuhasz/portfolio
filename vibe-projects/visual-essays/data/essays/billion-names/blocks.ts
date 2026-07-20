import { BILLION_NAMES_RAW } from './raw'

export const BILLION_BLOCKS: string[] = BILLION_NAMES_RAW.split(/\r?\n\r?\n+/)
  .map((b) => b.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/^\s+/, '').trimEnd())
  .filter((b) => b.length > 0)

export function block(index: number): string {
  const b = BILLION_BLOCKS[index]
  if (b === undefined) throw new Error(`Missing billion-names block ${index}`)
  return b
}
