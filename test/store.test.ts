import { expect } from 'chai';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSqliteStore } from '../src/store.js';

describe('embedded store (node:sqlite)', () => {
  it('persists ratings and request logs in a database file across reopen', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'vintri-dev-test-store-'));
    const dbPath = path.join(dir, 'app.sqlite');

    try {
      const first = createSqliteStore(dbPath);
      const rating = first.addRating({
        beerId: 7,
        rating: 5,
        comments: 'Excellent',
        createdBy: 'reviewer@example.com',
        createdAt: '2026-12-21T18:00:00.000Z',
      });
      first.logRequest({
        xUser: 'reviewer@example.com',
        method: 'GET',
        path: '/api/beers',
        query: JSON.stringify({ name: 'punk' }),
        ip: '127.0.0.1',
        userAgent: 'store-test/1.0',
        loggedAt: '2026-12-21T18:00:01.000Z',
      });
      first.close();

      const second = createSqliteStore(dbPath);
      expect(second.listRatings(7)).to.deep.equal([rating]);
      expect(second.listRequestLogs()).to.have.length(1);
      expect(second.listRequestLogs()[0]).to.include({
        xUser: 'reviewer@example.com',
        method: 'GET',
        path: '/api/beers',
      });
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns an empty list for a beer with no ratings', () => {
    const store = createSqliteStore(':memory:');
    expect(store.listRatings(415)).to.deep.equal([]);
    store.close();
  });

  it('enforces the 1..5 rating constraint at the database layer too', () => {
    const store = createSqliteStore(':memory:');
    expect(() =>
      store.addRating({
        beerId: 1,
        rating: 6,
        comments: null,
        createdBy: 'reviewer@example.com',
        createdAt: '2026-12-21T18:00:00.000Z',
      }),
    ).to.throw();
    store.close();
  });

  it('aggregates ratings per beer and keeps each reviewer\'s latest score', () => {
    const store = createSqliteStore(':memory:');
    const rate = (beerId: number, rating: number, createdBy: string) =>
      store.addRating({
        beerId,
        rating,
        comments: null,
        createdBy,
        createdAt: '2026-12-21T18:00:00.000Z',
      });

    rate(5, 4, 'reviewer@example.com');
    rate(5, 2, 'reviewer@example.com');
    rate(5, 5, 'someone-else@example.com');
    rate(7, 3, 'someone-else@example.com');

    expect(store.ratingTotals()).to.deep.equal([
      { beerId: 5, count: 3, average: 3.67 },
      { beerId: 7, count: 1, average: 3 },
    ]);
    expect(store.userRatings('reviewer@example.com')).to.deep.equal([
      { beerId: 5, rating: 2 },
    ]);
    expect(store.userRatings('nobody@example.com')).to.deep.equal([]);
    store.close();
  });
});
