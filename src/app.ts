import { existsSync } from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { beerCacheKey, type BeerCache } from './cache.js';
import { createCatalogueService, type CatalogueService } from './catalogue.js';
import { errorBody, HttpError } from './errors.js';
import { createXUserMiddleware } from './middleware/xUser.js';
import type { PunkApiClient } from './punkapi.js';
import { createBeersRouter } from './routes/beers.js';
import { createImagesRouter } from './routes/images.js';
import { createRatingsRouter, createRatingsSummaryRouter } from './routes/ratings.js';
import type { AppStore } from './store.js';

export interface AppDependencies {
  store: Pick<
    AppStore,
    'addRating' | 'listRatings' | 'ratingTotals' | 'userRatings' | 'logRequest'
  >;
  punkApi: PunkApiClient;
  cache: BeerCache;
  catalogue?: CatalogueService;
  clock?: () => Date;
  webDistPath?: string;
  logger?: Pick<Console, 'error'>;
  /** Extra origins allowed to call /api from a browser; empty means same-origin only. */
  corsOrigins?: string[];
}

/**
 * Helmet sets the standard response headers (nosniff, frame deny, no-referrer,
 * HSTS, COOP, CORP, ...). The CSP is written for this app: the SPA and its bundled
 * scripts are same-origin, PrimeVue injects its theme at runtime so style-src needs
 * 'unsafe-inline', and beer thumbnails come from this host rather than a third party.
 * upgrade-insecure-requests is left off: the live host is HTTPS-only (Cloudflare
 * redirects http with a 308 and HSTS is set), and it would break http://127.0.0.1.
 */
const HELMET_OPTIONS: Parameters<typeof helmet>[0] = {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'data:'],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      upgradeInsecureRequests: null,
    },
  },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
};

export function createApp(dependencies: AppDependencies): express.Express {
  const app = express();
  const logger = dependencies.logger ?? console;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet(HELMET_OPTIONS));

  // The SPA talks to its own origin, so no CORS headers are sent unless
  // CORS_ORIGINS names the origins that should be allowed to call /api.
  const corsOrigins = dependencies.corsOrigins ?? [];
  if (corsOrigins.length > 0) {
    app.use(
      '/api',
      cors({
        origin: corsOrigins,
        methods: ['GET', 'POST'],
        allowedHeaders: ['x-user', 'content-type', 'accept'],
        maxAge: 600,
      }),
    );
  }

  app.use(express.json({ limit: '16kb' }));

  // Hashed bundles are immutable; every other response is no-store so a deploy
  // is visible on the very next request (nodejavascript site standard, part 7).
  app.use((req, res, next) => {
    if (!req.path.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const webDistPath = path.resolve(dependencies.webDistPath ?? 'web/dist');
  const indexPath = path.join(webDistPath, 'index.html');
  const hasWebBuild = existsSync(indexPath);

  if (hasWebBuild) {
    app.get('/index.html', (_req, res) => {
      res.redirect(301, '/');
    });
    app.use(
      '/assets',
      express.static(path.join(webDistPath, 'assets'), {
        immutable: true,
        maxAge: '1y',
        fallthrough: true,
      }),
    );
    app.use(express.static(webDistPath, { index: false, cacheControl: false }));
  }

  const catalogue =
    dependencies.catalogue ?? createCatalogueService({ punkApi: dependencies.punkApi });

  // Beer thumbnails: proxied and resized by this server, not an API route (an
  // <img> cannot send x-user), so it sits before the /api middleware.
  app.use('/beer-images', createImagesRouter({ catalogue, logger }));

  // Every request under /api passes the x-user middleware (Task 3).
  app.use(
    '/api',
    createXUserMiddleware({
      store: dependencies.store,
      clock: dependencies.clock,
      logger,
    }),
  );

  app.use(
    '/api/beers',
    createBeersRouter({
      punkApi: dependencies.punkApi,
      cache: dependencies.cache,
      cacheKey: beerCacheKey,
      catalogue,
    }),
  );

  app.use(
    '/api/beers',
    createRatingsRouter({
      store: dependencies.store,
      punkApi: dependencies.punkApi,
      clock: dependencies.clock,
    }),
  );

  app.use(
    '/api/ratings',
    createRatingsSummaryRouter({
      store: dependencies.store,
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json(errorBody('NOT_FOUND', 'API route not found.'));
  });

  if (hasWebBuild) {
    // Single-page app fallback for client-side routes; never for /api.
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.sendFile(indexPath);
    });
  }

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    if (err instanceof HttpError) {
      res.status(err.statusCode).json(errorBody(err.code, err.message));
      return;
    }

    const typed = err as { type?: string; status?: number };

    if (typed.type === 'entity.parse.failed' || (err instanceof SyntaxError && typed.status === 400)) {
      res.status(400).json(errorBody('INVALID_JSON', 'The request body must be valid JSON.'));
      return;
    }

    if (typed.type === 'entity.too.large') {
      res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
      return;
    }

    logger.error('Unhandled error:', err);
    res.status(500).json(errorBody('INTERNAL_ERROR', 'An unexpected error occurred.'));
  });

  return app;
}
