import { Link } from 'react-router-dom'
import type { EssayMeta } from '@data/essays/types'
import styles from './FeaturedHero.module.css'

type Props = { essay: EssayMeta }

export function FeaturedHero({ essay }: Props) {
  const palette = essay.cover.palette ?? ['#1a1210', '#c45c4a', '#f4e8dc']

  return (
    <section className={styles.hero} aria-labelledby="featured-heading">
      <div
        className={styles.glow}
        style={{
          background: `radial-gradient(ellipse 80% 60% at 70% 40%, ${palette[1]}33 0%, transparent 70%)`,
        }}
      />
      <div className={styles.content}>
        <p className={styles.eyebrow}>Featured essay</p>
        <h2 id="featured-heading" className={styles.title}>
          {essay.title}
        </h2>
        {essay.author && <p className={styles.author}>{essay.author}</p>}
        <div className={styles.tags}>
          {essay.tags.map((t) => (
            <span key={t} className={styles.tag}>
              {t}
            </span>
          ))}
        </div>
        <Link to={essay.route ?? `/essay/${essay.slug}`} className={styles.cta}>
          Read essay →
        </Link>
      </div>
      <div
        className={styles.visual}
        style={{
          background: `linear-gradient(160deg, ${palette[0]} 0%, ${palette[1]} 40%, ${palette[2]} 100%)`,
        }}
        aria-hidden
      />
    </section>
  )
}
