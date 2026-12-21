// End-to-end browser smoke against a running server.
//
//   npm run build && npm run web:build && npm start   (in one terminal)
//   npm run test:e2e
//
// Point it at a deployment with E2E_URL=https://k7m3x9q2.georgefielder.com/
// It skips with a named reason when the app is not running. A rating is only
// written against localhost unless E2E_WRITE=1 is set.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const TARGET = process.env.E2E_URL || 'http://127.0.0.1:3000/';
const TARGET_ORIGIN = new URL(TARGET).origin;
const HOSTNAME = new URL(TARGET).hostname;
const ALLOW_WRITE =
  process.env.E2E_WRITE === '1' || HOSTNAME === '127.0.0.1' || HOSTNAME === 'localhost';

async function appIsUp() {
  try {
    const response = await fetch(TARGET, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

let browser;
let page;
let skipReason = '';
const pageErrors = [];
const consoleErrors = [];
const externalRequests = [];

test.before(async () => {
  if (!(await appIsUp())) {
    skipReason = `the app is not answering at ${TARGET} — run npm run build && npm run web:build && npm start`;
    return;
  }

  try {
    browser = await chromium.launch({ channel: 'chrome' });
  } catch {
    try {
      browser = await chromium.launch();
    } catch (error) {
      skipReason = `no Chrome and no Playwright browser (${String(error).slice(0, 60)})`;
      return;
    }
  }

  const context = await browser.newContext({ reducedMotion: 'reduce' });
  page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(TARGET_ORIGIN) && !url.startsWith('data:')) externalRequests.push(url);
  });

  await page.goto(TARGET, { waitUntil: 'load' });
});

test.after(async () => {
  if (browser) await browser.close();
});

test('loads with no analytics, no third-party requests and the page furniture', async (t) => {
  if (!browser) return t.skip(skipReason);

  assert.equal(await page.title(), 'k7m3x9q2.georgefielder.com');
  assert.equal(await page.locator('h1').count(), 1);
  assert.match(await page.locator('h1').innerText(), /memory/i);

  // no Google Analytics (or any tag manager) anywhere on the page
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');
  assert.equal(
    await page.evaluate(
      () =>
        document.querySelectorAll(
          'script[src*="googletagmanager"],script[src*="google-analytics"],script[src*="adsbygoogle"]',
        ).length,
    ),
    0,
  );

  assert.equal(await page.locator('header.top .brand').count(), 1);
  assert.equal(await page.locator('footer a[href="#privacy"]').count(), 1);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(externalRequests, []);
});

test('searches beers and the repeat request is served from cache', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.fill('#email', 'reviewer@example.com');
  await page.fill('[data-testid="search-input"]', 'punk');
  await page.click('[data-testid="search-button"]');

  await page.waitForSelector('[data-testid="result-count"]', { timeout: 20_000 });
  assert.match(await page.locator('[data-testid="result-count"]').innerText(), /beers? for “punk”/);
  assert.ok((await page.locator('table tbody tr').count()) > 0, 'there are result rows');
  // First request is a MISS on a cold cache and a HIT on a warm one (the server may have
  // answered "punk" already); either way it must name one of the two states.
  assert.match(
    await page.locator('[data-testid="cache-tag"]').innerText(),
    /fetched from Punk API|served from cache/i,
  );

  await page.click('[data-testid="search-button"]');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cache-tag"]')?.textContent?.includes('served from cache'),
    null,
    { timeout: 20_000 },
  );
});

test('opens the rating dialog for a result', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.locator('[data-testid^="rate-"]').first().click();
  await page.waitForSelector('.p-dialog', { timeout: 10_000 });
  assert.ok(await page.locator('#rating').count(), 'rating input exists');
  assert.ok(await page.locator('#comments').count(), 'comments input exists');
  await page.locator('.p-dialog button:has-text("Cancel")').click();
  await page.waitForSelector('.p-dialog', { state: 'hidden', timeout: 10_000 });
});

test('submits a rating and shows the success toast', async (t) => {
  if (!browser) return t.skip(skipReason);
  if (!ALLOW_WRITE) return t.skip('read-only run: set E2E_WRITE=1 to write a rating');

  await page.locator('[data-testid^="rate-"]').first().click();
  await page.waitForSelector('.p-dialog', { timeout: 10_000 });
  await page.fill('#rating', '5');
  await page.fill('#comments', 'Playwright e2e rating');
  await page.click('[data-testid="submit-rating"]');

  await page.waitForSelector('.p-toast-message', { timeout: 15_000 });
  assert.match(await page.locator('.p-toast-message').innerText(), /Rating saved/i);
  await page.waitForSelector('.p-dialog', { state: 'hidden', timeout: 10_000 });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
});
