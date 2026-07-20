import type { SortOption } from '@/lib/libraryFilters'
import styles from './SortSelect.module.css'

type Props = {
  value: SortOption
  onChange: (value: SortOption) => void
  count: number
}

const OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'featured', label: 'Featured first' },
  { value: 'date-desc', label: 'Newest' },
  { value: 'reading-time', label: 'Reading time' },
  { value: 'title', label: 'Title A–Z' },
]

export function SortSelect({ value, onChange, count }: Props) {
  return (
    <div className={styles.row}>
      <span className={styles.count}>
        {count} {count === 1 ? 'essay' : 'essays'}
      </span>
      <label className={styles.label}>
        <span className="sr-only">Sort essays</span>
        <select
          className={styles.select}
          value={value}
          onChange={(e) => onChange(e.target.value as SortOption)}
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
