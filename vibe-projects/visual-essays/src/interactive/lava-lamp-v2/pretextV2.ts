import { LAVA_LAMP_RAW } from '@data/essays/lava-lamp/raw'
import { prepareEssayText, type PreparedTextWithSegments } from '@/typography/pretext'
import { v2BodyFont } from './layoutMeasure'

let prepared: PreparedTextWithSegments | null = null
let preparedFont = ''

export function initV2Text(): void {
  const font = v2BodyFont()
  if (prepared && preparedFont === font) return
  preparedFont = font
  prepared = prepareEssayText(LAVA_LAMP_RAW, font)
}

export function getPreparedV2(): PreparedTextWithSegments {
  if (!prepared) initV2Text()
  return prepared!
}
