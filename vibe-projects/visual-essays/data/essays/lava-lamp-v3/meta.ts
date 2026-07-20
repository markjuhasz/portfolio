import type { EssayMeta } from '../types'

export const lavaLampV3Meta: EssayMeta = {
  slug: 'lava-lamp-v3',
  title: 'Lava Lamp v3',
  shortDescription:
    'Source formatting preserved in a narrow column — side orbs and slim gutters that only partly push the text.',
  dek: 'Lanes for goo, gutters for contact, centre for reading.',
  tags: ['liquidity', 'forum', 'domestic', 'goo', 'editorial'],
  themes: ['language', 'liquidity', 'ambiguity'],
  format: 'interactive',
  interactionTypes: ['cursor-reactive', 'scroll'],
  date: '2026-05-20',
  readingTimeMinutes: 18,
  featured: false,
  cover: {
    variant: 'gradient',
    palette: ['#0f0e0d', '#9b6bcc', '#d4b8f0', '#1a1218'],
  },
  status: 'published',
  archived: true,
  route: '/lava-lamp-v3',
  theme: {
    accent: '#9b6bcc',
    accentMuted: '#d4b8f0',
    surface: '#0f0e0d',
  },
}
