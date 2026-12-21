import { expect } from 'chai';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import sinon from 'sinon';
import { createApp } from '../src/app.js';
import { BeerCache } from '../src/cache.js';
import { createSqliteStore } from '../src/store.js';
import { BEER_FIXTURE, TEST_EMAIL, createTestContext } from './helpers.js';

describe('app wiring', () => {
  it('answers /healthz without the x-user header', async () => {
    const ctx = createTestContext();
    const response = await request(ctx.app).get('/healthz');
    expect(response.status).to.equal(200);
    expect(response.body).to.deep.equal({ status: 'ok' });
  });

  it('requires x-user before answering an unknown API route', async () => {
    const ctx = createTestContext();

    const anonymous = await request(ctx.app).get('/api/unknown');
    expect(anonymous.status).to.equal(400);
    expect(anonymous.body.error.code).to.equal('INVALID_X_USER');

    const identified = await request(ctx.app).get('/api/unknown').set('x-user', TEST_EMAIL);
    expect(identified.status).to.equal(404);
    expect(identified.body.error.code).to.equal('NOT_FOUND');
  });

  it('persists the x-user request log for a successful API call', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    const response = await request(ctx.app)
      .get('/api/beers?name=punk')
      .set('x-user', TEST_EMAIL)
      .set('User-Agent', 'app-test/1.0');

    expect(response.status).to.equal(200);

    const logs = ctx.store.listRequestLogs();
    expect(logs).to.have.length(1);
    expect(logs[0]).to.include({
      xUser: TEST_EMAIL,
      method: 'GET',
      path: '/api/beers',
      userAgent: 'app-test/1.0',
    });
    expect(JSON.parse(logs[0]!.query)).to.deep.equal({ name: 'punk' });
  });

  it('answers malformed JSON with 400 INVALID_JSON', async () => {
    const ctx = createTestContext();

    const response = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .set('Content-Type', 'application/json')
      .send('{"rating": 4,');

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_JSON');
  });

  it('sets helmet security headers, a tight CSP, and never advertises Express', async () => {
    const ctx = createTestContext();
    const response = await request(ctx.app).get('/healthz');

    expect(response.headers['x-content-type-options']).to.equal('nosniff');
    expect(response.headers['x-frame-options']).to.equal('DENY');
    expect(response.headers['referrer-policy']).to.equal('no-referrer');
    expect(response.headers['x-powered-by']).to.equal(undefined);
    expect(response.headers['cache-control']).to.equal('no-store');
    expect(response.headers['cross-origin-opener-policy']).to.equal('same-origin');
    expect(response.headers['cross-origin-resource-policy']).to.equal('same-origin');
    expect(response.headers['strict-transport-security']).to.match(/max-age=\d+/);

    const csp = String(response.headers['content-security-policy']);
    expect(csp).to.include("default-src 'self'");
    expect(csp).to.include("script-src 'self'");
    expect(csp).to.include("object-src 'none'");
    expect(csp).to.include("frame-ancestors 'none'");
    expect(csp).to.include("connect-src 'self'");
    expect(csp).to.not.include('upgrade-insecure-requests');
  });

  it('sends no CORS headers by default — the SPA calls its own origin', async () => {
    const ctx = createTestContext();

    const response = await request(ctx.app)
      .get('/api/unknown')
      .set('x-user', TEST_EMAIL)
      .set('Origin', 'https://elsewhere.example');

    expect(response.status).to.equal(404);
    expect(response.headers['access-control-allow-origin']).to.equal(undefined);
  });

  it('allows only the origins named in corsOrigins, and answers their preflight', async () => {
    const allowed = 'https://allowed.example';
    const ctx = createTestContext({ corsOrigins: [allowed] });

    const fromAllowed = await request(ctx.app)
      .get('/api/unknown')
      .set('x-user', TEST_EMAIL)
      .set('Origin', allowed);
    expect(fromAllowed.headers['access-control-allow-origin']).to.equal(allowed);
    expect(fromAllowed.headers.vary).to.include('Origin');

    const fromOther = await request(ctx.app)
      .get('/api/unknown')
      .set('x-user', TEST_EMAIL)
      .set('Origin', 'https://elsewhere.example');
    expect(fromOther.headers['access-control-allow-origin']).to.equal(undefined);

    const preflight = await request(ctx.app)
      .options('/api/beers?name=punk')
      .set('Origin', allowed)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'x-user');

    expect(preflight.status).to.equal(204);
    expect(preflight.headers['access-control-allow-origin']).to.equal(allowed);
    expect(preflight.headers['access-control-allow-headers']).to.include('x-user');
  });

  it('404s an unknown non-API route when no web build is present', async () => {
    const ctx = createTestContext();
    const response = await request(ctx.app).get('/does-not-exist');
    expect(response.status).to.equal(404);
  });

  it('serves the built SPA: no-store shell, immutable assets, SPA fallback and /index.html redirect', async () => {
    const webDist = mkdtempSync(path.join(tmpdir(), 'vintri-web-'));
    mkdirSync(path.join(webDist, 'assets'));
    writeFileSync(
      path.join(webDist, 'index.html'),
      '<!doctype html><title>vintri-technologies.georgefielder.com</title>',
    );
    writeFileSync(path.join(webDist, 'assets', 'app-abc123.js'), 'console.log(1);');

    try {
      const app = createApp({
        store: createSqliteStore(':memory:'),
        punkApi: {
          findBeersByName: sinon.stub(),
          findAllBeers: sinon.stub(),
          beerExists: sinon.stub(),
          fetchBeerImage: sinon.stub(),
        },
        cache: new BeerCache(60_000),
        webDistPath: webDist,
      });

      const home = await request(app).get('/');
      expect(home.status).to.equal(200);
      expect(home.text).to.contain('vintri-technologies.georgefielder.com');
      expect(home.headers['cache-control']).to.equal('no-store');

      const asset = await request(app).get('/assets/app-abc123.js');
      expect(asset.status).to.equal(200);
      expect(asset.headers['cache-control']).to.equal(
        'public, max-age=31536000, immutable',
      );

      const clientRoute = await request(app).get('/some/client/route');
      expect(clientRoute.status).to.equal(200);
      expect(clientRoute.text).to.contain('vintri-technologies.georgefielder.com');

      const indexPath = await request(app).get('/index.html');
      expect(indexPath.status).to.equal(301);
      expect(indexPath.headers.location).to.equal('/');
    } finally {
      rmSync(webDist, { recursive: true, force: true });
    }
  });
});
