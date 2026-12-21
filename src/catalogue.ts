import { buildFacets, categoriseBeer } from './categories.js';
import { createMemoryCache } from './memoryCache.js';
import type { CatalogueResponse } from './types.js';
import type { PunkApiClient } from './punkapi.js';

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
  const cache = createMemoryCache<CatalogueResponse>(deps.ttlMs ?? 600_000);
  let inFlight: Promise<CatalogueResponse> | null = null;
  const imageFileByBeerId = new Map<number, string>();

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
          cache.put(CATALOGUE_KEY, catalogue);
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
      const cached = cache.get(CATALOGUE_KEY);
      if (cached !== undefined) return { catalogue: cached, cache: 'HIT' };
      const catalogue = await fetchCatalogue();
      return { catalogue, cache: 'MISS' };
    },

    async getBeerImage(beerId) {
      if (cache.get(CATALOGUE_KEY) === undefined) await fetchCatalogue();
      const filename = imageFileByBeerId.get(beerId);
      if (filename === undefined) return null;
      return deps.punkApi.fetchBeerImage(filename);
    },
  };
}
