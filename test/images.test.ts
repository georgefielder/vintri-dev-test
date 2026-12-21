import { expect } from 'chai';
import request from 'supertest';
import { HttpError } from '../src/errors.js';
import { CATALOGUE_FIXTURE, createTestContext } from './helpers.js';

// An 8x24 solid PNG — enough for sharp to resize into a WebP.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAYCAYAAADH2bwQAAAAGklEQVR4nGOUqzjxnwEPYMInOapgVMHwVAAAlhcCjaT67sMAAAAASUVORK5CYII=',
  'base64',
);

describe('GET /beer-images/:beerId.webp', () => {
  it('resizes the Punk API image into a WebP thumbnail and caches it', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);
    ctx.fetchBeerImage.resolves({ contentType: 'image/png', body: new Uint8Array(TINY_PNG) });

    const first = await request(ctx.app).get('/beer-images/1.webp');

    expect(first.status).to.equal(200);
    expect(first.headers['content-type']).to.equal('image/webp');
    expect(first.headers['cache-control']).to.equal('public, max-age=604800, immutable');
    expect(first.body.subarray(0, 4).toString('ascii')).to.equal('RIFF');
    expect(first.body.subarray(8, 12).toString('ascii')).to.equal('WEBP');
    expect(ctx.fetchBeerImage.calledOnceWithExactly('001.png')).to.equal(true);

    const second = await request(ctx.app).get('/beer-images/1.webp');
    expect(second.status).to.equal(200);
    expect(second.body.equals(first.body)).to.equal(true);
    expect(ctx.fetchBeerImage.callCount).to.equal(1);
  });

  it('needs no x-user header and writes no request-log row', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);
    ctx.fetchBeerImage.resolves({ contentType: 'image/png', body: new Uint8Array(TINY_PNG) });

    const response = await request(ctx.app).get('/beer-images/1.webp');

    expect(response.status).to.equal(200);
    expect(ctx.store.listRequestLogs()).to.have.length(0);
  });

  it('answers 404 for an unknown beer and for a filename that is not a beer id', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);

    const unknown = await request(ctx.app).get('/beer-images/999.webp');
    expect(unknown.status).to.equal(404);
    expect(unknown.body.error.code).to.equal('NOT_FOUND');

    const malformed = await request(ctx.app).get('/beer-images/abc.webp');
    expect(malformed.status).to.equal(404);

    expect(ctx.fetchBeerImage.called).to.equal(false);
  });

  it('answers 502 when Punk API will not serve the image', async () => {
    const ctx = createTestContext();
    ctx.findAllBeers.resolves(CATALOGUE_FIXTURE);
    ctx.fetchBeerImage.rejects(new HttpError(502, 'UPSTREAM_ERROR', 'Punk API is down.'));

    const response = await request(ctx.app).get('/beer-images/1.webp');

    expect(response.status).to.equal(502);
    expect(response.body.error.code).to.equal('UPSTREAM_ERROR');
  });
});
