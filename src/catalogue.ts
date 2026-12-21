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
  /** The Punk API image for a beer, or null when the catalogue has no such beer or image. */
  getBeerImage(beerId: number): Promise<{ contentType: string; body: Uint8Array } | null>;
}

export interface CatalogueServiceDeps {
  punkApi: Pick<PunkApiClient, 'findAllBeers' | 'fetchBeerImage'>;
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
  const imageFileByBeerId = new Map<number, string>();

  function cachedCatalogue(): CatalogueResponse | null {
    const cached = cache.get(CATALOGUE_KEY);
    return cached === null || cached === undefined ? null : (cached as CatalogueResponse);
  }

  async function fetchCatalogue(): Promise<CatalogueResponse> {
    if (inFlight === null) {
      inFlight = (async () => {
        try {
          const sources = await deps.punkApi.findAllBeers();
          imageFileByBeerId.clear();
          for (const source of sources) {
            if (source.image !== null) imageFileByBeerId.set(source.id, source.image);
          }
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
    return inFlight;
  }

  return {
    async getCatalogue() {
      const cached = cachedCatalogue();
      if (cached !== null) return { catalogue: cached, cache: 'HIT' };
      const catalogue = await fetchCatalogue();
      return { catalogue, cache: 'MISS' };
    },

    async getBeerImage(beerId) {
      if (cachedCatalogue() === null) await fetchCatalogue();
      const filename = imageFileByBeerId.get(beerId);
      if (filename === undefined) return null;
      return deps.punkApi.fetchBeerImage(filename);
    },
  };
}
