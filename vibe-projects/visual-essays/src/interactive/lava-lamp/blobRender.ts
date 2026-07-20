import { LAMP_COLORS } from './colors'
import type { Blob } from './scene'

export function drawBlobs(
  ctx: CanvasRenderingContext2D,
  blobs: Blob[],
): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.filter = 'blur(12px)'

  for (const b of blobs) {
    const spread = b.radius * 2.2
    const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, spread)
    grad.addColorStop(0, LAMP_COLORS.blobCore)
    grad.addColorStop(0.4, LAMP_COLORS.blobMid)
    grad.addColorStop(1, LAMP_COLORS.blobOuter)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(b.x, b.y, spread, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.filter = 'none'
  ctx.globalCompositeOperation = 'source-over'

  for (const b of blobs) {
    const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.radius * 1.1)
    grad.addColorStop(0, LAMP_COLORS.blobCore)
    grad.addColorStop(0.6, LAMP_COLORS.blobMid)
    grad.addColorStop(1, LAMP_COLORS.blobOuter)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}
