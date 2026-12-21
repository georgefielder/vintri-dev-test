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

async function resultText() {
  return (await page.locator('[data-testid="result-count"]').innerText()).replace(/\s+/g, ' ');
}

test('loads with the about/privacy section first, no Node.js branding and no analytics', async (t) => {
  if (!browser) return t.skip(skipReason);

  assert.match(await page.title(), /^Beer search.*k7m3x9q2\.georgefielder\.com$/);
  assert.equal(await page.locator('main > section').first().getAttribute('id'), 'privacy');
  assert.equal(await page.locator('h1').count(), 1);
  assert.match(await page.locator('h1').innerText(), /memory/i);

  // The required links, from the top card and the footer.
  assert.equal(await page.locator('#privacy a[href="/AI-USAGE.pdf"]').count(), 1);
  assert.equal(await page.locator('#privacy a[href*="AI-USAGE.md"]').count(), 1);
  assert.equal(await page.locator('#privacy a[href*="EASTER-EGG.md"]').count(), 1);
  assert.ok(
    (await page
      .locator('#privacy a[href="https://github.com/georgefielder/vintri-dev-test"]')
      .count()) >= 1,
    'privacy section links the repository',
  );
  assert.equal(
    await page.locator('footer a[href="https://github.com/georgefielder/vintri-dev-test"]').count(),
    1,
  );
  assert.match(await page.locator('#privacy').innerText(), /When to take this down/i);
  assert.match(await page.locator('#privacy').innerText(), /How it was created/i);

  // No Node.js branding on the visitor-facing page.
  const bodyText = (await page.locator('body').innerText()).toLowerCase();
  assert.equal(bodyText.includes('nodejavascript'), false);

  // The PDF is actually served.
  const pdf = await page.request.get(new URL('/AI-USAGE.pdf', TARGET).toString());
  assert.equal(pdf.status(), 200);
  assert.match(pdf.headers()['content-type'] ?? '', /pdf/i);

  // No Google Analytics (or any tag manager) anywhere.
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

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(externalRequests, []);
});

test('loads all 415 beers, with a thumbnail, tags and parenthesised facet counts', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.fill('#email', 'reviewer@example.com');
  await page.waitForSelector('[data-testid="result-count"]', { timeout: 30_000 });

  assert.match(await resultText(), /Showing 1–24 of 415 beers/);
  assert.equal(await page.locator('.beer-item').count(), 24);

  const tagCount = await page.locator('.beer-item .tag-row .p-tag').count();
  assert.ok(tagCount >= 24, `expected category tags on every card, got ${tagCount}`);

  const thumbCount = await page.locator('.beer-item .beer-thumb').count();
  assert.ok(thumbCount >= 24, `expected a thumbnail on every card, got ${thumbCount}`);
  const thumbSrc = await page.locator('.beer-item .beer-thumb').first().getAttribute('src');
  assert.match(thumbSrc ?? '', /^\/beer-images\/\d+\.webp$/);
  const thumb = await page.request.get(new URL(thumbSrc, TARGET).toString());
  assert.equal(thumb.status(), 200);
  assert.match(thumb.headers()['content-type'] ?? '', /image\/webp/);

  const chipLabel = (await page.locator('[data-testid="facet-style-IPA"]').innerText())
    .replace(/\s+/g, ' ')
    .trim();
  assert.match(chipLabel, /^IPA \(\d+\)$/);
});

test('expands a clamped description from its ellipsis', async (t) => {
  if (!browser) return t.skip(skipReason);

  const button = page.locator('[data-testid^="read-more-"]').first();
  await button.waitFor({ timeout: 15_000 });
  const beerId = (await button.getAttribute('data-testid')).replace('read-more-', '');
  const description = page.locator(`.beer-desc[data-beer-id="${beerId}"]`);

  assert.equal((await button.innerText()).trim(), 'Read more');
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  assert.equal(
    await description.evaluate((el) => el.classList.contains('beer-desc-clamped')),
    true,
  );
  assert.ok(
    await description.evaluate((el) => el.scrollHeight > el.clientHeight + 1),
    'the clamp hides text behind the ellipsis',
  );

  await button.click();
  assert.equal((await button.innerText()).trim(), 'Show less');
  assert.equal(await button.getAttribute('aria-expanded'), 'true');
  assert.equal(
    await description.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
    true,
    'the whole description is visible',
  );

  await button.click();
  assert.equal((await button.innerText()).trim(), 'Read more');
  assert.equal(await description.evaluate((el) => el.classList.contains('beer-desc-clamped')), true);
});

