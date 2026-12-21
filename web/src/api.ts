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

export interface CatalogueResult {
  catalogue: CatalogueResponse;
  cache: string | null;
}

export async function fetchCatalogue(xUser: string): Promise<CatalogueResult> {
  const response = await fetch('/api/beers/catalog', {
    headers: { 'x-user': xUser, accept: 'application/json' },
  });
  if (!response.ok) throw await toApiError(response);
  return {
    catalogue: (await response.json()) as CatalogueResponse,
    cache: response.headers.get('X-Cache'),
  };
}

export async function fetchRatingsSummary(xUser: string): Promise<RatingsSummaryResponse> {
  const response = await fetch('/api/ratings/summary', {
    headers: { 'x-user': xUser, accept: 'application/json' },
  });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as RatingsSummaryResponse;
}

export async function submitRating(
  beerId: number,
  rating: number,
  comments: string,
  xUser: string,
): Promise<RatingRecord> {
  const response = await fetch(`/api/beers/${beerId}/ratings`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-user': xUser,
      accept: 'application/json',
    },
    body: JSON.stringify({ rating, comments }),
  });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as RatingRecord;
}

export async function fetchRatings(beerId: number, xUser: string): Promise<RatingsResponse> {
  const response = await fetch(`/api/beers/${beerId}/ratings`, {
    headers: { 'x-user': xUser, accept: 'application/json' },
  });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as RatingsResponse;
}
