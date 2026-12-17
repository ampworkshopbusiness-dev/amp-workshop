# Amp Workshop — Design System (v2, one theme)

One theme only: **deep navy → electric cyan**. No light theme, no per-section hue shifts.
All tokens live in `src/styles/design-system.css` (imported last) and override the legacy
roles in `src/index.css`, so every existing component follows without a rewrite.

## Palette (CSS variables)

| Token | Value | Use |
|---|---|---|
| `--ds-navy-950` | `#02060f` | Page base |
| `--ds-navy-900` | `#040c1c` | Deep sections |
| `--ds-navy-800` | `#07162e` | Panels |
| `--ds-navy-700` | `#0b2144` | Raised panels |
| `--ds-navy-600` | `#12305c` | Hover / borders |
| `--ds-cyan` | `#22d3ee` | **Single accent** (buttons, links, focus, glow) |
| `--ds-cyan-hi` | `#67e8f9` | Hover / highlight |
| `--ds-cyan-lo` | `#0891b2` | Pressed / gradient end |
| `--ds-ink` | `#eaf6ff` | Primary text |
| `--ds-ink-2` | `#c6dcee` | Secondary text |
| `--ds-muted` | `#8fb0c9` | Muted text (≥ 4.5:1 on navy-800) |
| `--ds-warn` | `#fbbf24` | Warning signal only |
| `--ds-danger` | `#fb7185` | Danger signal only |

Legacy roles (`--bg`, `--panel`, `--volt`, `--accent`, `--text`, `--muted`, `--line*`,
`--green`, `--info`, `--rose`, `--violet`, `--cyan`, `--fluid`) are remapped to this
palette. `--warn` and `--danger` stay as signals. `html[data-theme="light"]` is forced
to the same dark tokens; the theme and accent pickers are removed from Settings.

## Type

- Display: **Barlow Semi Condensed** (`--font-head`).
- Body: **Inter** (`--font-sans`). Numbers use Inter with `tabular-nums` (`--font-mono`
  is remapped to Inter, so only two families load).
- Scale: `12 / 14 / 16 / 20 / 28 / 40 / 64` (`--ds-fs-12 … --ds-fs-64`).
- Hierarchy comes from weight, colour and a cyan underline/highlight — not from new hues.
- Line length: `max-width: 62–68ch` on prose.

## Shape and depth

- Cards / panels: `--ds-r-card: 16px`. Inputs: `--ds-r-sm: 12px`. Buttons, chips, tabs:
  pill (`--ds-r-pill: 999px`).
- Shadow: `--ds-shadow` (soft, low). Glow: `--ds-glow` (cyan ring + soft bloom).
- One glow style everywhere: `0 0 0 1px rgba(34,211,238,.28), 0 0 28px -8px rgba(34,211,238,.55)`.

## Motion tokens

| Token | Value | Use |
|---|---|---|
| `--ds-dur-1` | `120ms` | Press, small state |
| `--ds-dur-2` | `220ms` | Hover, pop, tilt |
| `--ds-dur-3` | `420ms` | Slide-out, unlock |
| `--ds-dur-4` | `700ms` | Page / intro |
| `--ds-ease-out` | `cubic-bezier(.22,1,.36,1)` | Standard ease-out |
| `--ds-ease-spring` | `cubic-bezier(.34,1.56,.64,1)` | Spring pop |
| `--ds-ease-tilt` | `cubic-bezier(.2,.8,.2,1)` | Tilt / parallax |
| `--ds-ease-slide` | `cubic-bezier(.16,1,.3,1)` | Slide-out |

Reduced motion (`prefers-reduced-motion: reduce`, `data-motion="off"`, `data-motion="calm"`)
turns off transforms, loops and 3D animation; controls still work and show static results.

## Copy rule

Labels are 3–5 words. Prefer an icon or a visual over a sentence. Long-form guide
paragraphs stay as reference text; every label, button, chip and heading is short.

## Quality and performance

- `quality: "high" | "low"` preference (Settings → Quality). Low halves pixel ratio and
  particle counts, and skips non-essential 3D.
- All Three.js scenes are dynamically imported, pause when off-screen or hidden, and
  render one static frame under reduced motion.
- 3D assets are procedural (no downloads) and use `three` (already a dependency).
