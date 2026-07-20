/**
 * Text reflow — obstacle radius matches glow; narrow gutter strips per side.
 */
import { layoutNextLine, type LayoutCursor, type PreparedTextWithSegments } from '@chenglou/pretext'
import type { Blob, LampBounds } from '../lava-lamp/scene'
import type { PositionedLine } from '../lava-lamp/editorialReflow'
import { blobTextPushRadius } from './blobVisualReach'

type Interval = { left: number; right: number }

const MIN_SLOT_WIDTH = 24
const GUTTER_PAD = 10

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
  pad = GUTTER_PAD,
): Interval | null {
  if (bandTop >= cy + r || bandBottom <= cy - r) return null
  const minDy = cy >= bandTop && cy <= bandBottom ? 0 : cy < bandTop ? bandTop - cy : cy - bandBottom
  if (minDy >= r) return null
  const maxDx = Math.sqrt(r * r - minDy * minDy)
  return { left: cx - maxDx - pad, right: cx + maxDx + pad }
}

function intervalOverlaps(a: Interval, b: Interval): boolean {
  return a.left < b.right && a.right > b.left
}

function textLayoutBounds(region: LampBounds) {
  const regionX = region.x + 8
  const regionW = region.width - 16
  return { regionX, regionW, colMid: region.x + region.width * 0.5 }
}

function sideInteractionZone(
  side: 'left' | 'right',
  regionX: number,
  regionW: number,
  gutterWidth: number,
): Interval {
  if (side === 'left') {
    return { left: regionX, right: regionX + gutterWidth }
  }
  return { left: regionX + regionW - gutterWidth, right: regionX + regionW }
}

export function blobReachesGutter(
  b: Pick<Blob, 'x' | 'radius'>,
  region: LampBounds,
  gutterWidth: number,
): boolean {
  const reach = blobTextPushRadius(b.radius)
  const { regionX, regionW, colMid } = textLayoutBounds(region)
  const side: 'left' | 'right' = b.x < colMid ? 'left' : 'right'
  const zone = sideInteractionZone(side, regionX, regionW, gutterWidth)
  return b.x + reach > zone.left && b.x - reach < zone.right
}

function clipIntervalToSide(
  interval: Interval,
  side: 'left' | 'right',
  regionX: number,
  regionW: number,
  gutterWidth: number,
): Interval[] {
  const zone = sideInteractionZone(side, regionX, regionW, gutterWidth)
  if (!intervalOverlaps(interval, zone)) return []

  const clipped = {
    left: Math.max(interval.left, zone.left),
    right: Math.min(interval.right, zone.right),
  }
  if (clipped.right - clipped.left < 8) return []
  return [clipped]
}

export function layoutAroundOrbsGutters(
  prepared: PreparedTextWithSegments,
  region: LampBounds,
  lineHeight: number,
  blobs: Pick<Blob, 'x' | 'y' | 'radius'>[],
  gutterWidth: number,
): PositionedLine[] {
  const { regionX, regionW, colMid } = textLayoutBounds(region)
  const regionY = region.y + 8
  const regionH = region.height - 16

  let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
  let lineTop = regionY
  const lines: PositionedLine[] = []
  let exhausted = false

  while (lineTop + lineHeight <= regionY + regionH && !exhausted) {
    const bandTop = lineTop
    const bandBottom = lineTop + lineHeight
    const blocked: Interval[] = []

    for (const b of blobs) {
      if (!blobReachesGutter(b, region, gutterWidth)) continue
      const r = blobTextPushRadius(b.radius)
      const pad = GUTTER_PAD + Math.max(0, (b.radius - 38) * 0.2)
      const interval = circleIntervalForBand(b.x, b.y, r, bandTop, bandBottom, pad)
      if (!interval) continue
      const side: 'left' | 'right' = b.x < colMid ? 'left' : 'right'
      blocked.push(...clipIntervalToSide(interval, side, regionX, regionW, gutterWidth))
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
