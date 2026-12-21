# Beer search, with a memory

Trustworthy data is not data that looks tidy — it is data you can check. Vintri builds that
into pipeline records; this small service is built on the same belief. Every answer is
validated before it is written, every repeated question is answered from what has already
been proven, and every request names the person who asked.

That is the Vintri Technologies **Staff Software Engineer** take-home exercise: an Express +
TypeScript REST API over the Punk API v3, an embedded SQLite store, an `x-user` middleware,
Mocha/Chai/Sinon unit tests, caching — and the bonus Vue 3 + Vite + PrimeVue v4 front end.

**Live demo (temporary evaluation host):** <https://vintri-technologies.georgefielder.com/>
**Source:** <https://github.com/georgefielder/vintri-dev-test>

## What it does

- **`GET /api/beers?name=<beer>`** — searches the Punk API v3 catalogue for every matching
  beer and returns **only** `id`, `name`, `description`, `first_brewed`, `food_pairing`.
  Results are cached in memory (`memory-cache`, 5-minute TTL) and the response says whether
  it was a hit (`X-Cache: HIT|MISS`).
- **`GET /api/beers/catalog`** — the whole 415-beer catalogue with categories derived from
  the data (style from name/tagline/description, strength from ABV, first-brewed era), a
  thumbnail path, and facet counts. Cached for 10 minutes; this is what the browse/filter
  UI reads.
- **`POST /api/beers/:id/ratings`** — validates that the beer exists in the Punk API
  catalogue and that `rating` is an integer 1–5, then persists `{ rating, comments }` in
  `node:sqlite`.
- **`GET /api/beers/:id/ratings`** — the saved ratings for a beer, with count and average.
- **`GET /api/ratings/summary`** — every beer's rating count and average, plus the caller's
  own latest score, so each catalogue card can show what the ratings say.
- **`GET /beer-images/:id.webp`** — the Punk API bottle image, proxied and resized (96 px
  wide WebP, ~12 KB instead of ~300 KB) and cached. Not an API route: an `<img>` cannot
  send `x-user`, and the browser still makes no third-party request.
- **One Express middleware module** (`src/middleware/xUser.ts`) intercepts every request
  under `/api`: it requires an `x-user` header holding a valid email address
  (`local@domain.tld`) and persists the x-user plus request details (method, path, query,
  IP, user agent, time) to the same store.
- **Vue 3 + Vite + PrimeVue v4** front end — browse all 415 beers (each with its bottle
  thumbnail and its average rating), search instantly (multi-word queries fall back to
  any-word matches), filter by one or many categories (style / strength / first brewed),
  see exactly what is being filtered, rate a beer by clicking a star (hover previews 1–5)
  and read existing ratings. The about/privacy card is the first thing on the page, with
  links to the repo and to `AI-USAGE.pdf` / `AI-USAGE.md`.

## Setup and run

Requirements: **Node 22 LTS or newer**, npm. **No `.env` file is needed** — every setting has
a working default, so a fresh clone runs as-is (`.env.example` lists everything optional).

```bash
npm install
npm --prefix web install
npm run build
npm run web:build
npm start
# open http://127.0.0.1:3000
```

`npm start` serves the API and the built front end from one process (default port 3000),
with no API key and no database to create — the SQLite file is made on first start.

For development with reload:

```bash
npm run dev        # API on http://127.0.0.1:3000 (tsx watch)
npm run web:dev    # Vite on http://127.0.0.1:5173, proxies /api to :3000
```

Tests:

```bash
npm test           # Mocha + Chai + Sinon: 70 tests
npm run typecheck
npm run test:e2e   # Playwright smoke against a running server: 9 tests
npm run docs:pdf   # regenerate web/public/AI-USAGE.pdf from AI-USAGE.md
```

The e2e suite needs the server running (`npm start` in another terminal). It skips with a
named reason when the app is not answering. Rating writes only happen on localhost unless
`E2E_WRITE=1`; point it at the deployment with `E2E_URL=…`.

## API reference

Every endpoint under `/api` requires the header:

```
x-user: someone@example.com
```

The check mirrors the exercise's minimum: an `@` and a domain containing a period, with no
whitespace. A missing or malformed header answers **400** `INVALID_X_USER` before any route
runs. Every accepted request is logged.

