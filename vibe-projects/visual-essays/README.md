# Visual Essays Archive

A design-forward editorial site for curated visual essays. V1 includes a browsable library (search, filters, sort) and one complete essay — **Lava Lamp** — with a cursor-reactive Canvas module in **Visual** and **Text** (Pretext) modes.

## Quick start

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The featured essay lives at `/essay/lava-lamp` (optional `?mode=text` or `?mode=visual`).

**Important:** Use the dev server or `npm run preview` after building. Do not open `index.html` or `dist/index.html` directly in the browser (file://) — scripts will not load and you will see a blank white page.

```bash
npm run build
npm run preview
```

## Architecture

```
data/essays/           # Content model (no Canvas code)
  types.ts             # EssayMeta, EssaySection unions
  index.ts             # Public exports
  loader.ts            # getEssay(slug), allEssayMeta
  lava-lamp/
    raw.ts             # Verbatim essay copy (from lava-lamp-essay)
    blocks.ts          # Paragraph blocks into raw
    meta.ts            # Library metadata
    content.ts         # Section tree for the essay
  placeholders.ts      # Coming-soon metadata only

src/
  pages/               # HomeLibrary, EssayDetail
  components/library/  # Search, filters, cards, hero
  components/essay/    # Generic reading template
  interactive/
    registry.ts        # moduleId → lazy component
    lava-lamp/         # Lava-only scene + renderers
  typography/pretext.ts  # Shared @chenglou/pretext helpers
```

**Essay-agnostic rule:** Library and `SectionRenderer` never import lava code. New essays add `data/essays/{slug}/` plus an optional `interactive/{id}/` registry entry.

## Content model

Each essay has `meta` (library card, filters, theme) and `sections` (ordered union):

| Section type | Purpose |
|--------------|---------|
| `prose` | Body paragraphs |
| `pullQuote` | Display quote |
| `list` | Bulleted lines |
| `structuredText` | Variant layouts: `forum`, `patent`, `faq`, `twoColumn`, `transcript` |
| `spacing` | Rhythmic `·` / `.` breaks |
| `interactive` | `moduleId` + optional `modes`, `config` |

## Adding a new essay

1. Create `data/essays/my-essay/meta.ts` and `content.ts`.
2. Register meta in `data/essays/loader.ts` (published map + `allEssayMeta`).
3. For interactives: add `src/interactive/my-module/`, register in `src/interactive/registry.ts`, reference `moduleId` in a section.
4. Optional per-essay CSS variables via `meta.theme` (`--essay-accent`, etc.).

Coming-soon essays only need `meta` with `status: 'coming-soon'` — cards show “Soon” and are not linked.

## Lava lamp module

- **Shared scene** (`scene.ts`, `physics.ts`): blob positions, buoyancy, cursor force — same simulation for both modes.
- **Visual mode** (`VisualLampRenderer.ts`): gradient metaball-style blobs in a clipped “bottle”.
- **Text mode** (`TextLampRenderer.ts` + `pretextLamp.ts`): essay excerpts prepared with `prepareWithSegments()`, laid out per blob via `layoutNextLine()` / `layoutLinesInWidth()` inside elliptical clips.

### Pretext pipeline

1. `prepareWithSegments(text, font)` once per text chunk (from essay blocks 17–22).
2. Each frame, for each blob: compute line width from `radius`, call `layoutNextLine` / materialize lines, `fillText` on Canvas inside clip.
3. Shared helpers live in `src/typography/pretext.ts`; lava-specific chunking in `src/interactive/lava-lamp/pretextLamp.ts`.

Regenerate verbatim raw copy after editing `lava-lamp-essay`:

```bash
node scripts/gen-raw.mjs
```

## Canon text

The essay body must not be edited in `content.ts` prose strings — only block indices / structure. Source of truth: `lava-lamp-essay` → `data/essays/lava-lamp/raw.ts`.

## Stack

- Vite + React 19 + TypeScript
- react-router-dom
- @chenglou/pretext
- CSS modules + global editorial tokens
