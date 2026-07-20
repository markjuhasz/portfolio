import type { EssayMeta } from '../types'

/** Primary published essay — canvas experience (v4). */
export const lavaLampMeta: EssayMeta = {
  slug: 'lava-lamp',
  title: 'Lamprothocene',
  author: 'Sean McLeod',
  shortDescription:
    'A purchase, a forum, and the pursuit of answers in rotating wax.',
  dek: 'Sean McLeod',
  tags: ['wax', 'geology', 'memoir', 'domestic'],
  themes: ['language', 'liquidity', 'ambiguity', 'signal/noise', 'memory'],
  format: 'interactive',
  interactionTypes: ['cursor-reactive', 'scroll'],
  date: '2026-05-01',
  readingTimeMinutes: 18,
  featured: true,
  cover: {
    variant: 'gradient',
    palette: ['#0f0e0d', '#9b6bcc', '#d4b8f0', '#1a1218'],
  },
  status: 'published',
  route: '/essay/lava-lamp',
  theme: {
    accent: '#9b6bcc',
    accentMuted: '#d4b8f0',
    surface: '#0f0e0d',
  },
}
