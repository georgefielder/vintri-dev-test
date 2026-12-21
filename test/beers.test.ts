import { expect } from 'chai';
import request from 'supertest';
import sinon from 'sinon';
import { createApp } from '../src/app.js';
import { BeerCache } from '../src/cache.js';
import { HttpError } from '../src/errors.js';
import { createPunkApiClient } from '../src/punkapi.js';
import { createSqliteStore } from '../src/store.js';
import type { BeerSummary } from '../src/types.js';
import { BEER_FIXTURE, CATALOGUE_FIXTURE, TEST_EMAIL, createTestContext } from './helpers.js';

describe('GET /api/beers/catalog', () => {
  it('returns the whole catalogue with derived categories and caches it', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);

    const first = await request(ctx.app).get('/api/beers/catalog').set('x-user', TEST_EMAIL);

    expect(first.status).to.equal(200);
    expect(first.body.total).to.equal(2);
    expect(first.body.beers).to.have.length(2);
    expect(first.body.beers[0]).to.include({
      id: 1,
      name: 'Punk IPA 2007 - 2010',
      tagline: 'Post Modern Classic. Spiky. Tropical. Hoppy.',
      abv: 6,
      imageUrl: '/beer-images/1.webp',
    });
    expect(first.body.beers[0].categories).to.deep.equal({
      style: ['IPA'],
      strength: 'Strong (6–8%)',
      era: '2005–2009',
    });
    expect(first.body.beers[1].categories).to.deep.equal({
      style: ['IPA'],
      strength: 'Standard (4–6%)',
      era: '2010–2014',
    });
    expect(first.body.facets).to.deep.equal({
      style: [{ value: 'IPA', count: 2 }],
      strength: [
        { value: 'Standard (4–6%)', count: 1 },
        { value: 'Strong (6–8%)', count: 1 },
      ],
      era: [
        { value: '2005–2009', count: 1 },
        { value: '2010–2014', count: 1 },
      ],
    });
    expect(first.headers['x-cache']).to.equal('MISS');

    const second = await request(ctx.app).get('/api/beers/catalog').set('x-user', TEST_EMAIL);
    expect(second.status).to.equal(200);
    expect(second.headers['x-cache']).to.equal('HIT');
    expect(ctx.findAllBeers.callCount).to.equal(1);
  });

  it('requires x-user like every API route', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);

    const response = await request(ctx.app).get('/api/beers/catalog');
    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_X_USER');
    expect(ctx.findAllBeers.called).to.equal(false);
  });

  it('returns 502 when the catalogue fetch fails', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.rejects(new HttpError(502, 'UPSTREAM_ERROR', 'Punk API is down.'));

    const response = await request(ctx.app).get('/api/beers/catalog').set('x-user', TEST_EMAIL);
    expect(response.status).to.equal(502);
    expect(response.body.error.code).to.equal('UPSTREAM_ERROR');
  });
});

