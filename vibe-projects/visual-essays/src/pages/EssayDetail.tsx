import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getEssay, getEssayMeta } from '@data/essays'
import type { EssayDocument } from '@data/essays/types'
import { EssayHeader } from '@/components/essay/EssayHeader'
import { SectionRenderer } from '@/components/essay/SectionRenderer'
import { getInteractiveModule } from '@/interactive/registry'
import styles from './EssayDetail.module.css'

export function EssayDetail() {
  const { slug } = useParams<{ slug: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const meta = slug ? getEssayMeta(slug) : undefined
  const [doc, setDoc] = useState<EssayDocument | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!slug || !meta || meta.status !== 'published') {
      setDoc(null)
      return
    }
    let cancelled = false
    setLoadError(null)
    getEssay(slug)
      .then((essay) => {
        if (!cancelled) setDoc(essay ?? null)
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load essay')
          setDoc(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [slug, meta])

  const interactiveSection = doc?.sections.find((s) => s.type === 'interactive')
  const moduleEntry =
    interactiveSection?.type === 'interactive'
      ? getInteractiveModule(interactiveSection.moduleId)
      : undefined
  const validModes =
    interactiveSection?.type === 'interactive'
      ? (interactiveSection.modes ?? moduleEntry?.modes ?? [])
      : []
  const defaultMode = moduleEntry?.defaultMode ?? validModes[0]
  const urlMode = searchParams.get('mode')
  const activeMode =
    urlMode && validModes.includes(urlMode) ? urlMode : defaultMode ?? 'visual'

  const themeStyle = useMemo(() => {
    if (!meta?.theme) return undefined
    return {
      '--essay-accent': meta.theme.accent,
      '--essay-accent-muted': meta.theme.accentMuted,
      '--essay-surface': meta.theme.surface,
    } as React.CSSProperties
  }, [meta])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [slug])

  if (!meta) {
    return (
      <div className={styles.wrap}>
        <p>Essay not found.</p>
        <Link to="/">← Back to library</Link>
      </div>
    )
  }

  if (meta.status !== 'published') {
    return (
      <div className={styles.wrap}>
        <p>This essay is not yet published.</p>
        <Link to="/">← Back to library</Link>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className={styles.wrap}>
        <p>Could not load essay: {loadError}</p>
        <Link to="/">← Back to library</Link>
      </div>
    )
  }

  if (!doc) {
    return (
      <div className={styles.wrap}>
        <p className={styles.loading}>Loading essay…</p>
      </div>
    )
  }

  const setMode = (mode: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('mode', mode)
      return next
    })
  }

  return (
    <article
      className={styles.article}
      data-essay-theme={meta.slug}
      style={themeStyle}
    >
      <div className={styles.wrap}>
        <Link to="/" className={styles.back}>
          ← Library
        </Link>
        <EssayHeader meta={meta} />
        <div className={styles.body}>
          {doc.sections.map((section, index) => (
            <SectionRenderer
              key={index}
              section={section}
              index={index}
              interactiveMode={activeMode}
              onInteractiveModeChange={setMode}
            />
          ))}
        </div>
      </div>
    </article>
  )
}
