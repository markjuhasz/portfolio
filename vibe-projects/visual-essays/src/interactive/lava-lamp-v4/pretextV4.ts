import { prepareEssayText, type PreparedTextWithSegments } from '@/typography/pretext'
import { buildV3EssaySource } from '../lava-lamp-v3/essaySource'
import { v4BodyFont } from './layoutV4'

let prepared: PreparedTextWithSegments | null = null
let preparedFont = ''

export function initV4Text(): void {
  const font = v4BodyFont()
  if (prepared && preparedFont === font) return
  preparedFont = font
  prepared = prepareEssayText(buildV3EssaySource(), font)
}

export function getPreparedV4(): PreparedTextWithSegments {
  if (!prepared) initV4Text()
  return prepared!
}
