import { useMemo, useState } from 'react'
import { getFeaturedEssay, getPublishedEssays } from '@data/essays'
import { SearchBar } from '@/components/library/SearchBar'
import { FilterPanel } from '@/components/library/FilterPanel'
import { SortSelect } from '@/components/library/SortSelect'
import { EssayCard } from '@/components/library/EssayCard'
import { FeaturedHero } from '@/components/library/FeaturedHero'
import {
  collectFilterOptions,
  defaultFilters,
  filterEssays,
  sortEssays,
  type LibraryFilters,
} from '@/lib/libraryFilters'
import styles from './HomeLibrary.module.css'

export function HomeLibrary() {
  const [filters, setFilters] = useState<LibraryFilters>(defaultFilters)
  const library = getPublishedEssays()
  const filterOptions = useMemo(() => collectFilterOptions(library), [library])
  const featured = getFeaturedEssay()

  const filtered = useMemo(() => {
    const f = filterEssays(library, filters)
    return sortEssays(f, filters.sort)
  }, [filters, library])

  const toggleFilter = (category: keyof LibraryFilters, value: string) => {
    if (category === 'query' || category === 'sort') return
    setFilters((prev) => {
      const arr = prev[category] as string[]
      const next = arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value]
      return { ...prev, [category]: next }
    })
  }

  return (
    <div className={styles.page}>
      {featured && <FeaturedHero essay={featured} />}

      <div className={styles.archive}>
        <aside className={styles.sidebar}>
          <SearchBar value={filters.query} onChange={(q) => setFilters((p) => ({ ...p, query: q }))} />
          <FilterPanel
            {...filterOptions}
            filters={{
              themes: filters.themes,
              formats: filters.formats,
              tags: filters.tags,
              interactionTypes: filters.interactionTypes,
            }}
            onToggle={toggleFilter}
            onClear={() =>
              setFilters((p) => ({
                ...p,
                themes: [],
                formats: [],
                tags: [],
                interactionTypes: [],
              }))
            }
          />
        </aside>

        <section className={styles.gridSection} aria-label="Essay library">
          <SortSelect
            value={filters.sort}
            onChange={(sort) => setFilters((p) => ({ ...p, sort }))}
            count={filtered.length}
          />
          <div className={styles.grid}>
            {filtered.map((essay) => (
              <EssayCard key={essay.slug} essay={essay} />
            ))}
          </div>
          {filtered.length === 0 && (
            <p className={styles.empty}>No essays match your search and filters.</p>
          )}
        </section>
      </div>
    </div>
  )
}
