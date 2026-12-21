# Beer search, with a memory

Trustworthy data is not data that looks tidy — it is data you can check. Vintri builds that
into pipeline records; this small service is built on the same belief. Every answer is
validated before it is written, every repeated question is answered from what has already
been proven, and every request names the person who asked.

That is the Vintri Technologies **Staff Software Engineer** take-home exercise: an Express +
TypeScript REST API over the Punk API v3, an embedded SQLite store, an `x-user` middleware,
Mocha/Chai/Sinon unit tests, caching — and the bonus Vue 3 + Vite + PrimeVue v4 front end.

**Live demo (temporary evaluation host):** <https://k7m3x9q2.georgefielder.com/>

## What it does

- **`GET /api/beers?name=<beer>`** — searches the Punk API v3 catalogue for every matching
  beer and returns **only** `id`, `name`, `description`, `first_brewed`, `food_pairing`.
  Results are cached in memory (`memory-cache`, 5-minute TTL) and the response says whether
  it was a hit (`X-Cache: HIT|MISS`).
- **`POST /api/beers/:id/ratings`** — validates that the beer exists in the Punk API
  catalogue and that `rating` is an integer 1–5, then persists `{ rating, comments }` in
  `node:sqlite`.
- **`GET /api/beers/:id/ratings`** — the saved ratings for a beer, with count and average.
- **One Express middleware module** (`src/middleware/xUser.ts`) intercepts every request
  under `/api`: it requires an `x-user` header holding a valid email address
  (`local@domain.tld`) and persists the x-user plus request details (method, path, query,
  IP, user agent, time) to the same store.
- **Vue 3 + Vite + PrimeVue v4** front end — search beers, see whether the answer came from
  cache, submit a rating and read existing ratings.

## Setup and run

Requirements: **Node 22 LTS or newer**, npm.

```bash
npm install
npm --prefix web install
npm run build
npm run web:build
npm start
# open http://127.0.0.1:3000
```

`npm start` serves the API and the built front end from one process (default port 3000).

For development with reload:

```bash
npm run dev        # API on http://127.0.0.1:3000 (tsx watch)
npm run web:dev    # Vite on http://127.0.0.1:5173, proxies /api to :3000
```

Tests:

```bash
npm test           # Mocha + Chai + Sinon: 43 tests
npm run typecheck
npm run test:e2e   # Playwright smoke against a running server: 4 tests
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
  app.ts                Express app factory: security headers, cache headers, API routing,
                        SPA fallback, one JSON error handler
  server.ts             Entry point: config, SQLite store, Punk client, cache, graceful shutdown
  config.ts             Environment parsing — fails fast on a bad number
  punkapi.ts            Punk API v3 client: pagination, field projection, upstream error mapping
  cache.ts              BeerCache over memory-cache + normalised cache key
  store.ts              node:sqlite store: ratings and request_log tables
  middleware/xUser.ts   Task 3 middleware module
  routes/beers.ts       Task 1 + Task 5 endpoint
  routes/ratings.ts     Task 2 endpoint
test/
  xUser.test.ts         Task 4 — the middleware module (mocha, chai, sinon)
  beers.test.ts         Task 1 + 5 endpoint, caching, coalescing, errors
  ratings.test.ts       Task 2 validation and persistence
  punkapi.test.ts       v3 client: pagination, mapping, error paths
  store.test.ts         SQLite persistence across reopen
  app.test.ts           wiring, error shape, security headers
  e2e.test.mjs          Playwright browser smoke
web/                    Vue 3 + Vite + PrimeVue v4 front end (bonus)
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
- **No cookies and no analytics** anywhere in the app — see Deployment.

## Environment variables

| Variable | Default | Notes |
|----------|---------|-------|
| `PORT` | `3000` | |
| `HOST` | `127.0.0.1` | |
| `PUNK_API_BASE_URL` | `https://punkapi.dev/api/v3` | |
| `PUNK_API_TIMEOUT_MS` | `8000` | |
| `PUNK_API_PER_PAGE` | `80` | 10–80 (Punk's maximum) |
| `CACHE_TTL_MS` | `300000` | 5 minutes |
| `DB_PATH` | `./data/beer-ratings.sqlite` | created on first start |
| `WEB_DIST_PATH` | `./web/dist` | built front end; SPA fallback is only wired when `index.html` exists |

## Deployment

Live: <https://k7m3x9q2.georgefielder.com/> — a temporary private evaluation deployment on
the `dvs-sites` droplet (systemd service on 127.0.0.1:4185, Caddy reverse proxy,
Cloudflare-proxied A record). Full steps: [deploy/README.md](deploy/README.md).
Take-down checklist: [deploy/TAKEDOWN.md](deploy/TAKEDOWN.md).

The deployment follows the nodejavascript.com site rules that apply — hashed assets
`immutable`, every other response `Cache-Control: no-store` so a deploy is visible on the
next request, no `www`, DNS created at deployment, `redir /index.html /`, clean removal —
with two **deliberate exceptions for this exercise**:

- **no Google Analytics**
- **no Google Search Console**

There are no cookies either, and `robots.txt` disallows crawling plus `X-Robots-Tag:
noindex, nofollow` is set at the proxy while the host is private.

## AI assistance

Read [AI-USAGE.md](AI-USAGE.md) — what AI tools were used, where, and what was checked,
changed or rejected.

## Portfolio

[georgefielder.com](https://georgefielder.com/) · [nodejavascript.com](https://nodejavascript.com/)
