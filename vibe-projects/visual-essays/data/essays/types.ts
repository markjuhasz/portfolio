export type EssayStatus = 'published' | 'coming-soon'

export type CoverTreatment = {
  variant: 'image' | 'gradient' | 'typographic'
  src?: string
  palette?: string[]
}

export type EssayTheme = {
  accent?: string
  accentMuted?: string
  surface?: string
}

export type EssayMeta = {
  slug: string
  title: string
  author?: string
  shortDescription: string
  dek: string
  tags: string[]
  themes: string[]
  format: string
  interactionTypes: string[]
  date: string
  readingTimeMinutes: number
  featured: boolean
  cover: CoverTreatment
  status: EssayStatus
  theme?: EssayTheme
  /** When set, library links here instead of `/essay/:slug`. */
  route?: string
  /** Hidden from library; routes may still work for experiments / earlier builds. */
  archived?: boolean
}

export type ProseSection = { type: 'prose'; text: string }
export type PullQuoteSection = { type: 'pullQuote'; text: string }
export type ListSection = { type: 'list'; items: string[] }
export type HeadingSection = { type: 'heading'; text: string; level?: 2 | 3 }
export type SpacingSection = { type: 'spacing'; glyph?: string }
export type MediaSection = {
  type: 'media'
  caption?: string
  alt?: string
  src?: string
}
export type StructuredTextSection = {
  type: 'structuredText'
  variant: 'forum' | 'transcript' | 'patent' | 'faq' | 'twoColumn'
  text: string
}
export type InteractiveSection = {
  type: 'interactive'
  moduleId: string
  modes?: string[]
  intro?: string
  config?: Record<string, unknown>
}

export type EssaySection =
  | ProseSection
  | PullQuoteSection
  | ListSection
  | HeadingSection
  | SpacingSection
  | MediaSection
  | StructuredTextSection
  | InteractiveSection

export type EssayDocument = {
  meta: EssayMeta
  sections: EssaySection[]
}
