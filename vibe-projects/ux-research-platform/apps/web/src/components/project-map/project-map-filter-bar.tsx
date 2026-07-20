"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Filter, Info, X } from "lucide-react"
import { Button } from "@web/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@web/components/ui/sheet"
import { Slider } from "@web/components/ui/slider"
import { Tooltip, TooltipContent, TooltipTrigger } from "@web/components/ui/tooltip"
import {
  clampScoreFilter,
  contestedScoreFilter,
  defaultScoreFilter,
  isContestedPreset,
  isFullRangeScore,
  isStrongSupportPreset,
  strongSupportScoreFilter,
  type ProjectMapScoreFilterState
} from "@web/lib/project-map-filter-utils"
import { cn } from "@web/lib/utils"

export type ProjectMapFilterBarProps = {
  scoreBounds: { min: number; max: number }
  scoreFilter: ProjectMapScoreFilterState
  onScoreFilterChange: (next: ProjectMapScoreFilterState) => void
  showUnlinkedEvidence: boolean
  onShowUnlinkedEvidenceChange: (value: boolean) => void
  selectedThemes: string[]
  onSelectedThemesChange: (next: string[]) => void
  /** Theme names from observations (see `availableCodebookTags` on project map data). */
  availableThemes: string[]
}

const chipClass =
  "inline-flex max-w-full items-center gap-1 rounded-full border border-border/40 bg-muted/40 pl-2.5 pr-1 py-0.5 text-[11px] text-foreground"

function InfoTip({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        onClick={e => {
          e.preventDefault()
          e.stopPropagation()
        }}
        className="inline-flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs leading-snug">{children}</TooltipContent>
    </Tooltip>
  )
}

