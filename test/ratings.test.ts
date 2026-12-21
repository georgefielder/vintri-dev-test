import { expect } from 'chai';
import request from 'supertest';
import { HttpError } from '../src/errors.js';
import { TEST_EMAIL, createTestContext } from './helpers.js';

describe('Task 2 — POST /api/beers/:id/ratings', () => {
  it('persists a valid rating and returns 201 with the saved record', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    const response = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 4, comments: 'Hoppy and clean' });

    expect(response.status).to.equal(201);
    expect(response.body).to.include({
      beerId: 5,
      rating: 4,
      comments: 'Hoppy and clean',
      createdBy: TEST_EMAIL,
    });
    expect(response.body.id).to.be.a('number');
    expect(response.body.createdAt).to.equal('2026-12-21T18:00:00.000Z');
    expect(ctx.beerExists.calledOnceWithExactly(5)).to.equal(true);
    expect(ctx.store.listRatings(5)).to.have.length(1);
  });

  it('validates the beer id against the Punk API catalogue before saving', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(false);

    const response = await request(ctx.app)
      .post('/api/beers/9999/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 3, comments: 'Unknown beer' });

    expect(response.status).to.equal(404);
    expect(response.body.error.code).to.equal('BEER_NOT_FOUND');
    expect(ctx.beerExists.calledOnceWithExactly(9999)).to.equal(true);
    expect(ctx.store.listRatings(9999)).to.have.length(0);
  });

  it('returns 502 and saves nothing when the catalogue check fails upstream', async () => {
    const ctx = createTestContext();
    ctx.beerExists.rejects(new HttpError(502, 'UPSTREAM_ERROR', 'Punk API is down.'));

    const response = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 4, comments: 'Fine' });

    expect(response.status).to.equal(502);
    expect(response.body.error.code).to.equal('UPSTREAM_ERROR');
    expect(ctx.store.listRatings(5)).to.have.length(0);
  });

  it('rejects ratings outside the integer range 1 to 5 with 400', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    for (const rating of [0, 6, -1, 2.5, '4', null, undefined]) {
      const body: Record<string, unknown> = { comments: 'test' };
      if (rating !== undefined) body.rating = rating;

      const response = await request(ctx.app)
        .post('/api/beers/5/ratings')
        .set('x-user', TEST_EMAIL)
        .send(body);

      expect(response.status, String(rating)).to.equal(400);
      expect(response.body.error.code, String(rating)).to.equal('INVALID_RATING');
    }
    expect(ctx.beerExists.called).to.equal(false);
    expect(ctx.store.listRatings(5)).to.have.length(0);
  });

  it('rejects a non-string or over-long comments value', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    const notString = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 4, comments: 12 });
    expect(notString.status).to.equal(400);
    expect(notString.body.error.code).to.equal('INVALID_COMMENTS');

    const tooLong = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 4, comments: 'x'.repeat(1001) });
    expect(tooLong.status).to.equal(400);
    expect(tooLong.body.error.code).to.equal('INVALID_COMMENTS');
  });

  it('accepts a rating without comments and trims/blank-normalises comments', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    const first = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 5 });
    expect(first.status).to.equal(201);
    expect(first.body.comments).to.equal(null);

    const second = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL)
      .send({ rating: 4, comments: '  ' });
    expect(second.status).to.equal(201);
    expect(second.body.comments).to.equal(null);
  });

  it('rejects a non-numeric, zero or non-integer beer id with 400', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    for (const id of ['abc', '0', '1.5', '01a']) {
      const response = await request(ctx.app)
        .post(`/api/beers/${id}/ratings`)
        .set('x-user', TEST_EMAIL)
        .send({ rating: 3 });

      expect(response.status, id).to.equal(400);
      expect(response.body.error.code, id).to.equal('INVALID_BEER_ID');
    }
    expect(ctx.beerExists.called).to.equal(false);
  });

  it('requires a valid x-user header before doing anything else', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    const response = await request(ctx.app)
      .post('/api/beers/5/ratings')
      .send({ rating: 4, comments: 'No header' });

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_X_USER');
    expect(ctx.beerExists.called).to.equal(false);
    expect(ctx.store.listRatings(5)).to.have.length(0);
  });

  it('lists saved ratings with a count and average', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', 'one@example.com')
      .send({ rating: 4, comments: 'Good' });
    await request(ctx.app)
      .post('/api/beers/5/ratings')
      .set('x-user', 'two@example.com')
      .send({ rating: 5, comments: 'Great' });

    const response = await request(ctx.app)
      .get('/api/beers/5/ratings')
      .set('x-user', TEST_EMAIL);

    expect(response.status).to.equal(200);
    expect(response.body.beerId).to.equal(5);
    expect(response.body.count).to.equal(2);
    expect(response.body.average).to.equal(4.5);
    expect(response.body.ratings).to.have.length(2);
    expect(response.body.ratings[0]).to.include({ rating: 4, createdBy: 'one@example.com' });
  });
});

describe('GET /api/ratings/summary', () => {
  it('returns per-beer counts and averages plus the caller’s own latest rating', async () => {
    const ctx = createTestContext();
    ctx.beerExists.resolves(true);

    const empty = await request(ctx.app).get('/api/ratings/summary').set('x-user', TEST_EMAIL);
    expect(empty.status).to.equal(200);
    expect(empty.body).to.deep.equal({ totalRatings: 0, beers: [] });

    const post = (beerId: number, rating: number, xUser: string) =>
      request(ctx.app).post(`/api/beers/${beerId}/ratings`).set('x-user', xUser).send({ rating });

    await post(5, 4, TEST_EMAIL);
    await post(5, 2, TEST_EMAIL);
    await post(5, 5, 'someone-else@example.com');
    await post(7, 3, 'someone-else@example.com');

    const mine = await request(ctx.app).get('/api/ratings/summary').set('x-user', TEST_EMAIL);
    expect(mine.status).to.equal(200);
    expect(mine.body.totalRatings).to.equal(4);
    expect(mine.body.beers).to.deep.equal([
      { beerId: 5, count: 3, average: 3.67, myRating: 2 },
      { beerId: 7, count: 1, average: 3, myRating: null },
    ]);

    const theirs = await request(ctx.app)
      .get('/api/ratings/summary')
      .set('x-user', 'someone-else@example.com');
    expect(theirs.body.beers[1]).to.deep.equal({
      beerId: 7,
      count: 1,
      average: 3,
      myRating: 3,
    });
  });

  it('requires x-user like every API route', async () => {
    const ctx = createTestContext();

    const response = await request(ctx.app).get('/api/ratings/summary');

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_X_USER');
  });
});
