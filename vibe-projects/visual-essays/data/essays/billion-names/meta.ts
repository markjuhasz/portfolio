import type { EssayMeta } from '../types'

export const billionNamesMeta: EssayMeta = {
  slug: 'billion-names',
  title: 'The Nine Billion Names of God',
  author: 'Arthur C. Clarke',
  shortDescription:
    'Two engineers, a Tibetan computer, and the night the stars go out.',
  dek: 'Arthur C. Clarke — read until the run finishes.',
  tags: ['science fiction', 'clarke', 'stars'],
  themes: ['computation', 'faith', 'ending'],
  format: 'interactive',
  interactionTypes: ['scroll', 'cursor-reactive'],
  date: '2026-05-21',
  readingTimeMinutes: 12,
  featured: false,
  cover: {
    variant: 'gradient',
    palette: ['#000000', '#0a0a12', '#1a1a2e', '#000000'],
  },
  status: 'published',
  route: '/essay/billion-names',
  theme: {
    accent: '#c9c9d4',
    accentMuted: '#6a6a78',
    surface: '#000000',
  },
}
