import path from 'node:path';
import { tmpdir } from 'node:os';
import sinon from 'sinon';
import { createApp } from '../src/app.js';
import { BeerCache } from '../src/cache.js';
import { createSqliteStore } from '../src/store.js';
import type { BeerSummary } from '../src/types.js';

export const FIXED_NOW = new Date('2026-12-21T18:00:00.000Z');
export const TEST_EMAIL = 'reviewer@example.com';

export const BEER_FIXTURE: BeerSummary[] = [
  {
    id: 1,
    name: 'Punk IPA 2007 - 2010',
    description: 'Our flagship beer that kick started the craft beer revolution.',
    first_brewed: '04/2007',
    food_pairing: ['Spicy carne asada', 'Shredded chicken tacos'],
  },
  {
    id: 66,
    name: 'Punk IPA 2010 - Current',
    description: 'BrewDog flagship IPA.',
    first_brewed: '10/2010',
    food_pairing: ['Pizza'],
  },
];

export interface TestContext {
  app: ReturnType<typeof createApp>;
  store: ReturnType<typeof createSqliteStore>;
  findBeersByName: sinon.SinonStub;
  beerExists: sinon.SinonStub;
  cache: BeerCache;
  clock: () => Date;
}

export function createTestContext(options: { cacheTtlMs?: number } = {}): TestContext {
  const store = createSqliteStore(':memory:');
  const findBeersByName = sinon.stub();
  const beerExists = sinon.stub();
  const cache = new BeerCache(options.cacheTtlMs ?? 60_000);
  const clock = () => FIXED_NOW;

  const app = createApp({
    store,
    punkApi: { findBeersByName, beerExists },
    cache,
    clock,
    webDistPath: path.join(tmpdir(), 'vintri-dev-test-no-web-build'),
    logger: { error: sinon.stub() },
  });

  return { app, store, findBeersByName, beerExists, cache, clock };
}
