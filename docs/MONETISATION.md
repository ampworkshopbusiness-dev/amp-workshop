# Monetisation build order

Three revenue paths are wired. Roughly in the order they'll make money for a solo operator.

## 1. Affiliate (live today, earns least first)

`src/components/money/Parts.tsx` builds every outbound link through one function,
`affiliateUrl()`, deep-linking to an Amazon *search* with the site's tag rather than a fixed ASIN,
so stock churn doesn't rot the page. `rel="nofollow sponsored noopener"` is set and
`Disclosure()` renders above every parts list - required by Amazon Associates and by the FTC, and
already placed.

To switch programs (e-bike parts specialists pay far better than Amazon on consumables): change
`affiliateUrl()` and the button label. Nothing else references the retailer.

What needs doing: register the Associates account, put the real tag in `site.affiliateTag`, and
replace generic `search` strings with the specific parts you actually use as you review content.

## 2. Lead-gen for the repair service (live, needs an inbox)

`LeadForm` posts JSON to `/api/lead` by default, which stores the enquiry for the `/dev` What's new list and
the customer thread and applies the bot check and per-address throttle. Set `VITE_LEAD_ENDPOINT` only
to send it to Formspree/Basin/a CRM instead. The form carries `symptomId`, `suspectId` and the page it
was sent from, so a lead arrives pre-triaged: you know what they already ruled out and where they gave
up. A "form started" beacon fires on the first focus, so an abandoned form shows in the Log too.

Placement is deliberate: after a safety stop, inline in the results, and on the service page. A
rider who hits "stop before you ride" is the highest-intent visitor the site will produce.

## 3. Membership (Stripe Checkout, live once the keys are set)

`/passes` sells one thing in two billing periods: **$12/month or $99/year**. Both include every paid
procedure, 10% off the visit fee on any repair (15% on the yearly plan), and email replies on your own
diagnosis. The discount is computed in `src/config/benefits.ts`, which is the only place the percentage
lives, so the `/service` examples and the coverage panel cannot quote a member price the rule does not
produce. It reduces the visit fee only. A stamp reward cancels labour minutes instead - the two sit on
different bill lines, so one job can use both, and neither program discounts labour or parts. Because
the owner bills a job by hand, the page price is
an offer, not an invoice: the reply is where the discount is applied. `/account` shows the
member their plan, status, renewal date and days left, and lets them cancel at period end, resume, or
switch plan. Cancelling never cuts access mid-period; a plan change is prorated on the next invoice.

Billing is Stripe **hosted Checkout** in subscription mode, so no card number touches this origin and
the site needs no payment library. `POST /api/checkout` creates the session server-side and records the
attempt in KV *before* redirecting - that is what lets the Log show "opened checkout and did not pay".
The success URL carries only the session id; `/api/entitlement?session_id=…` asks Stripe with the
secret key and mints the signed, httpOnly `ampmember` cookie only if that session really paid. The
`/api/stripe-webhook` handler is the billing record: it verifies the Stripe signature, is idempotent
per event id, and keeps subscriptions current even when the member never returns to the site.

Dashboard work still outstanding (the code ships inert without it):

1. Create the two recurring Prices in Stripe - $12/month and $99/year - and set
   `STRIPE_PRICE_MONTHLY` / `STRIPE_PRICE_YEARLY`. The page copy and the charged amount can only
   disagree if a dashboard price is changed without updating the other.
2. Add the webhook endpoint and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Set `STRIPE_SECRET_KEY` and a separate `MEMBER_TOKEN` (see [DEPLOYMENT.md](DEPLOYMENT.md)).

Until then `/api/checkout` answers `503`, `/passes` says billing is not open, and no button can take a
card. That is the intended state, not a bug.

**The gate is still presentation, not access control.** `PremiumGate` now asks
`/api/entitlement`, but the premium `Cause` payloads still ship in the app bundle because the guide
data is imported by the app. Anything the browser has already downloaded can be read. Do not describe
the membership as DRM. The next real step is moving premium payloads (pinouts, test values, teardown
order) out of the client bundle into an authenticated endpoint, or a database/CMS, before the paid
corpus is what people are actually buying. What the membership can honestly sell today is the work,
the support and the visit-fee discount.

Keep the free tier exactly as valuable as it is now. The free diagnosis is the marketing - weaken it
and the funnel stops working.

The `/dev` **Log** tab is the owner's read on all of it: deduped page views, parts clicks, forms
started, checkout attempts (opened / abandoned / paid), subscriptions and repair enquiries. Money
figures there come from what Stripe actually charged, not from page copy, so a price mismatch becomes
visible rather than silent. View counts are reach, not analytics: one per browser per page per day, no
pixels and no visitor ids.

A member is not locked to the browser they paid on: **sign in with Google** on the account page proves
an email to Stripe's satisfaction and mints the same member cookie - the flow grants nothing itself,
it only tells the site which subscription to ask Stripe about. The saved bike and message thread
follow the same email via `/api/customer/lookup`. Purchases trigger the shop's own emails - a
confirmation with what was bought and the account link, and a one-time welcome with the
ten-second tour - sent through the Gmail relay in `scripts/gmail-relay.gs`; Stripe's own receipts and
renewal invoices still arrive separately and automatically.

## Traffic reality

Affiliate and paid content both need search traffic, and the pages built for it are `/guide/:slug`.
`npm run build` now pre-renders each one into a real HTML file with its own title, description and
`og:*` tags, so the corpus is crawlable without giving up the interactive client. See
[DEPLOYMENT.md](DEPLOYMENT.md) - "Sitemap, robots and the OG image". That removes the reason to
switch frameworks; a rebuild step is all SSG was ever going to buy here.

What pre-rendering does *not* do is create traffic. The content model is structured for it: symptom
titles are written in rider language, which is what people actually search ("ebike dies on hills but
works after resting"), not service language. Depth is the remaining lever - one complete path per
category beats twelve thin ones.

## What not to do

No ads. No selling lead lists. Don't accept paid placement in parts lists - the "before you order"
warnings are the reason anyone will trust the recommendations, and that trust is the product.
