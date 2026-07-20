import { LAMP_COLORS } from '../lava-lamp/colors'
import { drawPixelBlobs } from '../lava-lamp-v2/blobRenderPixel'
import { layoutAroundOrbsGutters } from './editorialReflowGutters'
import { getPreparedV3 } from './pretextV3'
import type { EditorialScene } from './editorialScene'

export function drawEditorialFrame(
  ctx: CanvasRenderingContext2D,
  scene: EditorialScene,
): void {
  const { blobs, lampFont, lineHeight, layout, scrollY, viewWidth, viewHeight } = scene
  const region = { ...layout.textRegion, height: scene.docHeight }

  const lines = layoutAroundOrbsGutters(
    getPreparedV3(),
    region,
    lineHeight,
    blobs,
    layout.gutterWidth,
  )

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
