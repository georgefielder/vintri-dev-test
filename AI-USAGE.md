# AI usage

This exercise allows AI coding assistants. This is what was used, where, and how the output
was checked.

## Tool used

**GitHub Copilot in VS Code** (agent mode, DeepSeek Flash model through the Copilot SDK —
local shell tool access, no autonomous sending or deployment without an explicit instruction).

Used for:

- **Scaffolding** — project layout, `package.json`/`tsconfig`, the Express app factory, the
  `node:sqlite` store wrapper, the Punk API client, the Vue 3 + PrimeVue v4 shell.
- **Tests** — the Mocha/Chai/Sinon suite for the `x-user` middleware and the endpoint and
  client tests; the Playwright smoke.
- **Design review of small choices** — error envelope shape, cache key normalisation,
  in-flight request coalescing, validation limits.
- **UX review and front-end rebuild** — a Product Designer review of the working page
  (multi-word search, browse path, privacy copy, accessibility, mobile layout) drove the
  second pass: the about/privacy card at the top, whole-catalogue browse, category facets,
  instant search with an any-word fallback, and the AI-usage PDF.
- **Third pass, from the author's own use of the page** — a five-star control that
  highlights 1–N on hover and saves on click, the average rating on every card, a bottle
  thumbnail per beer, counts in parentheses on the facet chips, and a row of removable
  chips saying what is actually being filtered.
