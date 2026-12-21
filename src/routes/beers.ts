import { Router } from 'express';
import type { BeerCache } from '../cache.js';
import type { CatalogueService } from '../catalogue.js';
import { HttpError } from '../errors.js';
import type { PunkApiClient } from '../punkapi.js';
import type { BeerSummary } from '../types.js';

export interface BeersRouterDeps {
  punkApi: Pick<PunkApiClient, 'findBeersByName'>;
  cache: Pick<BeerCache, 'get' | 'put'>;
  cacheKey: (name: string) => string;
  catalogue: Pick<CatalogueService, 'getCatalogue'>;
  inFlight?: Map<string, Promise<BeerSummary[]>>;
}

/**
 * Task 1 + Task 5 — GET /api/beers?name=<beer>
 * Answers from the cache first; on a miss it asks Punk API v3 and caches the result.
 * Concurrent misses for the same query share one upstream request.
 */
export function createBeersRouter(deps: BeersRouterDeps): Router {
  const router = Router();
  const inFlight = deps.inFlight ?? new Map<string, Promise<BeerSummary[]>>();

  // Whole-catalogue view for the browse / category UI (Task 1's endpoint below
  // remains the name search). Returns every beer with its derived categories.
  router.get('/catalog', async (_req, res, next) => {
    try {
      const result = await deps.catalogue.getCatalogue();
      res.setHeader('X-Cache', result.cache);
      res.json(result.catalogue);
    } catch (error) {
      next(error);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const name = req.query.name;
      if (typeof name !== 'string' || name.trim().length === 0) {
        throw new HttpError(
          400,
          'INVALID_NAME',
          'Query parameter "name" is required: /api/beers?name=<beer name>.',
        );
      }

      const search = name.trim();
      if (search.length > 100) {
        throw new HttpError(
          400,
          'INVALID_NAME',
          'Query parameter "name" must be 100 characters or fewer.',
        );
      }

      const key = deps.cacheKey(search);
      const cached = deps.cache.get(key);
      if (cached !== undefined) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached);
        return;
      }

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

      const beers = await pending;
      res.setHeader('X-Cache', 'MISS');
      res.json(beers);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
