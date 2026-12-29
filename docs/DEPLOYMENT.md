# Deployment / env config for Amp Workshop

## Environment variables

Copy `.env.example` to `.env.local` for local work, and set the same values in
your host's dashboard for production.

| Variable | Purpose |
| --- | --- |
| `VITE_SITE_URL` | Public origin without trailing slash, e.g. `https://example.com`. Drives canonical tags, Open Graph URLs, `robots.txt`'s Sitemap line, and the generated `sitemap.xml`. Empty until the domain is set, in which case canonical/OG emission is skipped rather than leaking a localhost URL. |
| `VITE_LEAD_ENDPOINT` | Where `LeadForm` POSTs. Empty posts to this site's own `/api/lead`, which stores the enquiry for the `/dev` What's new list; set it only to send leads to a CRM instead. The form never falls back to `mailto:`. |
| `VITE_TURNSTILE_SITE_KEY` | The browser half of the bot check. Inlined into the bundle like any `VITE_` value, which is fine because a site key is public by design. Set it **with** `TURNSTILE_SECRET_KEY`, not instead of it: the server refuses a submit it cannot verify, so a site key with no secret is a form nobody can send. |
| `DEV_TOKEN` | **Not a `VITE_` variable, and not a build var.** Two jobs: it signs the panel's session cookie (HMAC-SHA256 over the cookie's own expiry, so validation needs no server-side state) and it is the fallback `x-dev-token` header for non-browser callers. Set as a Pages *secret*. Changing it invalidates every cookie handed out, which is the quickest way to end all panel sessions. |
| `DEV_PASSCODE` | The panel sign-in string, compared **on the server**. Unset, `/api/session` answers **503 to every sign-in** and `/dev` cannot be opened at all - there is no built-in fallback, so set it on any deployment you intend to edit. |
| `TURNSTILE_SECRET_KEY` | The server half of the bot check, verified against Cloudflare on panel sign-in, on creating a customer record and on posting a suggestion. Unset means the endpoints report `captcha: "not-configured"` and say so in the UI rather than pretending a check ran. |
| `STRIPE_SECRET_KEY` | The Stripe secret key (`sk_live_…` or `sk_test_…`). Server-only. With it absent, `/api/checkout` answers `503` and both `/passes` and `/account` say billing is not configured instead of drawing a dead button. |
| `STRIPE_PRICE_MONTHLY` | The Stripe **Price** id for $12/month recurring. Checkout stays closed until this *and* the yearly price are set, so the page copy and the charged amount can only diverge if a dashboard price is edited without telling the repo. |
| `STRIPE_PRICE_YEARLY` | The Stripe **Price** id for $99/year recurring. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret for the `checkout.session.completed` and `customer.subscription.*` webhook (`whsec_…`). Without it the webhook refuses every delivery, so money still lands in Stripe but the panel's subscription log stays empty. |
| `MEMBER_TOKEN` | Signs the member cookie (`ampmember`) that `POST /api/entitlement` mints after a paid checkout. Deliberately separate from `DEV_TOKEN`: rotating it signs members out of the *view*, which sends them back through `/api/entitlement` with the same Stripe session, and never cancels a subscription. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | The OAuth client for "sign in with Google" - how a member reaches their membership from a new computer. The flow is server-side: the browser sees only Google's consent screen, and the id_token's RSA signature is verified against Google's keys before the email is read. That email is looked up in Stripe; sign-in grants nothing by itself. Unset, `/api/auth/google` says so instead of drawing a dead button. |
| `OWNER_EMAILS` | Google addresses that get the membership and every frame skin for free, separated by commas. Checked only against an address Google has verified, so typing one into a form does nothing. It lives here and never in the repository, which is public. |
| `GMAIL_RELAY_URL` / `GMAIL_RELAY_TOKEN` | The shop's own emails (purchase confirmation, the welcome), sent through the Apps Script relay in `scripts/gmail-relay.gs` from the owner's Gmail address - Pages Functions cannot speak SMTP and the site owns no mail domain. Unset, purchases still record but no email is sent. The same relay emails the first address in `OWNER_EMAILS` when a real visitor signs up, writes in, starts a checkout, pays or cancels (`functions/alert.ts`, 40 a day at most). Stripe's own receipts and renewal invoices are separate and automatic. |

