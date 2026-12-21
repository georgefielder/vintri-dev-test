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
- **Docs and deployment config** — README, deploy unit / Caddy block, CI workflow.

Not delegated: the technical facts about the third-party APIs. The Punk API v3 behaviour
was read from the live OpenAPI schema (`https://punkapi.dev/api/v3/openapi.json`) and probed
with `curl` before the client was written — the model's memory of Punk API v1/v2 was not
trusted, because v3 requires `page`.

## What was checked, changed or rejected

Everything generated was run. The failures the checks caught and what was done about them:

| Caught by | Problem | Change |
|-----------|---------|--------|
| `npm test` | `memory-cache` exports a module-level singleton, so tests leaked cache entries into each other (HIT where MISS was expected, zero upstream calls where one was expected) | rewrote `BeerCache` to hold its own `new Cache()` instance |
| `npm test` | `Cache-Control: no-store` was missing on `/healthz` — the header middleware was registered after the route | moved the middleware above the first route |
| `npm run test:e2e` | `res.sendFile` requires an absolute path; a relative `WEB_DIST_PATH` returned 500 on `/` | resolved the path with `path.resolve` in `createApp` |
| `npm --prefix web run build` | `vue-tsc` 3.4.4 cannot read TypeScript 7's `./lib/tsc` export | pinned the web package to `typescript ~5.9.3`; backend stays on 7.1.2 |
| live probe of Punk API | v3 `/beers` requires `page`, returns a plain array with no total count, `per_page` max 80 | client walks pages until a short page (measured: `beer_name=a` → 333 beers over five pages); a single stuck page cannot loop forever (`maxPages`) |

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
> Analytics and no Search Console, following the Node.js deployment rules (cache headers,
> no www, DNS at deploy), and write a take-down checklist.

## Verification run in this session

```
npm run typecheck      # tsc on src + tests → clean
npm test               # 43 passing (mocha, chai, sinon)
npm run build          # clean
npm --prefix web run build  # vue-tsc + vite build → clean
npm run test:e2e       # 4 passing against a local server in real Chrome
```
