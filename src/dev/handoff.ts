import { categories, coverage, site, symptoms } from "../data";
import { ROAD_FACTOR, TRAVEL_MILES_PER_USD } from "../data/geo";
import { content, imageSlots, leafPages, listLeaves, STRUCTURAL_KEYS, type Patches } from "../data/content";
import { ACCENTS, DEFAULTS, LANGS, MOTIONS, STORAGE_KEY, THEMES } from "../lib/prefs";
import { SETUP_LIMITS } from "../lib/speedModel";
import { HIDDEN_PATHS, ROUTE_DEFS, STATIC_PATHS } from "../routes";
import { STORE_KEYS, type Task } from "./store";

/**
 * A contributor brief assembled from the running bundle rather than retyped.
 *
 * The point of generating this in the panel is that another assistant gets the
 * numbers the code actually holds - leaf counts, route list, slider envelope,
 * brand list, preference defaults - so a handoff written months ago can't send
 * someone off to "fix" a value that has since changed. Anything curated rather
 * than derived (the rules, the open decisions) is labelled as such, and the
 * deploy token and the session cookie are never read into the document.
 */

/** Owner judgement calls, not facts about the code. Kept here so the panel shows the same list. */
const OPEN_DECISIONS = [
  "After a redeploy, re-check each endpoint from the live origin (`curl -H 'accept: application/json' https://…/api/customer`) - a function missing from the build answers with the app shell, not a 404.",
  "The built-in panel passcode is gone: `/api/session` now refuses every sign-in unless the",
  "site's `DEV_PASSCODE` secret is set, so an unconfigured deployment has an editing screen that",
  "cannot be opened rather than a shared default anyone can guess. Set that secret before the",
  "next deploy if you want to keep using `/dev` - and remember the passcode stays out of chat.",
  "Set the `DEV_TOKEN` Pages secret - it is both the session signing key and the header fallback, so without it every write, including the Customers tab, answers 503.",
  "Turnstile is only half wired until `TURNSTILE_SECRET_KEY` and `VITE_TURNSTILE_SITE_KEY` are both set; the endpoints say which state they are in rather than assuming.",
  "Decide `VITE_LEAD_ENDPOINT` (the lead form's destination) and whether leads go to email, a CRM, or the KV inbox.",
  "Set `VITE_SITE_URL` for the final origin, then rebuild - the sitemap and robots are skipped while it is empty.",
  "History has started on `main`, the repository is pushed with `main` protected, and `npm run bake` has",
  "folded the published KV edits into `src/data`. Still the owner's calls: make the fine-grained token to",
  "hand out, and empty the overlay once the live site looks identical to the baked code - until then the",
  "two hold the same words twice. Note the panel cannot do that emptying today: the",
  "Currently-published list at the bottom of `/dev` is read-only, and clearing it needs a PUT of an empty",
  "patch document, which no button calls yet.",
  "Decide whether the paywall stays honest-closed (nobody has been paid) or goes live with a real processor.",
  "Add bench-verified numbers wherever the content still says a figure needs confirming.",
];

const RULES = [
  "Never invent a business fact. Prices, hours, service radius, contact details, part numbers, torque figures, error-code tables and default settings come from the owner - not from a plausible-looking number. If a value is a model's assumption, the UI has to say so.",
  "The labs are teaching tools. The Lab keeps its notes on what the model leaves out, and fuse, wire and connector sizing always defers to manufacturer ratings rather than to a slider.",
  "Traffic is overwhelmingly mobile and mostly one-handed on a phone. Hover-only interaction is unacceptable; every control needs a tap path and a visible focus ring.",
  "Plain language. This site explains fault mechanisms to riders who do not know what a FET is. Short sentences, and any technical term either avoided or explained where it stands alone.",
  "No copyrighted photography embedded, and no AI-generated image ever presented as a real screenshot or a real bench photo. The image license field on each asset records the provenance - keep it truthful. Brand logos are the same problem in a different shape: the slots under `site.brands[].logo` are empty on purpose, nothing renders a logo until the owner supplies one sourced from that brand's own press or dealer kit, and the brands are named in prose rather than as a logo band.",
  "The animation and audio layers are hand-rolled on purpose. Adding a dependency needs the owner's agreement.",
  "Hosting is Cloudflare Pages (`*.pages.dev` for now). Do not move the project to another host or a different publishing tool without being asked.",
  "Secrets never enter the bundle, the handoff document, or a chat window. `DEV_TOKEN` and `DEV_PASSCODE` live in the Cloudflare dashboard, `.dev.vars` is gitignored, and nothing in `src/` may read or store either one - the panel authenticates with the httpOnly cookie `/api/session` sets.",
  "Report honestly what was actually run. A layout seen in the DOM is not a screenshot; a typecheck is not a test on a phone; nothing here has been verified on real hardware.",
];

