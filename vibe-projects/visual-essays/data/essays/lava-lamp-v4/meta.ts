import type { EssayMeta } from '../types'

export const lavaLampV4Meta: EssayMeta = {
  slug: 'lava-lamp-v4',
  title: 'Lava Lamp v4',
  shortDescription:
    'v3 motion and drag — full-column text that never reflows; lines under a blob turn black for contrast.',
  dek: 'Orbs over prose; ink adapts where the glow passes through.',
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
  route: '/lava-lamp-v4',
  theme: {
    accent: '#9b6bcc',
    accentMuted: '#d4b8f0',
    surface: '#0f0e0d',
  },
}
