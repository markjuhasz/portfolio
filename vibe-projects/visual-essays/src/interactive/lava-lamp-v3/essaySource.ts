import { lavaLampSections } from '@data/essays/lava-lamp/content'

/** Full essay copy as in v1 — same blocks, no interactive module, no container markup. */
export function buildV3EssaySource(): string {
  const parts: string[] = []

  for (const section of lavaLampSections) {
    if (section.type === 'interactive') continue

    switch (section.type) {
      case 'prose':
      case 'pullQuote':
      case 'structuredText':
        parts.push(section.text)
        break
      case 'list':
        parts.push(section.items.map((item) => `– ${item}`).join('\n'))
        break
      case 'spacing':
        parts.push(section.glyph ?? '·')
        break
      case 'heading':
        parts.push(section.text)
        break
      case 'media':
        break
      default:
        break
    }
  }

  return parts.join('\n\n')
}
