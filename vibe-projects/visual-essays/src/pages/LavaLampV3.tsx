import { Link } from 'react-router-dom'
import { LavaLampV3Canvas } from '@/interactive/lava-lamp-v3/LavaLampV3Canvas'
import styles from './LavaLampV3.module.css'

export function LavaLampV3() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link to="/lava-lamp-v2" className={styles.back}>
          ← v2
        </Link>
        <Link to="/essay/lava-lamp" className={styles.back}>
          ← Lava Lamp
        </Link>
        <Link to="/" className={styles.back}>
          Library
        </Link>
        <h1 className={styles.title}>Lava Lamp v3</h1>
        <p className={styles.dek}>
          v1 essay text in the centre column — pixel orbs in the side lanes, wider gutters where
          they meet the prose.
        </p>
      </header>
      <LavaLampV3Canvas />
    </div>
  )
}
