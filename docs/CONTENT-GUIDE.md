# Feeding your knowledge into the site

Everything the site knows lives in `src/data/symptoms/*.ts`. No component changes are needed to add a
fault - the UI is generated from the data.

## Two ways in

| | Files (`src/data/`) | `/dev` panel |
| --- | --- | --- |
| Needs | an editor, a build, a deploy | a phone and the passcode |
| Live | after `npm run deploy` | ~30 seconds after Publish |
| Good for | new symptoms and questions, animations, anything structural | wording, prices, intros, captions, swapping in a photo |
| Risk | none - it's the source of truth | the repo falls behind the live site until you fold the edit back |

The panel edits **leaf values that already exist**: strings, numbers and booleans. It cannot add a
question, a cause or a step, because a new record needs an `id` and evidence links that nothing would
validate, and it refuses the reference fields outright (`id`, `slug`, `categoryId`, `animation`,
`requires`, `weight`, `evidence`; `kind` only on an image, which is how an uploaded photo gets labelled
honestly). Anything that needs a component - a new animation, a new section, a new page - belongs in the
**Ask Qoder** tab, which queues it with the page it belongs on and the edits you staged, and gives you a
brief to paste into a chat when you're at a computer.

Both paths are the same objects. `src/data/content.ts` exposes the live graph, and publishing mutates a
leaf *in place*, so every component that imported `site` or `symptoms` sees the change with no refactoring.
`validateContent()` still runs against the merged result, so an edited field that breaks a rule shows a
warning in the panel rather than shipping silently.

## Add a symptom

1. Open (or create) the file for its category: `battery.ts`, `motor.ts`, `electrical.ts`,
   `display.ts`, `brakes.ts`, `drivetrain.ts`.
2. Append an object to the exported array. Types are in `src/data/types.ts`; `battery.ts` is the
   reference for depth and tone.
3. It appears automatically in the picker, the library, the footer counts, and the `/guide/:slug` route.

## The shape, in one paragraph

A `Symptom` holds `questions` and `causes`. Each `Answer` on a question carries small integer
`evidence` weights against cause ids (`+4` near-confirmatory, `+1` a hint, `-3` argues against). The
engine seeds each cause with its `prior`, adds up the evidence, normalises, and ranks. That's the
whole model - read `src/engine/diagnose.ts`, it is under 200 lines and deliberately auditable.

Fields that actually matter for quality:

- **`Question.why`** - the teaching layer. Explain *why the answer discriminates*, not just what to do.
- **`Cause.explanation`** - mechanism-first. Voltage drop, incompressible fluid, a series string only
  as good as its weakest group. This is what makes the site different from a fault-code list.
- **`PartRef.beforeBuying`** - the mistake that causes a $40 return. Highest-trust field on the page.
- **`Answer.stop`** - at most one per symptom, reserved for genuinely dangerous findings. `stopMessage`
  should read like a mechanic grabbing someone's wrist.
- **`Question.branch`** - optional: an answer can enqueue follow-ups ahead of the declared `flow`.

## Verify

```bash
npm run typecheck
```

Typo an `evidence.cause` id and TypeScript catches it only if you write the id inline; the validator
catches it at runtime. Open `/diagnose` in dev and watch the console - `validateContent()` reports:

- evidence pointing at a cause that doesn't exist in that symptom
- causes no answer can ever reach (dead content, almost always a typo)
- duplicate ids, unknown animation keys, inverted cost ranges, broken `relatedSymptoms` links

## Animations

Each fault has a moving 3D scene. `src/components/diorama/fault.ts` holds them: either a cutaway on the
bench (`bench.ts`) or the real bike in glass with the bad part shown. A cause picks its scene with
`animation`, and can point at its own version of it in `CAUSE_BENCH`. To add one: write the scene, add the
key to `ANIMATION_KEYS` in `types.ts`, and give it a caption in `copy.scenes`, which fails the build when
one is missing.

## Search phrases

`say` on a symptom or a cause lists what riders really type, three or four words each, no punctuation. The
search reads them, corrects typos towards them, and offers them while someone types. Run
`npm run diagnosis:check` after adding a guide: it prints how many test phrasings have a guide and how often
the right one comes up first. Add new phrasings to `scripts/fixtures/symptom-benchmark.json`, including
ones no guide answers yet, so the percentage stays honest.

