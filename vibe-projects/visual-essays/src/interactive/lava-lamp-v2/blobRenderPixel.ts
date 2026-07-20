import { metaballField } from '../lava-lamp/metaballs'
import { LAMP_COLORS } from '../lava-lamp/colors'
import type { Blob } from '../lava-lamp/scene'
import { BLOB_VISUAL_REACH_SCALE } from '../lava-lamp-v3/blobVisualReach'

const CELL = 6
const HALO_CELL = 10
const THRESHOLD = 1.05
const HALO_THRESHOLD = 0.55

function colorForField(field: number): string | null {
  if (field < THRESHOLD) return null
  if (field > 2.4) return LAMP_COLORS.blobCore
  if (field > 1.75) return 'rgba(255, 180, 220, 0.95)'
  if (field > 1.35) return LAMP_COLORS.blobMid
  return 'rgba(210, 50, 130, 0.85)'
}

function haloColor(field: number): string | null {
  if (field < HALO_THRESHOLD || field >= THRESHOLD) return null
  const t = (field - HALO_THRESHOLD) / (THRESHOLD - HALO_THRESHOLD)
  return `rgba(230, 70, 150, ${0.12 + t * 0.22})`
}

function blobBounds(blobs: Blob[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const b of blobs) {
    const pad = b.radius * BLOB_VISUAL_REACH_SCALE
    minX = Math.min(minX, b.x - pad)
    minY = Math.min(minY, b.y - pad)
    maxX = Math.max(maxX, b.x + pad)
    maxY = Math.max(maxY, b.y + pad)
  }
  return { minX, minY, maxX, maxY }
}

function drawFieldGrid(
  ctx: CanvasRenderingContext2D,
  blobs: Blob[],
  cell: number,
  pickColor: (field: number) => string | null,
): void {
  const { minX, minY, maxX, maxY } = blobBounds(blobs)
  const x0 = Math.floor(minX / cell) * cell
  const y0 = Math.floor(minY / cell) * cell
  const x1 = Math.ceil(maxX / cell) * cell
  const y1 = Math.ceil(maxY / cell) * cell

  for (let y = y0; y <= y1; y += cell) {
    for (let x = x0; x <= x1; x += cell) {
      const cx = x + cell * 0.5
      const cy = y + cell * 0.5
      const field = metaballField(blobs, cx, cy)
      const fill = pickColor(field)
      if (fill) {
        ctx.fillStyle = fill
        ctx.fillRect(x, y, cell, cell)
      }
    }
  }
}

/** Blocky metaball blobs — low-res field sample, no blur. */
export function drawPixelBlobs(ctx: CanvasRenderingContext2D, blobs: Blob[]): void {
  if (blobs.length === 0) return

  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.globalCompositeOperation = 'lighter'
  drawFieldGrid(ctx, blobs, HALO_CELL, haloColor)
  ctx.globalCompositeOperation = 'source-over'
  drawFieldGrid(ctx, blobs, CELL, colorForField)
  ctx.restore()
}