### `GET /api/beers?name=<beer name>`

| Query | Required | Notes |
|-------|----------|-------|
| `name` | yes | Beer name to search (1–100 chars, trimmed). |

```bash
curl -H 'x-user: reviewer@example.com' \
  'http://127.0.0.1:3000/api/beers?name=punk'
```

Response `200` — an array of projected beers (this is the complete response shape; no extra
Punk API fields leak through):

```json
[
  {
    "id": 1,
    "name": "Punk IPA 2007 - 2010",
    "description": "Our flagship beer that kick started the craft beer revolution. …",
    "first_brewed": "04/2007",
    "food_pairing": ["Spicy carne asada …", "Shredded chicken tacos …"]
  }
]
```

Response header: `X-Cache: HIT` or `MISS` (the UI shows the same as a tag).

Errors: `400 INVALID_NAME` · `400 INVALID_X_USER` · `502 UPSTREAM_ERROR` ·
`502 UPSTREAM_UNAVAILABLE`.

### `GET /api/beers/catalog`

The whole catalogue, cached for 10 minutes (`CATALOGUE_CACHE_TTL_MS`), for browse and
category filtering. Every beer carries the five Task 1 fields plus `tagline`, `abv`,
`imageUrl` and derived `categories`:

```json
{
  "total": 415,
  "beers": [
    {
      "id": 1,
      "name": "Punk IPA 2007 - 2010",
      "description": "…",
      "first_brewed": "04/2007",
      "food_pairing": ["…"],
      "tagline": "Post Modern Classic. Spiky. Tropical. Hoppy.",
      "abv": 6,
      "imageUrl": "/beer-images/1.webp",
      "categories": { "style": ["IPA"], "strength": "Strong (6–8%)", "era": "2005–2009" }
    }
  ],
  "facets": {
    "style": [{ "value": "IPA", "count": 135 }],
    "strength": [{ "value": "Standard (4–6%)", "count": 119 }],
    "era": [{ "value": "2015–2019", "count": 242 }]
  }
}
```

Punk API v3 has no style field, so `src/categories.ts` derives the facets: style keywords
from name + tagline (description as fallback, `Other` when nothing matches), ABV bands
(Alcohol-free ≤0.5% · Session <4% · Standard 4–6% · Strong 6–8% · Imperial 8%+), and
first-brewed eras parsed from both `MM/YYYY` and `YYYY` values. Response header `X-Cache:
HIT|MISS`.

### `POST /api/beers/:id/ratings`

Body: `{ "rating": 4, "comments": "Hoppy and clean" }`

| Field | Rule |
|-------|------|
| `:id` | positive integer, and the beer must exist in the Punk API catalogue (checked live; 404/422 from the single-beer endpoint means it does not) |
| `rating` | **required**, integer **1–5** |
| `comments` | optional, string, trimmed, max 1000 characters |

```bash
curl -X POST -H 'content-type: application/json' -H 'x-user: reviewer@example.com' \
  -d '{"rating": 4, "comments": "Hoppy and clean"}' \
  'http://127.0.0.1:3000/api/beers/1/ratings'
```

Response `201`:

```json
{
  "id": 1,
  "beerId": 1,
  "rating": 4,
  "comments": "Hoppy and clean",
  "createdBy": "reviewer@example.com",
  "createdAt": "2026-12-21T18:23:06.372Z"
}
```

Errors: `400 INVALID_BEER_ID` · `400 INVALID_RATING` · `400 INVALID_COMMENTS` ·
`404 BEER_NOT_FOUND` · `400 INVALID_X_USER` · `502 UPSTREAM_ERROR`.

### `GET /api/beers/:id/ratings`

```json
{ "beerId": 5, "count": 2, "average": 4.5, "ratings": [ … ] }
```

### `GET /api/ratings/summary`

Per-beer counts and averages across every saved rating, plus `myRating` — the caller's
most recent score for that beer, `null` when they have not rated it. Not cached, so a
rating written a second ago is visible on the next request.

```json
{
  "totalRatings": 3,
  "beers": [{ "beerId": 5, "count": 2, "average": 4.5, "myRating": 4 }]
}
```

