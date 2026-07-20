import type { EssaySection } from '@data/essays/types'
import { StructuredTextBlock } from './StructuredTextBlock'
import { InteractiveModuleSlot } from './InteractiveModuleSlot'
import styles from './SectionRenderer.module.css'

type Props = {
  section: EssaySection
  index: number
  interactiveMode?: string
  onInteractiveModeChange?: (mode: string) => void
}

export function SectionRenderer({
  section,
  index,
  interactiveMode,
  onInteractiveModeChange,
}: Props) {
  switch (section.type) {
    case 'prose':
      return (
        <p className={styles.prose} key={index}>
          {section.text.split('\n').map((line, i, arr) => (
            <span key={i}>
              {line}
              {i < arr.length - 1 && <br />}
            </span>
          ))}
        </p>
      )
    case 'pullQuote':
      return (
        <blockquote className={styles.pullQuote} key={index}>
          {section.text}
        </blockquote>
      )
    case 'list':
      return (
        <ul className={styles.list} key={index}>
          {section.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )
    case 'heading':
      if (section.level === 3) {
        return (
          <h3 className={styles.heading} key={index}>
            {section.text}
          </h3>
        )
      }
      return (
        <h2 className={styles.heading} key={index}>
          {section.text}
        </h2>
      )
    case 'spacing':
      return (
        <p className={styles.spacing} key={index} aria-hidden>
          {section.glyph ?? '·'}
        </p>
      )
    case 'media':
      return section.src ? (
        <figure className={styles.media} key={index}>
          <img src={section.src} alt={section.alt ?? ''} />
          {section.caption && <figcaption>{section.caption}</figcaption>}
        </figure>
      ) : null
    case 'structuredText':
      return <StructuredTextBlock key={index} section={section} />
    case 'interactive':
      return (
        <InteractiveModuleSlot
          key={index}
          section={section}
          mode={interactiveMode}
          onModeChange={onInteractiveModeChange}
        />
      )
    default:
      return null
  }
}
