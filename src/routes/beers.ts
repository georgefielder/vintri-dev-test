import { Router } from 'express';
import type { BeerCache } from '../cache.js';
import type { CatalogueService } from '../catalogue.js';
import { HttpError } from '../errors.js';
import type { PunkApiClient } from '../punkapi.js';
import type { BeerSummary } from '../types.js';
import { handle } from './handle.js';

export interface BeersRouterDeps {
  punkApi: Pick<PunkApiClient, 'findBeersByName'>;
  cache: Pick<BeerCache, 'get' | 'put'>;
  cacheKey: (name: string) => string;
  catalogue: Pick<CatalogueService, 'getCatalogue'>;
  inFlight?: Map<string, Promise<BeerSummary[]>>;
}

const MAX_NAME_LENGTH = 100;

/**
 * Task 1 + Task 5 — GET /api/beers?name=<beer>
 * Answers from the cache first; on a miss it asks Punk API v3 and caches the result.
 * Concurrent misses for the same query share one upstream request.
 */
export function createBeersRouter(deps: BeersRouterDeps): Router {
  const router = Router();
  const inFlight = deps.inFlight ?? new Map<string, Promise<BeerSummary[]>>();

  async function searchBeers(search: string, key: string): Promise<BeerSummary[]> {
    let pending = inFlight.get(key);
    if (pending === undefined) {
      pending = (async () => {
        try {
          const beers = await deps.punkApi.findBeersByName(search);
          deps.cache.put(key, beers);
          return beers;
        } finally {
          inFlight.delete(key);
        }
      })();
      inFlight.set(key, pending);
    }
    return pending;
  }

  // Whole-catalogue view for the browse / category UI (Task 1's endpoint below
  // remains the name search). Returns every beer with its derived categories.
  router.get(
    '/catalog',
    handle(async (_req, res) => {
      const result = await deps.catalogue.getCatalogue();
      res.setHeader('X-Cache', result.cache);
      res.json(result.catalogue);
    }),
  );

  router.get(
    '/',
    handle(async (req, res) => {
      const raw = req.query.name;
      if (typeof raw !== 'string' || raw.trim().length === 0) {
        throw new HttpError(
          400,
          'INVALID_NAME',
          'Query parameter "name" is required: /api/beers?name=<beer name>.',
        );
      }

      const search = raw.trim();
      if (search.length > MAX_NAME_LENGTH) {
        throw new HttpError(
          400,
          'INVALID_NAME',
          `Query parameter "name" must be ${MAX_NAME_LENGTH} characters or fewer.`,
        );
      }

      const key = deps.cacheKey(search);
      const cached = deps.cache.get(key);
      if (cached !== undefined) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached);
        return;
      }

      const beers = await searchBeers(search, key);
      res.setHeader('X-Cache', 'MISS');
      res.json(beers);
    }),
  );

  return router;
}
