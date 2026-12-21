import { createRequire } from 'node:module';
import { buildFacets, categoriseBeer } from './categories.js';
import type { CatalogueResponse } from './types.js';
import type { PunkApiClient } from './punkapi.js';

interface MemoryCacheInstance {
  get(key: string): unknown;
  put(key: string, value: unknown, time?: number): unknown;
}

const require = createRequire(import.meta.url);
const memoryCacheModule = require('memory-cache') as {
  Cache: new () => MemoryCacheInstance;
};

export interface CatalogueResult {
  catalogue: CatalogueResponse;
  cache: 'HIT' | 'MISS';
}

export interface CatalogueService {
  getCatalogue(): Promise<CatalogueResult>;
}

export interface CatalogueServiceDeps {
  punkApi: Pick<PunkApiClient, 'findAllBeers'>;
  ttlMs?: number;
}

const CATALOGUE_KEY = 'catalogue:v1';

/**
 * Whole-catalogue view for the browse / category UI: fetches every Punk API beer
 * once, derives its categories, and caches the result for longer than a search.
 */
export function createCatalogueService(deps: CatalogueServiceDeps): CatalogueService {
  const ttlMs = deps.ttlMs ?? 600_000;
  const cache = new memoryCacheModule.Cache();
  let inFlight: Promise<CatalogueResponse> | null = null;

  return {
    async getCatalogue() {
      const cached = cache.get(CATALOGUE_KEY);
      if (cached !== null && cached !== undefined) {
        return { catalogue: cached as CatalogueResponse, cache: 'HIT' };
      }

      if (inFlight === null) {
        inFlight = (async () => {
          try {
            const sources = await deps.punkApi.findAllBeers();
            const beers = sources.map(categoriseBeer);
            const catalogue: CatalogueResponse = {
              total: beers.length,
              beers,
              facets: buildFacets(beers),
            };
            cache.put(CATALOGUE_KEY, catalogue, ttlMs);
            return catalogue;
          } finally {
            inFlight = null;
          }
        })();
      }

      const catalogue = await inFlight;
      return { catalogue, cache: 'MISS' };
    },
  };
}
