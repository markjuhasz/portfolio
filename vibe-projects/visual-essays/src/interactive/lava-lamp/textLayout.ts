import { layoutNextLine } from '@chenglou/pretext'
import type { PreparedTextWithSegments } from '@/typography/pretext'
import type { LampBounds } from './scene'

const FONT_FAMILY = '"IBM Plex Mono", monospace'
const MIN_FONT = 6.5
const MAX_FONT = 11

export type LampTypography = {
  fontSize: number
  font: string
  lineHeight: number
}

export function lampFont(size: number): string {
  return `${size}px ${FONT_FAMILY}`
}

/** Pick a font size that fits the full passage inside the glass (no obstacles). */
export function resolveTypography(
  prepared: PreparedTextWithSegments,
  glass: LampBounds,
): LampTypography {
  const regionW = glass.width - 24
  const regionY = glass.y + 8
  const regionH = glass.height - 16

  for (let size = MAX_FONT; size >= MIN_FONT; size -= 0.5) {
    const lineHeight = size * 1.18
    let cursor = { segmentIndex: 0, graphemeIndex: 0 }
    let lineTop = regionY
    let fits = true

    while (lineTop + lineHeight <= regionY + regionH) {
      const line = layoutNextLine(prepared, cursor, regionW)
      if (!line) break
      cursor = line.end
      lineTop += lineHeight
      if (cursor.segmentIndex >= prepared.segments.length) break
    }

    if (cursor.segmentIndex < prepared.segments.length) {
      fits = false
    }
    if (lineTop > regionY + regionH) {
      fits = false
    }

    if (fits) {
      return { fontSize: size, font: lampFont(size), lineHeight }
    }
  }

  const size = MIN_FONT
  return { fontSize: size, font: lampFont(size), lineHeight: size * 1.18 }
}
