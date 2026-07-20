import { blocks } from '@data/essays/lava-lamp/blocks'
import { prepareEssayText, type PreparedTextWithSegments } from '@/typography/pretext'

const LAMP_FONT = '11px "IBM Plex Mono", monospace'

/** Passage inside the lamp: assembly through “Get lost in the lava again.” */
export const LAMP_TEXT_BLOCK_START = 7
export const LAMP_TEXT_BLOCK_END = 21

let preparedFull: PreparedTextWithSegments | null = null
let lampSource = ''

export function initLampText(
  blockStart = LAMP_TEXT_BLOCK_START,
  blockEnd = LAMP_TEXT_BLOCK_END,
): void {
  const indices: number[] = []
  for (let i = blockStart; i <= blockEnd; i++) indices.push(i)
  lampSource = blocks(...indices)
  preparedFull = prepareEssayText(lampSource, LAMP_FONT)
}

export function getLampSource(): string {
  if (!preparedFull) initLampText()
  return lampSource
}

export function getLampFont(): string {
  return LAMP_FONT
}

export function getPreparedFull(): PreparedTextWithSegments {
  if (!preparedFull) initLampText()
  return preparedFull!
}
