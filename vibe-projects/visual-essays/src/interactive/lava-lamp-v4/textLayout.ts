import { layoutNextLine, type LayoutCursor, type PreparedTextWithSegments } from '@chenglou/pretext'
import { metaballField } from '../lava-lamp/metaballs'
import type { Blob, LampBounds } from '../lava-lamp/scene'
import type { PositionedLine } from '../lava-lamp/editorialReflow'

const TEXT_INSET = 8
/** Match visible wax fill — uses combined metaball field so merges read as one mass. */
const TEXT_INK_FIELD = 0.98
/** Space between paragraphs (Spam Zine–style beat). */
const PARAGRAPH_GAP_RATIO = 0.55
/** Extra leading after intentionally blank lines in source. */
const BLANK_LINE_EXTRA = 0.35

type PreparedWithKinds = PreparedTextWithSegments & { kinds: string[] }

function isParagraphBoundary(prepared: PreparedTextWithSegments, end: LayoutCursor): boolean {
  const kinds = (prepared as PreparedWithKinds).kinds
  if (!kinds?.length || end.graphemeIndex > 0) return false
  let prev = end.segmentIndex - 1
  while (prev >= 0 && kinds[prev] === 'hard-break') return true
  return false
}

export function layoutEssayColumn(
  prepared: PreparedTextWithSegments,
  region: LampBounds,
  lineHeight: number,
): PositionedLine[] {
  const regionX = region.x + TEXT_INSET
  const regionY = region.y + TEXT_INSET
  const regionW = region.width - TEXT_INSET * 2
  const regionH = region.height - TEXT_INSET * 2
  let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
  let lineTop = regionY
  const lines: PositionedLine[] = []
  let exhausted = false

  while (lineTop + lineHeight <= regionY + regionH && !exhausted) {
    const baseline = lineTop + lineHeight * 0.72
    const line = layoutNextLine(prepared, cursor, regionW)
    if (!line) {
      exhausted = true
      break
    }
    lines.push({
      x: regionX,
      y: baseline,
      text: line.text,
      width: line.width,
    })
    cursor = line.end
    const blankExtra = line.text.trim() === '' ? lineHeight * BLANK_LINE_EXTRA : 0
    const paraGap = isParagraphBoundary(prepared, line.end) ? lineHeight * PARAGRAPH_GAP_RATIO : 0
    lineTop += lineHeight + blankExtra + paraGap
  }

  return lines
}

export function pointUnderBlobMass(
  px: number,
  py: number,
  blobs: Pick<Blob, 'x' | 'y' | 'radius'>[],
): boolean {
  return metaballField(blobs as Blob[], px, py) >= TEXT_INK_FIELD
}

/** Draw one line — dark ink anywhere inside the wax metaball (incl. merged shapes). */
export function drawLineWithCoreContrast(
  ctx: CanvasRenderingContext2D,
  line: PositionedLine,
  lineHeight: number,
  blobs: Pick<Blob, 'x' | 'y' | 'radius'>[],
  light: string,
  dark: string,
): void {
  const { text } = line
  if (!text) return

  const glyphMidY = line.y - lineHeight * 0.34
  let x = line.x
  let i = 0

  while (i < text.length) {
    const ch = text[i]!
    const w = ctx.measureText(ch).width
    const onMass = pointUnderBlobMass(x + w * 0.5, glyphMidY, blobs)

    let j = i + 1
    let runW = w
    while (j < text.length) {
      const chj = text[j]!
      const wj = ctx.measureText(chj).width
      const cxj = x + runW + wj * 0.5
      if (pointUnderBlobMass(cxj, glyphMidY, blobs) !== onMass) break
      runW += wj
      j++
    }

    ctx.fillStyle = onMass ? dark : light
    ctx.fillText(text.slice(i, j), x, line.y)
    x += runW
    i = j
  }
}
