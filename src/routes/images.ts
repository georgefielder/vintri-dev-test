import { Router, type Response } from 'express';
import sharp from 'sharp';
import type { CatalogueService } from '../catalogue.js';
import { errorBody } from '../errors.js';
import { parseBeerImageFile } from '../imagePaths.js';
import { handle } from './handle.js';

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

/** Send the bytes with the long cache header (the original image if sharp failed). */
function sendImage(res: Response, contentType: string, body: Uint8Array): void {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
  res.send(Buffer.from(body));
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

  async function thumbnailFor(
    beerId: number,
  ): Promise<{ contentType: string; body: Uint8Array } | null> {
    const cached = thumbnails.get(beerId);
    if (cached !== undefined) return { contentType: 'image/webp', body: cached };

    const image = await deps.catalogue.getBeerImage(beerId);
    if (image === null) return null;

    let thumbnail: Uint8Array;
    try {
      thumbnail = new Uint8Array(
        await sharp(Buffer.from(image.body))
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: 72 })
          .toBuffer(),
      );
    } catch (error) {
      logger.error('Beer thumbnail resize failed, serving the original:', error);
      return image;
    }

    if (thumbnails.size >= MAX_CACHED_THUMBNAILS) thumbnails.clear();
    thumbnails.set(beerId, thumbnail);
    return { contentType: 'image/webp', body: thumbnail };
  }

  router.get(
    '/:file',
    handle(async (req, res) => {
      const beerId = parseBeerImageFile(req.params.file);
      if (beerId === null) {
        notFound(res);
        return;
      }

      const thumbnail = await thumbnailFor(beerId);
      if (thumbnail === null) {
        notFound(res);
        return;
      }

      sendImage(res, thumbnail.contentType, thumbnail.body);
    }),
  );

  return router;
}
