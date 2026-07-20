import styles from './SearchBar.module.css'

type Props = {
  value: string
  onChange: (value: string) => void
}

export function SearchBar({ value, onChange }: Props) {
  return (
    <label className={styles.label}>
      <span className="sr-only">Search essays</span>
      <input
        type="search"
        className={styles.input}
        placeholder="Search title, author, tags…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
