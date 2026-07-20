import styles from './FilterPanel.module.css'

type FilterGroupProps = {
  label: string
  options: string[]
  selected: string[]
  onToggle: (value: string) => void
}

function FilterGroup({ label, options, selected, onToggle }: FilterGroupProps) {
  if (options.length === 0) return null
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>{label}</legend>
      <div className={styles.chips}>
        {options.map((opt) => {
          const active = selected.includes(opt)
          return (
            <button
              key={opt}
              type="button"
              className={active ? `${styles.chip} ${styles.chipActive}` : styles.chip}
              aria-pressed={active}
              onClick={() => onToggle(opt)}
            >
              {opt}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

type Props = {
  themes: string[]
  formats: string[]
  tags: string[]
  interactionTypes: string[]
  filters: {
    themes: string[]
    formats: string[]
    tags: string[]
    interactionTypes: string[]
  }
  onToggle: (category: keyof Props['filters'], value: string) => void
  onClear: () => void
}

export function FilterPanel({
  themes,
  formats,
  tags,
  interactionTypes,
  filters,
  onToggle,
  onClear,
}: Props) {
  const hasActive =
    filters.themes.length +
      filters.formats.length +
      filters.tags.length +
      filters.interactionTypes.length >
    0

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <h2 className={styles.title}>Filter</h2>
        {hasActive && (
          <button type="button" className={styles.clear} onClick={onClear}>
            Clear all
          </button>
        )}
      </div>
      <FilterGroup
        label="Theme"
        options={themes}
        selected={filters.themes}
        onToggle={(v) => onToggle('themes', v)}
      />
      <FilterGroup
        label="Format"
        options={formats}
        selected={filters.formats}
        onToggle={(v) => onToggle('formats', v)}
      />
      <FilterGroup
        label="Tag"
        options={tags}
        selected={filters.tags}
        onToggle={(v) => onToggle('tags', v)}
      />
      <FilterGroup
        label="Interaction"
        options={interactionTypes}
        selected={filters.interactionTypes}
        onToggle={(v) => onToggle('interactionTypes', v)}
      />
    </aside>
  )
}
