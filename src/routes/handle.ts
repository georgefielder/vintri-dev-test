import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** A route body: it answers the request or returns a promise, and never calls `next`. */
export type RouteHandler = (req: Request, res: Response) => void | Promise<void>;

/**
 * Wraps a route body so a throw — synchronous or a rejected promise — reaches
 * the single error middleware. One copy of the try/catch instead of one per route.
 */
export function handle(body: RouteHandler): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await body(req, res);
    } catch (error) {
      next(error);
    }
  };
}