const SCRIPTS = [
  ["npm run dev", "Vite dev server only. `/api/*` is proxied to `http://localhost:8788`, so the panel only works when `npm run serve` is running alongside it - without that, Vite answers `/api/*` with the app shell (200, HTML) and the panel edits and undoes but cannot publish."],
  ["npm run build", "`tsc -b`, bundle, pre-render every route, then write sitemap + robots."],
  ["npm run content:check", "Validates the whole symptom corpus from the command line."],
  ["npm run bake", "Reads the published overlay off the live site and writes each leaf into the `src/data` module that already holds it, then runs the three checks. Anything ambiguous is refused and printed, never guessed; the values it replaced are kept in `docs/bake-report.json`."],
  ["npm run typecheck", "`tsc -b --noEmit` across the app, the build scripts and functions/."],
  ["npm run serve", "`wrangler pages dev dist` - the built site with the functions and local KV, so `/api/*` really works."],
  ["npm run deploy", "Builds with the production origin and pushes `dist` to Pages."],
  ["node scripts/local-session.mjs", "Mints a dev session from `.dev.vars` and writes `dist/__dl.html` and `dist/__dl.js`. Load `/__dl.html` on the local server to unlock the panel. The token stays inside the process; delete the two files afterwards."],
];

function n(value: number): string {
  return value.toLocaleString("en-US");
}

function row(label: string, value: string): string {
  return `- **${label}:** ${value}`;
}

export interface HandoffInput {
  rev: number;
  published: Patches;
  draft: Patches;
  tasks: Task[];
  origin: string;
  queueReached: boolean;
  /** Where the repository lives, when a repository has been created. */
  repoUrl?: string;
  /** The patch dump is long; the panel offers to leave it out. */
  includePatches: boolean;
}

