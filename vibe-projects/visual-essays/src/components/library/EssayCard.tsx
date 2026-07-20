import { Link } from 'react-router-dom'
import type { EssayMeta } from '@data/essays/types'
import styles from './EssayCard.module.css'

type Props = { essay: EssayMeta }

export function EssayCard({ essay }: Props) {
  const isPublished = essay.status === 'published'
  const palette = essay.cover.palette ?? ['#1a1210', '#9a9288']

  const inner = (
    <>
      <div
        className={styles.cover}
        style={{
          background: `linear-gradient(145deg, ${palette[0]} 0%, ${palette[1] ?? palette[0]} 50%, ${palette[2] ?? palette[1]} 100%)`,
        }}
      />
      <div className={styles.body}>
        <div className={styles.metaRow}>
          <span className={styles.format}>{essay.format}</span>
          {!isPublished && <span className={styles.badge}>Soon</span>}
        </div>
        <h3 className={styles.title}>{essay.title}</h3>
        {essay.author && <p className={styles.author}>{essay.author}</p>}
        <div className={styles.footer}>
          <span>{essay.readingTimeMinutes} min</span>
          <span>{essay.themes.slice(0, 2).join(' · ')}</span>
        </div>
      </div>
    </>
  )

  if (!isPublished) {
    return (
      <article className={`${styles.card} ${styles.cardDisabled}`} aria-disabled="true">
        {inner}
      </article>
    )
  }

  const href = essay.route ?? `/essay/${essay.slug}`

  return (
    <article className={styles.card}>
      <Link to={href} className={styles.link}>
        {inner}
      </Link>
    </article>
  )
}
