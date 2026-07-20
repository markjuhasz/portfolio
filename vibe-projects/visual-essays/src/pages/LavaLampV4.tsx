import { Link } from 'react-router-dom'
import { LavaLampV4Canvas } from '@/interactive/lava-lamp-v4/LavaLampV4Canvas'
import styles from './LavaLampV4.module.css'

export function LavaLampV4() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/" className={styles.back}>
          ← Library
        </Link>
      </header>
      <LavaLampV4Canvas />
    </div>
  )
}
