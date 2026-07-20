import type { EssayMeta } from '../types'

export const lavaLampV2Meta: EssayMeta = {
  slug: 'lava-lamp-v2',
  title: 'Lava Lamp v2',
  shortDescription:
    'The full essay as flowing block text — orbs mesh in the viewport and push lines aside as you read.',
  dek: 'Editorial reflow, cursor gravity, and goo that never leaves the screen.',
  tags: ['liquidity', 'forum', 'domestic', 'goo', 'editorial'],
  themes: ['language', 'liquidity', 'signal/noise'],
  format: 'interactive',
  interactionTypes: ['cursor-reactive', 'scroll'],
  date: '2026-05-20',
  readingTimeMinutes: 18,
  featured: false,
  cover: {
    variant: 'gradient',
    palette: ['#0f0e0d', '#e64696', '#ffc8e6', '#1a1210'],
  },
  status: 'published',
  archived: true,
  route: '/lava-lamp-v2',
  theme: {
    accent: '#e64696',
    accentMuted: '#ffc8e6',
    surface: '#0f0e0d',
  },
}
