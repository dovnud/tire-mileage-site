# tire-mileage-site
Static Astro prototype: NHTSA UTQG tire treadwear lookup + cost-per-mile calculator. See `PLAN.md`.

```
nvm use          # Node 22.23.4+
npm install
python3 scripts/pull_nhtsa.py && python3 scripts/normalize.py   # optional: refresh data
npm run build              # ~57-page prototype (noindex preview)
npm run build:full         # all lines + sizes with 5+ lines (~3.4k pages)
```
Env: `SITE_URL` (canonical origin), `PREVIEW=0` (drop noindex), `FULL=1`.
Data: NHTSA tire ratings API (US government work). No prices are shown. Maker warranties only where cited (`src/lib/makers.ts`). The site does not run ads.

Retailer links: all built by `buildRetailerUrl(retailer, brand, line)` in `src/lib/retailers.ts`. Amazon links carry the Amazon Associates tag `tag=tiremileage-20` only (set env `AMAZON_TAG=` empty at build time to disable the tag; any other value is ignored). All other retailers stay plain; CJ is not approved. `rel="sponsored nofollow noopener"` and the disclosure "As an Amazon Associate I earn from qualifying purchases." (footer, disclosure strip, Where-to-buy, About, Methodology) must stay: `npm run check` asserts both. Retailer and Amazon buy clicks fire GA4 `affiliate_shop_click` when `gtag` is present.

Operational note (unverified for this account): Amazon's Associates Program Operating Agreement, section 5, requires that exact statement to be clearly and prominently displayed (https://affiliate-program.amazon.com/help/operating/agreement, read 2026-10-25). The agreement page does not state the account-approval or qualifying-sales requirements, so those are not documented here; confirm account status in Associates Central.

```
npm run check        # broken links, duplicate titles, JSON-LD, noindex, rel attrs (needs a build)
npm run screenshots  # desktop/mobile PNGs into screenshots/
npm run deploy       # production build + check. Publishing is the Git-connected Pages project, not an upload
```

Production is the Cloudflare Pages project `tiremileage`, GitHub `dovnud/tire-mileage-site`, production branch `main`. Build command: `PREVIEW=0 node scripts/copy-downloads.mjs && npm run build:launch`. Output directory: `dist`. Node `22.23.4`. A push to `main` publishes the site, the `functions/` directory, and the D1 binding `DB` (`tiremileage-subscribers`). Do not run `wrangler pages deploy` against this project: a direct upload replaces the Git deployment and leaves `POST /api/subscribe` with no Function.

## Launch (tranche 1)
```
npm run build:launch   # PREVIEW=0 TRANCHE=1 SITE_URL=https://tiremileage.com, writes dist/_headers + IndexNow key file
PREVIEW=0 npm run check
PREVIEW=0 SITE_URL=https://tiremileage.com node scripts/indexnow.mjs --submit
```
Push `main` to publish. IndexNow is a separate resubmit after that deploy.
IndexNow key lives in `indexnow-key.txt` (public by design; served at `/<key>.txt`). See `gsc-bing-handoff.md`.

## Google Analytics 4 (off by default)
`GA4_ID` (build-time env var, read in `src/lib/site.ts`) is empty by default, which outputs nothing. To enable:
`GA4_ID=G-XXXXXXXXXX npm run build:launch` then deploy. The loader (in `src/layouts/Base.astro`) injects gtag.js asynchronously after window load + idle, and is skipped when Do Not Track or Global Privacy Control is on. `/privacy/` renders its Google Analytics 4 section (cookies, DNT/GPC handling, opt-out) only when the same variable is set; with it empty the page has no Google Analytics text at all. `npm run check` (with the same `GA4_ID`) asserts both modes.

## Legal pages and contact
Always built and in the footer, sitemaps, HTML sitemap and `llms.txt`: `/privacy/`, `/terms/`, `/affiliate-disclosure/`, `/disclaimer/` (list in `LEGAL_LINKS`, `src/lib/site.ts`; revision date `LEGAL_REVISED`/`PRIVACY_REVISED`, update when wording changes). `/contact/` is gated by `CONTACT_EMAIL` (build-time env var, `src/lib/site.ts`). **Default: `contact@tiremileage.com`**, so a plain `npm run build:launch` keeps /contact/ in the footer, privacy, terms, about, sitemaps, `llms.txt` and the IndexNow list. To change the address: `CONTACT_EMAIL=other@domain npm run build:launch` (run `npm run check` with the same value). To turn contact OFF: `CONTACT_EMAIL= npm run build:launch` (page not generated; no links, no sitemap entries). The address is shipped reversed and rebuilt by a tiny script (light scraper protection). Never put a personal mailbox in the repo.
