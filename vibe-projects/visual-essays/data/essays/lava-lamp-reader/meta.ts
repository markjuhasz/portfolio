import type { EssayMeta } from '../types'

/** Archived section-based reader (hybrid layout + in-essay module). */
export const lavaLampReaderMeta: EssayMeta = {
  slug: 'lava-lamp-reader',
  title: 'Lava Lamp (reader)',
  shortDescription:
    'Section-based essay with pull quotes, forum blocks, and the in-lamp interactive module.',
  dek: 'On liquidity, community jargon, and the eight-hour limit no one could quite explain.',
  tags: ['liquidity', 'forum', 'domestic', 'goo'],
  themes: ['language', 'liquidity', 'ambiguity', 'signal/noise', 'memory'],
  format: 'hybrid',
  interactionTypes: ['cursor-reactive', 'mode-toggle'],
  date: '2026-05-01',
  readingTimeMinutes: 18,
  featured: false,
  cover: {
    variant: 'gradient',
    palette: ['#1a1210', '#c45c4a', '#e8b4a8', '#f4e8dc'],
  },
  status: 'published',
  route: '/essay/lava-lamp-reader',
  archived: true,
  theme: {
    accent: '#c45c4a',
    accentMuted: '#e8b4a8',
    surface: '#1f1614',
  },
}