Nothing in that table except the `VITE_` rows ever reaches a browser, and the reason is structural:
the `/dev` panel used to keep `DEV_TOKEN` in `localStorage` and send it as a header on every request. A token
sitting in `localStorage` is readable by any script that ever gets onto the page and never expires, so it was
the one credential worth removing from client reach. Signing in now returns a cookie the page cannot read, and
the panel holds nothing that can be copied out and replayed elsewhere.

**There is no such thing as an unstealable key that a browser holds.** Anything a client can send, a client can
be made to send - so the design goal is narrower and honest: the browser holds a *session*, not a *secret*. It
expires in 12 hours, is scoped to `Path=/api`, is `HttpOnly` and `SameSite=Strict`, and is worthless without
the site it was minted for. Anyone who lifts it gets hours, not the deployment.

## Domain → host

**Decided 2026-12-04: launch on the free Cloudflare Pages subdomain**, no registrar purchase. The
project name *is* the URL, so create the project as `ampworkshop` and the site lives at
`https://ampworkshop.pages.dev`. Verified free that day by DNS lookup (existing Pages projects
resolve, unclaimed names return nothing).

1. Create a **Pages** project in the Cloudflare dashboard, name it `ampworkshop`.
2. Build command `npm run build`, build output directory `dist`.
3. Under Settings → Environment variables, add `VITE_SITE_URL` = `https://ampworkshop.pages.dev`
   as a plain **variable, not a secret** - Vite inlines it at build time, so a secret would arrive
   empty and the sitemap, robots and canonical tags would silently switch themselves off.
4. Deploy. Then confirm both return 200 before submitting to Search Console:
   `https://ampworkshop.pages.dev/sitemap.xml` and `/robots.txt`.

No CNAME, no HTTPS config, no card. `public/_redirects` is already in place for deep links.

### If you never want to pay, stop here. If you might move later, read this

`_redirects` matches **paths only**. Cloudflare's own support table lists domain-level redirects as
unsupported, and Bulk Redirects run on zones you control - `pages.dev` is Cloudflare's zone, not
yours. So there is no supported way to 301 `ampworkshop.pages.dev` to a custom domain later.

That costs nothing today, while the URL has no inbound links and no index history. It costs real
momentum later. So the practical rule: **decide the permanent URL before you print it anywhere** -
the Facebook Marketplace listing, a QR code, an ad, a guide citation. Moving before promotion is a
rebuild with one env var changed; moving after is asking people to forget your old address.