export function ProjectMapFilterBar({
  scoreBounds,
  scoreFilter,
  onScoreFilterChange,
  showUnlinkedEvidence,
  onShowUnlinkedEvidenceChange,
  selectedThemes,
  onSelectedThemesChange,
  availableThemes
}: ProjectMapFilterBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [themeSearchQuery, setThemeSearchQuery] = useState("")
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const themeSectionRef = useRef<HTMLDivElement>(null)

  const clampedFilter = useMemo(
    () => clampScoreFilter(scoreFilter, scoreBounds),
    [scoreFilter, scoreBounds]
  )

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      const el = themeSectionRef.current
      if (!el || el.contains(e.target as Node)) return
      setThemePickerOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [])

  const selectedThemeSet = useMemo(() => new Set(selectedThemes), [selectedThemes])

  const themeSuggestions = useMemo(() => {
    const q = themeSearchQuery.trim().toLowerCase()
    return availableThemes
      .filter(t => !selectedThemeSet.has(t))
      .filter(t => q === "" || t.toLowerCase().includes(q))
      .slice(0, 80)
  }, [availableThemes, selectedThemeSet, themeSearchQuery])

  const hasNonDefaultScore = useMemo(() => {
    return !isFullRangeScore(clampedFilter, scoreBounds) || clampedFilter.requireDisprove
  }, [clampedFilter, scoreBounds])

  const hasActiveFilters =
    hasNonDefaultScore || selectedThemes.length > 0 || !showUnlinkedEvidence

  function clearAll() {
    onSelectedThemesChange([])
    onScoreFilterChange(defaultScoreFilter(scoreBounds))
    onShowUnlinkedEvidenceChange(true)
    setThemeSearchQuery("")
    setThemePickerOpen(false)
  }

  function scoreChipLabel(): string {
    if (isContestedPreset(clampedFilter, scoreBounds)) return "Contested"
    if (isStrongSupportPreset(clampedFilter, scoreBounds)) return "At least 2 links"
    if (isFullRangeScore(clampedFilter, scoreBounds)) return ""
    const label = `Links ≥ ${clampedFilter.minLinks}`
    if (clampedFilter.requireDisprove) return `${label} · contested`
    return label
  }

  const sliderValue: [number] = [clampedFilter.minLinks]

  return (
    <div className="space-y-2">
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5",
          "bg-muted/25 ring-1 ring-border/10"
        )}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-6 gap-1 px-2 text-[11px] font-medium"
          aria-expanded={sheetOpen}
          aria-controls="project-map-filters-sheet"
          id="project-map-filters-trigger"
          onClick={() => setSheetOpen(true)}
        >
          <Filter className="size-3 shrink-0 opacity-80" aria-hidden />
          Filters
        </Button>

        {selectedThemes.map(tag => (
          <span key={tag} className={chipClass}>
            <span className="truncate" title={tag}>
              {tag}
            </span>
            <button
              type="button"
              className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={`Remove theme ${tag}`}
              onClick={() => onSelectedThemesChange(selectedThemes.filter(t => t !== tag))}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}

        {hasNonDefaultScore ? (
          <span className={chipClass}>
            <span className="truncate">{scoreChipLabel()}</span>
            <button
              type="button"
              className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Reset score filters"
              onClick={() => onScoreFilterChange(defaultScoreFilter(scoreBounds))}
            >
              <X className="size-3" />
            </button>
          </span>
        ) : null}

        {!showUnlinkedEvidence ? (
          <span className={chipClass}>
            <span>Hiding unlinked evidence</span>
            <button
              type="button"
              className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Show unlinked evidence"
              onClick={() => onShowUnlinkedEvidenceChange(true)}
            >
              <X className="size-3" />
            </button>
          </span>
        ) : null}

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto h-6 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={clearAll}
          >
            Clear all
          </Button>
        ) : null}
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          id="project-map-filters-sheet"
          className="w-full gap-0 overflow-y-auto sm:max-w-md"
          aria-labelledby="project-map-filters-sheet-title"
        >
          <SheetHeader className="border-b border-border/10 pb-4 text-left">
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-2">
                <SheetTitle id="project-map-filters-sheet-title">Map filters</SheetTitle>
                <InfoTip label="About map filters">
                  Narrow which evidence, observations, and recommendations appear on the map.
                </InfoTip>
              </div>
            </div>
            <SheetDescription className="sr-only">
              Narrow which evidence, observations, and recommendations appear on the map.
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-6 px-4 py-4">
            <section className="space-y-3" aria-labelledby="pm-filters-visibility">
              <h2 id="pm-filters-visibility" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Visibility
              </h2>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 rounded border-border/50"
                  checked={!showUnlinkedEvidence}
                  onChange={e => onShowUnlinkedEvidenceChange(!e.target.checked)}
                />
                <span>
                  <span className="flex items-center gap-1.5 font-medium text-foreground">
                    Hide unlinked evidence
                    <InfoTip label="Hide unlinked evidence info">
                      When on, the evidence column only lists items already linked to an observation.
                      When unlinked items are shown, they sort to the bottom.
                    </InfoTip>
                  </span>
                </span>
              </label>
            </section>

            <section className="space-y-3" aria-labelledby="pm-filters-score">
              <h2 id="pm-filters-score" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Links (observations & recommendations)
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={isFullRangeScore(clampedFilter, scoreBounds) ? "secondary" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => onScoreFilterChange(defaultScoreFilter(scoreBounds))}
                >
                  All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isStrongSupportPreset(clampedFilter, scoreBounds) ? "secondary" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => onScoreFilterChange(strongSupportScoreFilter(scoreBounds))}
                >
                  At least 2 links
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isContestedPreset(clampedFilter, scoreBounds) ? "secondary" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => onScoreFilterChange(contestedScoreFilter(scoreBounds))}
                >
                  Contested
                </Button>
              </div>
              <div className="space-y-2 rounded-lg bg-muted/20 px-3 py-3 ring-1 ring-border/10">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Minimum links</span>
                  <span className="tabular-nums text-foreground">
                    ≥ {clampedFilter.minLinks}
                  </span>
                </div>
                <Slider
                  min={0}
                  max={scoreBounds.max}
                  step={1}
                  value={sliderValue}
                  minStepsBetweenThumbs={0}
                  onValueChange={v => {
                    const minLinks = v[0] ?? 0
                    onScoreFilterChange({
                      ...clampedFilter,
                      minLinks
                    })
                  }}
                  aria-label="Minimum links"
                />
              </div>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 rounded border-border/50"
                  checked={clampedFilter.requireDisprove}
                  onChange={e =>
                    onScoreFilterChange({ ...clampedFilter, requireDisprove: e.target.checked })
                  }
                />
                <span>
                  <span className="flex items-center gap-1.5 font-medium text-foreground">
                    Only contested
                    <InfoTip label="Only contested info">
                      Require at least one disproving link (same as the Contested preset, combinable
                      with minimum links).
                    </InfoTip>
                  </span>
                </span>
              </label>
            </section>

            <section ref={themeSectionRef} className="space-y-3" aria-labelledby="pm-filters-themes">
              <div className="inline-flex items-center gap-2">
                <h2 id="pm-filters-themes" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Themes
                </h2>
                <InfoTip label="Themes filter info">
                  Observations carry theme names from linked synthesis. Leave empty to show all
                  observations; when themes are selected, only observations tagged with at least one
                  of them appear.
                </InfoTip>
              </div>
              {selectedThemes.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedThemes.map(tag => (
                    <span
                      key={tag}
                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/40 bg-card/60 pl-2 pr-1 py-0.5 text-[11px] text-foreground"
                    >
                      <span className="truncate" title={tag}>
                        {tag}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectedThemesChange(selectedThemes.filter(t => t !== tag))}
                        className="shrink-0 rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`Remove ${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="relative">
                <input
                  type="search"
                  role="combobox"
                  value={themeSearchQuery}
                  onChange={e => {
                    setThemeSearchQuery(e.target.value)
                    setThemePickerOpen(true)
                  }}
                  onFocus={() => setThemePickerOpen(true)}
                  onKeyDown={e => {
                    if (e.key === "Escape") {
                      e.preventDefault()
                      if (themePickerOpen) {
                        e.stopPropagation()
                      }
                      setThemePickerOpen(false)
                    }
                  }}
                  placeholder="Search themes to add…"
                  className="w-full rounded-md border border-border/40 bg-background px-2.5 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                  autoComplete="off"
                  aria-autocomplete="list"
                  aria-haspopup="listbox"
                  aria-expanded={themePickerOpen}
                  aria-controls="project-map-theme-suggestions"
                />
                {themePickerOpen ? (
                  <div
                    id="project-map-theme-suggestions"
                    role="listbox"
                    className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-md border border-border/40 bg-background py-1 shadow-lg"
                  >
                    {themeSuggestions.length === 0 ? (
                      <p className="px-2 py-2 text-[11px] text-muted-foreground">
                        {availableThemes.length === 0
                          ? "No themes on observations yet."
                          : selectedThemeSet.size >= availableThemes.length
                            ? "All available themes are selected."
                            : "No themes match your search."}
                      </p>
                    ) : (
                      themeSuggestions.map(tag => (
                        <button
                          key={tag}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            onSelectedThemesChange(
                              selectedThemes.includes(tag) ? selectedThemes : [...selectedThemes, tag]
                            )
                            setThemeSearchQuery("")
                            setThemePickerOpen(true)
                          }}
                          className="flex w-full px-2 py-1.5 text-left text-[11px] text-foreground hover:bg-muted"
                        >
                          {tag}
                        </button>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border/10 pt-4">
              <Button type="button" variant="outline" size="sm" onClick={() => setSheetOpen(false)}>
                Done
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
                Reset all
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
