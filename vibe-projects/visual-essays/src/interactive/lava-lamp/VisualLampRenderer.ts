import { drawBlobs } from './blobRender'
import { LAMP_COLORS } from './colors'
import { drawGlassOutline, frameFromGlassBounds, pushGlassClip } from './lampAssembly'
import type { LavaScene } from './scene'

export function drawVisualLamp(
  ctx: CanvasRenderingContext2D,
  scene: LavaScene,
  width: number,
  height: number,
): void {
  const { bounds, blobs } = scene
  const frame = frameFromGlassBounds(bounds)

  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = LAMP_COLORS.bg
  ctx.fillRect(0, 0, width, height)

  drawGlassOutline(ctx, frame)

  pushGlassClip(ctx, frame)
  drawBlobs(ctx, blobs)
  ctx.restore()
}
