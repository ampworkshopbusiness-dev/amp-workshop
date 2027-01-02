# Amp Workshop — agent instructions

A one-person mobile e-bike repair site: React 19, Vite 8, TypeScript, Tailwind 4, Cloudflare Pages +
Functions + KV. The owner is a bike technician, not a developer — write a pull request they can read.

Deeper guidance is owned elsewhere: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for the branch and PR
flow, [docs/CONTENT-GUIDE.md](docs/CONTENT-GUIDE.md) for content and images,
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for endpoints and secrets.

## Never

- Committing straight onto `main`, or merging a PR whose gates have not been seen to pass. Branch, push,
  open the pull request, merge it once the four gates and a 390px browser pass are green — then ship it,
  see **Ship** below. (Publishing was handed to the agent by the owner on 2026-12-07.)
- Two `npm run deploy` runs in flight at once. Check `ps -eo command | grep -i "pages deploy"` first; a
  collision leaves the alias serving HTML where a JS module belongs, so the site loads with zero
  hydration while every page still returns 200.
- Reading, printing, or pasting `.dev.vars`, `.env*`, or any `DEV_` secret. `DEV_PASSCODE` has no
  built-in fallback by design — do not add one back.
- Inventing a price, spec, torque, or part. Numbers in `src/data` are dated public-listing estimates and
  say so; if you cannot source one, leave the field alone and say so in the PR body.
- `pnpm install` / `yarn`. npm owns `package-lock.json`.

## Voice

The owner is a student who runs the shop alone and rides to customers on a motorcycle with a toolbag. Home base is Cupertino,
with frequent visits to Santa Cruz and Redwood City. Site text is first person ("I", never "we" or "us"), short and plain.
Say the thing directly: no dash joining two sentences, no "not just X but Y", no closing line that repeats the point.
Customer reviews stay word for word.

## Commands

```
npm ci
npm run typecheck && npm run content:check && npm run builds:check && npm run build
```

All four must pass. There is no test runner — those gates and a running browser are the whole
verification story. `builds:check` takes ~45s (it re-runs the physics sweep and every named part, so it
grows with the tables) and is the only thing that catches a NaN in the build lab.

- Data or copy change: `npm run content:check` is the fast focused gate.
- Build lab or physics: `npm run builds:check`.
- `npm run dev` alone has no `/api/*` — it proxies to `:8788`. Run `npm run serve` beside it (it serves
  `dist`, so build first), and `node scripts/local-session.mjs` to unlock `/dev` locally. Delete the two
  `dist/__dl.*` files it writes afterwards.
- `npm run preview` then check **390px wide**. This site is read on a phone at a workbench. On the live
  host a bare path answers 308 to the trailing-slash URL — that is Pages, not a broken route.

## Ship

Merging `main` is what the owner reads as "shipped", so publish immediately after the merge — do not wait
to be asked. `npm run deploy` builds with `VITE_SITE_URL` set and uploads `dist`; run it from a checkout
of merged `main`, never from a feature branch.

- Prove the live host, not the upload. Fetch `https://ampworkshop.org/<page>/` and the per-deployment
  hostname the deploy prints, and confirm both show the change.
- Then fetch one `/assets/index-*.js` and check `content_type` is `application/javascript`. A `text/html`
  answer means the alias is serving a module as a page — the site looks fine and never hydrates.
- Nothing to publish for a docs-only merge. Say "no deploy needed" instead of churning a build.
- `npm run deploy:watch` is for a machine somebody is sitting at. Leave it to the owner.

## Traps

- **The KV overlay outranks the bundle.** A merged copy change can deploy and still be invisible. The
  fix is `npm run bake` (folds published patches into `src/data`, refuses ambiguity) followed by the
  owner emptying the overlay in `/dev`. A contribution must never write to KV.
- **Physics lives in `src/lib/speedModel.ts` and nowhere else.** `buildModel.ts` chooses the inputs and
  `src/lib/setup.ts` adjusts them for the tune and the mods. A second model makes the speed lab, the build
  lab and the ride disagree about one bike. Tune is settings only, Mods is hardware, and neither may push a
  controller past its rating.
- **EXP is added up, never stored.** `src/config/progress.ts` works out levels and badges from `RideStats` and what is
  unlocked, so a new source of EXP must be a number that only grows. `scripts/ride/check_progress.ts` checks it.
- **Gear score is the bike as it stands** (`src/lib/buildScore.ts`, from `rideSpec`). `src/lib/gear.ts` is hardware points: what was
  collected, which only grows and feeds EXP and one badge. Never show hardware points as gear score. Looks count in neither.
- **Visible strings live in `src/data`.** A literal typed into JSX cannot be edited from a phone. A leaf
  must be registered in `src/data/content.ts` to be editable at all, and the panel edits an existing
  entry — it can never add one, so a new list needs its own content root.
- **`BuildIssue` carries `kind` + `numbers`, never sentences.** Wording belongs in
  `copy.labs.build.panel.issues`. A new warning kind must also be
  added to `FIGURE_KEYS` in `scripts/check-builds.mjs`, which fails on purpose when it is missing.
- **Fault scenes are 3D** in `src/components/diorama/fault.ts` (`bench.ts` holds the cutaway parts). Register a new
  key in `ANIMATION_KEYS` (`src/data/types.ts`) and caption it in `copy.scenes`; the typed caption list fails the
  build on a missing one.
- **Danger and shop questions are read before faults** in `src/engine/intent.ts`. When a real one slips through, add it to
  `scripts/fixtures/customer-questions.json` first, then fix the pattern.
- **Search changes are scored.** `npm run diagnosis:check` runs real rider phrasings through the search and fails when
  the right guide comes up less often. Never tune against the `unseen` set.
