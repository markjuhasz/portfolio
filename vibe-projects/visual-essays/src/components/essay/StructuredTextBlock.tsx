import type { StructuredTextSection } from '@data/essays/types'
import styles from './StructuredTextBlock.module.css'

type Props = { section: StructuredTextSection }

export function StructuredTextBlock({ section }: Props) {
  const variantClass = styles[section.variant] ?? styles.forum
  return (
    <pre className={`${styles.block} ${variantClass}`}>{section.text}</pre>
  )
}
