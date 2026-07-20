import { Link } from 'react-router-dom'
import styles from './SiteShell.module.css'

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.logo}>
          Visual Essays
        </Link>
        <p className={styles.tagline}>A curated archive of experimental long-form reading</p>
      </header>
      <main className={styles.main}>{children}</main>
      <footer className={styles.footer}>
        <span>Editorial archive · v1</span>
      </footer>
    </div>
  )
}