### `GET /beer-images/:id.webp`

The beer's Punk API bottle image, resized by this server with `sharp` to a 96 px-wide WebP
(~12 KB) and kept in an in-memory cache; `Cache-Control: public, max-age=604800, immutable`.
No `x-user` header, and no request-log row: an `<img>` cannot send one. `404` for an
unknown beer or a filename that is not `<digits>.webp`; `502` if Punk API will not serve
the image.

### Error shape

Every error uses one shape:

```json
{ "error": { "code": "INVALID_RATING", "message": "The rating must be an integer from 1 to 5." } }
```

### `GET /healthz`

No `x-user` required — infrastructure only: `{ "status": "ok" }`.

## How it is put together

```
src/
  app.ts                Express app factory: helmet + CSP, opt-in CORS, cache headers,
                        API routing, SPA fallback, one JSON error handler
  server.ts             Entry point: config, SQLite store, Punk client, cache, graceful shutdown
  config.ts             Environment parsing — fails fast on a bad number
  punkapi.ts            Punk API v3 client: pagination, field projection, upstream error mapping
  cache.ts              BeerCache over memory-cache + normalised cache key
  memoryCache.ts        Typed memory-cache wrapper — one instance per cache, shared by
                        cache.ts and catalogue.ts
  categories.ts         Style / strength / era derivation and facet building
  imagePaths.ts         /beer-images/:id.webp path building and parsing
  catalogue.ts          Whole-catalogue service with its own cache + in-flight coalescing
  store.ts              node:sqlite store: ratings and request_log tables
  middleware/xUser.ts   Task 3 middleware module
  routes/handle.ts      Route wrapper: one try/catch that forwards a throw to the error handler
  routes/beers.ts       Task 1 + Task 5 endpoint, and GET /api/beers/catalog
  routes/ratings.ts     Task 2 endpoint and GET /api/ratings/summary
  routes/images.ts      Beer thumbnails: proxy Punk API's image, resize, cache
test/
  xUser.test.ts         Task 4 — the middleware module (mocha, chai, sinon)
  beers.test.ts         Task 1 + 5 endpoint, catalogue route, caching, coalescing, errors
  ratings.test.ts       Task 2 validation, persistence, GET /api/ratings/summary
  images.test.ts        Thumbnail resize, in-memory cache, 404 and upstream failure
  punkapi.test.ts       v3 client: pagination, mapping, error paths
  categories.test.ts    style / strength / era derivation and facet counts
  catalogue.test.ts     catalogue cache, coalescing and failure retry
  store.test.ts         SQLite persistence across reopen
  app.test.ts           wiring, error shape, security headers, SPA serving
  e2e.test.mjs          Playwright browser smoke
scripts/                build-ai-usage-pdf.mjs (AI-USAGE.md → web/public/AI-USAGE.pdf)
web/                    Vue 3 + Vite + PrimeVue v4 front end (bonus) — src/pipeScene.ts is the
                        live three.js pipeline backdrop; public/pipe-plate.svg is its still plate
deploy/                 systemd unit, Caddy block, deploy script, take-down list
```

### Task map

| Task | Where | Tests |
|------|-------|-------|
| 1 — beer search endpoint | `src/routes/beers.ts`, `src/punkapi.ts` | `test/beers.test.ts`, `test/punkapi.test.ts` |
| 2 — rating endpoint + embedded store | `src/routes/ratings.ts`, `src/store.ts` | `test/ratings.test.ts`, `test/store.test.ts` |
| 3 — x-user middleware | `src/middleware/xUser.ts` | `test/xUser.test.ts`, `test/app.test.ts` |
| 4 — middleware unit tests | `test/xUser.test.ts` (mocha · chai · sinon) | — |
| 5 — caching | `src/cache.ts`, `src/routes/beers.ts` | `test/beers.test.ts` |
| Bonus — Vue 3 + Vite + PrimeVue v4 | `web/` | `test/e2e.test.mjs` |
| Extension — catalogue + categories | `src/categories.ts`, `src/catalogue.ts`, `GET /api/beers/catalog` | `test/categories.test.ts`, `test/catalogue.test.ts`, `test/beers.test.ts` |
| Extension — rating summary + thumbnails | `src/routes/ratings.ts` (`/summary`), `src/routes/images.ts`, `src/punkapi.ts` | `test/ratings.test.ts`, `test/images.test.ts`, `test/punkapi.test.ts` |