test('searches word stems: Spike finds the Spiky beers and the one with "spike"', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.fill('[data-testid="search-input"]', 'Spike');
  await page.waitForFunction(
    () =>
      (document.querySelector('[data-testid="result-count"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .includes('Showing 1–3 of 3 beers of 415'),
    null,
    { timeout: 15_000 },
  );
  const names = (await page.locator('.beer-item h3').allInnerTexts()).map((name) => name.trim());
  assert.deepEqual(names.sort(), [
    'Punk IPA 2007 - 2010',
    'Punk IPA 2010 - Current',
    'Russian Doll – Barley Wine',
  ].sort());
  assert.equal(await page.locator('[data-testid="search-fallback"]').count(), 0);

  await page.fill('[data-testid="search-input"]', '');
});

test('searches instantly and falls back usefully for "Punk IPA Stout"', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.fill('[data-testid="search-input"]', 'stout');
  await page.waitForFunction(
    () =>
      /of \d+ beers? of 415/.test(
        (document.querySelector('[data-testid="result-count"]')?.textContent ?? '').replace(/\s+/g, ' '),
      ),
    null,
    { timeout: 15_000 },
  );
  assert.match(await resultText(), /Showing 1–\d+ of \d+ beers of 415/);
  assert.match(
    (await page.locator('[data-testid="filter-summary"]').innerText()).replace(/\s+/g, ' '),
    /search “stout”/,
  );

  await page.fill('[data-testid="search-input"]', 'Punk IPA Stout');
  await page.waitForSelector('[data-testid="search-fallback"]', { timeout: 15_000 });
  assert.match(
    await page.locator('[data-testid="search-fallback"]').innerText(),
    /No beer matches all of/i,
  );
  assert.ok(
    (await page.locator('[data-testid="search-fallback"] .chip').count()) >= 3,
    'each word is offered as a clickable term',
  );
  assert.ok((await page.locator('.beer-item').count()) > 0, 'the fallback shows results');
});

test('category chips filter instantly and can be cleared', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.locator('[data-testid="clear-all"]').click();
  await page.waitForFunction(
    () =>
      (document.querySelector('[data-testid="result-count"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .includes('Showing 1–24 of 415 beers'),
    null,
    { timeout: 15_000 },
  );

  const stoutChip = page.locator('[data-testid="facet-style-Stout"]');
  await stoutChip.click();
  await page.waitForFunction(
    () =>
      /of \d+ beers? of 415/.test(
        (document.querySelector('[data-testid="result-count"]')?.textContent ?? '').replace(/\s+/g, ' '),
      ),
    null,
    { timeout: 15_000 },
  );
  assert.equal(await stoutChip.getAttribute('aria-pressed'), 'true');
  assert.match(await resultText(), /of \d+ beers? of 415/);
  assert.ok((await page.locator('.beer-item').count()) > 0);
  assert.match(
    (await page.locator('[data-testid="filter-summary"]').innerText()).replace(/\s+/g, ' '),
    /style: Stout/,
  );

  await page.locator('[data-testid="clear-all"]').click();
  await page.waitForFunction(
    () =>
      (document.querySelector('[data-testid="result-count"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .includes('Showing 1–24 of 415 beers'),
    null,
    { timeout: 15_000 },
  );
});

test('lists the active filters and can remove one of them', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.fill('[data-testid="search-input"]', 'stout');
  await page.waitForSelector('[data-testid="filter-summary"]', { timeout: 15_000 });
  const summary = (await page.locator('[data-testid="filter-summary"]').innerText()).replace(
    /\s+/g,
    ' ',
  );
  assert.match(summary, /filtering by/i);
  assert.match(summary, /search “stout”/);

  await page.locator('[data-testid="filter-chip-search"]').click();
  await page.waitForFunction(
    () =>
      (document.querySelector('[data-testid="result-count"]')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .includes('Showing 1–24 of 415 beers'),
    null,
    { timeout: 15_000 },
  );
  assert.equal(await page.locator('[data-testid="filter-summary"]').count(), 0);
});

test('opens the rating dialog with five stars that preview on hover', async (t) => {
  if (!browser) return t.skip(skipReason);

  await page.locator('[data-testid^="rate-"]').first().click();
  await page.waitForSelector('.p-dialog', { timeout: 10_000 });
  assert.equal(await page.locator('.star-button').count(), 5, 'five stars, not a number input');
  assert.equal(await page.locator('#rating').count(), 0, 'no dropdown or number input');
  assert.ok(await page.locator('#comments').count(), 'comments input exists');

  const before = await page.locator('.star-button.lit').count();
  await page.locator('[data-testid="star-3"]').hover();
  assert.equal(await page.locator('.star-button.lit').count(), 3, 'hovering star 3 lights 1-3');
  assert.equal((await page.locator('[data-testid="star-text"]').innerText()).trim(), '3 of 5');
  await page.mouse.move(5, 5);
  assert.equal(await page.locator('.star-button.lit').count(), before);

  await page.locator('.p-dialog button:has-text("Cancel")').click();
  await page.waitForSelector('.p-dialog', { state: 'hidden', timeout: 10_000 });
});

test('saves a rating from a star click and shows the average on the card', async (t) => {
  if (!browser) return t.skip(skipReason);
  if (!ALLOW_WRITE) return t.skip('read-only run: set E2E_WRITE=1 to write a rating');

  await page.locator('[data-testid^="rate-"]').first().click();
  await page.waitForSelector('.p-dialog', { timeout: 10_000 });
  await page.fill('#comments', 'Playwright e2e rating');
  await page.locator('[data-testid="star-5"]').click();

  await page.waitForSelector('.p-toast-message', { timeout: 15_000 });
  assert.match(await page.locator('.p-toast-message').innerText(), /Rating saved/i);
  await page.waitForSelector('.p-dialog', { state: 'hidden', timeout: 10_000 });

  await page.waitForFunction(
    () =>
      /you rated 5\/5/.test(
        document.querySelector('[data-testid^="beer-rating-"]')?.textContent ?? '',
      ),
    null,
    { timeout: 10_000 },
  );
  const ratingLine = (await page.locator('[data-testid^="beer-rating-"]').first().innerText())
    .replace(/\s+/g, ' ')
    .trim();
  assert.match(ratingLine, /from \d+ ratings?/);
  assert.match(ratingLine, /you rated 5\/5/);

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
});
