import type { EssayDocument } from './types'
import { lavaLampReaderMeta } from './lava-lamp-reader/meta'
import { getEssayMeta } from './catalog'

export {
  allEssayMeta,
  libraryEssayMeta,
  getEssayMeta,
  getFeaturedEssay,
  getPublishedEssays,
} from './catalog'

export async function getEssay(slug: string): Promise<EssayDocument | undefined> {
  const meta = getEssayMeta(slug)
  if (!meta || meta.status !== 'published') return undefined

  if (slug === 'lava-lamp-reader') {
    const { lavaLampSections } = await import('./lava-lamp/content')
    return { meta: lavaLampReaderMeta, sections: lavaLampSections }
  }

  return undefined
}
