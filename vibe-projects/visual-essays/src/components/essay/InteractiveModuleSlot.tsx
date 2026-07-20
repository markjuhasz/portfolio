import { Suspense } from 'react'
import type { InteractiveSection } from '@data/essays/types'
import { getInteractiveModule } from '@/interactive/registry'
import styles from './InteractiveModuleSlot.module.css'

type Props = {
  section: InteractiveSection
  mode?: string
  onModeChange?: (mode: string) => void
}

export function InteractiveModuleSlot({ section, mode, onModeChange }: Props) {
  const entry = getInteractiveModule(section.moduleId)
  if (!entry) {
    return (
      <p className={styles.missing}>
        Interactive module “{section.moduleId}” is not registered.
      </p>
    )
  }

  const modes = section.modes ?? entry.modes ?? []
  const activeMode = mode ?? entry.defaultMode ?? modes[0] ?? 'default'
  const Module = entry.component

  return (
    <section className={styles.slot} aria-label="Interactive module">
      {section.intro && <p className={styles.intro}>{section.intro}</p>}
      {modes.length > 1 && onModeChange && (
        <div className={styles.toggle} role="group" aria-label="Display mode">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              className={activeMode === m ? `${styles.modeBtn} ${styles.modeBtnActive}` : styles.modeBtn}
              aria-pressed={activeMode === m}
              onClick={() => onModeChange(m)}
            >
              {m === 'visual' ? 'Visual' : m === 'text' ? 'Text' : m}
            </button>
          ))}
        </div>
      )}
      <Suspense fallback={<div className={styles.loading}>Loading module…</div>}>
        <Module section={section} mode={activeMode} onModeChange={onModeChange ?? (() => {})} />
      </Suspense>
    </section>
  )
}
