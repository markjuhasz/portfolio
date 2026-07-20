import { drawBlobs } from './blobRender'
import { LAMP_COLORS } from './colors'
import { layoutAroundOrbs } from './editorialReflow'
import { drawGlassOutline, frameFromGlassBounds, pushGlassClip } from './lampAssembly'
import { getPreparedFull } from './pretextLamp'
import type { LavaScene } from './scene'

export function drawTextLamp(
  ctx: CanvasRenderingContext2D,
  scene: LavaScene,
  width: number,
  height: number,
): void {
  const { bounds, blobs, lampFont, lineHeight } = scene
  const frame = frameFromGlassBounds(bounds)

  const lines = layoutAroundOrbs(getPreparedFull(), bounds, lineHeight, blobs)

  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = LAMP_COLORS.bg
  ctx.fillRect(0, 0, width, height)

  drawGlassOutline(ctx, frame)

  pushGlassClip(ctx, frame)

  ctx.font = lampFont
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = LAMP_COLORS.text

  for (const line of lines) {
    ctx.fillText(line.text, line.x, line.y)
  }

  drawBlobs(ctx, blobs)
  ctx.restore()
}
