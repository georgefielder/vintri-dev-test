import { expect } from 'chai';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import sinon from 'sinon';
import { createXUserMiddleware, isValidEmail } from '../src/middleware/xUser.js';
import type { RequestLogInput } from '../src/store.js';

const FIXED_NOW = new Date('2026-12-21T18:00:00.000Z');

function buildApp(logRequest: (input: RequestLogInput) => unknown): express.Express {
  const app = express();
  app.use(
    '/api',
    createXUserMiddleware({
      store: { logRequest },
      clock: () => FIXED_NOW,
      logger: { error: sinon.stub() },
    }),
  );
  app.get('/api/ping', (req, res) => {
    res.json({ ok: true, xUser: req.xUser });
  });
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'boom' } });
  });
  return app;
}

describe('Task 3 — x-user middleware module', () => {
  describe('isValidEmail', () => {
    it('accepts an address with an @ and a domain containing a period', () => {
      for (const value of [
        'reviewer@example.com',
        'a@b.co',
        'first.last+tag@sub.example.org',
        ' padded@example.com ',
      ]) {
        expect(isValidEmail(value), value).to.equal(true);
      }
    });

    it('rejects missing, empty and malformed values', () => {
      for (const value of [
        undefined,
        null,
        123,
        '',
        '   ',
        'plainaddress',
        'a@b',
        'a@b.',
        'a@.com',
        '@example.com',
        'a b@example.com',
        'a@@example.com',
        'a@exa mple.com',
      ]) {
        expect(isValidEmail(value), String(value)).to.equal(false);
      }
    });
  });

  describe('middleware behaviour', () => {
    it('answers 400 when the x-user header is missing and does not reach the route', async () => {
      const logRequest = sinon.stub();
      const response = await request(buildApp(logRequest)).get('/api/ping');

      expect(response.status).to.equal(400);
      expect(response.body).to.deep.equal({
        error: {
          code: 'INVALID_X_USER',
          message:
            'The x-user header is required and must be a valid email address (local@domain.tld).',
        },
      });
      expect(logRequest.called).to.equal(false);
    });

    it('answers 400 for a malformed x-user header', async () => {
      for (const bad of ['not-an-email', 'a@b', 'a b@example.com', '@example.com', 'a @ b']) {
        const logRequest = sinon.stub();
        const response = await request(buildApp(logRequest)).get('/api/ping').set('x-user', bad);

        expect(response.status, bad).to.equal(400);
        expect(response.body.error.code, bad).to.equal('INVALID_X_USER');
        expect(logRequest.called, bad).to.equal(false);
      }
    });

    it('accepts a valid x-user, exposes it to the route and persists the request details', async () => {
      const logRequest = sinon.stub();
      const response = await request(buildApp(logRequest))
        .get('/api/ping?beer=punk&page=2')
        .set('x-user', 'Reviewer@Example.com')
        .set('User-Agent', 'xuser-test/1.0');

      expect(response.status).to.equal(200);
      expect(response.body).to.deep.equal({ ok: true, xUser: 'Reviewer@Example.com' });
      expect(logRequest.calledOnce).to.equal(true);

      const logged = logRequest.firstCall.args[0] as RequestLogInput;
      expect(logged.xUser).to.equal('Reviewer@Example.com');
      expect(logged.method).to.equal('GET');
      expect(logged.path).to.equal('/api/ping');
      expect(JSON.parse(logged.query)).to.deep.equal({ beer: 'punk', page: '2' });
      expect(logged.userAgent).to.equal('xuser-test/1.0');
      expect(logged.loggedAt).to.equal(FIXED_NOW.toISOString());
      expect(logged).to.have.all.keys(
        'xUser',
        'method',
        'path',
        'query',
        'ip',
        'userAgent',
        'loggedAt',
      );
    });

    it('persists one log row for every request', async () => {
      const logRequest = sinon.stub().returns({});
      const app = buildApp(logRequest);

      await request(app).get('/api/ping').set('x-user', 'one@example.com');
      await request(app).get('/api/ping').set('x-user', 'two@example.com');

      expect(logRequest.callCount).to.equal(2);
      expect(logRequest.firstCall.args[0].xUser).to.equal('one@example.com');
      expect(logRequest.secondCall.args[0].xUser).to.equal('two@example.com');
    });

    it('passes a store failure to the error handler instead of swallowing it', async () => {
      const app = buildApp(() => {
        throw new Error('disk full');
      });
      const response = await request(app)
        .get('/api/ping')
        .set('x-user', 'reviewer@example.com');

      expect(response.status).to.equal(500);
      expect(response.body.error.code).to.equal('INTERNAL_ERROR');
    });
  });
});
