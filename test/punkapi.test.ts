import { expect } from 'chai';
import sinon from 'sinon';
import { HttpError } from '../src/errors.js';
import { createPunkApiClient } from '../src/punkapi.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function rawBeer(id: number): Record<string, unknown> {
  return {
    id,
    name: `Beer ${id}`,
    description: `Description ${id}`,
    first_brewed: '04/2007',
    food_pairing: ['tacos'],
    abv: 6,
    image: '001.png',
    ingredients: { malt: [], hops: [] },
  };
}

async function expectHttpError(promise: Promise<unknown>, statusCode: number, code: string) {
  try {
    await promise;
    expect.fail('expected the call to reject');
  } catch (error) {
    expect(error).to.be.instanceOf(HttpError);
    expect((error as HttpError).statusCode).to.equal(statusCode);
    expect((error as HttpError).code).to.equal(code);
  }
}

describe('Punk API v3 client', () => {
  it('walks every page (page is required in v3) and projects only the five fields', async () => {
    const fetchImpl = sinon.stub();
    fetchImpl.onCall(0).resolves(jsonResponse([rawBeer(1), rawBeer(2)]));
    fetchImpl.onCall(1).resolves(jsonResponse([rawBeer(3)]));

    const client = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const beers = await client.findBeersByName('punk');

    expect(beers).to.deep.equal([
      { id: 1, name: 'Beer 1', description: 'Description 1', first_brewed: '04/2007', food_pairing: ['tacos'] },
      { id: 2, name: 'Beer 2', description: 'Description 2', first_brewed: '04/2007', food_pairing: ['tacos'] },
      { id: 3, name: 'Beer 3', description: 'Description 3', first_brewed: '04/2007', food_pairing: ['tacos'] },
    ]);

    expect(fetchImpl.callCount).to.equal(2);

    const firstUrl = new URL(String(fetchImpl.firstCall.args[0]));
    expect(`${firstUrl.origin}${firstUrl.pathname}`).to.equal('https://punkapi.dev/api/v3/beers');
    expect(firstUrl.searchParams.get('page')).to.equal('1');
    expect(firstUrl.searchParams.get('per_page')).to.equal('2');
    expect(firstUrl.searchParams.get('beer_name')).to.equal('punk');

    const secondUrl = new URL(String(fetchImpl.secondCall.args[0]));
    expect(secondUrl.searchParams.get('page')).to.equal('2');
  });

  it('stops when a full page is followed by an empty page', async () => {
    const fetchImpl = sinon.stub();
    fetchImpl.onCall(0).resolves(jsonResponse([rawBeer(1), rawBeer(2)]));
    fetchImpl.onCall(1).resolves(jsonResponse([]));

    const client = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 2,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const beers = await client.findBeersByName('punk');

    expect(beers).to.have.length(2);
    expect(fetchImpl.callCount).to.equal(2);
  });

  it('encodes the beer name correctly in the query string', async () => {
    const fetchImpl = sinon.stub().resolves(jsonResponse([]));
    const client = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 10,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await client.findBeersByName('Punk IPA & Co');

    const url = new URL(String(fetchImpl.firstCall.args[0]));
    expect(url.searchParams.get('beer_name')).to.equal('Punk IPA & Co');
  });

  it('turns upstream failures into HttpError 502 and never returns partial data', async () => {
    const upstreamDown = sinon.stub().resolves(jsonResponse({ detail: 'nope' }, 503));
    const clientDown = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 10,
      fetchImpl: upstreamDown as unknown as typeof fetch,
    });
    await expectHttpError(clientDown.findBeersByName('punk'), 502, 'UPSTREAM_ERROR');

    const notArray = sinon.stub().resolves(jsonResponse({ detail: 'not an array' }, 200));
    const clientNotArray = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 10,
      fetchImpl: notArray as unknown as typeof fetch,
    });
    await expectHttpError(clientNotArray.findBeersByName('punk'), 502, 'UPSTREAM_ERROR');

    const badJson = sinon.stub().resolves(new Response('not json', { status: 200 }));
    const clientBadJson = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 10,
      fetchImpl: badJson as unknown as typeof fetch,
    });
    await expectHttpError(clientBadJson.findBeersByName('punk'), 502, 'UPSTREAM_ERROR');

    const offline = sinon.stub().rejects(new Error('getaddrinfo ENOTFOUND'));
    const clientOffline = createPunkApiClient({
      baseUrl: 'https://punkapi.dev/api/v3',
      perPage: 10,
      fetchImpl: offline as unknown as typeof fetch,
    });
    await expectHttpError(clientOffline.findBeersByName('punk'), 502, 'UPSTREAM_UNAVAILABLE');
  });

  describe('beerExists', () => {
    it('answers true for 200 and false for 404 or 422', async () => {
      const fetchImpl = sinon.stub();
      fetchImpl.onCall(0).resolves(jsonResponse(rawBeer(1), 200));
      fetchImpl.onCall(1).resolves(jsonResponse({ detail: 'Not found' }, 404));
      fetchImpl.onCall(2).resolves(jsonResponse({ detail: 'bad id' }, 422));

      const client = createPunkApiClient({
        baseUrl: 'https://punkapi.dev/api/v3',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      expect(await client.beerExists(1)).to.equal(true);
      expect(await client.beerExists(9999)).to.equal(false);
      expect(await client.beerExists(0)).to.equal(false);

      const secondUrl = new URL(String(fetchImpl.secondCall.args[0]));
      expect(secondUrl.pathname).to.equal('/api/v3/beers/9999');
    });

    it('does not call Punk API for a non-positive or non-integer id', async () => {
      const fetchImpl = sinon.stub();
      const client = createPunkApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

      expect(await client.beerExists(0)).to.equal(false);
      expect(await client.beerExists(-3)).to.equal(false);
      expect(await client.beerExists(1.5)).to.equal(false);
      expect(fetchImpl.called).to.equal(false);
    });

    it('throws HttpError 502 on a server error', async () => {
      const fetchImpl = sinon.stub().resolves(jsonResponse({ detail: 'boom' }, 500));
      const client = createPunkApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch });
      await expectHttpError(client.beerExists(1), 502, 'UPSTREAM_ERROR');
    });
  });
});
