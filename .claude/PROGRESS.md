# id4g — Session Progress

## Where things stand

**id4g ("I'm Down For The Gospel")** is a multi-product streetwear store deployed on
Vercel and git-connected, so **every push to `main` auto-deploys to production**. There
is no staging gate.

**Live at https://www.id4g.com** — `www` is canonical; the apex 308-redirects to it.

**🔴 STRIPE IS IN LIVE MODE. The site charges real cards as of 2026-08-14.**

Two products live (`brok3n-tee`, `jesus-john-316`). Admin back office at `/admin`:
orders/fulfillment, product catalog, lifestyle gallery, tracking import, profile.

### Review photos and video, Reviews page, custom-piece reviews (2026-12-31, live)

- **Photos and a clip on reviews.** The /review page has "Add photos or a video": up
  to 3 photos (JPEG/PNG/WebP, 20 MB) and 1 clip (MP4 or iPhone MOV, 30 s, 50 MB).
  Files go browser -> new public bucket `review-media` through one-file signed tokens
  (`createReviewUploadAction`, only for a valid review link, item in the order, not yet
  reviewed; 12 tokens max per item). Path `<orderId>/<itemId>/<uuid>.<ext>`. On submit
  `settleReviewMedia` checks each file is in that folder and uploaded, enforces 3+1,
  and deletes unused uploads. Saved in `reviews.media` (jsonb list of {path, kind}).
  The form works out the type from the extension when the browser leaves it blank, and
  relabels the File, because storage-js sends a File's own type and ignores
  `contentType` (untyped .mov was refused as application/octet-stream).
- **Display:** `ReviewMediaStrip` (thumbnails; tap opens a solid-black full-size viewer,
  Next/Previous, Escape). A video thumbnail says "Play" under it, never an icon over it.
  Product pages show it under approved reviews. Admin > Reviews shows media on each
  review with a Remove button per file (`removeReviewMediaAction`, deletes the file).
  Deleting a review deletes its files; Hide keeps them. The new-review email says how
  many photos/videos came with it.
- **/reviews page:** every approved review, overall rating, All / With photos /
  per-product (and "Custom pieces") filters, product thumbnail + link per review. No
  review schema (Google gives stars only on product pages). Linked from the footer only
  (`FOOTER_ONLY_LINKS` in nav-links.ts, after About) and only once 5 reviews are
  approved (`REVIEWS_PAGE_MINIMUM`, `hasReviewsPage`); below that it is noindex and out
  of sitemap.xml. Admin > Menu has a "Footer only" switch for it; switching it off also
  hides "See all reviews" on product pages and the sitemap entry. 2 approved reviews
  on 2026-12-31, so the link is not showing yet.
- **Custom pieces:** "Add order by hand" has "+ Add a custom item" (a name only). The
  line is stored in orders.items with its own random productId, variantId "custom",
  `custom: true`. Its review has product_id null and custom_item_id / custom_item_name;
  it shows on /reviews only ("Custom piece"), never on a product page.
- **Text review link** on each order page's Review section: an `sms:?&body=` link that
  opens Messages with "Hi <first name>! Thank you for supporting I'm Down For The
  Gospel. Would you leave a quick review of your piece? You can add a photo or a short
  video too: <link>". No phone number is stored.
- **Migrations** `20261231000001_review_media` (media column + bucket) and
  `20261231000002_review_custom_items` (product_id nullable, custom columns, check,
  partial unique index) were applied to live with Greg's explicit yes.
- **How it was checked (local site, live database):** test hand-added orders (no
  email) with test files: 40 s clip refused, second video refused, 2 photos + MOV
  uploaded and saved, unused uploads deleted, viewer/Next/Escape/phone width, admin
  remove/delete functions run directly (files gone), custom-item review saved with
  media and shown on /reviews (approved briefly; live had no /reviews yet), filters,
  footer link hidden under 5, Text link message. Admin form and order-page buttons seen
  on a temporary local page. All test orders, reviews and files deleted; 2 real reviews
  remain. Deploys `cab7428` and `4bf433c` Ready; live /reviews is 200 and noindex.