## Images

`Question`, `Cause` and `FixStep` each take an optional `image`. Put the file at
`public/img/<category>/<name>.jpg` and reference it as `/img/<category>/<name>.jpg`.

```ts
image: {
  src: "/img/controller/ble-programming-dongle.jpg",
  alt: "What a blind reader needs to know - describe the fault, not the file",
  caption: "The teaching point, not a restatement of the alt text.",
  kind: "illustrative",
}
```

`kind` is what earns the badge on screen, and it is a claim about reality:

| `kind` | Use for | Needs |
| --- | --- | --- |
| `photo` | Something you photographed | `credit` **and** `license`, or the build fails |
| `screenshot` | A screen you captured yourself | `credit` **and** `license`, or the build fails |
| `diagram` | Something you drew to explain a mechanism | nothing extra |
| `illustrative` | AI-generated stand-ins | nothing extra - the badge says "not a real part" out loud |

Two rules that are the whole point of the schema:

1. **Never label an AI image as a photo, and never caption one as if it were real.** A site whose
   product is "believe the diagnosis" cannot afford a fake screenshot, and a reader who catches one
   discounts everything else on the page.
2. **Don't scrape.** Vendor pages, forum posts and marketplace listings are somebody's copyright, and
   "everyone does it" is not a license. If you want a real shot of the VOOC app or your own bench,
   take it - that is the `photo`/`screenshot` path, and it is stronger material anyway.

`npm run content:check` lists every image with `OPEN` or `ok`, its provenance badge, and its size.
An `OPEN` slot renders on the site as a labeled dashed box describing the shot that belongs there, so
filling one is a file drop with no content edit. Keep files under ~250 kB; the checker warns above
that because this site's traffic is mobile and the images are the point.

## Words

Prose goes through `rich()` (`src/components/ui/Rich.tsx`), which does two things: renders `*emphasis*`
and underlines jargon the reader can hover, tap or tab to see defined. The definitions live in one
file - `src/data/glossary.ts` - so the vocabulary layer is editable without touching any page.

To add a term, add a key:

```ts
  "cold solder joint": {
    means: "a solder connection that looks finished but never truly bonded, so it comes and goes with vibration",
  },
```

Rules that keep this useful rather than noisy:

- **One sentence, plainer than the term it explains.** If the definition needs another glossary word,
  rewrite the definition.
- **Only words a rider genuinely wouldn't know.** "Voltage", "motor" and "battery" are not entries;
  underlining ordinary words trains people to ignore the underlines.
- **Ambiguous everyday words need `requires`**, a regex matched against the surrounding text: `bleed`
  is a brake job in one sentence and a tire in another. Without it you annotate the wrong sense.
- One term annotates once per rendered block, longest phrase wins, and acronyms only match when
  actually capitalized.
- **American spelling is house style** - this is a California service with a US-parts audience, and the
  buying searches are "e-bike tire repair" rather than the British spelling of that word. Two site-wide
  sweeps have run (2026-12-04: 208 fixes, then 100 more). The families that keep reappearing as content
  is added are double-L endings, `-our` endings, `-ise` verbs, and `enquir-`; check a new word against
  Merriam-Webster rather than guessing, the glossary especially because it is short and read closely.

`*emphasis*` is only rendered inside fields that go through `rich()`: `why`, `safety`, `summary`,
`explanation`, `escalate`, fix-step `body`, `blurb`, `beforeBuying`. Titles, prompts, answer labels
and image captions render as plain text, so an asterisk there prints literally. Strip markers from
those fields rather than routing headings through `rich()`.

## Before launch

- Replace the `site` object in `src/data/categories.ts` - brand, email, service area, affiliate tag.
  The email in there is a placeholder on a domain that isn't registered; a real one has to land before
  anyone is sent to it.
- Set `VITE_LEAD_ENDPOINT` or the lead form falls back to `mailto:`.
- Read `docs/MONETISATION.md`. The premium gate is a placeholder, not access control.
