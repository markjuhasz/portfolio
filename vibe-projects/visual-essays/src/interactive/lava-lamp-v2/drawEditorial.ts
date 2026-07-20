import { LAMP_COLORS } from '../lava-lamp/colors'
import { layoutAroundOrbs } from '../lava-lamp/editorialReflow'
import { drawPixelBlobs } from './blobRenderPixel'
import { getPreparedV2 } from './pretextV2'
import type { EditorialScene } from './editorialScene'

export function drawEditorialFrame(
  ctx: CanvasRenderingContext2D,
  scene: EditorialScene,
): void {
  const { blobs, lampFont, lineHeight, textRegion, scrollY, viewWidth, viewHeight } = scene
  const region = { ...textRegion, height: scene.docHeight }

  const lines = layoutAroundOrbs(getPreparedV2(), region, lineHeight, blobs)

  ctx.clearRect(0, 0, viewWidth, viewHeight)
  ctx.fillStyle = LAMP_COLORS.bg
  ctx.fillRect(0, 0, viewWidth, viewHeight)

  ctx.save()
  ctx.translate(0, -scrollY)

  ctx.font = lampFont
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(240, 235, 227, 0.92)'

  for (const line of lines) {
    if (line.y < scrollY - lineHeight || line.y > scrollY + viewHeight + lineHeight) continue
    ctx.fillText(line.text, line.x, line.y)
  }

  drawPixelBlobs(ctx, blobs)
  ctx.restore()
}
