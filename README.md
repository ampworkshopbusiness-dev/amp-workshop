# Amp Workshop

Interactive e-bike troubleshooting. Describe the symptom, follow guided checks in the order that
actually narrows things down, get the ranked cause with the mechanism explained and the parts that
fit the repair.

Stack: Vite + React 19 + TypeScript + Tailwind 4, hosted on Cloudflare Pages. The diagnostic content
is typed TypeScript and the ranking engine runs client-side, so the site works with no server at all;
on top of that, eight small Pages Functions (one KV namespace) serve the published content overlay,
uploaded photos, the task queue, saved customer bikes, the reader inbox, reader suggestions for the
site and the panel's session that `/dev` needs.

```bash
npm install
npm run dev
```

## What's here

| Route | Purpose |
| --- | --- |
| `/` | Landing: brand band, who runs the shop, the coverage block (road map, 30-mile ring, ZIP lookup, tap-to-measure), categories, how the method differs, lead capture, suggestion box |
| `/diagnose` | The wizard. Symptom picker → guided checks → ranked causes → fix + parts |
| `/library` | Every authored symptom path, grouped by system |
| `/guide/:slug` | Long-form version of each path - the SEO surface |
| `/service` | Repair-service bands, process, FAQ, inquiry form |
| `/labs` | The experimental benches, each badged for what it is: the controller-limit teaching model, the hypothetical speed model, tire size, gear ratio |
| `/passes` | Free vs paid tiers, honest status of the paywall |
| `/dev` | Editing panel (passcode-gated, kept out of the nav, the sitemap and the pre-render) |

### The engine

`src/engine/diagnose.ts`. Answers apply integer evidence weights to candidate causes, weights
accumulate against each cause's prior, then normalise into a confidence figure. Questions get pruned
once they can no longer change the ranking, so the flow doesn't ask about brake contamination to
finish a battery diagnosis. One dangerous answer per symptom can hard-stop the flow rather than
continuing to rank - a swollen pack or a loose caliper bolt is not a "62% likely" conversation.

Diagnosis state lives in the URL (`/diagnose?s=range-collapse&a=q-rest-vs-load:instant-collapse`), so
a result is shareable and reload-safe.

### The content model

`src/data/symptoms/*.ts`, typed by `src/data/types.ts`. Adding a fault path means appending an object;
no component changes. See [docs/CONTENT-GUIDE.md](docs/CONTENT-GUIDE.md).

`validateContent()` runs on `/diagnose` in dev and reports evidence ids that point at nonexistent
causes, unreachable causes, duplicate ids, and unknown animation keys - the silent failure modes of a
data-driven diagnostic.

### Editing the live site without a deploy

`/dev` opens with a passcode and edits the site's own text, prices and photos from a phone. Changes are
staged against the loaded content graph, published to a KV namespace as a patch document of dotted leaf
paths (`site.service.hourlyRateUsd`, `symptoms.2.causes.0.explanation`), and read back by every visitor's
boot - the bundle stays the fallback whenever the store is empty or unreachable.

### Editing the page itself

With the panel unlocked, a bar appears on every page: **Edit this page**, then tap any text on the
page to change it, the way a document is edited in a document editor.

- Tap a heading, a label or a price and the caret goes into the text where it sits.
- Tap a piece of a longer paragraph and the whole field opens in a small editor, so the rest of the
  paragraph survives.
- If the same words could belong to more than one field, the editor asks which one you meant rather
  than guessing.
- Edits are **staged**, not published. The bar counts them, **Undo** reverses them, and **Publish to
  main site** writes the patch document to KV. Until you publish, a visitor sees nothing.
- The editor is only in the bundle as a separate lazy chunk, and only mounts for an unlocked session.

