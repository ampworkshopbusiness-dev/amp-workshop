# Amp Workshop — Design System (v3, neutral base + accent presets)

One dark base theme: **neutral charcoal surfaces** with neutral ink, and **one accent
family** chosen by the reader. Blue is the default preset. No light theme, no per-section
hue shifts. All tokens live in `src/styles/design-system.css` (imported last) and override
the legacy roles in `src/index.css`, so every existing component follows without a rewrite.

## Accent presets (`html[data-accent]`)

| Preset | Key | Accent | Hi | Lo | Soft |
|---|---|---|---|---|---|
| Blue (default) | `blue` | `#60a5fa` | `#93c5fd` | `#3b82f6` | `#bfdbfe` |
| Cyan | `cyan` | `#22d3ee` | `#67e8f9` | `#0891b2` | `#a5f3fc` |
| Violet | `violet` | `#a78bfa` | `#c4b5fd` | `#9273f7` | `#ddd6fe` |
| Amber | `amber` | `#fbbf24` | `#fde68a` | `#f59e0b` | `#fef3c7` |
| Rose | `rose` | `#fb7185` | `#fda4af` | `#f25f78` | `#fecdd3` |
| Emerald | `emerald` | `#34d399` | `#6ee7b7` | `#10b981` | `#a7f3d0` |
| High contrast | `contrast` | `#ffe600` | `#fff75c` | `#ffd000` | `#fff9b0` |

The choice is stored in `amp.prefs.v1` (`accent`) by `src/lib/prefs.ts`, and
`public/prefs.js` applies `data-accent` before first paint so there is no flash.
Settings → Accent shows the seven picks, each with a swatch and a tick on the active one.

- Tokens: `--accent`, `--accent-hi`, `--accent-lo`, `--accent-soft`, `--on-accent`.
- Legacy names (`--ds-cyan*`, `--volt*`, `--green`, `--info`, `--rose`, `--violet`,
  `--cyan`, `--fluid`, `--line-strong`, glow/gradient tokens) resolve to the active preset.
- `--warn` / `--danger` stay fixed signals (amber / rose) in every preset.
- **High contrast** is a full surface preset: black page, white ink, solid panels, 2px
  borders, white 3px focus ring, scenery dimmed behind text, all secondary text ≥ 7:1.

## Surfaces and ink (neutral)

| Token | Value | Use |
|---|---|---|
| `--ds-navy-950` | `#08090c` | Page base |
| `--ds-navy-900` | `#0c0e12` | Deep sections |
| `--ds-navy-800` | `#12151b` | Panels |
| `--ds-navy-700` | `#181c24` | Raised panels |
| `--ds-navy-600` | `#252b36` | Hover / borders |
| `--ds-ink` | `#f4f6f9` | Primary text (headings) |
| `--ds-ink-2` | `#d3dae3` | Secondary text |
| `--ds-muted` | `#a6b1c0` | Muted text |
| `--ds-line` | `rgba(255,255,255,.13)` | Neutral hairline |
| `--ds-line-strong` | accent 72% + panel | Boundary of fields, buttons, chips |
| `--ds-focus` | `--accent-hi` (white in contrast) | Focus ring |

## Type and prose

- Display: **Barlow Semi Condensed** (`--font-head`); body: **Inter** (`--font-sans`).
- `.t-h1/.t-page`: `clamp(44px, 5.6vw, 74px)`, `.t-h2`: `clamp(30px, 3.4vw, 46px)`,
  `.t-h3`: `clamp(21px, 1.5vw, 25px)`; body 16px, lead 19–22px. Headings are ink and bold,
  body copy is `--ds-ink-2`.
- Meaningful words in prose (applied by `rich()` in `src/components/ui/Rich.tsx`):
  - **battery / batteries** → `.rd-key` (accent colour, bold).
  - **symptom words** (`clicking`, `grinding`, `whining`, `squealing`, `squeaking`,
    `rubbing`, `ticking`, `rattling`, `knocking`, `creaking`, `buzzing`) → `.rd-sym`
    (one shared solid 1.5px accent underline).
  - **glossary terms** → `.rd-gl-term` (dotted accent underline, help cursor). Distinct
    from symptom underlines and from italic emphasis (`.rd-em`).
- Glossary definitions: `src/data/glossary.ts`; `Glossary.tsx` renders a portalled bubble
  that opens on hover, keyboard focus and tap, and closes on Escape or outside press.
  PAS reads: “Pedal assist: the motor helps while you pedal.”

## Shape, depth, motion

- Cards / panels: `--ds-r-card: 16px`. Inputs: `--ds-r-sm: 12px`. Buttons, chips, tabs:
  pill (`--ds-r-pill: 999px`).
- Shadow: `--ds-shadow`. Glow: `--ds-glow` (accent ring + soft bloom, derived from tokens).
- Motion tokens: `--ds-dur-1` 120ms, `--ds-dur-2` 220ms, `--ds-dur-3` 420ms,
  `--ds-dur-4` 700ms; easings `--ds-ease-out`, `--ds-ease-spring`, `--ds-ease-tilt`,
  `--ds-ease-slide`.
- Reduced motion (`prefers-reduced-motion: reduce`, `data-motion="off"`, `data-motion="calm"`)
  turns off transforms, loops and 3D animation; controls still work and show static results.

## State is never colour alone

- Selected picks and swatches grow a tick (`::before` / `::after`).
- Recommended bento and filter chips show a tick on the active item.
- `.warn-box` keeps a 4px edge and a round warning glyph before the text.
- Confidence rings print the percentage as text inside the ring; weak matches show a word
  label instead of a percentage.

## Quality and performance

- `quality: "high" | "low"` preference (Settings → Quality). Low halves pixel ratio and
  particle counts, and skips non-essential 3D.
- All Three.js scenes are dynamically imported, pause when off-screen or hidden, and
  render one static frame under reduced motion.
- 3D assets are procedural (no downloads) and use `three` (already a dependency).
