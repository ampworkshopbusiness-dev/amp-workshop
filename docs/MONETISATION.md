# Monetisation build order

Three revenue paths are scaffolded. Roughly in the order they'll make money for a solo operator.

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

`LeadForm` posts JSON to `VITE_LEAD_ENDPOINT` when set - point it at Formspree/Basin/Netlify Forms
or your own endpoint. Without it the button falls back to a prefilled `mailto:`, so nothing is dead
on a local build. The form carries `symptomId` and `suspectId`, so a lead arrives pre-triaged: you
know what they already ruled out before they email you.

Placement is deliberate: after a safety stop, inline in the results, and on the service page. A
rider who hits "stop before you ride" is the highest-intent visitor the site will produce.

## 3. Paid guides (scaffolded, deliberately not functional)

`PremiumGate` renders a lock panel on any cause with `premium: true`. `useEntitlement()` reads a
`localStorage` flag and accepts only the dev code `AMPWORKSHOP-DEV`.

**This is not access control.** Anything the browser has already downloaded can be read. Do not take
money behind it. The correct sequence before charging anyone:

1. Move premium `Cause` payloads (pinouts, test values, teardown order) out of the client bundle
   into a folder that is not imported by the app - or into a database/CMS.
2. Serve them from an authenticated endpoint: a Cloudflare Worker, Vercel/Netlify function, or a
   Supabase/R2 signed URL.
3. Stripe Payment Links for the one-off $12 pass; a Stripe Checkout subscription for the annual.
   `client_reference_id` carries the guide id, and the success URL redirects to a handler that
   issues a short-lived server-signed token.
4. Keep the free tier exactly as valuable as it is now. The free diagnosis is the marketing - weaken
   it and the funnel stops working.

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
