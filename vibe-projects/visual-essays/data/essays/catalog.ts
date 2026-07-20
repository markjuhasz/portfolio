import type { EssayMeta } from './types'
import { billionNamesMeta } from './billion-names/meta'
import { lavaLampMeta } from './lava-lamp/meta'
import { lavaLampReaderMeta } from './lava-lamp-reader/meta'
import { lavaLampV2Meta } from './lava-lamp-v2/meta'
import { lavaLampV3Meta } from './lava-lamp-v3/meta'
import { lavaLampV4Meta } from './lava-lamp-v4/meta'
import { placeholderEssays } from './placeholders'

/** All essay metadata (including archived experiments). */
export const allEssayMeta: EssayMeta[] = [
  billionNamesMeta,
  lavaLampMeta,
  lavaLampReaderMeta,
  lavaLampV2Meta,
  lavaLampV3Meta,
  lavaLampV4Meta,
  ...placeholderEssays,
]

/** Essays shown in the library grid, filters, and featured slot. */
export const libraryEssayMeta: EssayMeta[] = allEssayMeta.filter(
  (e) => e.status === 'published' && !e.archived,
)

export function getEssayMeta(slug: string): EssayMeta | undefined {
  return allEssayMeta.find((e) => e.slug === slug)
}

export function getFeaturedEssay(): EssayMeta | undefined {
  return libraryEssayMeta.find((e) => e.featured)
}

export function getPublishedEssays(): EssayMeta[] {
  return libraryEssayMeta
}

