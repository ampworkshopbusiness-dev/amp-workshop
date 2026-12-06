# Amp Workshop — agent instructions

A one-person mobile e-bike repair site: React 19, Vite 8, TypeScript, Tailwind 4, Cloudflare Pages +
Functions + KV. The owner is a bike technician, not a developer — write a pull request they can read.

Deeper guidance is owned elsewhere: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for the branch and PR
flow, [docs/CONTENT-GUIDE.md](docs/CONTENT-GUIDE.md) for content and images,
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for endpoints and secrets.

## Never

- `npm run deploy`, `npm run deploy:watch`, or `wrangler pages deploy`. Publishing is the owner's call.
- `main`. Branch, push, open a pull request; the owner reviews the diff on a phone.
- Reading, printing, or pasting `.dev.vars`, `.env*`, or any `DEV_` secret. `DEV_PASSCODE` has no
  built-in fallback by design — do not add one back.
- Inventing a price, spec, torque, or part. Numbers in `src/data` are dated public-listing estimates and
  say so; if you cannot source one, leave the field alone and say so in the PR body.
- `pnpm install` / `yarn`. npm owns `package-lock.json`.

## Commands

```
npm ci
npm run typecheck && npm run content:check && npm run builds:check && npm run build
```

All four must pass. There is no test runner — those gates and a running browser are the whole
verification story. `builds:check` takes ~4s and is the only thing that catches a NaN in the build lab.

- Data or copy change: `npm run content:check` is the fast focused gate.
- Build lab or physics: `npm run builds:check`.
- `npm run dev` alone has no `/api/*` — it proxies to `:8788`. Run `npm run serve` beside it (it serves
  `dist`, so build first), and `node scripts/local-session.mjs` to unlock `/dev` locally. Delete the two
  `dist/__dl.*` files it writes afterwards.
- `npm run preview` then check **390px wide**. This site is read on a phone at a workbench. On the live
  host a bare path answers 308 to the trailing-slash URL — that is Pages, not a broken route.

## Traps

- **The KV overlay outranks the bundle.** A merged copy change can deploy and still be invisible. The
  fix is `npm run bake` (folds published patches into `src/data`, refuses ambiguity) followed by the
  owner emptying the overlay in `/dev`. A contribution must never write to KV.
- **Physics lives in `src/lib/speedModel.ts` and nowhere else.** `buildModel.ts` only chooses inputs.
  A second model makes the speed lab and the build lab disagree about one bike.
- **Visible strings live in `src/data`.** A literal typed into JSX cannot be edited from a phone. A leaf
  must be registered in `src/data/content.ts` to be editable at all, and the panel edits an existing
  entry — it can never add one, so a new list needs its own content root.
- **`BuildIssue` carries `kind` + `numbers`, never sentences.** Wording belongs in
  `copy.labs.build.panel.issues`. A new warning kind must also be added to `FIGURE_KEYS` in
  `scripts/check-builds.mjs`, which fails on purpose when it is missing.
- **Scenes are hand-written SVG** in `src/components/anim/`, SMIL-driven so reduced-motion works
  (`Scene.tsx` explains why not CSS). No animation library, no Lottie. The one exception is the home
  hero's bodywork, which paints `public/img/hero-bike.png` through a mask — rebuild that asset with
  `npm run hero:art` from `scripts/fixtures/hero-source.png` instead of editing the PNG. Its wheels
  are still drawn, because the picture's own tyres cannot spin. Register the key in
  `ANIMATION_KEYS` (`src/data/types.ts`) and in `Scene.tsx` — the typed registry fails the build on a
  missing component, which is the point.
- **Drawing conventions the owner has corrected repeatedly:** limb length is constant across every frame
  (`workshop.tsx:45`), a hand is one flat mass and never individual fingers (`throttle.tsx:113`).
- **Card order is deliberate:** a scene sits below the words that name it — except the lab boxes, which
  put the animation first on purpose. Do not "harmonise" them back.
- `functions/` runs on Workers, not Node: no Node builtins. `npm run typecheck` covers it.
- New routes must be added to `src/config/pages.ts` or they are not pre-rendered and crawl badly.
- American spelling is house style. AI images are `kind: "illustrative"` and never `photo`.

## Definition of done

Four gates pass, the flow actually works at 390px, and the diff is no bigger than the ask. If you could
not open a browser, say "not visually verified" — never claim pixels you did not see. When a command in
this file stops working, fix this file in the same change.
