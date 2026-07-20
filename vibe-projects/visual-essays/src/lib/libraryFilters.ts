import type { EssayMeta } from '@data/essays/types'

export type SortOption = 'featured' | 'date-desc' | 'reading-time' | 'title'

export type LibraryFilters = {
  query: string
  themes: string[]
  formats: string[]
  tags: string[]
  interactionTypes: string[]
  sort: SortOption
}

export const defaultFilters: LibraryFilters = {
  query: '',
  themes: [],
  formats: [],
  tags: [],
  interactionTypes: [],
  sort: 'featured',
}

function matchesQuery(essay: EssayMeta, query: string): boolean {
  if (!query.trim()) return true
  const q = query.toLowerCase()
  const hay = [
    essay.title,
    essay.shortDescription,
    essay.dek,
    essay.author,
    ...essay.tags,
    ...essay.themes,
  ]
    .join(' ')
    .toLowerCase()
  return hay.includes(q)
}

function matchesMulti(field: string[], selected: string[]): boolean {
  if (selected.length === 0) return true
  return selected.some((s) => field.includes(s))
}

export function filterEssays(essays: EssayMeta[], filters: LibraryFilters): EssayMeta[] {
  return essays.filter(
    (e) =>
      matchesQuery(e, filters.query) &&
      matchesMulti(e.themes, filters.themes) &&
      matchesMulti([e.format], filters.formats) &&
      matchesMulti(e.tags, filters.tags) &&
      matchesMulti(e.interactionTypes, filters.interactionTypes),
  )
}

export function sortEssays(essays: EssayMeta[], sort: SortOption): EssayMeta[] {
  const copy = [...essays]
  switch (sort) {
    case 'featured':
      return copy.sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1
        if (a.status !== b.status) return a.status === 'published' ? -1 : 1
        return new Date(b.date).getTime() - new Date(a.date).getTime()
      })
    case 'date-desc':
      return copy.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    case 'reading-time':
      return copy.sort((a, b) => b.readingTimeMinutes - a.readingTimeMinutes)
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title))
    default:
      return copy
  }
}

export function collectFilterOptions(essays: EssayMeta[]) {
  const themes = new Set<string>()
  const formats = new Set<string>()
  const tags = new Set<string>()
  const interactionTypes = new Set<string>()
  for (const e of essays) {
    e.themes.forEach((t) => themes.add(t))
    formats.add(e.format)
    e.tags.forEach((t) => tags.add(t))
    e.interactionTypes.forEach((t) => interactionTypes.add(t))
  }
  return {
    themes: [...themes].sort(),
    formats: [...formats].sort(),
    tags: [...tags].sort(),
    interactionTypes: [...interactionTypes].sort(),
  }
}
