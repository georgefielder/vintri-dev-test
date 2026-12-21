import { expect } from 'chai';
import sinon from 'sinon';
import { createCatalogueService } from '../src/catalogue.js';
import type { CatalogueSourceBeer } from '../src/types.js';

const SOURCES: CatalogueSourceBeer[] = [
  {
    id: 1,
    name: 'Punk IPA',
    description: 'IPA.',
    first_brewed: '04/2007',
    food_pairing: ['Tacos'],
    tagline: 'Hoppy.',
    abv: 6,
    image: '001.png',
  },
  {
    id: 2,
    name: 'Punk Stout',
    description: 'Stout.',
    first_brewed: '2016',
    food_pairing: [],
    tagline: 'Roasty.',
    abv: 9,
    image: '002.png',
  },
];

const fetchBeerImage = sinon.stub().resolves({
  contentType: 'image/png',
  body: new Uint8Array([1, 2, 3]),
});

describe('catalogue service', () => {
  it('fetches once, derives categories and reports HIT on the second call', async () => {
    const findAllBeers = sinon.stub().resolves(SOURCES);
    const service = createCatalogueService({
      punkApi: { findAllBeers, fetchBeerImage },
      ttlMs: 60_000,
    });

    const first = await service.getCatalogue();

    expect(first.cache).to.equal('MISS');
    expect(first.catalogue.total).to.equal(2);
    expect(first.catalogue.beers[0]!.categories).to.deep.equal({
      style: ['IPA'],
      strength: 'Strong (6–8%)',
      era: '2005–2009',
    });
    expect(first.catalogue.beers[1]!.categories).to.deep.equal({
      style: ['Stout'],
      strength: 'Imperial (8%+)',
      era: '2015–2019',
    });
    expect(first.catalogue.facets.style).to.deep.equal([
      { value: 'IPA', count: 1 },
      { value: 'Stout', count: 1 },
    ]);

    const second = await service.getCatalogue();
    expect(second.cache).to.equal('HIT');
    expect(findAllBeers.callCount).to.equal(1);
  });

  it('coalesces concurrent callers into one upstream fetch', async () => {
    let resolveSources: (sources: CatalogueSourceBeer[]) => void = () => undefined;
    const findAllBeers = sinon.stub().returns(
      new Promise<CatalogueSourceBeer[]>((resolve) => {
        resolveSources = resolve;
      }),
    );
    const service = createCatalogueService({
      punkApi: { findAllBeers, fetchBeerImage },
      ttlMs: 60_000,
    });

    const first = service.getCatalogue();
    const second = service.getCatalogue();
    setTimeout(() => resolveSources(SOURCES), 15);
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(firstResult.catalogue.total).to.equal(2);
    expect(secondResult.catalogue.total).to.equal(2);
    expect(findAllBeers.callCount).to.equal(1);
  });

  it('does not cache a failure and retries on the next call', async () => {
    const findAllBeers = sinon.stub();
    findAllBeers.onCall(0).rejects(new Error('upstream down'));
    findAllBeers.onCall(1).resolves(SOURCES);
    const service = createCatalogueService({
      punkApi: { findAllBeers, fetchBeerImage },
      ttlMs: 60_000,
    });

    let failed = false;
    try {
      await service.getCatalogue();
    } catch {
      failed = true;
    }
    expect(failed).to.equal(true);

    const second = await service.getCatalogue();
    expect(second.cache).to.equal('MISS');
    expect(findAllBeers.callCount).to.equal(2);
  });

  it('passes a beer image through from Punk API using the catalogue\'s filename', async () => {
    const findAllBeers = sinon.stub().resolves(SOURCES);
    const image = { contentType: 'image/png', body: new Uint8Array([1, 2, 3]) };
    const fetchBeerImage = sinon.stub().resolves(image);
    const service = createCatalogueService({
      punkApi: { findAllBeers, fetchBeerImage },
      ttlMs: 60_000,
    });

    expect(await service.getBeerImage(2)).to.deep.equal(image);
    expect(fetchBeerImage.calledOnceWithExactly('002.png')).to.equal(true);
    expect(await service.getBeerImage(999)).to.equal(null);
  });
});