- **Fourth pass** — a report that searching "Spike" found one beer. Measured against the
  whole 415-beer catalogue: exactly one beer contains the letters `spike` ("a spike of
  zesty hops") and two contain "Spiky" in the tagline, which a substring scan cannot see.
  The matcher became word-prefix with a simple stem (`spike`→`spik`), so "Spike" now
  returns 3 and "hops" also finds "hoppy". Clamped descriptions became expandable.
- **Docs and deployment config** — README, deploy unit / Caddy block, CI workflow.

Not delegated: the technical facts about the third-party APIs. The Punk API v3 behaviour
was read from the live OpenAPI schema (`https://punkapi.dev/api/v3/openapi.json`) and probed
with `curl` before the client was written — the model's memory of Punk API v1/v2 was not
trusted, because v3 requires `page`. The same rule was applied to the categories: Punk API
v3 has no style field, so the facets are derived from the live 415-beer catalogue's own
text and numbers, not assumed.

## What was checked, changed or rejected

Everything generated was run. The failures the checks caught and what was done about them:

| Caught by | Problem | Change |
|-----------|---------|--------|
| `npm test` | `memory-cache` exports a module-level singleton, so tests leaked cache entries into each other (HIT where MISS was expected, zero upstream calls where one was expected) | rewrote `BeerCache` to hold its own `new Cache()` instance |
| `npm test` | `Cache-Control: no-store` was missing on `/healthz` — the header middleware was registered after the route | moved the middleware above the first route |
| `npm run test:e2e` | `res.sendFile` requires an absolute path; a relative `WEB_DIST_PATH` returned 500 on `/` | resolved the path with `path.resolve` in `createApp` |
| `npm --prefix web run build` | `vue-tsc` 3.4.4 cannot read TypeScript 7's `./lib/tsc` export | pinned the web package to `typescript ~5.9.3`; backend stays on 7.1.2 |
| live probe of Punk API | v3 `/beers` requires `page`, returns a plain array with no total count, `per_page` max 80 | client walks pages until a short page (measured: `beer_name=a` → 333 beers over five pages); a single stuck page cannot loop forever (`maxPages`) |
| UX review of the first build | "Punk IPA Stout" returned zero (the API does one substring test); there was no browse path; the privacy copy said the email was kept "in this browser only" while the server logs it; other reviewers' emails were displayed | front end rebuilt on `GET /api/beers/catalog`: instant multi-word search with an any-word fallback that says so, 415-beer browse, style / strength / era category chips with live counts, about/privacy card at the top, reviewer emails masked, star ratings labelled for screen readers |
| live catalogue check | style words, strength bands and eras must cover all 415 beers | 27 style labels derived (17 beers fall back to `Other`, 51 carry more than one style); ABV bands and eras parsed from both `MM/YYYY` and `YYYY`; unit tests pin every boundary |
| PDF check | `/AI-USAGE.pdf` must not drift from `AI-USAGE.md` | `scripts/build-ai-usage-pdf.mjs` renders the markdown with `marked` and prints it through Chromium — regenerate with `npm run docs:pdf` |
| live probe of Punk API images | `image` is a bare filename (`001.png`) served at `/api/v3/images/{filename}`, and each one is a ~300 KB, 271 × 1058 px PNG — 24 per page would be 7 MB | server-side proxy plus a `sharp` resize to a 96 px WebP (~12 KB), cached in memory and by the browser; the browser never calls a third party, which keeps the privacy card's wording true |
| browser check of the new cards | the rating line rendered as "4.0from 1 rating" — Vue strips the whitespace between inline elements | `.beer-rating` is a flex row with a gap; the e2e test now asserts the spaces |
| search report ("Spike" found one beer) | a raw substring scan cannot match "Spiky", and 415 beers hold exactly one literal "spike" | word-prefix matching on a stemmed query (`spike`→`spik`): 3 results, and `hops` → 194 rather than 106 |
| `npm test` timing | the suite passed in 287 ms and then sat for a minute: `memory-cache`'s TTL timer is not `unref`d, so the catalogue's 60 s TTL kept Node alive | Mocha runs with `--exit` |
| first attempt at the rating stars | PrimeVue's `Rating` toggles the score to null when the same star is clicked again and pre-selects a value | own radiogroup of five buttons: hover previews, click sets the score and saves, nothing is pre-selected until a star is chosen |
| first screenshot of the live background | the canvas sat at `z-index: 0` **inside** `.site`'s stacking context, so it painted over the text rather than behind it | `.backdrop` is `position: fixed; z-index: -1`; the cards got a navy plate and the catalogue card is solid, so the lines never run through the words |
| `npm --prefix web run build` after adding three.js | the main bundle jumped from 392 kB to 875 kB | `import('./pipeScene')` from a `requestIdleCallback` after `load` — three.js is its own 484 kB chunk and the main bundle is back to 392 kB |
| first render of the pipeline wire | a vertical riser is parallel to the world up vector, so the cross product that lays out its rings was zero and the geometry came back NaN | the reference vector flips to `(1,0,0)` when the segment is near-vertical |
| reduced-motion check of the backdrop | the canvas path must not be the only picture a visitor sees | `public/pipe-plate.svg` is the same pipeline drawn once (same geometry, same camera) and is the stylesheet picture; the scene returns before the renderer is created when `prefers-reduced-motion: reduce` matches |
| e2e suite | an animated canvas in a headless browser is drawn in software at a high CPU cost | the shared context emulates reduced motion (the still plate); one test opens its own `no-motion-preference` context to exercise the live canvas |

Rejected or deliberately not done:

- **A hard-coded beer-id range** (1..415) for Task 2 — the catalogue can change; existence is
  checked against `GET /api/v3/beers/{id}` and 404/422 means "not in the catalogue".
- **Auth beyond the brief** — no sessions/JWT/CORS; `x-user` is exactly the middleware the
  exercise asks for, and the SPA is served same-origin.
- **A JSON-file store** — `node:sqlite` was chosen because it is the exercise's own
  suggestion and gives a real `CHECK (rating BETWEEN 1 AND 5)` constraint and transactions
  with no native dependency. (Node 22 prints an `ExperimentalWarning`; noted in the README.)
- **Requiring `comments`** — the brief specifies validation for the id and the rating only;
  comments are optional, typed, trimmed and capped at 1000 characters.
- **Google Analytics / Search Console on the deployment** — normally part of the author's
  site standard, but deliberately excluded for this temporary private evaluation host.
- **Changing Task 1's endpoint into a full-text search** — `GET /api/beers?name=` keeps its
  single-name contract; the UI loads `GET /api/beers/catalog` once and filters in the
  browser so search and category toggles are instant and offline.
- **Sorting only by name when every word matches nothing** — "Punk IPA Stout" falls back to
  any-word results ranked by words matched, with a notice and clickable terms, rather than
  an empty screen.
- **Hot-linking Punk API's images** — simpler, but it would make the browser call a third
  party (contradicting the privacy text) and ship 300 KB per thumbnail. The server proxies
  and resizes instead; `sharp` is the one dependency added for it.
- **Folding the rating average into `GET /api/beers/catalog`** — the catalogue is cached for
  ten minutes, so a rating written a moment ago would not show until the cache expired.
  A separate `GET /api/ratings/summary` is cheap and always current.
- **Premature star ratings in the database** — ratings are append-only, so an accidental
  click cannot be undone; the dialog therefore neither pre-selects a score nor submits on
  hover, and the card shows "you rated N/5" so a second click is a deliberate act.

## Representative prompts

Condensed examples of the instructions given to the assistant:

> Build the Vintri Staff Software Engineer take-home as a TypeScript Express API on Node 22:
> Task 1 beer search (Punk API v3), Task 2 ratings in an embedded store, Task 3 x-user
> middleware, Task 4 Mocha/Chai/Sinon tests for the middleware, Task 5 caching — plus the
> bonus Vue 3 + Vite + PrimeVue v4 front end.

> Read the live Punk API v3 OpenAPI schema and probe the endpoints with curl; confirm the
> page parameter and pagination behaviour before writing the client.

> Add the x-user middleware tests: missing header, malformed addresses, valid address,
> request details persisted, and a store failure passed to the error handler.

> Deploy the built app to an obfuscated subdomain of georgefielder.com with no Google
> Analytics and no Search Console, following the deployment rules (cache headers, no www,
> DNS at deploy), and write a take-down checklist.

> Review the functional UI/UX; remove Node.js branding; put the about/privacy card first
> with repo + AI-USAGE PDF/MD links and a take-down instruction; add a categories section
> (select one or many, instant updates) and make "Punk IPA Stout" search behave sensibly.

> Replace the rating dropdown with stars — hover lights 1..3, a click saves that rating —
> and show the average of all ratings on each card. Add a thumbnail per beer if the API has
> one, put the facet counts in parentheses, and show what is actually being filtered next
> to Clear all (typing "hop" narrowed the list but nothing said so).

> Verify the search: entering "Spike" did not find every beer that has the word in its
> content. And make the ellipsis on a truncated description clickable so the whole text
> can be read.

> Look at the nodejavascript.com site standard for the background rules: align the colours
> with Vintri's own site and turn their pipeline image into a Three.js effect — neon dots
> that follow the lines — with a still plate for reduced motion and no WebGL.

> Remove the Easter egg link from the README; it must exist in the repo and nowhere else.
> Make the catalogue card fully opaque so the background animation is not visible through it,
> and make the "enter a valid email" message read as a proper call to action.

## Verification run in this session

```
npm run typecheck      # tsc on src + tests → clean
npm test               # 70 passing (mocha, chai, sinon)
npm run build          # clean
npm --prefix web run build  # vue-tsc + vite build → clean
npm run docs:pdf       # AI-USAGE.md → web/public/AI-USAGE.pdf
npm run test:e2e       # 10 passing against a local server in real Chrome
```
