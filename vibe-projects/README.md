# Vibe project copies

Local copies of sibling apps from `C:\Marci\_Design\00_ai\`, used to build portfolio iframe previews with synthetic/demo data.

**Do not edit the originals** in the parent `00_ai` folder — change these copies only.

| Folder | Source | Portfolio vibe section |
|--------|--------|------------------------|
| `visual-essays/` | `../visual_essays` | Interactive Essays |
| `book-club/` | `../book_club` | Book Club Website |
| `whatsfortonight/` | `../whatsfortonight` | Recipe App |
| `ux-research-platform/` | `../ux_research_platform` | UX Research Repository |

Refresh copies (PowerShell, from repo root):

```powershell
.\scripts\sync-vibe-projects.ps1
```

Build iframe demos into `public/demos/` (from repo root):

```powershell
npm run build:demos
```

Build artifacts and dependencies are gitignored. Run `npm install` inside each subfolder when working on previews.
