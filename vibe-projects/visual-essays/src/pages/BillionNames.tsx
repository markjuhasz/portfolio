import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { billionNamesMeta } from '@data/essays/billion-names/meta'
import { BillionNamesReader } from '@/interactive/billion-names/BillionNamesReader'
import styles from './BillionNames.module.css'

export function BillionNames() {
  useEffect(() => {
    window.scrollTo(0, 0)
    document.documentElement.style.background = '#000000'
    document.documentElement.style.overflowX = 'hidden'
    document.body.style.background = '#000000'
    document.body.style.overflowX = 'hidden'
    return () => {
      document.documentElement.style.background = ''
      document.documentElement.style.overflowX = ''
      document.body.style.background = ''
      document.body.style.overflowX = ''
    }
  }, [])

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/" className={styles.back}>
          ← Library
        </Link>
        <h1 className={styles.title}>{billionNamesMeta.title}</h1>
      </header>
      <main className={styles.main}>
        <BillionNamesReader byline={billionNamesMeta.author} />
      </main>
    </div>
  )
}