Reads are public. Writes need a session: `/dev` posts the passcode to `/api/session`, which checks it against
the `DEV_PASSCODE` secret on the server - behind a Turnstile bot check and a per-address attempt limit - and
answers with a 12-hour `HttpOnly`, `SameSite=Strict` cookie scoped to `/api`. There is **no built-in
passcode**: with that secret unset the endpoint refuses every sign-in, so a deployment that never set one has
an editing screen that cannot be opened. The browser holds the cookie and
nothing else; `DEV_TOKEN`, which signs it, never ships in client code, and no credential is readable from
devtools. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the endpoints, the secrets and what each guard
covers.

The **Handoff** tab in `/dev` builds a current contributor brief - business facts, routes, the content
graph, the lab envelope, preference defaults, storage keys, standing rules and the open owner decisions -
assembled from the running bundle, so it can be handed to another assistant or developer without going
stale.

Contributions themselves go through git: a branch, a pull request, and an approval from the owner before
`main` changes. [`AGENTS.md`](AGENTS.md) in the project root is the short operating brief a coding agent
reads first - the gates, the traps, and the commands it must never run.
[docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) is the step-by-step for setting that up, for
working from a second machine, and for reviewing a diff on a phone. `npm run bake` is the bridge back to
the code: it folds the published KV overlay into `src/data`, because an edit that only lives in KV
silently outranks whatever a contributor merges.

### Reader suggestions

The home page ends with a box where a reader can say what to change - a wrong price, a missing bike, a
step that read badly. It is submit-only: the suggestion goes to KV and appears in the **Suggestions** tab
of `/dev`, and nowhere else. Nothing is published, threaded back or emailed automatically, and the reader
can leave their address if they want a reply. The public POST is guarded like the customer record - a
honeypot field, a Turnstile token once the secret is set, and eight submissions per address per hour -
while reading, changing the status and deleting stay behind the panel session.

### Animations

Hand-written SVG scenes (`src/components/anim/`), keyed by `AnimationKey` and driven by a `fault`
prop that highlights the specific failure - the weak cell group, the chafed phase lead, the air in the
brake line. No Lottie files, no image assets, ~zero payload cost, and they respect
`prefers-reduced-motion`.

## Revenue paths

Affiliate parts links (disclosed, single `affiliateUrl()` chokepoint), repair-service lead capture
(pre-triaged with the symptom and leading suspect), and paid teardown guides. The last one is
**scaffolded but intentionally non-functional** - the client-side gate is a placeholder. Read
[docs/MONETISATION.md](docs/MONETISATION.md) before charging anyone.

## Before launch

- Replace the `site` object in `src/data/categories.ts` (brand, contact, service area, affiliate tag).
- Point `VITE_LEAD_ENDPOINT` at a real form handler or CRM.
- Set a real `VITE_SITE_URL`, rebuild, and confirm a guide URL returns its content in raw HTML
  (`curl | grep '<h1'`) - `npm run build` pre-renders every route in `src/config/pages.ts`.
- Review the seed content against your own bench data. Numbers, torques, and cost bands are
  placeholders written for structure, not authority.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server only - `/api/*` is proxied to `localhost:8788`, so run `npm run serve` alongside it or the panel can edit, preview and undo but has nothing to publish to. |
| `npm run build` | Typecheck, bundle, pre-render every route, write `sitemap.xml` + `robots.txt`. |
| `npm run serve` | `wrangler pages dev dist` - the built site *with* the functions and local KV. |
| `npm run deploy` | Build with the production origin and push `dist` to Pages. |
| `npm run deploy:watch` | Publish on every save: watches `src/`, `public/` and the build scripts, and after each change runs the full build and uploads it. A failed build is never uploaded - the live site stays on the last good build. |
| `npm run content:check` | Validate the whole corpus from the command line. |
| `npm run builds:check` | Walk every build-lab combination and fail on a NaN or a warning that should have fired. |
| `npm run typecheck` | `tsc -b` across the app, the build scripts and `functions/`. |

## Known gaps

- Content depth is uneven across categories; battery paths are the most complete.
- No tests yet on the engine's pruning behavior.
- No analytics, so affiliate conversion is currently unmeasurable.
- Cost estimates are US-centric and unpinned to actual parts prices.
