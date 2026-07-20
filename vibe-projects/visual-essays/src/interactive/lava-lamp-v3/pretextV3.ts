import { prepareEssayText, type PreparedTextWithSegments } from '@/typography/pretext'
import { buildV3EssaySource } from './essaySource'
import { v3BodyFont } from './layoutV3'

let prepared: PreparedTextWithSegments | null = null
let preparedFont = ''

export function initV3Text(): void {
  const font = v3BodyFont()
  if (prepared && preparedFont === font) return
  preparedFont = font
  prepared = prepareEssayText(buildV3EssaySource(), font)
}

export function getPreparedV3(): PreparedTextWithSegments {
  if (!prepared) initV3Text()
  return prepared!
}