### Decisions and trade-offs

- **Punk API v3 requires `page`.** `GET /api/v3/beers` returns a plain JSON array with no
  total count. The client asks for `per_page=80` (the API maximum) and walks pages until a
  page comes back short. That is what makes "find all beers matching" true for broad terms —
  measured live: `beer_name=a` returned 333 beers over five pages. The docs were read from
  the live OpenAPI schema (`/api/v3/openapi.json`), and the pagination was probed with curl
  before the client was written.
- **The cache is consulted first, keyed on the normalised name**, so `Punk`, `punk` and
  ` PUNK ` share an entry. Empty results are cached; failures are not. Concurrent misses
  for the same term share one in-flight upstream request.
- **The embedded store is `node:sqlite`** — stdlib, no native dependency, the exercise's
  own suggestion. Node 22 prints an `ExperimentalWarning` on startup; the API used is
  stable for this purpose and Node 24 removes the warning.
- **Validation is deliberate:** beer existence is checked against the live catalogue rather
  than a hard-coded id range; the rating is an integer 1–5 (and the SQL table carries a
  `CHECK (rating BETWEEN 1 AND 5)` constraint as a second line); comments are optional but
  typed, trimmed and capped at 1000 characters; ids must be positive integers.
- **`x-user`** uses a slightly stricter pattern than "has an @ and a dot" so that spaces,
  double `@` and empty labels are rejected. The accepted value is trimmed and stored
  verbatim (case preserved) as the author of a rating.
- **`X-Cache`** makes Task 5 observable from curl and from the UI.
- **The UI loads the catalogue once and filters in the browser.** 415 beers is small
  enough that filtering (search + multi-select categories) is instant and offline after one
  request to `GET /api/beers/catalog`. `GET /api/beers?name=` keeps its Task 1 contract for
  the API itself.
- **Search is word-based with stem tolerance,** not a raw substring scan: a query word
  matches any word in the beer's own content (name, tagline, description, first brewed,
  style, strength, era, food pairing) that starts with the same stem — trailing `s` and
  `e` are dropped from the query — so `Spike` finds the two "Spiky" Punk IPAs and the one
  beer with "a spike of zesty hops", and `hops` finds "hoppy". Multi-word queries are
  matched with AND first; when no beer matches every word (e.g. "Punk IPA Stout") the UI
  falls back to any-word matches ranked by words matched, says so, and offers each word as
  a clickable term.
- **A clamped description is a control, not dead text.** Descriptions are cut at three
  lines; the front end measures whether the clamp really hides anything (`scrollHeight` vs
  `clientHeight`) and only then offers a Read more / Show less toggle. Clicking the
  truncated text works too.
- **Categories are derived, not invented:** Punk API v3 has no style field, so
  `src/categories.ts` reads style words from the name + tagline (description as fallback,
  `Other` otherwise), bands ABV into five strength groups, and parses first-brewed years
  (both `MM/YYYY` and `YYYY`) into eras. Counts shown on the chips are live: they answer
  "how many beers would this selection leave me with".
