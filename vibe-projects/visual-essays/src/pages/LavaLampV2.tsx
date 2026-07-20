import { Link } from 'react-router-dom'
import { LavaLampV2Canvas } from '@/interactive/lava-lamp-v2/LavaLampV2Canvas'
import styles from './LavaLampV2.module.css'

export function LavaLampV2() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/essay/lava-lamp" className={styles.back}>
          ← Lava Lamp
        </Link>
        <Link to="/" className={styles.back}>
          Library
        </Link>
        <h1 className={styles.title}>Lava Lamp v2</h1>
        <p className={styles.dek}>
          Full essay in block form — glowing orbs mesh and drift through the viewport, pushing
          text aside as you scroll.
        </p>
      </header>
      <LavaLampV2Canvas />
    </div>
  )
}
