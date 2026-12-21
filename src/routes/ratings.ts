import { Router } from 'express';
import { HttpError } from '../errors.js';
import type { PunkApiClient } from '../punkapi.js';
import type { AppStore } from '../store.js';
import { handle } from './handle.js';

export interface RatingsRouterDeps {
  store: Pick<AppStore, 'addRating' | 'listRatings'>;
  punkApi: Pick<PunkApiClient, 'beerExists'>;
  clock?: () => Date;
}

function parseBeerId(raw: unknown): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new HttpError(400, 'INVALID_BEER_ID', 'The beer id must be a positive integer.');
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'INVALID_BEER_ID', 'The beer id must be a positive integer.');
  }
  return id;
}

interface ValidatedRating {
  rating: number;
  comments: string | null;
}

function validateRatingBody(body: unknown): ValidatedRating {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(
      400,
      'INVALID_BODY',
      'The request body must be a JSON object with rating and comments.',
    );
  }

  const { rating, comments } = body as Record<string, unknown>;

  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'INVALID_RATING', 'The rating must be an integer from 1 to 5.');
  }

  let cleanComments: string | null = null;
  if (comments !== undefined) {
    if (typeof comments !== 'string') {
      throw new HttpError(400, 'INVALID_COMMENTS', 'The comments field must be a string.');
    }
    const trimmed = comments.trim();
    if (trimmed.length > 1000) {
      throw new HttpError(
        400,
        'INVALID_COMMENTS',
        'The comments field must be 1000 characters or fewer.',
      );
    }
    cleanComments = trimmed.length > 0 ? trimmed : null;
  }

  return { rating, comments: cleanComments };
}

/** Mean of the scores, rounded to two decimals; null when nothing has been rated. */
function averageRating(scores: number[]): number | null {
  if (scores.length === 0) return null;
  const sum = scores.reduce((total, score) => total + score, 0);
  return Math.round((sum / scores.length) * 100) / 100;
}

export interface RatingsSummaryRouterDeps {
  store: Pick<AppStore, 'ratingTotals' | 'userRatings'>;
}

/**
 * GET /api/ratings/summary — the per-beer count and average across every saved
 * rating, plus the caller's own latest score, so each catalogue card can show
 * what the ratings actually say. Not cached: a rating written a second ago is
 * visible on the very next request.
 */
export function createRatingsSummaryRouter(deps: RatingsSummaryRouterDeps): Router {
  const router = Router();

  router.get(
    '/summary',
    handle((req, res) => {
      const totals = deps.store.ratingTotals();
      const mineByBeer = new Map<number, number>();
      if (req.xUser !== undefined) {
        for (const mine of deps.store.userRatings(req.xUser)) {
          mineByBeer.set(mine.beerId, mine.rating);
        }
      }

      res.json({
        totalRatings: totals.reduce((sum, total) => sum + total.count, 0),
        beers: totals.map((total) => ({
          ...total,
          myRating: mineByBeer.get(total.beerId) ?? null,
        })),
      });
    }),
  );

  return router;
}

/**
 * Task 2 — POST /api/beers/:id/ratings
 * Validates the beer id against the Punk API catalogue and the rating (1-5),
 * then persists the rating in the embedded store.
 *
 * Also GET /api/beers/:id/ratings so the bonus UI can show what has been saved.
 */
export function createRatingsRouter(deps: RatingsRouterDeps): Router {
  const router = Router();
  const clock = deps.clock ?? (() => new Date());

  router.get(
    '/:id/ratings',
    handle((req, res) => {
      const beerId = parseBeerId(req.params.id);
      const ratings = deps.store.listRatings(beerId);
      res.json({
        beerId,
        count: ratings.length,
        average: averageRating(ratings.map((r) => r.rating)),
        ratings,
      });
    }),
  );

  router.post(
    '/:id/ratings',
    handle(async (req, res) => {
      const beerId = parseBeerId(req.params.id);
      const { rating, comments } = validateRatingBody(req.body);

      const createdBy = req.xUser;
      if (createdBy === undefined) {
        throw new HttpError(400, 'INVALID_X_USER', 'The x-user header is required.');
      }

      const exists = await deps.punkApi.beerExists(beerId);
      if (!exists) {
        throw new HttpError(
          404,
          'BEER_NOT_FOUND',
          `Beer ${beerId} does not exist in the Punk API catalog.`,
        );
      }

      const record = deps.store.addRating({
        beerId,
        rating,
        comments,
        createdBy,
        createdAt: clock().toISOString(),
      });

      res.status(201).json(record);
    }),
  );

  return router;
}