Migration, when it happens: attach the domain to the same Pages project, change `VITE_SITE_URL` to
it, redeploy so every canonical and the sitemap flip together, then update the listing and any
external mentions. Old pages.dev URLs keep serving the same content (they don't break), they just
split authority with the new host.

### Known soft-404 caveat

`/* /index.html 200` still means an unknown path like `/guide/typo-slug` answers with the app shell
and a **200** rather than a 404 - the six static pages and the twelve guides are real files now, but
anything else falls through to the shell. Search engines call that a soft 404. It is a minor blemish,
not a penalty: the canonical tag on the shell points at the home page, so the duplicates get folded
away. Dropping the `/*` line in favor of per-route entries would return genuine 404s at the cost of
breaking any deep link that hasn't been pre-rendered - worth doing only once the URL is public.

## The rooms Worker

`npm run deploy` puts up `ampworkshop-rooms` first, then the site, because the site's `ROOMS` binding points at it.
`npm run deploy:rooms` does that part alone. On Cloudflare's free plan rooms stop opening once the day's
free requests are used, rather than billing. To try rooms locally, run
`npx wrangler dev --config rooms/wrangler.toml --port 8790` beside `npm run serve`.

## Sitemap, robots and the OG image

`npm run build` is `tsc -b && vite build && node scripts/prerender.mjs && node scripts/generate-seo.mjs`.

- **`scripts/prerender.mjs`** renders every route in `src/config/pages.ts` through
  `src/ssr/render.tsx` and writes a real HTML file per address - `dist/index.html`,
  `dist/diagnose/index.html`, `dist/guide/<slug>/index.html`, and so on. Each file carries the page's
  own content plus its own `<title>`, description, `og:title`, `og:description`, canonical and
  `og:url`, and resolves the `%VITE_SITE_URL%` placeholder that `index.html` uses for `og:image`.
- **`scripts/generate-seo.mjs`** writes `dist/sitemap.xml` and `dist/robots.txt` from the same
  `ROUTES` list - the static pages plus one per guide. It skips cleanly
  when `VITE_SITE_URL` is unset, so a preview build can't publish a localhost sitemap.
- **Hidden routes stay out.** `src/routes.tsx` flags a route `hidden`, which drops it from
  `STATIC_PATHS` (so no file is pre-rendered and no sitemap entry) and into `NO_INDEX`,
  which becomes `Disallow:` lines in `robots.txt` - `/dev`, `/account` and `/stamps` today.
  The header's tabs are a separate list in `copy.nav.items`, so whether a page has a tab is a
  copy edit rather than a route flag: `/codes` is indexed but no longer offered as a tab, and
  `/stamps` is neither.
  `/dev` also carries
  `meta robots noindex,nofollow` client-side, so the one link that does exist - the nav item shown after
  the passcode - can't drag it into the index. `/account` is left out because its whole body depends on
  a cookie: pre-rendering it would only publish the signed-out state. `/stamps` is hidden for the same
  reason in a different form - without the customer's code in local storage there is no card to show.

Both read the origin through `scripts/site-url.mjs`, and both the pages and the pre-render step read
their head values through `pageMeta()`, so the HTML a crawler receives and the tags the app sets later
in the same session cannot disagree. (`/tuning` had drifted out of the sitemap exactly this way.)

`public/og.png` (1200×630) is authored and ships in `dist`. The site build is one shared image rather
than a per-guide card; add a `guideMeta` override if guide shares ever outperform the home page.

Pre-rendering covers content and head tags. It is **not** hydration: `main.tsx` still mounts with
`createRoot`, which replaces the server markup. Deliberate - the entitlement flag reads
`localStorage`, `useId()` differs per pass, and the animation components seed from the clock, so
`hydrateRoot` would report mismatches and re-render anyway. The pre-rendered HTML exists for crawlers,
link previews, and people with JavaScript off.

## Functions, KV and the editing panel

`functions/` is deployed with the site by Pages - no separate worker, no container. One KV namespace
holds everything:

| Binding | Namespace id | Keys |
| --- | --- | --- |
| `AMP_DEV` | `44cefa36fb6b406889ffbd19bfd4fa5e` | `content:live`, `content:revisions`, `content:rev:<n>`, `dev:tasks`, `dev:suggestions`, `media:<key>`, `cust:<CODE>`, `rl:<bucket>`, `pay:co:<session>`, `pay:sub:<subscription>`, `pay:evt:<event>`, `lead:<id>`, `stat:<day>` |

`rl:` rows are the rate-limit counters. They are the only keys with a TTL of their own, and losing one early
costs a few extra allowed attempts, never a locked-out owner - KV is eventually consistent, and the throttle
is written against that honestly rather than pretending otherwise.

**Photos are in KV, not R2.** `wrangler r2 bucket create` returns *"Please enable R2 through the Cloudflare
Dashboard"* on this account, and the point of the panel is to work from a phone with nothing else open. A
KV value holds 25 MB, the client re-encodes to 1600px JPEG before upload (`shrink()` in `src/dev/store.ts`),
and the server refuses anything over 4 MB decoded. `/media/<key>` serves it back with
`max-age=31536000, immutable` and `nosniff`. Moving to R2 later means rewriting one function and one binding.

That function also decides which stored types it will render. The upload path checks the data URL starts with
`image/`, and `image/svg+xml` satisfies that - but an SVG served inline from this origin can carry a script,
which is the one thing this whole design cannot afford. So `/media/[key]` re-checks against a short raster
whitelist at the byte-serving edge rather than trusting the record, because that is where a value written
before the check existed, or edited straight into the namespace, would land.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/content` | public, cached 30s | The published patch document; any failure means the client keeps the bundled values |
| `PUT /api/content` | session cookie *or* `x-dev-token` | Replaces the document, archiving the previous one first |
| `GET`/`POST /api/history` | session cookie *or* header | List the 30 newest revisions / restore one as a *new* revision |
| `GET`/`POST`/`PATCH`/`DELETE /api/tasks` | session cookie *or* header | The queue of changes that need a build (animations, new sections) |
| `POST /api/media` | session cookie *or* header | Upload a photo, returns its `/media/<key>` URL |
| `GET /api/session` | public | `{ signedIn, captcha, expiresAt }` - the panel asks on mount so it can report the real state |
| `POST /api/session` | passcode + bot check | Sign in (returns the cookie) or `{"action":"logout"}` (clears it) |
| `GET`/`POST`/`DELETE /api/customer` | the record code | A reader's saved bike and message thread |
| `GET`/`POST`/`PATCH`/`DELETE /api/inbox` | session cookie *or* header | The shop side of those threads |
| `POST /api/suggestions` | public, rate-limited | A reader suggesting a change to the site. Honeypot, bot check, eight per address per hour |
| `GET`/`PATCH`/`DELETE /api/suggestions` | session cookie *or* header | Reading the suggestions and changing their status (`new` → `kept` → `done`) |
| `GET /api/checkout` | public | `{ configured, plans }` - the page asks before drawing a buy button, so an unconfigured deployment says so instead of offering a dead one |
| `POST /api/checkout` | public, rate-limited + bot check | Creates a Stripe Checkout **subscription** session and records the attempt before redirecting. `503` while the secret or either Price id is missing |
| `POST /api/stripe-webhook` | Stripe signature (`STRIPE_WEBHOOK_SECRET`) | Idempotent `checkout.session.completed`, `invoice.*` and `customer.subscription.*` records. The webhook is the billing record; the page never writes money state itself |
| `GET /api/entitlement` | member cookie | `{ active, plan, status, expiresAt }`, re-checked against Stripe; `?session_id=` confirms a checkout return and mints the cookie |
| `DELETE /api/entitlement` | member cookie | Clears `ampmember` from this browser. Does **not** cancel the subscription |
| `POST /api/video-call` | Turnstile + rate limit | Opens Stripe Checkout for a video diagnosis call at the hourly price in `src/config/videoCall.ts`. The owner sends the rider `/requests/?pay=video` once a time is agreed; the webhook files the payment in the Log |
| `POST /api/ride-stats` | Signed-in riders only. Keeps the better of the saved and sent ride bests under a hash of the email. Needs no secret beyond the Google sign-in ones. |
| `POST /api/room` | public, same-origin, 20 an hour per address | Opens a room for racing friends and returns its code. `GET ?code=` says which map it is on (40 tries in 10 minutes per address), and joins it over a WebSocket. Rooms live in the `ampworkshop-rooms` Worker (`rooms/`, a SQLite Durable Object), because Pages cannot host one itself. Nothing in a room is stored |
| `GET`/`POST /api/challenge` | public, same-origin to post, 12 an hour per address | A run sent as a link: the race, rider name, gear score, bike and path. Kept in KV as `challenge:<id>` for 30 days, then it deletes itself |
| `GET /api/coins` | Google sign-in cookie | Coin balance and unlocked frame skins. With `?session_id=` it also confirms a coin purchase with Stripe |
| `POST /api/coins` | Google sign-in cookie | `buy` opens Stripe Checkout for a coin pack (prices in `src/config/coins.ts`), and `sync` keeps earned coins and items the same on every device (one small KV record per device, written only when it changed). Packs stay closed until `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are both set |
| `POST /api/looks` | public, same-origin, 40 an hour per address | Says whether a looks code works: the shop's own code (in `functions/looks.ts`, public like the rest of this repository) or a member's while the membership is paid. Members see theirs on `/account`, in the garage and in the confirmation email |
| `GET /api/membership` | member cookie | Plan, status, renewal date and days left, read live from Stripe with the KV webhook record as fallback |
| `POST /api/membership` | member cookie + same-origin | `cancel` (at period end), `resume`, or `change` plan (prorated on the next invoice) |
| `POST /api/track` | public, rate-limited | Anonymous page-view / parts-click / form-start counters, deduped client-side per browser per page per day before sending |
| `POST /api/live` | public, same-origin | One open tab saying which page it shows, held in memory by the `Live` object in `rooms/`. Honors Do Not Track |
| `GET /api/live` | session cookie, header, or the live key | Who is on the site now, the last 30 moves, and today's totals. The live key only opens this |
| `POST /api/lead` | public, rate-limited + bot check | Stores a repair enquiry for the What's new list and the `/dev` inbox; `VITE_LEAD_ENDPOINT` can redirect it to a CRM |
| `GET /api/log` | session cookie *or* header | What the `/dev` panel reads: events (new accounts, messages, reviews), views, parts clicks, form starts, checkout attempts, subscriptions, leads and Stripe-charged MRR |
| `GET /api/auth/google` | public | Starts the Google sign-in: a signed one-use state, then Google's consent screen |
| `GET /api/auth/google/callback` | state cookie + Google | Exchanges the code server-side, verifies the id_token against Google's keys, finds the Stripe subscription for that email, mints the same member cookie checkout would have |
| `GET /api/customer/lookup` | member cookie | Finds the saved bike and message thread by the email Stripe charged, so they follow a sign-in to a new computer |

The dev endpoints accept either credential on purpose: the cookie is what the panel can hold, and the header is
what a script or a `curl` in the deployment docs can use. `authorized()` checks the header, `validSession()`
checks the cookie's signature and expiry, and `allowed()` is the one call each handler makes.

### What each guard actually stops

| Guard | Where | What it is good against |
| --- | --- | --- |
| Passcode compared server-side | `POST /api/session` | Reading the gate out of the bundle and using it from elsewhere |
| 8 attempts / 15 min per address | `POST /api/session` | Scripted guessing. KV lag means a burst can slip a couple through |
| Turnstile | `POST /api/session`, creating a customer record, posting a suggestion | Automated volume, which is what the two above can't cover alone |
| 12-hour httpOnly cookie, `Path=/api` | every dev write | A lifted credential having permanent value, and page scripts reading it |
| 20 new records / hour per address | `POST /api/customer` | Filling the namespace with junk through the one unauthenticated write |
| 20 misses / 10 min per address | `GET /api/customer` | Guessing record codes. Hits aren't counted - honest traffic would spend the daily write allowance instead of attacks |
| Honeypot field, then 8 suggestions / hour per address | `POST /api/suggestions` | Junk suggestions. A filled honeypot answers 200 and stores nothing |
| Primitives-only patch document, path regex, length caps | `PUT /api/content` | A browser-invented structure or a payload that isn't text |
| No structural keys editable (`id`, `slug`, `weight`, `evidence`, `kind` on a check) | the editor | An edit that orphans the engine's references, which no validation pass would catch |

That is a static-hosting backend doing real work. What it is *not*: it does not hash the passcode, does not
rotate credentials, has no per-user accounts, and cannot stop an attacker who already holds `DEV_TOKEN` or
Cloudflare dashboard access. If either of those is ever suspected, the answer is a new `DEV_TOKEN` secret plus
a redeploy, which invalidates every session cookie in one step.

### Response headers

`public/_headers` ships with the build and sets a Content-Security-Policy plus `nosniff`, a referrer policy,
`X-Frame-Options` and a permissions policy. The CSP has `script-src 'self' https://challenges.cloudflare.com`
and deliberately **no `'unsafe-inline'`** - a policy that allows inline scripts is decorative, and an injected
script does not need the token, it can just replay the cookie in a same-origin fetch.

The one script that used to be inline (the pre-paint theme painter in `index.html`) moved to `public/prefs.js`
so that clause could be dropped. It is still a blocking head script, not a bundle module, because reading the
preference from React would mean the page had already been drawn in the other theme. `style-src
'unsafe-inline'` stays: React sets `style` attributes everywhere, and inline styles cannot execute code.

If a page ever renders unstyled or in the wrong theme after a change, check the console for a CSP violation
before suspecting the CSS - a newly added third-party origin needs adding to the right directive.

### Setup, once

```bash
npx wrangler kv namespace create AMP_DEV      # already done; id goes in wrangler.toml

# Signing key for the session cookie, generated into a file so it never lands in shell history.
printf 'DEV_TOKEN=%s\n' "$(openssl rand -base64 32 | tr -d '=+/')" > .dev.vars
tr -d '\n' < <(sed -n 's/^DEV_TOKEN=//p' .dev.vars) \
  | npx wrangler pages secret put DEV_TOKEN --project-name ampworkshop

# The panel passcode. Interactive: the prompt hides what you type, and nothing passes through a variable.
npx wrangler pages secret put DEV_PASSCODE --project-name ampworkshop

# The bot check. Create the widget, then pipe its secret straight into the secret store - the site key
# that comes back from the same command is the value for VITE_TURNSTILE_SITE_KEY.
npx wrangler turnstile widget create amp-workshop --mode managed \
  --domains ampworkshop.pages.dev --json

# Membership billing. Create the two recurring Prices in the Stripe dashboard first ($12/month and
# $99/year), then set all four values. Checkout stays closed until the secret key and BOTH price ids
# are present, so a half-finished setup cannot take a card.
npx wrangler pages secret put STRIPE_SECRET_KEY --project-name ampworkshop
npx wrangler pages secret put STRIPE_WEBHOOK_SECRET --project-name ampworkshop
npx wrangler pages secret put STRIPE_PRICE_MONTHLY --project-name ampworkshop
npx wrangler pages secret put STRIPE_PRICE_YEARLY --project-name ampworkshop
npx wrangler pages secret put MEMBER_TOKEN --project-name ampworkshop
```

In the Stripe dashboard, add the webhook endpoint
`https://ampworkshop.pages.dev/api/stripe-webhook` for `checkout.session.completed`,
`customer.subscription.created`, `customer.subscription.updated`,
`customer.subscription.deleted` and `invoice.payment_failed`, and copy *that endpoint's* signing
secret into `STRIPE_WEBHOOK_SECRET`. The secret key alone is not enough: without the webhook, money
still reaches Stripe but the `/dev` Log never hears about it, and the member page has only the
browser's cookie to go on.

### Google sign-in (once)

1. Open https://console.cloud.google.com as the shop's Google account. Create a project
   (any name; "Amp Workshop" is fine) - the free tier is enough.
2. APIs & Services → OAuth consent screen → External, fill the app name and the shop's
   email, add yourself as a test user, publish. Google shows an unverified warning for
   the first week or so; that is fine for a consent screen whose only scope is email.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
   Authorized redirect URI: `https://ampworkshop.pages.dev/api/auth/google/callback`
   (add `http://localhost:8788/api/auth/google/callback` for local runs).
4. The client ID and secret are the site's `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

The site asks Google for `openid email profile` only. It verifies the id_token against
Google's published keys, keeps the email, and asks Stripe for the subscription at that
address - nothing about the Google account is stored.

### The Gmail relay (once)

Deploy `scripts/gmail-relay.gs` as an Apps Script web app from the shop's Google
account - the file's header has the exact clicks. The deployment URL becomes
`GMAIL_RELAY_URL` and the script property `RELAY_TOKEN` becomes `GMAIL_RELAY_TOKEN`.
Emails send only with that token; rotate it by editing the property and redeploying
the script.

Generate values into files and pipe them - never paste a token into a chat, a commit, a handoff document or a
shell history line you then share. `.dev.vars` is gitignored; the Pages secret is the production copy. Without
`DEV_TOKEN`, every write answers `503 {"error":"DEV_TOKEN is not configured on this Pages project, so nothing
can be written."}` and the panel's Publish button says the same, which is the intended failure mode: **an
unconfigured site is a read-only site.**

`VITE_TURNSTILE_SITE_KEY` is a plain build variable, not a secret (Vite inlines it), so it goes in the
dashboard's Variables tab or a `.env.production` at build time - a secret would arrive empty at build and the
widget would silently never render.

A Pages secret attaches to the **next** deployment, not the one that is running. Set them, then redeploy -
otherwise the live functions keep seeing `env.DEV_TOKEN` empty and answer 503 forever. The difference is
visible in the error: `503` means the secret never reached the deployment, `401 Not authorized` means it did
and the credential was wrong.

### Checking the credential path locally

`npm run serve` runs the built site with the functions and a local KV, reading `.dev.vars`:

```bash
curl -s -H 'accept: application/json' http://127.0.0.1:8788/api/session
#   {"signedIn":false,"captcha":"not-configured","expiresAt":null}

curl -si -X POST http://127.0.0.1:8788/api/session \
  -H 'content-type: application/json' -H 'accept: application/json' \
  -d "{\"passcode\":\"$(sed -n 's/^DEV_PASSCODE=//p' .dev.vars)\"}" | grep -i '^set-cookie'
#   ampdev=<expiry>.<signature>; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=43200
```

That cookie is the whole credential, and `grep ampdev dist/assets/*.js` finds nothing like it in the bundle -
`HttpOnly` is what makes that true rather than merely intended.

### Verifying a deploy actually works

```bash
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://ampworkshop.pages.dev/diagnose   # 200 text/html
curl -si https://ampworkshop.pages.dev/api/content | head -5      # 200 application/json, not the HTML shell
curl -si https://ampworkshop.pages.dev/api/session | head -8      # JSON, and the CSP header on the same response
curl -s  https://ampworkshop.pages.dev/robots.txt                 # Disallow: /dev + /account, Sitemap line
curl -s  https://ampworkshop.pages.dev/api/checkout               # {"configured":true,...} once Stripe is set
```

The middle check is the one that can silently regress: `public/_redirects` sends unmatched paths to
`/index.html`, and if that rule ever wins over the Functions router, `/api/content` returns the home page
with a 200 and the panel looks empty rather than broken. Wrangler rejects `run_worker_first` for Pages
projects (it is a Worker `assets` field), so there is no config-level guard - the fix, if it is ever
needed, is to replace the `/*` catch-all with one rule per client-only path.

### What publishing does *not* do

Published edits live in KV, not in git. Redeploying does not erase them (the namespace is separate), but
the repo no longer describes the live site: a leaf edited from the panel while someone edits the same
field in `src/data/` is a silent conflict, and the code wins the moment the store is cleared. The panel's
**Sync** tab exists for this - it dumps the merged patch document so it can be pasted back into the source
files, and its footer says so on the page. Fold edits back within a day or two; treat KV as the hot path,
not the store of record.

Rollback needs no deploy: **History** restores any archived revision (the last 30) as a new revision, and
archiving happens automatically before every write, so a bad publish is always one tap from being undone.

### Editing the page itself

The **Content** tab edits leaves by dotted path, which is exact but means leaving the page you are
reading to find the field. The page editor is the same patch machinery pointed at the page: sign in,
and a bar appears on every page with **Edit this page**, a staged count, **Undo** and **Publish to main
site**.

Tap any text and it changes where it sits:

| What you tapped | What happens |
| --- | --- |
| A heading, label or price - the element holds the whole field | The element becomes editable in place. Type, then Enter to commit or Escape to cancel. Clicking away commits too |
| A piece of a longer paragraph | The whole field opens in a small editor, so the rest of the paragraph survives. The page shows the text as you type; Ctrl or Cmd + Enter saves |
| Text that could belong to more than one field | The editor asks which one you meant rather than guessing |

Edits are **staged**, never published by accident. The bar counts them, **Undo** puts the original back,
and only **Publish to main site** writes the patch document to KV. Until it does, a visitor sees the
bundled text. Publishing merges the staged edits with what is already published, so a page edit and a
`/dev` field edit can both be live at once.

Two things to know about how it works. The page shows text that `rich()` has re-shaped - markers
stripped, measurements wrapped, long prose split into paragraphs - so a tap usually lands on a piece of
a field rather than the field itself; that is why fragments open the whole field. And the same words
appear in more than one field in a few places, which is what the "which one did you mean?" card is for.

The editor ships as its own lazy chunk (`dist/assets/InlineEditor-*.js`) and only mounts when a session
is unlocked, so a visitor never downloads it. It reads the same content graph the page renders from, so
an edit shows up immediately - before it is published - and disappears on reload until it is published.

For local work, `node scripts/local-session.mjs` mints a dev session from `.dev.vars` and writes two
throwaway files into `dist/`. The token never leaves the process, a shell argument or a chat window.
Load `/__dl.html` from the local server, then delete the two files.

## Before pointing traffic at it

- Identity lives in `src/data/categories.ts` - brand, contact email, Instagram handle, service area,
  affiliate tag. That file and `VITE_SITE_URL` are the only two places it exists. The contact address
  is `ampworkshop.business@gmail.com` and the handle is `amp.workshops`; both are editable from the
  panel (`site.contactEmail`, `site.instagram`), and the footer link and the business markup's
  `sameAs` follow whatever is set there - leave the handle empty and the link disappears rather than
  pointing at a profile that doesn't exist.
- Check one guide in a raw-HTML view (`view-source:` or `curl`) after the first deploy - the point of
  the pre-render step is verifiable in the response body, not in the browser.