export function buildHandoff(input: HandoffInput): string {
  const leaves = listLeaves();
  const slots = imageSlots();
  const publishedEntries = Object.entries(input.published);
  const draftEntries = Object.entries(input.draft);
  const open = input.tasks.filter((t) => t.status === "open");
  const limitKeys = Object.keys(SETUP_LIMITS) as (keyof typeof SETUP_LIMITS)[];
  const L: string[] = [];
  const push = (...lines: string[]) => L.push(...lines);

  push(
    `# ${site.brand} - project handoff`,
    "",
    `Generated ${new Date().toISOString()} by the ${site.brand} editing panel at ${input.origin}.`,
    "",
    "Give this file to any assistant working on the repository. Counts, routes, prices, brands, the",
    "lab envelope and the preference defaults below are read out of the running bundle, so they are",
    "current as of the timestamp above. Rules and open decisions are the owner's standing instructions.",
    "Nothing here describes a test that has been run on hardware.",
    "",
    "## 1. What the project is",
    "",
    `${site.brand} - ${site.tagline}. A one-person mobile e-bike repair business publishing the`,
    "diagnostic knowledge behind it: a guided troubleshooter that asks narrowing questions, ranks the",
    "likely causes, explains the mechanism, and links the parts that fit.",
    "",
    "Three ways it makes money, in this order of maturity: repair-service lead capture (live), affiliate",
    "parts links (live, disclosed, single chokepoint), paid guides (scaffolded and honestly closed -",
    "no payment processor is wired, and nothing has been sold through it).",
    "",
    "## 2. How to contribute from another computer",
    "",
    input.repoUrl
      ? `The repository is ${input.repoUrl}. Everything below happens there, not in a zip.`
      : "The repository URL has not been recorded yet. Until it is, use the zip fallback at the end of this section.",
    "",
    "Do this on the other machine, or paste it to an AI helper as its whole setup:",
    "",
    "1. `git clone <repo url>` then `cd` into it and run `npm ci`, and read `AGENTS.md` in the project",
    "   root before touching anything - it carries the rules a helper breaks most often.",
    "2. `git switch -c <short-name-for-the-change>` - never work on `main`.",
    "3. Make the change. Copy lives in `src/data`, layout in `src/components` and `src/pages`.",
    "4. `npm run typecheck && npm run content:check && npm run builds:check && npm run build` - all",
    "   four must pass.",
    "5. `npm run preview`, then open `http://localhost:4173` at a phone width and actually use the",
    "   thing you changed. A passing typecheck is not evidence the page works.",
    "6. `git add -A && git commit`, then `git push -u origin <branch>`.",
    "7. Open a pull request on GitHub. The owner reviews and merges from a phone; `main` is protected,",
    "   so a merge needs their tap and nothing merges itself.",
    "",
    "Two rules that outlive any branch: never run `npm run deploy` from a contribution (only merged",
    "`main` gets deployed, by the owner), and never edit the published overlay in `/dev` to substitute",
    "for a code change - the overlay is the owner's quick-fix layer, and `npm run bake` folds it back.",
    "",
    "If a machine cannot reach GitHub at all: `npm run handoff` writes `handoff/` - this brief plus a",
    "copy of the source - and the folder can be carried over and committed from a machine that can.",
    "",
    "## 3. Business facts the copy must not contradict",
    "",
    row(
      "Rate",
      `$${site.service.hourlyRateUsd}/hr, plus a visit fee of $${site.service.calloutUsd} flat or the cost of the drive when that works out higher - the two never stack. Members pay that fee 10% lower on the monthly plan and 15% lower on yearly, and the discount touches the fee only - labour and parts bill as they always do. The fee pays for the drive the van makes, so it applies in ${site.service.dropoffTown} too: a ${site.service.dropoffTown} visit is not free, only a ${site.service.dropoffTown} drop-off is. The nights a bike sits are never billed. Drive maths: $1 per ${TRAVEL_MILES_PER_USD} miles driven, straight line stretched ${ROAD_FACTOR}x, counted round trip.`,
    ),
    row("Payment", site.service.payment),
    row("Coverage", `${site.service.radiusMiles} mile radius from ${site.service.from}`),
    row(
      "Drop-off point",
      `curbside in ${site.service.dropoffTown} - no shopfront. The address goes in the booking reply and is never published on a page. The site pushes it when a reader is within ${site.service.dropoffMiles} miles of the curb or past the ${site.service.radiusMiles} mile line, and merely mentions it otherwise; both numbers are settings.`,
    ),
    row("Named hotspots", site.service.hotspots.join(", ")),
    row("Availability", site.service.availability),
    row("Reply promise", site.service.replyPromise),
    row("Proof on record", `${site.service.clientsServed}+ clients, ${site.service.modelsWorkedOn}+ models`),
    row("Contact", site.contactEmail),
    row("Instagram", `@${site.instagram}`),
    row("Affiliate tag", site.affiliateTag),
    row("Hosting", "Cloudflare Pages - `npm run deploy` pushes `dist`"),
    row(
      "Brands listed",
      site.brands.map((b) => `${b.name} (${b.kind})`).join("; "),
    ),
    row(
      "Other vehicles taken on",
      `${site.otherVehicles.join(", ")} - the specialty stays e-bikes and electric dirt bikes, and the troubleshooter only covers e-bikes, so this list is bench scope rather than content scope. It renders through \`src/components/ui/AlsoVehicles.tsx\`.`,
    ),
    "",
    "The intake ask is always the same three things: bike model, the problem, and your ZIP code.",
    "",
    "## 4. Stack",
    "",
    "Vite + React 19 + TypeScript (strict, `noUnusedLocals`, `verbatimModuleSyntax` - so type-only",
    "imports need the `type` keyword) + Tailwind CSS 4 + react-router-dom 7. Versions come from",
    "`package.json`, which is the only dependency manifest.",
    "",
    "No animation library and no audio library: the scenes are hand-written SVG, the transitions are",
    "CSS keyframes, and every sound is synthesized in `src/lib/fx.ts`. Adding a dependency is an",
    "owner decision.",
    "",
    "## 5. Commands",
    "",
    ...SCRIPTS.map(([cmd, what]) => `- \`${cmd}\` - ${what}`),
    "",
    "## 6. Routes",
    "",
    "| Path | Page | Pre-rendered |",
    "| --- | --- | --- |",
    ...ROUTE_DEFS.map((r) => {
      const listed = STATIC_PATHS.includes(r.path);
      return `| \`${r.path}\` | ${r.page} | ${listed ? "yes" : r.hidden ? "no - hidden on purpose" : "no - parameterised or catch-all"} |`;
    }),
    "",
    `Pre-rendered and listed: ${STATIC_PATHS.map((p) => `\`${p}\``).join(", ")} - plus one guide page per symptom (${coverage.symptoms}), so ${STATIC_PATHS.length + coverage.symptoms} files from this data.`,
    `Hidden on purpose: ${HIDDEN_PATHS.map((p) => `\`${p}\``).join(", ")} - reachable, but out of the nav, the sitemap and the pre-render. \`*\` renders the not-found page client-side.`,
    "",
    "Every route, its title and its description come from one registry: `src/routes.tsx` and `src/config/pages.ts`, which both the router and the pre-render loop read.",
    "",
    "## 7. The content graph and how live editing works",
    "",
    row("Editable text leaves", `${n(leaves.length)} discovered across the graph`),
    row("Image slots", n(slots.length)),
    row("Structural keys", [...STRUCTURAL_KEYS].map((k) => `\`${k}\``).join(", ")),
    row("Authored volume", `${coverage.symptoms} symptoms · ${coverage.questions} questions · ${coverage.causes} causes · ${coverage.checks} checks`),
    row("Systems", categories.map((c) => `${c.name} (${symptoms.filter((s) => s.categoryId === c.id).length})`).join(", ")),
    "",
    "`src/data/content.ts` exposes the whole corpus as one addressable object graph, and the site",
    "renders from those same references. `/dev` edits a leaf, stages a dotted-path patch",
    "(`site.service.hourlyRateUsd`, `symptoms.2.causes.0.explanation`), and publishing writes the patch",
    "document to KV. Every visitor applies it at boot, so text changes without a build.",
    "",
    "There is a second way to edit the same leaves: the page editor. With a session unlocked, a bar on",
    "every page turns on edit mode; tapping text on the page changes the leaf it came from, in place",
    "when the element holds the whole field and in a small editor when the tap landed on a piece of a",
    "longer paragraph. Those edits are staged like any other and reach the site only on Publish, so the",
    "same patch document backs both paths. `src/dev/inlineEdit.ts` resolves a tap to a leaf;",
    "`src/components/ui/InlineEditor.tsx` does the editing.",
    "",
    "A third path reads the page instead of changing it: page comments. Selecting words (or picking a",
    "box, image or button) leaves a note on them, stored in `amp.dev.notes` on the owner's device and",
    "drawn as an overlay above the page rather than by editing it. Each note records a CSS path,",
    "character offsets and the surrounding text, so it can be found again after a published edit moves",
    "the words; one that cannot is marked moved rather than dropped. The dock exports them as a",
    "markdown brief or pushes them to the Ask Qoder queue. `src/dev/notes.ts` anchors and builds the",
    "brief; `src/components/ui/NotesLayer.tsx` draws and edits it. Nothing on the site reads the notes.",
    "",
    "Two properties worth preserving: the bundle stays the fallback whenever KV is empty or",
    "unreachable, and structural keys are refused by the editor because a browser cannot see the",
    "references they orphan. Published edits do not touch the repository - they must be folded back",
    "into `src/data` from the Sync tab or the code drifts.",
    "",
    "## 8. Adding or changing diagnostic content",
    "",
    "Append an object to the right file in `src/data/symptoms/`. The types in `src/data/types.ts` are",
    "the contract; `docs/CONTENT-GUIDE.md` walks through the fields. Then run",
    "`npm run content:check` - it catches dangling evidence ids, unreachable causes, duplicate ids and",
    "unknown animation keys, which are the silent failure modes of a data-driven diagnostic.",
    "",
    "## 9. The labs and the numbers they may show",
    "",
    "`/labs` holds the experimental benches. Each is badged for what it is: a teaching model, or a",
    "hypothetical model. Neither is a shop setting sheet.",
    "",
    "The slider envelope in `src/lib/speedModel.ts` (`SETUP_LIMITS`) is the shop's working range, not a",
    "toy one: packs from 36 V to 120 V, a 36 V cutoff floor, up to 300 A at the phases and 200 A from",
    "the battery.",
    "",
    "| Control | Range |",
    "| --- | --- |",
    ...limitKeys.map((k) => `| \`${k}\` | ${SETUP_LIMITS[k][0]} – ${SETUP_LIMITS[k][1]} |`),
    "",
    "## 10. Reader preferences and storage keys",
    "",
    `Preferences live in \`localStorage\` under \`${STORAGE_KEY}\` and are painted on \`<html>\` by a`,
    "pre-paint script in `index.html` *and* by `paint()` in `src/lib/prefs.ts`. Those two must agree or",
    "a returning reader sees a flash of the wrong theme.",
    "",
    row("Defaults", Object.entries(DEFAULTS).map(([k, v]) => `${k}=${String(v)}`).join(", ")),
    row("Themes", THEMES.map((t) => t.id).join(", ")),
    row("Accents", ACCENTS.map((a) => a.id).join(", ")),
    row("Motion levels", MOTIONS.map((m) => m.id).join(", ")),
    row("Languages", LANGS.map((l) => l.id).join(", ")),
    "",
    "The editing panel uses these, kept separate from reader state:",
    "",
    ...Object.entries(STORE_KEYS).map(([k, v]) => `- \`${v}\` - ${k}`),
    "- `amp.soundHint` in `sessionStorage` - stops the mute-pill pulse after it has been shown once.",
    "",
    "## 11. Sound and motion",
    "",
    "`src/lib/fx.ts` synthesizes every voice with Web Audio (no files to license, nothing to download),",
    "creates its `AudioContext` only inside a real gesture, caps master gain at 0.4, and throttles per",
    "name so a dragged slider cannot machine-gun. `src/components/ui/FxLayer.tsx` maps taps to sounds by",
    "reading the DOM (`data-fx-ignore` opts an element out) and owns ripples, sparks and scroll reveals.",
    "`src/components/ui/Roll.tsx` animates a value's printed string when it changes - it never parses a",
    "number, because values like `13S4P` and `2.5–3.5 h` are strings.",
    "",
    "Reveals only ever hide below-fold panels, prerendered HTML carries no hidden state, and the print",
    "stylesheet forces anything waiting visible. Motion `off` means nothing moves; `calm` keeps the press",
    "feedback and the number roll but drops sparks and entrances.",
    "",
    "## 12. Backend",
    "",
    "Nine Cloudflare Pages Functions in `functions/api/`: `content` (read the published overlay),",
    "`history` (revisions and rollback), `tasks` (the change queue), `media` (uploaded photos),",
    "`customer` (saved lab bikes), `inbox` (reader messages), `suggestions` (reader suggestions for",
    "the site), `reviews` (reviews customers left) and `session` (panel sign-in). They share one KV",
    "binding, `AMP_DEV`.",
    "",
    "The KV keys worth knowing: `content:live` and `content:revisions` (published edits and their",
    "undo trail), `dev:tasks` (the Ask Qoder queue), `dev:suggestions` (reader suggestions, newest",
    "first), `dev:reviews` (reviews awaiting approval, newest first), `cust:<code>` (a saved bike and",
    "its messages), `media:<key>` (uploaded photos) and `rl:<bucket>` (throttle counters, each with a",
    "TTL).",
    "",
    "Auth, which is worth getting right when you touch it: signing in posts the passcode to `/api/session`,",
    "which checks it against `DEV_PASSCODE` server-side and answers with a 12-hour `ampdev` cookie -",
    "httpOnly, `Secure`, `SameSite=Strict`, scoped to `Path=/api`. The cookie is an HMAC of its own expiry",
    "keyed by `DEV_TOKEN`, so the server can validate it without storing anything. Every dev write accepts",
    "either that cookie or an `x-dev-token` header, and `DEV_TOKEN` never reaches client code. The bundle",
    "holds no credential of any kind: an attacker who reads the compiled JS gets the passcode prompt, which",
    "is useless without a Turnstile solve and eight attempts per address per fifteen minutes.",
    "",
    "The public write path is `customer` (a reader saving a bike). Creating a record needs a Turnstile token",
    "when `TURNSTILE_SECRET_KEY` is set, plus a per-address budget; a code lookup counts misses rather than",
    "views so honest traffic doesn't spend the KV write allowance. `functions/lib.ts` holds all of it.",
    "",
    "`suggestions` is the second public write path, and it is deliberately submit-only: a reader can leave a",
    "suggestion from the home page (`src/components/ui/SuggestForm.tsx`) and nothing about it is published,",
    "quoted or threaded back. The POST is guarded the same way - a honeypot field answers 200 without storing",
    "anything, a Turnstile token is required once the secret is set, and the throttle allows eight suggestions",
    "per address per hour. Reading, changing the status (`new` → `kept` → `done`) and deleting are owner-only",
    "and need the session cookie; the panel's Suggestions tab is the only place they appear.",
    "",
    "`reviews` is the third public write path, and the one where publishing is a decision rather than a",
    "correction. A customer leaves a review on `/reviews` (`src/components/ui/ReviewForm.tsx`), it lands in",
    "`dev:reviews` with status `new`, and nothing about it reaches the page on its own. The nine quotes the",
    "site actually shows live in `copy.reviews.items` in the source, chosen by the owner. The panel's",
    "Reviews tab formats a queued review as a line of that array - `★★★★★ “quote” — Name` - so publishing",
    "is a paste and a commit, not a retype. Same guards as suggestions: honeypot, Turnstile once the secret",
    "is set, six per address per hour, and owner-only read/update/delete.",
    "",
    "Environment: `VITE_SITE_URL` (absolute canonical/OG URLs, sitemap and robots - skipped while",
    "empty), `VITE_LEAD_ENDPOINT` (where the lead form posts), `VITE_TURNSTILE_SITE_KEY` (the browser half",
    "of the bot check; set it or don't send the secret, because a server with no site key on the client is",
    "a form nobody can submit), `DEV_TOKEN` (signing key and header fallback), `DEV_PASSCODE` (the panel",
    "gate; unset falls back to the built-in one), `TURNSTILE_SECRET_KEY` (the server half).",
    "`wrangler.toml` documents the bindings and the reason there is no `run_worker_first`.",
    "",
    "When you check whether an endpoint exists: a function that is not in the deployed build answers",
    "200 with the app shell (`content-type: text/html`) because of the SPA fallback rule, not 404. Read",
    "the content type rather than the status, and send `accept: application/json` so the fallback",
    "doesn't mask the answer.",
    "",
    "## 13. Rules for anyone contributing",
    "",
    ...RULES.map((r, i) => `${i + 1}. ${r}`),
    "",
    "## 14. Open decisions - the owner's, not yours",
    "",
    ...OPEN_DECISIONS.map((d) => `- ${d}`),
    "",
    "## 15. State of the site as this panel sees it",
    "",
    row("Published overlay", input.rev ? `r${input.rev} - ${publishedEntries.length} patched ${publishedEntries.length === 1 ? "field" : "fields"}` : "none - the site is serving exactly what the code contains"),
    row("Staged in this browser", draftEntries.length ? `${draftEntries.length} unpublished edit${draftEntries.length === 1 ? "" : "s"}` : "nothing"),
    row("Queued change requests", input.queueReached ? `${open.length} open of ${input.tasks.length}` : "queue unreachable from this environment"),
    "",
    ...(open.length
      ? ["Requests waiting, as recorded:", "", ...open.map((t) => `- **${t.title}** (from \`${t.page}\`): ${t.detail || "no detail"}`), ""]
      : []),
    ...(input.includePatches && publishedEntries.length
      ? [
          "Published patches to fold back into `src/data`:",
          "",
          ...publishedEntries.slice(0, 60).map(([p, v]) => `- \`${p}\` → ${JSON.stringify(v)}${leafPages(p).length ? ` (shows on ${leafPages(p).join(", ")})` : ""}`),
          publishedEntries.length > 60 ? `- …and ${publishedEntries.length - 60} more` : "",
          "",
        ].filter(Boolean)
      : []),
    ...(input.includePatches && draftEntries.length
      ? [
          "Unpublished edits staged here (may be abandoned - do not fold these in without asking):",
          "",
          ...draftEntries.slice(0, 40).map(([p, v]) => `- \`${p}\` → ${JSON.stringify(v)}`),
          "",
        ]
      : []),
    "## 16. How to verify a change",
    "",
    "Before reporting anything as done:",
    "",
    "1. `npx tsc -b` - types are the only automated gate the repo has.",
    "2. `npm run content:check` - content validity across the corpus.",
    "3. `npm run build` - must pre-render every route; the log states how many pages it wrote.",
    "4. Open the page at a narrow phone width and use the feature. Type checking proves the code compiles, not that the flow works.",
    "5. If you changed copy that also exists in KV, say which one you edited.",
    "",
    "## 17. Further reading in the repo",
    "",
    "- `README.md` - orientation, and the known gaps list.",
    "- `docs/CONTRIBUTING.md` - the owner's step-by-step for a second computer: the repository, the",
    "  token to hand out, branch protection, and reviewing a pull request from a phone.",
    "- `docs/CONTENT-GUIDE.md` - the symptom schema and how to author a path.",
    "- `docs/DEPLOYMENT.md` - bindings, tokens, and the pre-render contract.",
    "- `docs/MONETISATION.md` - read before touching anything that charges money.",
    "- `wrangler.toml` - why the Pages config looks the way it does.",
    "",
    "---",
    "",
    `This document deliberately excludes the deploy token and any customer record contents.`,
    `Generated by ${site.brand} /dev · ${content.symptoms.length} symptom paths loaded.`,
  );

  return L.join("\n");
}
