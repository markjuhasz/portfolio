import type { EssayMeta } from '@data/essays/types'
import styles from './EssayHeader.module.css'

type Props = { meta: EssayMeta }

export function EssayHeader({ meta }: Props) {
  return (
    <header className={styles.header}>
      <p className={styles.format}>{meta.format}</p>
      <h1 className={styles.title}>{meta.title}</h1>
      <p className={styles.dek}>{meta.dek}</p>
      <div className={styles.meta}>
        <time dateTime={meta.date}>
          {new Date(meta.date).toLocaleDateString('en-GB', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </time>
        <span aria-hidden>·</span>
        <span>{meta.readingTimeMinutes} min read</span>
        <span aria-hidden>·</span>
        <span>{meta.themes.join(', ')}</span>
      </div>
    </header>
  )
}
