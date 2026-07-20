import { LAMP_COLORS } from '../lava-lamp/colors'
import { drawWaxBlobsV4 } from './blobRenderV4'
import type { EditorialScene } from './editorialScene'
import { getV4Masthead, layoutMastheadLines } from './mastheadV4'
import { getPreparedV4 } from './pretextV4'
import { drawLineWithCoreContrast, layoutEssayColumn } from './textLayout'

const TEXT_LIGHT = 'rgba(240, 235, 227, 0.92)'
const TEXT_ON_BLOB = '#0a0a0a'

export function drawEditorialFrame(
  ctx: CanvasRenderingContext2D,
  scene: EditorialScene,
): void {
  const { blobs, lampFont, lineHeight, layout, scrollY, viewWidth, viewHeight } = scene
  const region = { ...layout.textRegion, height: scene.docHeight }

  const masthead = layoutMastheadLines(viewWidth, getV4Masthead())
  const lines = layoutEssayColumn(getPreparedV4(), region, lineHeight)

  ctx.clearRect(0, 0, viewWidth, viewHeight)
  ctx.fillStyle = LAMP_COLORS.bg
  ctx.fillRect(0, 0, viewWidth, viewHeight)

  ctx.save()
  ctx.translate(0, -scrollY)

  drawWaxBlobsV4(ctx, blobs, scrollY, viewHeight)

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  for (const entry of masthead) {
    const { line, font, lineHeight: lh, light } = entry
    if (line.y < scrollY - lh || line.y > scrollY + viewHeight + lh) continue
    ctx.font = font
    drawLineWithCoreContrast(ctx, line, lh, blobs, light, TEXT_ON_BLOB)
  }

  ctx.font = lampFont
  for (const line of lines) {
    if (line.y < scrollY - lineHeight || line.y > scrollY + viewHeight + lineHeight) continue
    drawLineWithCoreContrast(ctx, line, lineHeight, blobs, TEXT_LIGHT, TEXT_ON_BLOB)
  }

  ctx.restore()
}
