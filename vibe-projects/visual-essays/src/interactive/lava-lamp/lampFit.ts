import type { LampBounds } from './scene'

/** Glass silhouette aspect (width / height) from lava_lamp_base.svg world bbox. */
export const GLASS_ASPECT = 586 / 1078

const PADDING = 0.04

/** Fit glass in container preserving SVG proportions (uniform scale). */
export function fitGlassInContainer(
  containerWidth: number,
  containerHeight: number,
): LampBounds {
  const padX = containerWidth * PADDING
  const padY = containerHeight * PADDING
  const availW = containerWidth - padX * 2
  const availH = containerHeight - padY * 2

  let glassW = availW
  let glassH = glassW / GLASS_ASPECT

  if (glassH > availH) {
    glassH = availH
    glassW = glassH * GLASS_ASPECT
  }

  return {
    x: (containerWidth - glassW) / 2,
    y: (containerHeight - glassH) / 2,
    width: glassW,
    height: glassH,
  }
}