- **Ratings are append-only and the UI says so.** A repeat submission records another
  rating (Task 2's endpoint takes no uniqueness rule); the summary's `myRating` is the
  caller's *latest* score, which is what the card shows as "you rated 4/5".
- **Thumbnails are proxied rather than hot-linked.** Punk API's bottle images are ~300 KB
  PNGs (271 × 1058 px); 24 of them per page is 7 MB. `sharp` resizes each to a 96 px WebP
  (~12 KB) once, the result is cached in memory and by the browser, and the browser only
  ever talks to this host. `sharp` is the one native dependency added for it.
- **The rating summary is a separate, uncached endpoint.** The catalogue is cached for ten
  minutes; ratings change minute by minute, so folding them into the catalogue would have
  meant either a stale average or invalidating a 240 KB response on every star click.
- **The filter summary is built from state, not from text.** Every active search term and
  category is shown as a removable chip under the result count, next to Clear all, so a
  search that narrows 415 beers to 198 is visible rather than implied by the list.
- **No cookies and no analytics** anywhere in the app — see Deployment.

## Security

- **Helmet** sets the response headers: `Content-Security-Policy`, `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Strict-Transport-Security`, `Cross-Origin-Opener-Policy` and
  `Cross-Origin-Resource-Policy: same-origin`, plus helmet's other defaults.
- **The CSP is written for this app rather than left at helmet's default:**
  `default-src 'self'`, `script-src 'self'` (the bundle is one file under `/assets`, no inline
  script and no `'unsafe-eval'`), `connect-src 'self'`, `img-src 'self' data:` (thumbnails are
  served by this host, not hot-linked), `frame-ancestors 'none'`, `object-src 'none'`,
  `form-action 'self'`, `base-uri 'self'`. `style-src` keeps `'unsafe-inline'` because
  PrimeVue injects its theme as a `<style>` element at runtime. `upgrade-insecure-requests`
  is deliberately **off**: the live host is HTTPS-only (Cloudflare answers http with a 308
  and HSTS is sent), and the directive would break `http://127.0.0.1` during local review.
  Proven in a real browser: the Playwright run records **zero** console errors under the CSP.
- **CORS is off unless asked for.** The SPA calls its own origin, so no
  `Access-Control-Allow-Origin` is sent by default — nothing else may call the API from a
  browser. Set `CORS_ORIGINS` (comma-separated) to allow specific origins; the middleware
  then allows only those, only `/api`, and answers their preflight for `x-user`.
- `x-powered-by` is disabled, `x-user` is required on every `/api` request (Task 3), JSON
  bodies are capped at 16 kb, and the SQLite file is created on first start.

## Environment variables

| Variable | Default | Notes |
|----------|---------|-------|
| `PORT` | `3000` | |
| `HOST` | `127.0.0.1` | |
| `PUNK_API_BASE_URL` | `https://punkapi.dev/api/v3` | |
| `PUNK_API_TIMEOUT_MS` | `8000` | |
| `PUNK_API_PER_PAGE` | `80` | 10–80 (Punk's maximum) |
| `CACHE_TTL_MS` | `300000` | 5 minutes — search results |
| `CATALOGUE_CACHE_TTL_MS` | `600000` | 10 minutes — whole catalogue |
| `DB_PATH` | `./data/beer-ratings.sqlite` | created on first start |
| `WEB_DIST_PATH` | `./web/dist` | built front end; SPA fallback is only wired when `index.html` exists |
| `CORS_ORIGINS` | _(empty)_ | comma-separated browser origins allowed to call `/api` cross-origin; empty sends no CORS headers at all |

Every one of these is optional and `.env` is gitignored — nothing in the repository needs a
secret file to run, and `.env.example` is the list to copy if you want to change a value.

## Deployment

Live: <https://vintri-technologies.georgefielder.com/> — a temporary private evaluation deployment on
the `dvs-sites` droplet (systemd service on 127.0.0.1:4185, Caddy reverse proxy,
Cloudflare-proxied A record). Full steps: [deploy/README.md](deploy/README.md).
Take-down checklist: [deploy/TAKEDOWN.md](deploy/TAKEDOWN.md).

The deployment follows the deployment rules that apply — hashed assets `immutable`, every
other response `Cache-Control: no-store` so a deploy is visible on the next request, no
`www`, DNS created at deployment, `redir /index.html /`, clean removal — with two
**deliberate exceptions for this exercise**:

- **no Google Analytics**
- **no Google Search Console**

There are no cookies either, and `robots.txt` disallows crawling plus `X-Robots-Tag:
noindex, nofollow` is set at the proxy. The about/privacy card at the top of the page
carries the take-down instruction (after the Vintri evaluation, or by 31 January 2027).

## AI assistance

Read [AI-USAGE.md](AI-USAGE.md) — or the human-readable [AI-USAGE.pdf](web/public/AI-USAGE.pdf)
that is served at `/AI-USAGE.pdf` on the live site. It covers what AI tools were used,
where, and what was checked, changed or rejected.

## Repository

<https://github.com/georgefielder/vintri-dev-test> — public, MIT.

## Portfolio

[georgefielder.com](https://georgefielder.com/)
