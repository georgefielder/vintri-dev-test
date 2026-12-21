import { HttpError } from './errors.js';
import type { BeerSummary } from './types.js';

export interface PunkApiClient {
  findBeersByName(name: string): Promise<BeerSummary[]>;
  beerExists(id: number): Promise<boolean>;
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

  return {
    async findBeersByName(name) {
      const beers: BeerSummary[] = [];

      for (let page = 1; page <= maxPages; page += 1) {
        const url = new URL(`${baseUrl}/beers`);
        url.searchParams.set('page', String(page));
        url.searchParams.set('per_page', String(perPage));
        url.searchParams.set('beer_name', name);

        const response = await request(url);
        if (!response.ok) {
          throw new HttpError(
            502,
            'UPSTREAM_ERROR',
            `Punk API returned HTTP ${response.status} for the beer search.`,
          );
        }

        const payload = await readJson(response);
        if (!Array.isArray(payload)) {
          throw new HttpError(502, 'UPSTREAM_ERROR', 'Punk API returned an unexpected payload.');
        }

        const pageBeers = payload.map((item) => toBeerSummary(item as PunkBeer));
        beers.push(...pageBeers);

        if (pageBeers.length < perPage) break;
      }

      return beers;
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
  };
}
