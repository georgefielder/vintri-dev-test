import type { NextFunction, Request, Response } from 'express';
import { errorBody } from '../errors.js';
import type { RequestLogInput } from '../store.js';

/**
 * Minimal email shape required by Task 3: a local part, an @, and a domain
 * containing at least one period (`local@domain.tld`), with no whitespace.
 */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  const at = trimmed.indexOf('@');
  if (at < 1 || at > 64) return false;
  return EMAIL_PATTERN.test(trimmed);
}

export interface XUserMiddlewareDeps {
  store: { logRequest(input: RequestLogInput): unknown };
  clock?: () => Date;
  logger?: Pick<Console, 'error'>;
}

/**
 * Task 3 — intercept every REST API request:
 *  1. require an x-user header holding a valid email, or answer 400;
 *  2. persist x-user and the request details to the embedded store.
 */
export function createXUserMiddleware(deps: XUserMiddlewareDeps) {
  const clock = deps.clock ?? (() => new Date());
  const logger = deps.logger ?? console;

  return function xUserMiddleware(req: Request, res: Response, next: NextFunction): void {
    const rawHeader = req.header('x-user');
    if (!isValidEmail(rawHeader)) {
      res
        .status(400)
        .json(
          errorBody(
            'INVALID_X_USER',
            'The x-user header is required and must be a valid email address (local@domain.tld).',
          ),
        );
      return;
    }

    const xUser = rawHeader.trim();
    req.xUser = xUser;

    const [rawPath] = req.originalUrl.split('?');
    const pathname = rawPath !== undefined && rawPath.length > 0 ? rawPath : req.path;

    try {
      deps.store.logRequest({
        xUser,
        method: req.method,
        path: pathname,
        query: JSON.stringify(req.query ?? {}),
        ip: req.ip ?? req.socket.remoteAddress ?? null,
        userAgent: req.header('user-agent') ?? null,
        loggedAt: clock().toISOString(),
      });
    } catch (error) {
      logger.error('Failed to persist request log:', error);
      next(error);
      return;
    }

    next();
  };
}