- **A ride sends nothing big to the graphics card once it has started.** Re-sending lists of roads or trees as the bike moves
  is felt as stutter, and so is a material first seen mid-ride: the loading screen draws everything once (`RideYourSetup.tsx`).
  An effect that starts with none of something is not drawn there, so give it one, or a shape, before loading ends.
  Test notes go through `testNotes`, never `host.dataset`, which restyles the whole page every frame.
  Write on the ride display with `say`, `flag` and `showIf` (`src/ride/hud.ts`), never `textContent`: the `:has()` style
  rules make a swapped number restyle the whole page. Never build a bike mid-ride; hide it and keep it.
  One material used by both a single mesh and an `InstancedMesh` is set up again every frame; `src/ride/steady.ts` sorts out the shadows, the rest is yours.
- **Numbers that change while riding never go in `useState` in `RideYourSetup.tsx`.** That redraws the whole screen and is felt as lag.
  Put them in a `createNow` and show them with `<Now>` (`src/ride/now.tsx`). A bike that joins mid-ride is built a little each frame (`Pace` in `npcBikes.ts`).
- **Sound stops when nobody is looking** (`src/lib/away.ts`). Any new `AudioContext` has to listen to it.
- **A room shows everyone one world.** The host's page runs the streets and sends them (`share` / `follow` on the world, `tellPlace` in
  `src/ride/live.ts`); a hit is sent as a deed (`tellDeed`) and done again on the other pages. Anything new that moves or breaks on a
  map needs both, and must run off `clock()`, not `elapsed`. Pickups stay each rider's own. Try it with
  `npx wrangler dev --config rooms/wrangler.toml --port 8790` beside `npm run serve`.
- **On foot is always first person** (`src/ride/walker.ts`), because there is no rider model to show. Can't crash mode (`god`) never throws the
  rider: the bike slides, and only the button gets them off. Off the bike is not a crash: `aroundMe` keeps the rain, sky and sounds going.
- **What you can stand, climb or sit on comes from the map**: `roofAt`, `collides` and `seatsNear` on the world. A new bench goes in `seatsNear`, or
  the dot never lights it. `waterAt` must be the water as it is drawn (`up` in `src/ride/drag/waves.ts`), or a swimmer sees through the sea.
- **A mesh you move by hand needs `frustumCulled = false`**, or `src/ride/detail.ts` takes it for scenery and hides it.
- **The coast is closed at both ends** by a river and a cliff (`src/ride/drag/river.ts`). The only way past is to swim. Trees there are one
  stretch laid again and again, so a new building beside the road needs clear ground (`CLEAR` in `src/ride/drag/land.ts`).
  Inland both the coast and the mountain end in rock walls (`WALL` in `land.ts`, `rim` in `src/ride/mountain/layout.ts`). Footpaths go between them.
- **The city ends in hills and cliffs** (`src/ride/city/hills.ts`), with no fence. Its heights are read off the same squares that `freeRoam.ts` draws;
  change one and the bike sinks. Deer, squirrels and birds (`src/ride/wildlife.ts`) are moved about from a fixed set, so never add one mid-ride.
- **Free ride always has a little traffic** on the city, the mountain and the coast (`src/ride/drag/traffic.ts`). A drag race clears the coast road first.
- **The owner's console** (`src/ride/console.ts`, `/` in a ride) opens only with the dev password. Gifts to other riders go through `PUT /api/room`, never
  from page to page, and what can be given is in `src/ride/gifts.ts` and `cleanGift`. A gifted membership (`functions/gifts.ts`) is a date on a Google account:
  it opens guides and looks, has no discount, and never touches Stripe or the stamp card. Anything new that draws in a ride gets a `userData.cost` so `/debug` can name it.
- **Each detail level has a frame goal** (`FPS_GOALS` in `src/ride/detail.ts`): 150 low, 120 medium, 90 high, 60 ultra.
- **Slow pictures never slow the bike.** `tick` rides lost time in steps of 50 ms and draws the last one, so every change in `frame` goes by `dt`.
- **Card order is deliberate:** a scene sits below the words that name it — except the lab boxes, which
  put the animation first on purpose. Do not "harmonise" them back.
- **A new lab is wired in five places and only one of them is checked.** `LABS` in `LabTabs.tsx` defines
  `LabId`, and `LAB_SHOP: Record<LabId, …>` in `Labs.tsx` is the only typed one, so it is the only missing
  entry the compiler can see. `PANELS` and `PREVIEWS` are `Record<string, …>`, and `PREVIEWS[l.id].animation`
  is read unguarded (`Labs.tsx:290`) — a missing key there is a blank page, not a build error.
  `MAX_LABS` in `functions/api/customer.ts` is a bare number: raise it with the count, or a saved experiment
  list quietly loses the newest lab.
- `functions/` runs on Workers, not Node: no Node builtins. `npm run typecheck` covers it.
- **The garage's hover pictures are shots of the 3D bike**, in `public/img/peeks`. After changing the bike or adding a
  finish listed in `src/data/peeks.ts`, run `npm run peeks`; `content:check` fails when one is missing. A new piece of the
  bike also needs a line in `src/components/labs/bikeSpots.ts`, or a double-tap on it opens the wrong setting.
- New routes must be added to `src/config/pages.ts` or they are not pre-rendered and crawl badly.
- American spelling is house style. AI images are `kind: "illustrative"` and never `photo`.

## Definition of done

Four gates pass, the flow actually works at 390px, the diff is no bigger than the ask, and the change is
merged and live — with the live host fetched afterwards to prove it, or a sentence saying why no publish was
needed. If you could not open a browser, say "not visually verified" — never claim pixels you did not see.
When a command in this file stops working, fix this file in the same change.
