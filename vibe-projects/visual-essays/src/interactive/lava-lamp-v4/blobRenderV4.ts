import { metaballField } from '../lava-lamp/metaballs'
import type { Blob } from '../lava-lamp/scene'

const STEP = 1.5
const RENDER_SCALE = 2
const THRESHOLD = 1.05
const EDGE_AA = 0.14
const INNER_START = 0.12
const WAX_REACH_SCALE = 1.22

const sharpRef: { current: HTMLCanvasElement | null } = { current: null }
const liquidRef: { current: HTMLCanvasElement | null } = { current: null }

export function blobWaxReach(radius: number): number {
  return radius * WAX_REACH_SCALE
}

export function hitTestBlobV4(blobs: Blob[], docX: number, docY: number): number {
  for (let i = blobs.length - 1; i >= 0; i--) {
    const b = blobs[i]
    const r = blobWaxReach(b.radius) * 0.9
    const dx = docX - b.x
    const dy = docY - b.y
    if (dx * dx + dy * dy <= r * r) return i
  }
  return -1
}

function viewportTone(t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, t))
  return [
    Math.round(255 - 125 * u),
    Math.round(72 - 38 * u),
    Math.round(218 + 32 * u),
  ]
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function edgeAlpha(field: number): number {
  return smoothstep(THRESHOLD - EDGE_AA, THRESHOLD + EDGE_AA * 0.35, field)
}

function blobBounds(blobs: Blob[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const b of blobs) {
    const pad = blobWaxReach(b.radius)
    minX = Math.min(minX, b.x - pad)
    minY = Math.min(minY, b.y - pad)
    maxX = Math.max(maxX, b.x + pad)
    maxY = Math.max(maxY, b.y + pad)
  }
  return { minX, minY, maxX, maxY }
}

function getOffscreen(ref: { current: HTMLCanvasElement | null }, pixelW: number, pixelH: number) {
  if (!ref.current) ref.current = document.createElement('canvas')
  if (ref.current.width !== pixelW) ref.current.width = pixelW
  if (ref.current.height !== pixelH) ref.current.height = pixelH
  return ref.current
}

function fillBlobLayers(
  dataSharp: Uint8ClampedArray,
  dataLiquid: Uint8ClampedArray,
  pixelW: number,
  pixelH: number,
  x0: number,
  y0: number,
  blobs: Blob[],
  scrollY: number,
  viewHeight: number,
): void {
  const step = STEP / RENDER_SCALE
  for (let py = 0; py < pixelH; py++) {
    for (let px = 0; px < pixelW; px++) {
      const wx = x0 + (px + 0.5) * step
      const wy = y0 + (py + 0.5) * step
      const field = metaballField(blobs, wx, wy)
      const alpha = edgeAlpha(field)
      if (alpha < 0.02) continue

      const vt = (wy - scrollY) / viewHeight
      const [r, g, b] = viewportTone(vt)
      const i = (py * pixelW + px) * 4
      const a = Math.round(alpha * 255)

      dataSharp[i] = r
      dataSharp[i + 1] = g
      dataSharp[i + 2] = b
      dataSharp[i + 3] = a

      if (field > THRESHOLD + INNER_START) {
        const inner = Math.min(1, (field - THRESHOLD - INNER_START) / 0.85)
        const liquidA = Math.round(inner * inner * alpha * 220)
        dataLiquid[i] = Math.min(255, r + 18)
        dataLiquid[i + 1] = Math.min(255, g + 8)
        dataLiquid[i + 2] = Math.min(255, b + 12)
        dataLiquid[i + 3] = liquidA
      }
    }
  }
}

export function drawWaxBlobsV4(
  ctx: CanvasRenderingContext2D,
  blobs: Blob[],
  scrollY: number,
  viewHeight: number,
): void {
  if (blobs.length === 0 || viewHeight < 1) return

  const { minX, minY, maxX, maxY } = blobBounds(blobs)
  const pad = 28
  const x0 = minX - pad
  const y0 = minY - pad
  const docW = maxX - minX + pad * 2
  const docH = maxY - minY + pad * 2
  const pixelW = Math.ceil((docW / STEP) * RENDER_SCALE)
  const pixelH = Math.ceil((docH / STEP) * RENDER_SCALE)
  if (pixelW < 1 || pixelH < 1) return

  const ocSharp = getOffscreen(sharpRef, pixelW, pixelH)
  const ocLiquid = getOffscreen(liquidRef, pixelW, pixelH)
  const ctxSharp = ocSharp.getContext('2d')
  const ctxLiquid = ocLiquid.getContext('2d')
  if (!ctxSharp || !ctxLiquid) return

  const imgSharp = ctxSharp.createImageData(pixelW, pixelH)
  const imgLiquid = ctxLiquid.createImageData(pixelW, pixelH)
  imgSharp.data.fill(0)
  imgLiquid.data.fill(0)

  fillBlobLayers(imgSharp.data, imgLiquid.data, pixelW, pixelH, x0, y0, blobs, scrollY, viewHeight)

  ctxSharp.putImageData(imgSharp, 0, 0)
  ctxLiquid.putImageData(imgLiquid, 0, 0)

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  ctx.filter = 'blur(8px)'
  ctx.globalAlpha = 0.8
  ctx.drawImage(ocLiquid, x0, y0, docW, docH)

  ctx.filter = 'none'
  ctx.globalAlpha = 1
  ctx.drawImage(ocSharp, x0, y0, docW, docH)

  ctx.restore()
}