describe('Task 1 + Task 5 — GET /api/beers', () => {
  it('returns the matching beers as an array with exactly the five required properties', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    const response = await request(ctx.app)
      .get('/api/beers?name=punk')
      .set('x-user', TEST_EMAIL);

    expect(response.status).to.equal(200);
    expect(response.body).to.deep.equal(BEER_FIXTURE);
    for (const beer of response.body as BeerSummary[]) {
      expect(Object.keys(beer).sort()).to.deep.equal([
        'description',
        'first_brewed',
        'food_pairing',
        'id',
        'name',
      ]);
    }
    expect(ctx.findBeersByName.calledOnceWithExactly('punk')).to.equal(true);
    expect(response.headers['x-cache']).to.equal('MISS');
  });

  it('searches Punk API v3 through the real client and projects only the required fields', async () => {
    const rawBeer = {
      id: 1,
      name: 'Punk IPA 2007 - 2010',
      tagline: 'Post Modern Classic.',
      description: 'Our flagship beer.',
      image: '001.png',
      abv: 6,
      first_brewed: '04/2007',
      food_pairing: ['Spicy carne asada', 'Shredded chicken tacos'],
      method: { mash_temp: [] },
    };

    const fetchImpl = sinon.stub().resolves(
      new Response(JSON.stringify([rawBeer]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const app = createApp({
      store: createSqliteStore(':memory:'),
      punkApi: createPunkApiClient({
        baseUrl: 'https://punkapi.dev/api/v3',
        perPage: 10,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
      cache: new BeerCache(60_000),
      clock: () => new Date('2026-12-21T18:00:00.000Z'),
      webDistPath: '/nonexistent-vintri-web-build',
    });

    const response = await request(app)
      .get('/api/beers?name=punk')
      .set('x-user', TEST_EMAIL);

    expect(response.status).to.equal(200);
    expect(response.body).to.deep.equal([
      {
        id: 1,
        name: 'Punk IPA 2007 - 2010',
        description: 'Our flagship beer.',
        first_brewed: '04/2007',
        food_pairing: ['Spicy carne asada', 'Shredded chicken tacos'],
      },
    ]);

    const url = new URL(String(fetchImpl.firstCall.args[0]));
    expect(url.pathname).to.equal('/api/v3/beers');
    expect(url.searchParams.get('page')).to.equal('1');
    expect(url.searchParams.get('beer_name')).to.equal('punk');
    expect(url.searchParams.get('per_page')).to.equal('10');
  });

  it('answers a repeated query from the cache without calling Punk API again', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    const first = await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);
    const second = await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);

    expect(first.status).to.equal(200);
    expect(first.headers['x-cache']).to.equal('MISS');
    expect(second.status).to.equal(200);
    expect(second.headers['x-cache']).to.equal('HIT');
    expect(second.body).to.deep.equal(first.body);
    expect(ctx.findBeersByName.callCount).to.equal(1);
  });

  it('normalises case and surrounding whitespace in the cache key', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);
    const second = await request(ctx.app)
      .get('/api/beers?name=%20PUNK%20')
      .set('x-user', TEST_EMAIL);

    expect(second.status).to.equal(200);
    expect(second.headers['x-cache']).to.equal('HIT');
    expect(ctx.findBeersByName.callCount).to.equal(1);
  });

  it('caches an empty result set too', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves([]);

    const first = await request(ctx.app)
      .get('/api/beers?name=zzzznotabeer')
      .set('x-user', TEST_EMAIL);
    const second = await request(ctx.app)
      .get('/api/beers?name=zzzznotabeer')
      .set('x-user', TEST_EMAIL);

    expect(first.status).to.equal(200);
    expect(first.body).to.deep.equal([]);
    expect(second.headers['x-cache']).to.equal('HIT');
    expect(ctx.findBeersByName.callCount).to.equal(1);
  });

  it('treats a different search term as a cache miss', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);
    await request(ctx.app).get('/api/beers?name=ipa').set('x-user', TEST_EMAIL);

    expect(ctx.findBeersByName.callCount).to.equal(2);
  });

  it('coalesces concurrent misses for the same query into one Punk API request', async () => {
    const ctx = createTestContext();
    let resolveBeers: (beers: BeerSummary[]) => void = () => undefined;
    ctx.findBeersByName.returns(
      new Promise<BeerSummary[]>((resolve) => {
        resolveBeers = resolve;
      }),
    );

    const first = request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL).then((r) => r);
    const second = request(ctx.app).get('/api/beers?name=PUNK').set('x-user', TEST_EMAIL).then((r) => r);

    setTimeout(() => resolveBeers(BEER_FIXTURE), 25);
    const [firstResponse, secondResponse] = await Promise.all([first, second]);

    expect(firstResponse.status).to.equal(200);
    expect(secondResponse.status).to.equal(200);
    expect(ctx.findBeersByName.callCount).to.equal(1);
  });

  it('rejects a missing, blank, repeated or over-long name with 400', async () => {
    const ctx = createTestContext();

    for (const query of ['', '?name=', '?name=%20%20', '?name=punk&name=ipa', `?name=${'a'.repeat(101)}`]) {
      const response = await request(ctx.app).get(`/api/beers${query}`).set('x-user', TEST_EMAIL);
      expect(response.status, query || 'no query').to.equal(400);
      expect(response.body.error.code, query || 'no query').to.equal('INVALID_NAME');
    }
    expect(ctx.findBeersByName.called).to.equal(false);
  });

  it('rejects the request when the x-user header is missing, before calling Punk API', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.resolves(BEER_FIXTURE);

    const response = await request(ctx.app).get('/api/beers?name=punk');

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_X_USER');
    expect(ctx.findBeersByName.called).to.equal(false);
  });

  it('returns 502 when Punk API fails and does not cache the failure', async () => {
    const ctx = createTestContext();
    ctx.findBeersByName.rejects(new HttpError(502, 'UPSTREAM_ERROR', 'Punk API returned HTTP 503.'));

    const first = await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);
    expect(first.status).to.equal(502);
    expect(first.body.error.code).to.equal('UPSTREAM_ERROR');

    ctx.findBeersByName.resolves(BEER_FIXTURE);
    const second = await request(ctx.app).get('/api/beers?name=punk').set('x-user', TEST_EMAIL);
    expect(second.status).to.equal(200);
    expect(second.headers['x-cache']).to.equal('MISS');
    expect(ctx.findBeersByName.callCount).to.equal(2);
  });
});
