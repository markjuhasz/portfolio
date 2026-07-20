# Design System Strategy: The Obsidian Lab



## 1. Overview & Creative North Star

The design system for this platform is built on the Creative North Star of **"The Digital Curator."** In a field as complex and data-heavy as UX research, the interface must act as a silent, high-end gallery for insights.



We move away from the "SaaS template" look—characterized by blue-tinted grays and rigid 1px borders—and instead embrace a high-contrast, editorial aesthetic. This is achieved through **Tonal Depth** and **Asymmetric Intent**. By using deep blacks (`#0e0e0e`) and sophisticated violets, we create an environment that feels authoritative and focused. The layout should feel like a premium physical workspace: layered, tactile, and intentionally spacious.



---



## 2. Colors & Surface Philosophy



### The Palette

- **Primary Accent (`primary`):** `#dab9ff` — A luminous lavender that provides a sophisticated pop against the dark canvas.

- **Tertiary/Status (`tertiary`):** `#a1faff` — An electric teal for high-contrast data visualization and secondary actions.

- **The Neutrals:** We strictly use true grays and deep blacks to eliminate the "muddy" blue tint of traditional enterprise software.



### The "No-Line" Rule

**Explicit Instruction:** Designers are prohibited from using 1px solid borders to define sections. Layout boundaries must be defined solely through background color shifts.

* Use `surface` (`#0e0e0e`) for the base canvas.

* Use `surface_container_low` (`#131313`) for sidebar navigation.

* Use `surface_container` (`#191a1a`) or `surface_container_high` (`#1f2020`) for cards and data modules.



### The Glass & Gradient Rule

To add "soul" to the professional interface:

* **Floating Elements:** Use `surface_variant` at 60% opacity with a `24px` backdrop blur for modals and floating menus.

* **Signature CTAs:** Apply a subtle linear gradient using the theme tokens `--primary-gradient-from` and `--primary-gradient-to` (see `globals.css`). Stops are tuned per theme so a **single label color** stays legible across the full gradient—do not span from very dark to very light lavender in dark mode while using dark text.

### Contrast & accessibility (WCAG 2.2 AA)

These rules apply to all new UI, including tokens in `apps/web/src/styles/globals.css`.

* **Body and UI labels:** Target **4.5:1** contrast for normal text (`< 18pt` or `< 14pt` bold) against its background; **3:1** for large text (at least `18pt` or `14pt` bold).

* **Non-text UI (icons, focus rings, meaningful borders):** Target **3:1** against adjacent colors where the shape conveys state.

* **Solid `primary` fills:** Use `primary-foreground` (light theme: white on purple; dark theme: dark violet on the **solid** lavender `primary` swatch).

* **Gradient primary buttons (`.bg-primary-gradient`):** Always use **`primary-gradient-foreground`** (white in both themes today)—not `primary-foreground`. Gradient stops must be chosen so this single foreground meets **4.5:1** on both ends of the gradient (mid-luminance purple band in dark mode; saturated mid purples in light mode).

* **Focus:** Use the shared `ring` / `focus-visible` pattern so focus is visible on both themes.

When in doubt, verify in the browser (e.g. contrast checker on computed `color` and `background-image` stops) before shipping.

---



## 3. Typography: Editorial Authority



We utilize a dual-font strategy to balance character with extreme readability.



* **Display & Headlines (Manrope):** Chosen for its geometric modernism. Use `display-lg` (3.5rem) for hero data points and `headline-md` (1.75rem) for section titles. This provides a "magazine" feel to the research reports.

* **Body & Labels (Inter):** The industry standard for high-density data. Use `body-md` (0.875rem) for research notes and `label-sm` (0.6875rem) for metadata.

* **Hierarchy Tip:** Maintain high contrast in scale. A large `display-sm` headline next to a `label-md` metadata string creates an intentional, professional tension that feels custom-designed rather than auto-generated.



---



## 4. Elevation & Depth: Tonal Layering



Traditional shadows are often "dirty." In this system, we convey height through **Tonal Layering**.



* **The Layering Principle:** Instead of a shadow, place a `surface_container_highest` (`#252626`) card on top of a `surface_dim` (`#0e0e0e`) background. The 5-7% difference in value provides a cleaner, more modern lift.

* **Ambient Shadows:** For high-floating elements (e.g., active research flyouts), use a shadow with a blur of `40px`, spread of `-10px`, and 6% opacity using the `on_surface` color.

* **The Ghost Border:** If a container requires further definition for accessibility, use the `outline_variant` token at **15% opacity**. It should be felt, not seen.



---



## 5. Components



### Buttons & Chips

* **Primary Button (default variant):** Uses `.bg-primary-gradient` with **`primary-gradient-foreground`** for label and icons. Apply a `md` (0.375rem) corner radius. Do not pair the gradient with `primary-foreground` on dark theme—contrast fails on the deep end of the fill.

* **Solid primary accents** (badges, non-gradient controls): Use `bg-primary` with `text-primary-foreground` where the fill is the flat `primary` swatch only.

* **Action Chips:** High-density filters should use `surface_container_highest` with `label-md` typography. Avoid borders; use a subtle hover shift to `surface_bright`.



### Data Cards & Lists

* **No Dividers:** Forbid the use of horizontal lines between list items. Use the **Spacing Scale** (e.g., `8` or `1.75rem`) to create "visual islands."

* **Research Evidence Blocks:** Use `surface_container_low` for the block and a `primary` vertical accent line (3px width) on the left edge to denote "Focus" or "Active" states.



### Input Fields

* **Static State:** No border. Use `surface_container_highest` as the background fill.

* **Active State:** Transition the background to `surface_bright` and add a "Ghost Border" of `primary` at 20% opacity.



---



## 6. Do's and Don'ts



### Do

* **DO** use asymmetry. In a dashboard, let the left-hand data column be wider than the right to create an editorial flow.

* **DO** use `full` (9999px) roundedness for status badges and tags to contrast against the `md` roundedness of main containers.

* **DO** use the `tertiary` teal sparingly for "Success" or "Live" indicators to ensure they pop against the violet/black theme.



### Don't

* **DON'T** use pure `#000000` except for the `surface_container_lowest` or extreme shadows. Use `#0e0e0e` for the main background to maintain "inkiness" without losing detail.

* **DON'T** use 100% opaque borders. It breaks the "Digital Curator" illusion and makes the app feel like a legacy spreadsheet.

* **DON'T** use blue-grays. If the gray looks like it belongs in a standard office suite, it’s too blue. Stick to the neutral `secondary` scale.