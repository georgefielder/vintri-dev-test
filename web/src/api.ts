import type {
  CatalogueResponse,
  RatingRecord,
  RatingsResponse,
  RatingsSummaryResponse,
} from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string };
    };
    if (body.error?.message) {
      return new ApiError(
        response.status,
        body.error.code ?? 'HTTP_ERROR',
        body.error.message,
      );
    }
  } catch {
    // fall through to the generic message
  }
  return new ApiError(response.status, 'HTTP_ERROR', `Request failed with HTTP ${response.status}.`);
}

/**
 * One place for the headers every call sends (x-user + JSON), the error envelope
 * and the response header the caller may want back.
 */
async function request<T>(
  path: string,
  xUser: string,
  init: RequestInit = {},
): Promise<{ data: T; response: Response }> {
  const response = await fetch(path, {
    ...init,
    headers: { accept: 'application/json', 'x-user': xUser, ...init.headers },
  });
  if (!response.ok) throw await toApiError(response);
  return { data: (await response.json()) as T, response };
}

export interface CatalogueResult {
  catalogue: CatalogueResponse;
  cache: string | null;
}

export async function fetchCatalogue(xUser: string): Promise<CatalogueResult> {
  const { data, response } = await request<CatalogueResponse>('/api/beers/catalog', xUser);
  return { catalogue: data, cache: response.headers.get('X-Cache') };
}

export async function fetchRatingsSummary(xUser: string): Promise<RatingsSummaryResponse> {
  const { data } = await request<RatingsSummaryResponse>('/api/ratings/summary', xUser);
  return data;
}

export async function submitRating(
  beerId: number,
  rating: number,
  comments: string,
  xUser: string,
): Promise<RatingRecord> {
  const { data } = await request<RatingRecord>(`/api/beers/${beerId}/ratings`, xUser, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rating, comments }),
  });
  return data;
}

export async function fetchRatings(beerId: number, xUser: string): Promise<RatingsResponse> {
  const { data } = await request<RatingsResponse>(`/api/beers/${beerId}/ratings`, xUser);
  return data;
}
