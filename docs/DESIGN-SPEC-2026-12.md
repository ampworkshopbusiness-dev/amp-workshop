# Design spec — 2026-12 revamp (branch `ui-revamp-2026-12`)

Amp Workshop is a one-mechanic mobile e-bike shop. The site is a **printed work order**, not a SaaS
landing page: paper-black surfaces, square ink corners, condensed uppercase labels, monospaced
measurements, eight symptom hues that are a paint chart and not decoration. The owner chose the
palette and kept it through the last revamp. **The palette is locked.** This pass changes layout,
type, rhythm, depth, colour *use*, states and motion — and it must survive a phone.

## Locked (do not change values, do not rename selectors)

- Surfaces: `--bg #05090b`, `--well-deep`, `--well`, `--panel`, `--panel-2`, `--raise`, `--map-land`.
  Light theme: `--bg #f2f6f7`, `--panel #ffffff`.
- Accent: `--accent` / `--volt #34d399` and its `color-mix` family (`--volt-hi/-lo/-soft`, `--on-volt`).
- Signal + tone hues: `--warn`, `--danger`, `--green`, `--info`, `--rose`, `--cyan`, `--violet`,
  `--fluid`. These are data codes (`src/data/categories.ts`), so they stay distinguishable.
- Type faces: `--font-head` Barlow Semi Condensed, `--font-sans` Inter, `--font-mono` JetBrains Mono.
- Ink ramp: `--text`, `--text-2`, `--muted`, `--muted-2`, `--muted-3` (labels/diagram only).
- Edges: `--line-soft` hairline, `--line` box, `--line-strong` anything actionable. `--radius: 3px`,
  `--radius-round` only for the person badge and progress bar.
- Shadows: flat offsets in `--shade` / `--well-deep`. Ink on paper, never coloured bloom.
- Existing selectors: `.stack .panel .card-* .t-kicker .t-h1 .t-h2 .t-meta .btn .btn-primary
  .btn-ghost .field .chip .tab .amp-*`. Add to them; never remove or rename one another agent uses.

## Allowed and wanted

- New **additive** tokens: deeper surface step, `--sp-*` rhythm, gradient stops built only from the
  locked tokens via `color-mix`, `--ease-*` and `--dur-*` motion tokens, focus/selection tokens.
- Stronger type contrast: bigger display, smaller disciplined meta, a real measure (max ~68ch for
  prose), tighter section rhythm, one hairline system instead of many box styles.
- Gradients and depth *inside* the palette: ink-weight washes, edge rules, a tone used as a signal,
  layered paper. Restraint beats density — one idea per section.
- Motion: purposeful, interruptible, composite-only (`transform`/`opacity`), 24fps+, guarded by
  `prefers-reduced-motion`, never hiding content that has not yet appeared.

## Banned (these are the AI tells this site already had to remove)

`backdrop-filter` / glass, `filter: blur` glows behind content, radial hero blobs, `background-clip:
text` on headlines, new hue families (no indigo/violet marketing gradient), sparkle or emoji icons,
cream or sand backgrounds, serif display faces, three icon+title+sentence cards in a row, numbered
`01 / 02` decoration, countdowns or fake scarcity, invented stats, dither or noise over body copy,
an italic accent word in a headline, `outline: none` without a `:focus-visible` replacement.

## Craft floor — every agent enforces this on their own surface

- No horizontal overflow at 360, 390, 768 and 1280. A grid container needs explicit tracks
  (`minmax(0, 1fr)`), or content min-width will blow the page out.
- Full-height sections in `svh`/`dvh`, never `100vh`.
- Inputs compute to ≥16px font (iOS zooms below that and stays zoomed). Tap targets ≥44px for
  anything a rider acts on.
- Body text ≥14px; no text under 12px. Every ink/surface pair used for real text ≥4.5:1.
- `img`: `alt`, `loading="lazy"`, `decoding="async"`, reserved box via `width`/`height` or
  `aspect-ratio`.
- Keyboard: visible focus, Escape and focus return on dialogs. No `autoFocus` on page load.
- Copy is the owner's voice: plain, specific, no marketing fog, no em-dash lists. **Do not invent a
  number, review, price, or claim.** Do not edit values in `src/data/copy.ts` or `categories.ts`.
- No new dependency, no framework change, no Tailwind — this repo is hand-written CSS + tokens.

## Out of scope — do not touch these files

`functions/**`, `src/components/money/PlanCards.tsx`, `src/components/money/LeadForm.tsx`,
`src/components/money/StampCard.tsx`, `src/pages/Passes.tsx`, `src/pages/Account.tsx`,
`src/pages/Dev.tsx`, `src/dev/**`, `src/engine/**`, `src/lib/{customer,membership,tuneModel,
buildModel,speedModel,captcha}.ts`, `src/data/**`, `src/main.tsx`, `index.html`.

The booking paths (tier cards, lead form, loyalty card) stay byte-identical while the conversion bugs
in them are fixed separately.

## Working rules for the swarm

1. Edit **only** the files assigned to you. Another agent owns every other file.
2. If you need new CSS, put it in a new file `src/styles/<your-surface>.css` and say so in your
   report — the orchestrator wires the import into `src/main.tsx`. Never edit `src/index.css` unless
   it is your assignment.
3. Do not run `git`, `npm run build`, or a dev server. Do not deploy. The orchestrator builds,
   screenshots at 390 and 1280, reconciles collisions, and the owner approves before anything ships.
4. Keep props, state, routing and data flow behaviourally identical unless your assignment says
   otherwise. Visual pass, not a refactor.
