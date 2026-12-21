import { HttpError } from './errors.js';
import type { BeerSummary, CatalogueSourceBeer } from './types.js';

export interface BeerImage {
  contentType: string;
  body: Uint8Array;
}

export interface PunkApiClient {
  findBeersByName(name: string): Promise<BeerSummary[]>;
  findAllBeers(): Promise<CatalogueSourceBeer[]>;
  beerExists(id: number): Promise<boolean>;
  fetchBeerImage(filename: string): Promise<BeerImage>;
}

export interface PunkApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  perPage?: number;
  maxPages?: number;
  fetchImpl?: typeof fetch;
}

interface PunkBeer {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  first_brewed?: unknown;
  food_pairing?: unknown;
  tagline?: unknown;
  abv?: unknown;
  image?: unknown;
}

function toBeerSummary(raw: PunkBeer): BeerSummary {
  return {
    id: Number(raw.id),
    name: String(raw.name ?? ''),
    description: String(raw.description ?? ''),
    first_brewed: String(raw.first_brewed ?? ''),
    food_pairing: Array.isArray(raw.food_pairing)
      ? raw.food_pairing.map((item) => String(item))
      : [],
  };
}

function toCatalogueSourceBeer(raw: PunkBeer): CatalogueSourceBeer {
  return {
    ...toBeerSummary(raw),
    tagline: String(raw.tagline ?? ''),
    abv: typeof raw.abv === 'number' && Number.isFinite(raw.abv) ? raw.abv : null,
    image: typeof raw.image === 'string' && raw.image.length > 0 ? raw.image : null,
  };
}

const IMAGE_FILENAME = /^[A-Za-z0-9._-]+$/;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new HttpError(502, 'UPSTREAM_ERROR', 'Punk API returned invalid JSON.');
  }
}

/**
 * Client for Punk API v3 (https://punkapi.dev/docs).
 *
 * GET /api/v3/beers requires a `page` parameter; the response carries no total
 * count, so "find all beers matching" means walking pages until a short page.
 */
export function createPunkApiClient(options: PunkApiClientOptions = {}): PunkApiClient {
  const baseUrl = (options.baseUrl ?? 'https://punkapi.dev/api/v3').replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 8_000;
  const perPage = options.perPage ?? 80;
  const maxPages = options.maxPages ?? 20;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  async function request(url: URL): Promise<Response> {
    try {
      return await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new HttpError(502, 'UPSTREAM_UNAVAILABLE', `Could not reach the Punk API: ${detail}`);
    }
  }

  async function walkPages<T>(
    extraParams: Record<string, string>,
    map: (raw: PunkBeer) => T,
  ): Promise<T[]> {
    const items: T[] = [];

    for (let page = 1; page <= maxPages; page += 1) {
      const url = new URL(`${baseUrl}/beers`);
      url.searchParams.set('page', String(page));
      url.searchParams.set('per_page', String(perPage));
      for (const [key, value] of Object.entries(extraParams)) {
        url.searchParams.set(key, value);
      }

      const response = await request(url);
      if (!response.ok) {
        throw new HttpError(
          502,
          'UPSTREAM_ERROR',
          `Punk API returned HTTP ${response.status} for the beer request.`,
        );
      }

      const payload = await readJson(response);
      if (!Array.isArray(payload)) {
        throw new HttpError(502, 'UPSTREAM_ERROR', 'Punk API returned an unexpected payload.');
      }

      const pageItems = payload.map((item) => map(item as PunkBeer));
      items.push(...pageItems);

      if (pageItems.length < perPage) break;
    }

    return items;
  }

  return {
    findBeersByName(name) {
      return walkPages({ beer_name: name }, toBeerSummary);
    },

    findAllBeers() {
      return walkPages({}, toCatalogueSourceBeer);
    },

    async beerExists(id) {
      if (!Number.isInteger(id) || id < 1) return false;

      const url = new URL(`${baseUrl}/beers/${id}`);
      const response = await request(url);

      if (response.status === 404 || response.status === 422) return false;
      if (!response.ok) {
        throw new HttpError(
          502,
          'UPSTREAM_ERROR',
          `Punk API returned HTTP ${response.status} while checking beer ${id}.`,
        );
      }
      return true;
    },

    async fetchBeerImage(filename) {
      if (!IMAGE_FILENAME.test(filename)) {
        throw new HttpError(502, 'UPSTREAM_ERROR', 'Punk API returned an unusable image filename.');
      }

      const url = new URL(`${baseUrl}/images/${filename}`);
      let response: Response;
      try {
        response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new HttpError(
          502,
          'UPSTREAM_UNAVAILABLE',
          `Could not reach the Punk API image host: ${detail}`,
        );
      }

      if (!response.ok) {
        throw new HttpError(
          502,
          'UPSTREAM_ERROR',
          `Punk API returned HTTP ${response.status} for the beer image.`,
        );
      }

      return {
        contentType: response.headers.get('content-type') ?? 'image/png',
        body: new Uint8Array(await response.arrayBuffer()),
      };
    },
  };
}
