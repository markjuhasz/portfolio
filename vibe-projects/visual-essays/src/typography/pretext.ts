import {
  layoutNextLine,
  materializeLineRange,
  prepareWithSegments,
  type LayoutCursor,
  type LayoutLine,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

export function prepareEssayText(text: string, font: string): PreparedTextWithSegments {
  // Preserve \n paragraph breaks from the essay source (normal mode collapses them).
  return prepareWithSegments(text, font, { whiteSpace: 'pre-wrap' })
}

export function layoutLinesInWidth(
  prepared: PreparedTextWithSegments,
  maxWidth: number,
  start: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 },
): LayoutLine[] {
  const lines: LayoutLine[] = []
  let cursor = start
  while (true) {
    const range = layoutNextLine(prepared, cursor, maxWidth)
    if (!range) break
    lines.push(materializeLineRange(prepared, range))
    cursor = range.end
    if (cursor.segmentIndex >= prepared.segments.length) break
  }
  return lines
}

export { type LayoutLine, type PreparedTextWithSegments }
