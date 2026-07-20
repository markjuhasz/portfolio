/**
 * Circular obstacle reflow — same model as Pretext “Editorial Engine” demo:
 * https://somnai-dreams.github.io/pretext-demos/the-editorial-engine.html
 */
import { layoutNextLine, type LayoutCursor, type PreparedTextWithSegments } from '@chenglou/pretext'
import type { Blob, LampBounds } from './scene'

export type PositionedLine = {
  x: number
  y: number
  text: string
  width: number
}

type Interval = { left: number; right: number }

const MIN_SLOT_WIDTH = 28
const CIRCLE_PAD = 6

function carveTextLineSlots(base: Interval, blocked: Interval[]): Interval[] {
  let slots = [base]
  for (const interval of blocked) {
    const next: Interval[] = []
    for (const slot of slots) {
      if (interval.right <= slot.left || interval.left >= slot.right) {
        next.push(slot)
        continue
      }
      if (interval.left > slot.left) next.push({ left: slot.left, right: interval.left })
      if (interval.right < slot.right) next.push({ left: interval.right, right: slot.right })
    }
    slots = next
  }
  return slots.filter((s) => s.right - s.left >= MIN_SLOT_WIDTH)
}

function circleIntervalForBand(
  cx: number,
  cy: number,
  r: number,
  bandTop: number,
  bandBottom: number,
): Interval | null {
  const top = bandTop
  const bottom = bandBottom
  if (top >= cy + r || bottom <= cy - r) return null
  const minDy = cy >= top && cy <= bottom ? 0 : cy < top ? top - cy : cy - bottom
  if (minDy >= r) return null
  const maxDx = Math.sqrt(r * r - minDy * minDy)
  return { left: cx - maxDx - CIRCLE_PAD, right: cx + maxDx + CIRCLE_PAD }
}

export function layoutAroundOrbs(
  prepared: PreparedTextWithSegments,
  glass: LampBounds,
  lineHeight: number,
  blobs: Pick<Blob, 'x' | 'y' | 'radius'>[],
): PositionedLine[] {
  const regionX = glass.x + 12
  const regionY = glass.y + 8
  const regionW = glass.width - 24
  const regionH = glass.height - 16

  let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
  let lineTop = regionY
  const lines: PositionedLine[] = []
  let exhausted = false

  while (lineTop + lineHeight <= regionY + regionH && !exhausted) {
    const bandTop = lineTop
    const bandBottom = lineTop + lineHeight
    const blocked: Interval[] = []

    for (const b of blobs) {
      const interval = circleIntervalForBand(b.x, b.y, b.radius, bandTop, bandBottom)
      if (interval) blocked.push(interval)
    }

    const slots = carveTextLineSlots({ left: regionX, right: regionX + regionW }, blocked)
    if (slots.length === 0) {
      lineTop += lineHeight
      continue
    }

    const ordered = [...slots].sort((a, b) => a.left - b.left)
    const baseline = lineTop + lineHeight * 0.72

    for (const slot of ordered) {
      const slotWidth = slot.right - slot.left
      const line = layoutNextLine(prepared, cursor, slotWidth)
      if (!line) {
        exhausted = true
        break
      }
      lines.push({
        x: slot.left,
        y: baseline,
        text: line.text,
        width: line.width,
      })
      cursor = line.end
    }

    lineTop += lineHeight
  }

  return lines
}
