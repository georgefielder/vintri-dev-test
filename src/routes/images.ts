import { Router, type Response } from 'express';
import sharp from 'sharp';
import type { CatalogueService } from '../catalogue.js';
import { errorBody } from '../errors.js';
import { parseBeerImageFile } from '../imagePaths.js';

export interface ImagesRouterDeps {
  catalogue: Pick<CatalogueService, 'getBeerImage'>;
  thumbnailWidth?: number;
  logger?: Pick<Console, 'error'>;
}

const THUMBNAIL_WIDTH = 96;
const IMAGE_CACHE_CONTROL = 'public, max-age=604800, immutable';
const MAX_CACHED_THUMBNAILS = 400;

function notFound(res: Response): void {
  res.status(404).json(errorBody('NOT_FOUND', 'No thumbnail for that beer.'));
}

/**
 * Beer thumbnails, proxied and resized so the browser makes no third-party
 * request. Punk API's own bottle images are ~300 KB PNGs; at 96 px wide they
 * are ~12 KB WebPs. Not an API route: an <img> cannot send x-user.
 */
export function createImagesRouter(deps: ImagesRouterDeps): Router {
  const router = Router();
  const width = deps.thumbnailWidth ?? THUMBNAIL_WIDTH;
  const logger = deps.logger ?? console;
  const thumbnails = new Map<number, Uint8Array>();

  router.get('/:file', async (req, res, next) => {
    try {
      const beerId = parseBeerImageFile(req.params.file);
      if (beerId === null) {
        notFound(res);
        return;
      }

      let thumbnail = thumbnails.get(beerId);
      if (thumbnail === undefined) {
        const image = await deps.catalogue.getBeerImage(beerId);
        if (image === null) {
          notFound(res);
          return;
        }

        try {
          thumbnail = new Uint8Array(
            await sharp(Buffer.from(image.body))
              .resize({ width, withoutEnlargement: true })
              .webp({ quality: 72 })
              .toBuffer(),
          );
        } catch (error) {
          logger.error('Beer thumbnail resize failed, serving the original:', error);
          res.setHeader('Content-Type', image.contentType);
          res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
          res.send(Buffer.from(image.body));
          return;
        }

        if (thumbnails.size >= MAX_CACHED_THUMBNAILS) thumbnails.clear();
        thumbnails.set(beerId, thumbnail);
      }

      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
      res.send(Buffer.from(thumbnail));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