- **Not checked:** the real admin pages (need Greg's sign-in), saving a hand-added
  order with a custom item through the real form, Text review link on a real iPhone,
  and uploads from a real phone (tests used a Mac browser). HEVC iPhone clips may not
  play in some browsers; Greg sees each clip before approving.

### Forgot password for the admin (2026-12-11, live)

- **Flow:** "Forgot password?" on `/admin/login` > `/admin/forgot` (enter email) >
  emailed link to `/admin/reset/<token>` > new password typed twice > sign in.
  Endpoints `/api/admin/forgot` and `/api/admin/reset`; link logic in
  `src/lib/admin-reset.ts`; email is `sendAdminPasswordReset` in `order-email.ts`.
- **No table, no migration.** The link is `<userId>.<expiry>.<HMAC>`, signed with
  ADMIN_SESSION_SECRET over the id, expiry and the CURRENT password hash, so it lasts
  30 minutes and dies the moment the password changes (single use).
- The forgot endpoint answers the same for any email and sends the mail with `after()`,
  so neither wording nor timing reveals which emails are admins. Both endpoints are
  rate limited (5 per 15 minutes per IP, own buckets). `proxy.ts` lets `/admin/forgot`
  and `/admin/reset/*` through without a session cookie; nothing else changed there.
- A reset does not sign out existing sessions (tokens are stateless; same as changing
  the password from Profile).
- **How it was checked (local site):** unknown email, made-up and altered links, short
  and mismatched passwords, logged-out access to other admin pages (still redirected),
  then a full reset on a temporary `zz-reset-test-…@example.com` admin account created
  with Greg's OK: new password signed in, wrong one refused, used link dead. The test
  account was deleted; one admin remains and its row was not modified.
- **Not checked:** the real email (no mail service locally; dev prints the link to the
  server log instead, production never does). First real request on the live site is
  the test.

### Orders added by hand and review requests (2026-12-11, live)

- **Add order by hand:** Orders page > "Add order by hand" (`/admin/orders/new`,
  `ManualOrderForm`). Name, optional email, products with size, sale date, optional
  amount and note. For real sales made outside the website, so the customer can review.
- **No migration.** A hand-added order has `stripe_session_id = manual_<uuid>`; that
  prefix is the only marker (`isManualOrderSession` in `src/lib/fulfillment.ts`). It is
  saved as `fulfilled` on the sale date, so it stays out of the open queue, the tiles
  and the default Pirate Ship export. Nothing is emailed on save, and the daily review
  job skips these orders.
- **Review section on every order page** (`ReviewRequestPanel`): per-product review
  status, "Send review request" (emails now, can be re-sent) and "Copy review link".
  Works on checkout orders too, whatever their status, except cancelled.
- **How it was checked (local site, live database):** added a test order with two
  products, saw the tag and Review section, opened the review link, submitted a test
  review and saw "waiting for your approval" on the order; open-order tiles unchanged;
  phone width has no overflow and 44px buttons. Test order and review deleted; counts
  back to 3 orders, 0 reviews. Deploy `e4f8740` is Ready.
- **Not checked:** the email itself (local dev has no RESEND key, so Send showed the
  "didn't send" message as designed), Copy review link with a real click (the fallback
  text showed under a scripted click), and anything in the production admin. Greg signs
  in to localhost himself; Claude's session-token shortcut was blocked by the permission
  check on 2026-12-11.

### Blog, sharing and social icons (2026-12-08, all live)

- **Blog** at `/blog` and `/blog/<slug>`. Articles live in the `articles` table
  (migration `20261208000001_articles.sql`) as Markdown, rendered to React elements by
  `src/components/Markdown.tsx` (never as raw HTML). Three articles are published:
  `what-does-psalm-34-18-mean`, `handmade-christian-streetwear`,
  `how-to-wear-your-faith-without-being-cheesy`.
- **There is no blog editor in the admin.** Articles are written and published from
  Greg's Social Hub Mac app (vault `workflows/marketing/social-hub`), through
  **`/api/blog`**: GET tests the key, POST creates or replaces by slug, DELETE takes
  down. All need `Authorization: Bearer BLOG_PUBLISH_KEY`. The key is in `.env.local`
  and in Vercel production. Unset or under 32 characters means nothing can publish. An
  article containing `[ADD:` is refused. CORS is open because the Mac app has no web
  origin and the key is a header, not a cookie.
- **Blog link** is in the top menu after About Greg Romano and in the footer (Company).
  Both hide while the blog is empty, and `/admin/menu` has a switch for it. Articles are
  in sitemap.xml and llms.txt.
- **Share row** under each article and each product description
  (`src/components/ShareButtons.tsx`): Copy link, Facebook, X, Pinterest (products),
  Email, and "Send…" (the phone's share sheet) where the browser has one. Logs a GA
  `share` event. Instagram offers no web share link, so there is no Instagram button.
- **Social icons** in the footer: Instagram, TikTok and YouTube, all @id4gospel
  (`SOCIAL_LINKS` in `src/lib/nav-links.ts`). YouTube is also in the home page's
  Organization `sameAs` and in llms.txt.
- **How it was checked:** a test article was published, updated and deleted through the
  local site before deploying; menu, share row and icons were checked in a browser at
  desktop and phone width; every deploy was checked on www.id4g.com. **Not checked:** the
  "Send…" button on a real phone, and Update on site / Take down from Social Hub against
  the live site.
- **Migration history:** `supabase db push` also recorded `20261129000001_reviews` and
  `20261130000001_drops_and_editions`, which were already live but missing from the
  history. Local, remote and the folder now agree.
- Branch `blog` is merged into main and can be deleted. Branch `aeo-phase-2` (product
  Details fields, WIP) is untouched and still unmerged.

### Catch-up: 2026-10-08 to 2026-11-30 (92 commits, logged 2026-12-03)

This log wasn't updated during these sessions. The summary below comes
from the commit messages, not from re-testing each feature:

- **Shop structure:** dedicated pages for hoodies, tees, hats (renamed
  **Headwear**) and **1 of 1** originals. Sold one-of-ones stay visible
  with a "Sold / Custom version available" strip and a flat **$150 custom
  version**. The admin can hide menu items. Admin video thumbnails were
  added.
- **Sales and promos:** scheduled sale prices per product, an on/off
  switch, optional sale shipping, a **site-wide percent-off sale**, SALE
  tag colors, and a scheduled **announcement banner**. Promo codes don't
  stack on sale prices.
- **Drops:** drops and limited editions, with countdowns that can be
  switched on or off for the homepage, banner and shop card.
- **Emails:** branded **order confirmation**, an **owner alert for every
  new order**, Stripe checkout reminder / abandoned-cart emails (with
  product photos; the cart asks for an email), and the **welcome code
  emailed to new subscribers**. Sender name: "I'm Down For The Gospel
  Orders".
- **Welcome codes:** single use, no expiry, don't combine with other
  offers, one signup per email. The 30 days start when the site-wide sale
  ends. The email popup now hides for that visit only when dismissed, and
  for good after a signup (popup or footer). **This replaces the 7-day
  rule described in the 2026-10-07 section below.** The email signup is in
  the footer of every page.
- **SEO and feeds:** Google Merchant Center feed at `/feed.xml` (items per
  size, color, category), GA4 e-commerce, breadcrumbs, related products,
  category intros, product photos in the sitemap, a human-readable site map
  page, and **Bible verse pages** linked to the products that carry each
  verse. Checkout URL added for the Facebook / Instagram shop.
- **Policies:** all sales final (size exchanges on regular items), plus a
  Shipping & Returns page. Verified-buyer reviews were added.
- **Admin:** edit price and shipping inline, permanently delete a product,
  and see sale status in the products table.
- **Look:** a quieter, higher-end design (no sale tags on cards, Shop by
  Collection tiles, editorial lookbook), a compact header, and a phone
  add-to-cart bar.
- **Fix (2026-11-30):** a missing drop-countdown column no longer resets
  every setting (popup, banner, sale) to defaults.

### Done this session (2026-10-07)

**Dismissing the popup no longer hides it forever.** Closing it and signing
up both wrote the same localStorage flag, so one "No thanks" retired the
offer permanently — a visitor who was just busy on their first visit never
saw it again. Now two separate keys: signing up suppresses it for good (they
have their code), dismissing suppresses it for 7 days. Verified in a browser
across all four paths: shown on first visit, hidden after dismissing, shown
again once the 7 days lapse, and never again after an actual signup — not
even 400 days later.

**Product copy + alt text filled in for BROK3N Hoodie and the Bling Crown
Tee** (Greg's own wording). Their image alt text was raw camera filenames
(`C4834079-...png`), which tells a search engine nothing.

**Technical SEO — the storefront had almost none.** Every one of the seven
product pages served the ROOT layout's site-wide title and description, so
Google saw seven duplicates of the homepage and nothing named the product.
There was no sitemap, no robots.txt, no canonicals, no structured data, and
no `<h1>` on a product page.

Added: `generateMetadata` per product (title, description, canonical, OG and
Twitter cards), generated `sitemap.xml` from the live catalog (`force-dynamic`
so a new product is listed the moment it goes active), `robots.ts` pointing at
it, canonicals on `/`, `/about`, `/contact`, `/privacy`, `noindex` on
`/success` (it carries a Stripe session id and belongs in no index), Product
JSON-LD with price + availability, and Organization/WebSite JSON-LD on the
homepage. The product name became the `<h1>` — it was an `<h2>` with no `<h1>`
above it.

**`meta_title`/`meta_description` were DEAD COLUMNS.** Added by
`20260827000001`, whose own comment claimed `generateMetadata` in
`products/[slug]/page.tsx` read them — that function did not exist. They were
never read, never writable, and never populated. Now wired end to end, with a
`SeoField` editor on the product page that shows a live character count
against the ~60/155 Google actually displays.

**Two bugs caught only by looking at the rendered output**, not the code:
a product whose NAME already contains the brand ("BROK3N Tee — I'm Down For
The Gospel") got it appended twice; and schema/OG images were emitted as
relative paths (`/shirt-back.png`), which Google rejects in structured data —
invalidating the whole Offer block rather than just dropping the image. Both
are absolute and de-duplicated now.

**Google Analytics 4 (`G-BD5PFM2HKH`) on the storefront.** Added to the
`(store)` layout, NOT the root layout: that one also wraps `/admin`, so the
tag would have counted Greg's own back-office sessions as traffic and sent
order-page data to Google. Same reasoning that moved the cart out of the root
layout earlier. Uses `next/script` rather than the raw `<script>` tags Google
supplies — React strips script tags written into JSX, so the snippet pasted
literally would silently never run. Verified in a browser: storefront pages
define `gtag`, load the loader, and send a real `/g/collect` pageview hit;
`/admin/login` makes ZERO Google requests.

**Popup layout restyled to the reference Greg supplied.** Phone first, then
an always-visible consent checkbox with the full TCPA disclosure as its own
block beneath, then email, then "Sign me up". The checkbox no longer appears
only after a number is typed — in this order it sits directly under the phone
field, so it reads as that field's option. Ticking it with no number still
records no consent; the server ignores it.

**Homepage email/SMS signup popup, trading a one-time 15% code for contact
details (`/admin/email` to switch on and off).** Off by default. Appears 5s
after landing, once per visitor (localStorage), and the code is shown on
screen rather than emailed — there is still no email service wired up.

**Each signup gets its OWN code, capped at `max_redemptions: 1` by Stripe and
expiring in 30 days.** A shared code would be one string anyone could repost;
this way a screenshotted code is still only worth one order.

**The email is the PRIMARY KEY of `email_subscribers`, and that is the whole
anti-duplicate design.** The row is claimed BEFORE Stripe is called, so a
double submit loses the race at the database and gets the existing code back
instead of minting a second one. Check-then-create-then-insert would race
across serverless instances and hand one person two codes. Verified: repeat
submits, and casing/whitespace variants, all return the same code.

**Phone + SMS consent (`20261007000002`), and a privacy policy at `/privacy`.**
Phone is optional; the consent checkbox only appears once a number is typed,
since consenting with no number consents to nothing. Consent is stored as a
TIMESTAMP plus the EXACT disclosure text shown — TCPA needs proof that this
person agreed to this wording at this moment, and a boolean is not that. The
wording is imported from `SMS_CONSENT_TEXT` by both the popup and the policy
so they cannot drift. Numbers are normalized to E.164 (`+15551234567`) at the
door; an unparseable number is rejected rather than stored unsendable.

**NOTHING CAN ACTUALLY SEND SMS YET** — no provider (Twilio/Klaviyo) is wired
up, and no STOP handler exists. Numbers and consent are being collected for
when one is added; the policy already promises STOP works, so that must be
honored before the first message is ever sent.

**The off switch closes the ENDPOINT, not just the UI.** `/api/subscribe`
404s when the popup is off, since it is reachable by direct POST regardless of
what the homepage renders. It is also the only unauthenticated path that
creates Stripe objects, so it carries its own rate limit (5/hour/IP, separate
from the login limiter's 5/15min).

**Admin nav regression caught and fixed.** Adding "Email" as a seventh link
pushed the bar past its `xl` hamburger breakpoint — measured 1280-1536px, it
needed ~1366px, so 1280-1365px scrolled horizontally. Fixed by shortening
"Import tracking" to "Tracking" rather than moving the breakpoint to `2xl`,
which would have put a hamburger on every 1280-1535px laptop.

### Done this session (2026-09-19)

**The lifestyle uploader now uses the same signed-upload path as product
media.** It was the last place still POSTing a file to a server action, so it
carried Vercel's 4.5MB ceiling while its own validation advertised 8MB: every
lookbook photo in that gap would have 413'd as an unloadable page. Latent rather
than reported — photos are usually 1-2MB — and closed before it bit. Verified by
uploading a **5.6MB** PNG through the real admin UI (over the platform cap, under
our limit): signed URL -> direct PUT -> row recorded -> grid re-rendered. Test
image removed from the row and from storage afterwards.

**The lookbook can now be shuffled too, on its own switch (`/admin/lifestyle`).**
A second boolean on the settings singleton (`randomize_lifestyle`,
`20260919000002`) rather than reusing `randomize_products`, so either gallery
can shuffle while the other keeps its manual order. Off by default; the switch
is hidden below 2 images, where it provably could not change anything.

**Unlike the product grid, this shuffle runs in the BROWSER, once per mount —
and it has to.** The lookbook is PAGINATED with the page number in the URL, and
`/` is force-dynamic, so a server-side shuffle would deal a new order on every
request: clicking Next would repeat some photos across pages and never show
others. The lightbox indexes into the same list, so the order also has to hold
still while someone arrows through it. Dealt once in a `useState` initializer
and revealed via `useSyncExternalStore` (server snapshot false, client true) —
NOT a mount flag set from an effect, which is what `react-hooks/set-state-in-effect`
rejects, and not a shuffle during render, which would trip a hydration mismatch.

Verified in headless Chrome against the real 13-image gallery: paging all 3
pages showed **13 photos, 13 distinct, 0 duplicates**; 6 visits gave 6 different
orders; with the switch off, 6 visits gave the identical manual order; the
lightbox opened the photo actually clicked, arrow-right advanced to the next one
in the shuffled order, and the grid did not re-deal underneath it. No hydration
errors. 72x44px switch, no h-scroll at 390px.

**Product media can now be an MP4 video, not only a photo (`d479c9f`, fixed
by `410afe0`).** Uploaded from the same "+" tile, and ordered / made cover / removed
exactly like an image — video shares `products.images` and the `images` bucket
rather than getting a parallel list the admin would have to interleave by hand.

**The first version was BROKEN in production and Greg hit it immediately:** the
upload posted the file to a server action, and **Vercel caps a function request
body at 4.5MB**, so a real video 413'd and the admin saw "This page couldn't
load". The local verification missed it entirely because the synthetic test clip
was 83KB — well under a ceiling that only exists on Vercel. Now the browser PUTs
straight to Supabase with a signed token and the file never touches a function.
Re-verified by driving the real admin page in headless Chrome with a **30MB**
1920x1080 clip: signed URL -> direct PUT -> row recorded -> plays on the
storefront, no page error. `bodySizeLimit` was also corrected 25mb -> 4mb, since
anything above the platform ceiling is fiction.

**Video-ness is DERIVED from the URL extension (`src/lib/media.ts`), not stored.**
Every URL in that array is one this app uploaded and named itself
(`products/<id>/<uuid>.<ext>`), so the extension is reliable — and deriving it
means the image rows already in production needed no backfill, and no row can
carry a `kind` that disagrees with the file it points at.

**MP4 only, deliberately — `.mov` is rejected.** An iPhone `.mov` is usually HEVC,
which Chrome on Android and most Windows browsers will not play: it would upload
cleanly and look right to an admin on a Mac while showing a black box to a share of
real customers. There is no transcoding step on Hobby to normalize it, so the
format is restricted instead. Verified against the live API: `video/quicktime`
returns 415 `invalid_mime_type`.

**Video has its own 50MB cap; images stay at 8MB.** A short phone clip runs to tens
of megabytes. The limit is set on the BUCKET as well as in the action
(`20260919000001`) — the action can only see what the browser reports, while
Storage applies its own on the write path.

**Every render site had to branch, because `next/image` throws on a non-image
source** — one unguarded call breaks the whole page, not just the new feature.
Four sites: the product gallery, its thumbnail strip, the homepage card
(`ProductQuickView`), and both admin thumbnails (now one shared `CoverThumb` in
`ProductsTable` so the two cannot drift). The lightbox is image-only: a video
already plays inline with controls, so a modal copy would be a second player
competing with the first.

**Playback differs by context on purpose.** Gallery autoplays muted + looping WITH
controls; the homepage card drops the controls, since the whole tile is a `Link`
and a control bar would swallow taps meant to open the product; thumbnails and
admin lists never play and use `preload="metadata"`, so listing products does not
pull down a clip per row.

### Done this session (2026-09-16)

**🎉 THE FIRST REAL ORDER LANDED — the live webhook fired for the first time ever.**
Jeff Elder, BROK3N Tee Size L, `cs_live_b1rGaU…`. `orders` went 0 -> 1 row. Every
field reconciled against the live Stripe API, not just read back from the row:
$49.00 subtotal, `50OFF` -$24.50, **$24.50 charged**, Visa ••0728, `pi_3UGNHS…`
`succeeded`. It exercised **both** previously-untested paths in one go —
`delivery_method: "pickup"` (derived from the rate display_name, exactly as designed)
and the discount path (`amount_discount` + `discount_code` correct, so the 4-level
expand + second `promotionCodes.retrieve` works on a real order).

**`amount_tax: 0` is CORRECT, not a bug.** Buyer is in TX; CA is the only
registration. Stripe computed TX at 8.25% and returned
`taxability_reason: "not_collecting"` — positive evidence Stripe Tax works, rather
than an absence of tax. Nothing is owed to or filed with TX. Threshold monitoring is
**Dashboard-only** — every `/v1/tax/...thresholds` path 404s or rejects, so it cannot
be read or toggled from code.

**Discount codes can now be bounded: usage cap, start date, end date
(`ecb8676`).** The create form only ever sent a code + percentage, so every
code it had ever made was unlimited and permanent. Cap and end date are
Stripe's own create-only fields (so Stripe enforces them at redemption — no
window where a 26th customer slips through a 25-use code). The **start date is
ours**: Stripe has no start field, so a scheduled code is created INACTIVE with
`starts_at` in metadata and `syncScheduledCodes()` activates it once the time
passes — run on the checkout path and admin list, NOT a cron, because Hobby
allows one daily cron and a 9am sale would stay dark until the next run.
Dates carry the browser's UTC offset, since a bare `datetime-local` would be
read as UTC on Vercel and start a 9am sale at 2am Pacific.

**Storefront product order can now be shuffled per visit (`e299ff9`), with an
optional pinned #1 (`6c6312f`).** First version had a real flaw Greg caught:
with shuffle on, the drag/arrow ordering still saved but the storefront
ignored it, so a working save looked broken. Now one product can hold first
place while the rest shuffle, and the products table says when its order is
parked rather than silently accepting it. New
`site_settings` singleton table + `/admin/products` toggle, **off by default** so the
manual order stays the behavior until deliberately changed. Fisher-Yates, not
`sort(() => Math.random() - 0.5)` — the latter is biased toward the original order,
which on a 2-product catalog is almost exactly the bug being fixed. Verified over 12
requests on (7/5 split) and 6 off (identical every time). Works per-refresh only
because `/` is already `force-dynamic`.

### Done this session (2026-08-30)

**Discount codes, admin-managed and backed by Stripe.** New `/admin/discounts`
creates percent-off codes; checkout now shows Stripe's "Add promotion code" box
(`allow_promotion_codes: true`), and orders record `amount_discount` +
`discount_code`.

**Stripe is deliberately the source of truth, not a `discount_codes` table.**
Redemption, expiry and usage caps are enforced by the same system that takes the
money, so there is no second copy of that state to drift — and Stripe Tax
recomputes tax on the DISCOUNTED subtotal automatically, which is the part a
hand-applied discount silently gets wrong (it would under-collect CA tax on
every discounted order). A code is a Coupon (the percent) + a Promotion Code
(the customer-facing string); the admin presents the pair as one row.

**The `expand` depth bug this caught — worth remembering.** The webhook first
asked for `total_details.breakdown.discounts.discount.promotion_code`. That is
FIVE levels and **Stripe caps expand at four**, so the call 400s — which would
have broken the order insert for EVERY order, discounted or not, not just the
discount feature. At four levels `promotion_code` comes back as a bare id
string, so the code is now resolved with a second `promotionCodes.retrieve`,
wrapped in try/catch: losing the code label must never cost us the order row.

**Admin nav breakpoint moved `sm` -> `xl`.** Six links plus the wordmark, Live
site, avatar and Log out need ~1112px, so the bar scrolled horizontally below
that. Measured 390-1440px: `xl` is the first width where the full row fits.
This also **fixed a pre-existing overflow at 900px** that five links already had.

Verified in a real browser (create, deactivate/reactivate, duplicate rejection,
bad-percent rejection, 44px mobile tap targets, no h-scroll at 7 widths), and
end to end against the LIVE Stripe API: a code created through the admin UI
applies at checkout and the webhook extracts the right code and amount, with
the arithmetic reconciling. All test coupons/codes were deleted afterwards —
**Stripe has 0 coupons and 0 active codes**, and `orders` is still empty.

### Done 2026-08-29 — 27 commits

**1. Housekeeping first (`63961a4`, `da8dffa`).** The checkout was 49 commits behind;
after pulling, `npm install` had never been run against the new lockfile, so
`node_modules/@tiptap/` did not exist and `tsc` reported 8 phantom errors. Installing
fixed all eight with **no source change**. Then patched 6 high-severity advisories to
**0** (`next 16.2.10 → 16.3.3` + transitives), after checking the two scariest Next
advisories against this app's actual config — the proxy auth bypass needs single-locale
i18n (none here) and the rewrites SSRF needs a custom server (Vercel-managed, no
rewrites), so **neither was exploitable**. Re-pinned next to an exact version.

**2. Lifestyle gallery is now admin-managed (`5a64298` + follow-ups).** Was five
hardcoded `<Image>` tags. Now a `lifestyle_images` table with upload / drag-reorder /
alt text / remove at `/admin/lifestyle`. The storefront keeps the original hand-tuned
mosaic, now data-driven, **repeating every 5 images** with Prev/"N of M"/Next controls
that appear only above 5. Click-to-enlarge lightbox with arrow navigation across the
whole gallery. Reordering **auto-saves**; captions stay on the Save button.

**3. Admin profile photos + mobile overhaul (`7ca444a`, `6d1dd2e`, `9d0c1cf`).**
Circular avatar (`admin_users.avatar_url`), Live-site button, larger nav. Then a mobile
audit found four real problems, all fixed: the nav wrapped to five lines (~200px → 69px,
now a hamburger), the products table ran off-screen (now stacked cards), **reordering
did nothing at all on touch** (HTML5 drag events never fire on phones — added
up/down arrows), and 20px tap targets (now 44px). Admin images go one per row on phones.

**4. Local pickup at checkout (`165efb2`) — newest, least exercised.** Shipping was a
fixed line item on every order; it is now a Stripe `shipping_options` choice —
"Standard shipping" vs "Local pickup — free". **The address is still collected on
pickup orders on purpose**: Stripe Tax computes sales tax FROM that address, so
skipping it would silently under-collect CA tax. New `orders.delivery_method` column;
the webhook derives it from the **chosen rate's display_name, not a $0 amount**, because
comping shipping on a normal order would otherwise look identical to a pickup.

**5. Storefront polish.** Logo 40px → 104px (2.6x). About/Contact moved to pure `#000`
to match the homepage, and the paint-drip now fades via a radial mask — the PNG is a
rectangular photo with a dark background baked in, not a cutout, so `mix-blend-screen`
was showing its box edge. "About Greg" → "About Greg Romano" everywhere. Footer nav now
mirrors the header from one shared `src/lib/nav-links.ts`. Footer height 202px → 102px,
fonts 14px → 12px. Mobile hero shirt 342x354 → 390x473, full-bleed.

### Three bugs Greg found by clicking that testing missed

All three had a **correct data layer** and a broken browser experience, which is exactly
what DB-level verification cannot see. Worth remembering when verifying admin work.

- **Uploads appeared to do nothing** (`a04eae1`). They were writing rows and storing
  files the whole time; the grid never re-rendered. Two causes: the tile calls the
  action directly (so `revalidatePath` does not re-render), and `LifestyleGrid` seeded
  its order from props with `useState`, which reads them once. Greg ended up with a
  duplicate upload from clicking twice.
- **Remove crashed with a server error** (`4959360`). **React REPLACES a submit button's
  `name` with its own `$ACTION_ID_…` when the button carries a `formAction` server
  action**, so `name`/`value` never reaches the server. Fixed by binding the id into the
  action. The product image grid had the identical bug in Remove and Set-as-cover.
- **Lightbox X would not close** (`f93bb4d`). A regression from `cf26f9b`: removing the
  image container's max-width let it span under the X, and the container stops click
  propagation. Also fixed the gallery page resetting to 1 on reload (now `?lookbook=N`).

### NOT done / known gaps

- ~~No real-money order has ever been placed.~~ **RESOLVED 2026-09-16 — see below.**
  The live webhook fired, and the order exercised the pickup AND discount paths at once.
  The shipping path is still unexercised by a real card.
- **SMS numbers and consent are being COLLECTED but nothing can send them.** No
  provider is wired up and there is no STOP handler. `/privacy` already promises
  STOP works, so a provider plus a working STOP/HELP handler must both exist
  before the first marketing text is ever sent — that promise is live the moment
  the popup is switched on.
- ~~No welcome EMAIL either.~~ **Done 2026-11-30:** new subscribers are emailed their code.
- **`/api/admin/export` returns 500, not 401, when unauthenticated.** `requireAdmin()`
  throws, nothing catches it. No data is returned, so the security property holds; this
  is cosmetic and pre-existing.
- **Admin UI on production was never driven by Claude** — the live session secret
  differs from local, so all admin verification was done locally against the real
  database. Greg's click-throughs are the only production UI coverage. **He confirmed
  on 2026-08-29 that everything looks to be working**, including on a phone, after the
  three bugs below were fixed.
- Unmerged `origin/products-dashboard` (`3cfd6a6`) looks superseded by `cb64d49`.
- Tax: only California is registered; every other state gets $0. Historical `amount_tax`
  is null (unknown, deliberately not 0).
- Rate limiting is per-instance; shipping weight is an estimate (`UNIT_WEIGHT_OZ = 6`);
  no batch packing-slip view. (`getSupabase()` is no longer dead code: the admin upload
  tiles use it, as checked 2026-12-03.)
- Supabase still free tier; live Stripe branding empty. (Branded confirmation email done
  2026-11-27.)

## Next step(s)

- **Reviews with photos (new, 2026-12-31):** ask Greg to do the end-to-end test he was
  given: add an order by hand for himself with a custom item, tap "Text review link" on
  his iPhone and send it to himself, leave a review with a photo and a video, check it
  in Admin > Reviews (media, Remove), then delete it. This is the first run of the real
  admin form and of uploads from a phone.
- **Reviews page:** nothing to do until 5 reviews are approved; the footer link then
  appears by itself. Greg can switch it off in Admin > Menu > Footer only.
- **Forgot password (new, 2026-12-11):** ask Greg whether the reset email arrives on
  the live site (he does not need to finish the reset to check).
- **Reviews (new, 2026-12-11):** ask Greg whether "Send review request" delivered a
  real email from the live admin (first use is the first real test), and whether Copy
  review link copies. He plans to add a few past buyers by hand and ask the three
  existing `paid` orders.
- **Blog (new, 2026-12-08):** nothing owed. Ask Greg to try the "Send…" share button on his phone. If he wants rankings for the articles, the next build is Google Search Console in Social Hub (see the vault log).

1. **Done 2026-12-03:** `50OFF` and `ID4G` are both inactive in live Stripe (checked
   via the API). Greg doesn't need them. No other code is active except one
   unredeemed per-signup `WELCOME-` code.

2. **Jeff's order was handed over (Greg, 2026-12-03).** Greg chose to leave it as
   `paid` in the admin rather than mark it fulfilled (which would trigger a review email).
   Two other orders (2026-10-24, 2026-11-28) are also still `paid`; not yet asked about.

3. Optional: delete `origin/products-dashboard`; batch slip view; rotate
   `SUPABASE_SERVICE_ROLE_KEY`.

4. **Still true as of 2026-12-03 (checked in code):** no SMS provider and no STOP
   handler (see known gaps). `origin/products-dashboard` still exists.

5. **Open to-dos from the other Mac (as of 2026-11-29, merged from its memory inbox
   2026-12-03; verify live before acting):**
   - New drop to launch: product editor → "Drop & limited edition" (launch date, edition
     size); countdown spots toggle in Admin → Products → Drop countdowns.
   - Size guide / product details: waiting on Greg for fabric, fit, measurements per
     size, and care.
   - Stripe: Greg to turn on Google Pay, Link, Cash App Pay, Klarna, Afterpay
     (Settings → Payment methods). Apple Pay already on.
   - Meta/Instagram: @id4gospel is stuck in the "GSR Productions" business portfolio;
     Meta support contacted. Once moved: add to the "Greg Romano" portfolio, link to the
     Id4gospel Page (1263876263466792), add to the Id4gospel commerce account
     (1187588190262803). Catalog, feed and checkout URL already done.
   - **Jan 1, 2027:** holiday sale and banner end automatically. Offer Greg a new banner
     message. The old orange settings were #ff9900 / "25% OFF SITE WIDE SALE WITH FREE
     SHIPPING."

**Active plan:** none in progress. `~/.claude/plans/i-want-to-build-keen-lollipop.md` is
the fulfillment-dashboard design record — fully implemented, and it predates the
multi-product catalog, so its single-product assumptions no longer describe the app.

## Notes / gotchas

- **Stripe caps `expand` at FOUR levels.** A five-level path 400s the whole
  request, so one greedy expand in the webhook breaks the order insert for
  every order, not just the case you added it for. On a checkout session
  `total_details.breakdown.discounts.discount` is the deepest legal path;
  `.promotion_code` under it is one too many and must be a second retrieve.
- **Discount codes live in Stripe, not in our database** (`src/lib/discounts.ts`).
  A local `discount_codes` table would be a second copy of redemption state that
  can only drift, and applying a percentage ourselves before handing Stripe a
  price would under-collect CA tax, since Stripe Tax computes on the discounted
  subtotal. Admin CRUD calls the Stripe API; nothing about codes is stored here.
  Deactivate rather than delete a code — redeemed codes are referenced by those
  orders.
- **React clobbers a submit button's `name` when it has a `formAction` server action** —
  it becomes `$ACTION_ID_…`, so `name`/`value` never reach the server. Bind the value
  into the action instead (`action.bind(null, id)`). This cost a live crash once.
- **`revalidatePath` does not re-render for a DIRECT action call**, only for a form
  submission. A tile that calls an action as a plain async function needs
  `router.refresh()` too — and any child holding list state in `useState` must re-seed
  from props, or the fresh data is discarded anyway.
- **Verify admin work in a BROWSER, not just against the database.** All three bugs
  found this session had a perfectly correct data layer.
- **A per-visitor shuffle cannot be rendered on the server if the list is
  PAGINATED.** `/` is force-dynamic, so a server shuffle re-rolls on every
  request — including the request that serves page 2, which then comes from a
  different deal than page 1: photos repeat and others never appear. The product
  grid gets away with a server shuffle only because it is a single unpaginated
  grid. The lookbook shuffles client-side, once per mount, so the arrangement
  survives paging and the lightbox.
- **Randomizing in a client component is a hydration trap.** Shuffling during
  render makes the client's first paint disagree with the server HTML. Deal the
  order in a `useState` initializer and gate it behind `useSyncExternalStore`
  (server snapshot `false`, client `true`); a `useState`+`useEffect` mount flag
  does the same job but trips `react-hooks/set-state-in-effect`.
- **VERCEL CAPS A FUNCTION REQUEST BODY AT 4.5MB** — hard, infrastructure-level,
  returns 413 FUNCTION_PAYLOAD_TOO_LARGE, and **cannot be raised**.
  `serverActions.bodySizeLimit` in next.config.ts can only LOWER the limit within
  that ceiling, so any value above ~4.5mb is fiction in production: it was set to
  `25mb` here for months and looked fine, because no upload had ever been big
  enough to find out. The consequence is not a friendly error but an unhandled
  413, which the admin sees as "This page couldn't load".
  **So a file bigger than ~4.5MB can never travel through a server action.**
  Product media therefore uploads BROWSER -> SUPABASE with a short-lived signed
  token (`createProductUploadUrl` mints it, the browser PUTs, then
  `attachProductUpload` records the row after verifying the object exists). Only
  the token crosses the function boundary, so the request stays kilobytes no
  matter how big the file is.
- **`next/image` THROWS on a non-image source**, so every place that renders an item
  out of `products.images` must branch on `isVideoUrl()` first (`src/lib/media.ts`).
  A missed branch does not degrade to a broken thumbnail — it breaks the whole
  page. There are four such sites: `ProductGallery` (main + thumbnail strip),
  `ProductQuickView`, and `ProductsTable`'s shared `CoverThumb`.
- **Checking rendered HTML is NOT enough for `<video>`.** React serializes
  `autoPlay` / `playsInline` into the markup as camelCase attributes, which HTML
  does not recognize — they look broken in `view-source` but resolve to correct DOM
  properties on hydration. Verify with the hydrated DOM (headless Chrome via CDP:
  `v.autoplay`, `v.paused`, `v.currentTime`), not `curl` output.
- **Muted is not optional for autoplay** — browsers refuse to autoplay a video with
  sound, and iOS Safari needs `playsInline` or it hijacks playback into fullscreen.
  Confirmed autoplaying at 390px width.
- **Wait for a Vercel deploy to settle before testing it.** Checking too soon returned
  the previous build three separate times this session and looked like a failed change
  each time. `vercel ls` age of ~1m+ is a reasonable gate; a cache-buster alone does not
  help while the rollout is still in progress.
- **`db push` was NOT safe on this project until 2026-08-29.** Nine migrations were
  applied outside the CLI and unrecorded; a plain push would have re-run them, and
  `20260826000001` ends in an unconditional backfill that rewrites `products.position`
  from `created_at` — which would have silently swapped the homepage product order.
  Repaired with `migration repair --status applied`. History is correct now.

- id4g lives INSIDE the gregromanoart repo folder (`~/Desktop/CLAUDE/id4g`) but is its
  own git repo (github.com/gregsromano/id4g) and its own Vercel project
  (`greg-romano-art/id4g`, Hobby plan). The parent `.gitignore` ignores `id4g/`.
  **Commits for id4g work belong in the nested repo, not the outer one.**
- **This is Next.js 16.3.3 — read `node_modules/next/dist/docs/` before writing code.**
  Verified this session: `middleware.ts` → **`proxy.ts`** (named `proxy` export, Node
  runtime, not configurable); `cookies()`/`params`/`searchParams` are **async-only**
  (sync access removed); cookies can only be `.set()` in route handlers or server
  actions, never during render; `revalidateTag` now needs a second `cacheLife` arg
  **and** is unusable here (tags only attach to `use cache` — off, since
  `cacheComponents` is disabled — or tagged `fetch`; we use the Supabase client), so
  **use `revalidatePath`**.
- **`import "server-only"` works with no new dependency** — Next aliases it internally
  via `create-compiler-aliases.js`, shared by webpack and Turbopack. It's what makes an
  accidental client import of the service-role key a *build failure*.
- **CORRECTION to a previous note:** piping a value via stdin to `vercel env add` DID
  work correctly this session (`printf '%s' "$VALUE" | npx vercel env add NAME
  production`). The earlier claim that stdin silently stores empty strings was wrong,
  at least for CLI 54.18.6. Verify with `vercel env ls` either way.
- **`vercel env pull` blanks out ALL encrypted values as `""`** — it CANNOT be used to
  verify env values. Verify against live behavior instead.
- **The Vercel CLI is already authenticated on this machine** (`gregsromano-8203`), so
  `vercel env add` / `vercel --prod` work directly. Don't assume otherwise.
- Supabase project ref is `rmgprcrciwvhbspvdjbx` (id4g). `xzbdvkfzernuphuqfunr` is
  GREG ROMANO ART — a different project. `.env.local` is correct; don't "fix" it.
- `.env.local` holds local-dev admin credentials (`ADMIN_PASSWORD=local-dev-password-2026`)
  so `npm run dev` → `localhost:3000/admin` works immediately. Gitignored; unrelated to
  production values.
- Two Supabase projects exist and BOTH auto-pause. GREG ROMANO ART is currently
  INACTIVE and has no keepalive.
- **DNS: id4g.com is registered at GoDaddy**, not Vercel DNS. The local resolver cache
  lies — verify with `dig +short @ns39.domaincontrol.com id4g.com`.
- **Verified 2026-08-29 against the live Stripe API**: the LIVE webhook endpoint is
  `enabled`, pointed at `https://www.id4g.com/api/webhooks/stripe`, subscribed to
  `checkout.session.completed`, and the key in `.env.local` is `sk_live_`. So if a real
  order does NOT record, the endpoint config is not the cause — look at the handler or
  the Supabase insert.
- Stripe webhooks: LIVE `we_1U4SQlQzBlVRwUbhVr44MJKp` → `https://www.id4g.com/api/webhooks/stripe`.
  SANDBOX `we_1U4S6SJk6ewcig7x6JLZ9gEm` still points at `id4g.vercel.app` (harmless).

## History
- 2026-09-19 (later): **Lookbook shuffle**, on its own switch at
  `/admin/lifestyle` (`randomize_lifestyle`, `20260919000002`), independent of the
  product shuffle. Runs in the browser once per mount rather than on the server
  per request, because the gallery is paginated and a server shuffle would repeat
  and skip photos as visitors page through. Verified: 13 photos over 3 pages with
  0 duplicates, 6 visits / 6 different orders, identical order with it off.
- 2026-09-19: **Product media accepts MP4 video** (`d479c9f`). Shares the existing
  `products.images` array and `images` bucket, with video-ness derived from the URL
  extension so no backfill was needed. MP4 only — an iPhone `.mov` is usually HEVC
  and would show a black box to Android/Windows customers while looking fine on a
  Mac, and there is no transcoding available on Hobby. Bucket widened to 50MB for
  video (images still capped at 8MB in the action). All four `next/image` call
  sites now branch, since that component throws on a video source and would take
  the whole page down. Verified in headless Chrome against the hydrated DOM.
- 2026-09-16: **First real order** + bounded discount codes + storefront shuffle. The live webhook fired for the first time ever
  (`orders` 0 -> 1), exercising the pickup and discount paths simultaneously; all
  amounts reconciled against the live Stripe API. Confirmed $0 out-of-state tax is
  correct behavior, not a defect. Shipped the storefront shuffle toggle (`e299ff9`).
  Found that the discount admin can only ever mint uncapped, never-expiring codes.
- 2026-08-30: Added **admin-managed discount codes** (`/admin/discounts`,
  percent-off), backed by Stripe rather than a local table so redemption and
  tax-on-discounted-subtotal stay Stripe's job. Caught before shipping: the
  webhook's 5-level `expand` exceeded Stripe's 4-level cap and would have 400'd
  the order insert for every order. Moved the admin nav to a hamburger below
  `xl`, fixing a pre-existing 900px overflow too.
- 2026-08-29 (later): Session wrap-up. Greg confirmed the site and admin are working,
  phone included. Verified the LIVE Stripe webhook endpoint is enabled and correctly
  subscribed, and that `orders` is empty — a clean baseline for the pending first real
  order, which he is waiting on a friend to place.
- 2026-08-29: **Large session, 27 commits.** Fixed a broken checkout (missing deps) and
  patched 6 advisories to 0. Built the admin-managed lifestyle gallery (upload,
  drag-reorder, alt text, pagination, lightbox, auto-save order). Added admin profile
  photos and made the whole admin usable on a phone (hamburger nav, product cards,
  touch reordering — drag had never worked on touch at all). Added **free local pickup**
  as a checkout option alongside shipping, with a new `delivery_method` column. Storefront
  polish: bigger logo, pure-black About/Contact with a masked paint-drip, matched
  header/footer nav, tighter footer, bigger mobile hero. **Fixed three bugs Greg found by
  clicking** — silent uploads, Remove crashing, and the lightbox X not closing (the last
  a regression from earlier the same day). Repaired the migration history, which had
  made `db push` unsafe.
- 2026-08-29: Housekeeping. Ran the missing `npm install` (49 pulled commits had added
  tiptap but node_modules was never updated, so `tsc` reported 8 phantom errors), then
  patched 6 high-severity advisories to 0 (`next 16.2.10 -> 16.3.3` + transitives),
  checking the two scariest Next advisories against this app's actual config rather than
  assuming they applied — neither was exploitable here. Re-pinned next to an exact
  version. Rewrote this file, which was 3 weeks and 49 commits stale.
- 2026-08-25 to 08-28: **Multi-product catalog + real admin accounts** (49 commits, not
  logged at the time). Replaced the hardcoded single product with `products`/
  `product_variants` and admin CRUD; rebuilt checkout to resolve variants server-side
  with a point-of-sale metadata snapshot; added `/about`, `/contact`, footer, galleries,
  rich-text descriptions; replaced the shared admin password with an `admin_users` table
  + `/admin/profile`.
- 2026-08-19: **Fixed live RLS exposure on `orders`** (confirmed exploitable before
  fixing), **re-enabled Stripe Tax** now that CA registration is active, and **built +
  deployed the admin fulfillment dashboard** at `/admin` — password auth that fails
  closed, unfulfilled queue, packing slips, notes, and a Pirate Ship CSV round-trip
  (they have no public API). Two migrations applied to production. Verified live on
  www.id4g.com; the real order was used for a full round-trip test then restored.
- 2026-08-14 (later): **Custom domain live.** Pointed id4g.com at Vercel (GoDaddy apex
  A record → 76.76.21.21), so the apex now 308-redirects to www.id4g.com. Moved
  `NEXT_PUBLIC_SITE_URL` and the LIVE Stripe webhook to www.id4g.com.
- 2026-08-14: **Went live on Stripe.** Found the real reason orders never recorded —
  no webhook endpoint had ever existed in Stripe. Created endpoints in both sandbox
  and live, fixed the handler to fail loudly (500 + retry) instead of silently
  returning 200, and recorded the first-ever order row. Removed sales tax from
  checkout. Restored the auto-paused Supabase project and added a daily keepalive cron.
- 2026-07-28: Built cart + multi-item checkout, deployed id4g to Vercel (off local),
  set up Supabase CLI + separate project, wired Stripe webhook + receipts, polished
  confirmation page. Stripe Tax coded but dashboard registration + a live sandbox
  order test remained.
- 2026-12-03: Folded the other Mac's open to-dos (drop, size guide, Stripe payment methods, Meta portfolio, Jan 1 banner) into Next steps item 5.
- 2026-12-03: Confirmed `50OFF` / `ID4G` inactive in live Stripe; Greg doesn't need them.
- 2026-12-03: Jeff's pickup handed over; order left as `paid` at Greg's request.
- 2026-12-07: Repo folder moved to `~/claude code/workflows/sales/id4g` (vault Information Hierarchy). Vault `outputs/path-to-25k-per-line.md` has a pricing/growth plan for ID4G (one-of-ones back to full price after Dec 31, print partner for core line, church bulk orders). No code changes.
- 2026-12-08: Blog built and deployed (pages, `articles` table, `/api/blog` publish door for Social Hub); Greg published three articles. Then Blog in the top menu, a share row on articles and products, and Instagram/TikTok/YouTube icons in the footer. All live and checked.
- 2026-12-11: Orders can be added by hand in the admin, and every order page can send or copy a review link. Live; email send not yet confirmed on production.
- 2026-12-11: Forgot password added to the admin sign-in (emailed single-use link, 30 minutes). Live; real email not yet confirmed.
- 2026-12-11: Added `/api/orderboard/orders`, a read-only feed of paid orders for Greg's Order Board Mac app, locked to `ORDERBOARD_API_KEY` (set in Vercel production). Privacy policy now mentions the order-tracking app copy. Checked live: 401 without the key, orders with it.
- 2026-12-31: Shipping page now says shipping is currently free on every order (merged the leftover cloud-session branch `claude/project-thread-lbdxlr`; it can be deleted). Live.
- 2026-12-31: Reviews take up to 3 photos and a 30 s video (new `review-media` bucket, `reviews.media`); Admin can remove single files. Live, tested locally.
- 2026-12-31: Added /reviews (footer only, appears at 5 approved reviews, menu switch), custom-item lines on hand-added orders with their own reviews, and a "Text review link" button. Two live migrations applied with Greg's OK. Real admin form and phone upload not yet tried.
