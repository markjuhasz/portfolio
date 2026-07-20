import { layoutAroundOrbs } from '../lava-lamp/editorialReflow'
import type { PreparedTextWithSegments } from '@/typography/pretext'
import type { TextRegion } from './editorialScene'

const DOC_TAIL = 120

/** Full-document height from obstacle-free reflow (for scroll spacer). */
export function measureDocumentHeight(
  prepared: PreparedTextWithSegments,
  region: TextRegion,
  lineHeight: number,
): number {
  const lines = layoutAroundOrbs(prepared, region, lineHeight, [])
  if (lines.length === 0) return region.y + lineHeight * 4 + DOC_TAIL
  const last = lines[lines.length - 1]
  return last.y + lineHeight * 2 + DOC_TAIL
}
