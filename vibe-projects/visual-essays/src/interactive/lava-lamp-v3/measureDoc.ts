import type { PreparedTextWithSegments } from '@/typography/pretext'
import { layoutAroundOrbsGutters } from './editorialReflowGutters'
import type { TextRegion } from './editorialScene'
import { GUTTER_WIDTH } from './layoutV3'

const DOC_TAIL = 120

export function measureDocumentHeight(
  prepared: PreparedTextWithSegments,
  region: TextRegion,
  lineHeight: number,
): number {
  const lines = layoutAroundOrbsGutters(prepared, region, lineHeight, [], GUTTER_WIDTH)
  if (lines.length === 0) return region.y + lineHeight * 4 + DOC_TAIL
  const last = lines[lines.length - 1]
  return last.y + lineHeight * 2 + DOC_TAIL
}
